// Pre-deploy smoke test: use the candidate Worker wrapper, a test-only Cosmic
// auth reply and the real pinned CDN, Rook WebSocket, and public destination.
// Do not use account credentials, intercept the transport, or infer success
// from a socket opening or a frame load alone.
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {createHash} from 'node:crypto';

const origin='https://cosmic-predeploy.example';
const revision=process.env.DOGEHUB_TEST_COMMIT || 'ecf14fac8401b4ee5256481f428bac2cf0ac1789';
assert.match(revision,/^(?:[a-f0-9]{40}|main)$/);
const cdn=`https://cdn.jsdelivr.net/gh/Ultimate-Guy/dogehub-staticv2@${revision}/index.svg`;
const pages='https://ultimate-guy.github.io/dogehub-staticv2/';
const rook='wss://rook.hciledcloud.com/sync/';
const probes={
  example:{url:'https://example.com/',title:'Example Domain',text:/for use in documentation examples/i},
  iana:{url:'https://www.iana.org/domains/reserved',heading:'IANA-managed Reserved Domains',text:/example\.com/}
};
const probe=probes[process.env.COSMIC_ROOK_PROBE || 'example'];
assert.ok(probe,'unrecognized public probe');
const apps=JSON.parse(await readFile('apps/apps.json','utf8'));
assert.equal(apps.find(app=>app.name==='Cosmic Pr-xy')?.path,cdn);
const wrapper=origin+'/apps/app.html?'+new URLSearchParams({url:cdn,name:'Cosmic Pr-xy'});
const source=await readFile('worker.js');
const {default:worker}=await import('data:text/javascript;base64,'+source.toString('base64'));
const response=await worker.fetch(new Request(wrapper),{});
assert.equal(response.status,200);
const html=await response.text();
const temp=await mkdtemp(join(tmpdir(),'cosmic-rook-'));
const log=join(temp,'network.json');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox',`--log-net-log=${log}`]});
let stage='load actual pinned CDN inside candidate wrapper';
const pinnedBase=new URL('.',cdn).href;
const engine=process.env.DOGEHUB_TEST_ENGINE || 'uv';
assert.ok(['auto','scr','uv'].includes(engine),'invalid engine');
const testScram=engine!=='uv';
const proxyRoute=url=>url.startsWith(pinnedBase) && (testScram ? /^sj2-route\// : /^(?:q\/r\/|k\/)/).test(url.slice(pinnedBase.length));
const proxyResponses=new Set();
const launcherModuleChecks=[];
const failureSignals=new Set();
const responseInspection=[];
let failureCount=0;
// Report only destination host categories, not arbitrary proxied URLs or bodies.
function responseCategory(raw) {
  try {
    const url=new URL(raw), rest=url.pathname.slice(new URL(pinnedBase).pathname.length);
    if (!rest.startsWith('q/r/')) return rest.startsWith('k/') ? 'other-engine' : 'unknown';
    const encoded=rest.slice(4).match(/^[a-f0-9]+/i)?.[0] || '';
    if (encoded.length < 2 || encoded.length % 2) return 'unrecognized';
    const key=Buffer.from(Buffer.from(new Date().toISOString().slice(0,10)+url.host).toString('base64').split('').reverse().join('').slice(6));
    const bytes=Buffer.from(encoded,'hex');
    const decoded=Buffer.from(bytes.map((byte,index)=>byte ^ key[index%8])).toString();
    const hostname=new URL(decoded).hostname;
    return hostname===new URL(probe.url).hostname ? 'probe-host' : hostname==='www.google.com' || hostname==='google.com' ? 'google' : 'other-host';
  } catch { return 'unrecognized'; }
}
if(process.env.DOGEHUB_LAUNCHER_TEST_FILE) process.env.DOGEHUB_LAUNCHER_EXPECTED_SHA=createHash('sha256').update(await readFile(process.env.DOGEHUB_LAUNCHER_TEST_FILE)).digest('hex');
const patchPath=process.env.DOGEHUB_TRANSPORT_TEST_FILE;
const patchedTransport=patchPath ? await readFile(patchPath) : null;
if (patchedTransport) {
  const response=await fetch(pinnedBase+'x/a.mjs');
  assert.equal(response.status,200,'candidate module must be publicly available');
  const actual=Buffer.from(await response.arrayBuffer());
  const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
  assert.equal(hash(actual),hash(patchedTransport),'CDN module must match the candidate bytes');
  const workerBytes=await readFile(process.env.DOGEHUB_WORKER_TEST_FILE);
  const workerResponse=await fetch(pinnedBase+'y/a.js');
  assert.equal(workerResponse.status,200,'candidate worker must be publicly available');
  assert.equal(hash(Buffer.from(await workerResponse.arrayBuffer())),hash(workerBytes),'CDN worker must match the candidate bytes');
}
let rendered=false, attemptedProxyFrame=false, serviceWorkers=0;
let probeError;
const pageSignals=new Set();
try {
  const context=await browser.newContext({serviceWorkers:'allow'});
  await context.route(wrapper,route=>route.fulfill({status:200,headers:Object.fromEntries(response.headers),body:html}));
  await context.route(pages,route=>route.fulfill({contentType:'text/html',body:`<!doctype html><script>
    addEventListener('message',event=>{
      if(event.source===parent && event.origin==='https://cdn.jsdelivr.net' && event.data?.type==='dogehub-cosmic-check-request') {
        event.source.postMessage({type:'dogehub-cosmic-check',signedIn:true,entry:true},event.origin);
      }
    });
  </script>`}));
  const page=await context.newPage();
  stage='verify the direct public page still matches the probe';
  await page.goto(probe.url,{waitUntil:'domcontentloaded',timeout:20000});
  if (probe.title) assert.equal(await page.title(), probe.title, 'direct page title changed');
  else assert.ok(await page.getByRole('heading',{name:probe.heading,exact:true}).isVisible(), 'direct page heading changed');
  assert.ok(await page.getByText(probe.text).first().isVisible(), 'direct page content changed');
  console.log('Direct public page matched the probe before the Wisp test.');
  stage='load actual pinned CDN inside candidate wrapper';
  page.on('response',response=>{
    if (process.env.DOGEHUB_LAUNCHER_TEST_FILE && response.url().startsWith(pinnedBase+'chunks/DBPK3IxI.js?')) {
      const expected=process.env.DOGEHUB_LAUNCHER_EXPECTED_SHA;
      const actualKey=new URL(response.url()).searchParams.get('cosmic_asset');
      if(actualKey===expected) launcherModuleChecks.push(response.body().then(body=>({status:response.status(),digest:createHash('sha256').update(body).digest('hex')})));
    }
    if(proxyRoute(response.url()) && response.request().isNavigationRequest()) {
      proxyResponses.add(`${response.status()} (${response.fromServiceWorker()?'service worker':'network'}, stage=${stage}, destination=${responseCategory(response.url())})`);
      if(response.status() >= 500) {
        failureCount++;
        responseInspection.push(response.text().then(body => {
        const patterns = [/failed to fetch/i, /networkerror/i, /typeerror/i, /websocket/i, /connection refused/i, /timed? ?out/i, /unexpected end/i, /connection reset/i, /ssl/i, /certificate/i, /abort/i, /closed/i, /stream/i, /transport/i, /status code/i];
        // The error page embeds its script as a percent-encoded data URI.
        const encodedScript = /data:application\/javascript,([^"']+)/.exec(body)?.[1];
        let diagnosticSource = body;
        if (encodedScript) {
          try { diagnosticSource = decodeURIComponent(encodedScript); }
          catch { failureSignals.add('data-script-unparseable'); }
        }
        const trace = diagnosticSource.match(/errorTrace\.value\s*=\s*("(?:\\.|[^"\\])*")/);
        if (trace) {
          try {
            const error = JSON.parse(trace[1]);
            const errorType = /\b(?:TypeError|RangeError|SyntaxError|ReferenceError|Error|DOMException)\b/.exec(error);
            failureSignals.add(errorType ? `trace-type:${errorType[0]}` : 'trace-present');
            // Test uses fresh fixture-only profiles and public destinations; strip
            // URLs and long tokens before reporting the first error line.
            const line = String(error).split('\n')[0].replace(/(?:https?|wss?):\/\/[^\s"']+/gi, '[url]')
              .replace(/[a-z0-9_-]{20,}/gi, '[redacted]').replace(/[^a-z0-9 :.,_\-\[\]()]/gi, '?').slice(0, 160);
            failureSignals.add(`trace-message:${line}`);
            const status = /(?:status(?: code)?|HTTP)\D{0,10}(\d{3})/i.exec(error);
            if (status) failureSignals.add(`trace-http-status:${status[1]}`);
          } catch { failureSignals.add('trace-unparseable'); }
        } else if (/Error processing your request/.test(body)) failureSignals.add('engine-error-page');
        else failureSignals.add(`body-kind:${body.includes('<html') ? 'html' : body.trim() ? 'non-html' : 'empty'}`);
        for (const pattern of patterns) if (pattern.test(diagnosticSource)) failureSignals.add(pattern.source);
        if (!patterns.some(pattern => pattern.test(diagnosticSource))) failureSignals.add('no-known-error-signature');
      }).catch(() => failureSignals.add('body-unavailable')));
      }
    }
  });
  await page.goto(wrapper,{waitUntil:'domcontentloaded',timeout:20000});
  let embed=await (await page.locator('#appframe').elementHandle()).contentFrame();
  await embed.waitForURL(cdn,{waitUntil:'domcontentloaded',timeout:15000});
  const address=embed.getByPlaceholder('Search Google or type URL',{exact:true});
  await address.waitFor({state:'visible',timeout:20000});
  stage='verify the fresh profile selected the Rook default';
  const configured=await embed.evaluate(()=>new Promise((resolve,reject)=>{
    const req=indexedDB.open('dub-opt');
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result;
      const tx=db.transaction('kv','readonly');
      const get=tx.objectStore('kv').get('options');
      get.onsuccess=()=>resolve(get.result?.wServer);
      get.onerror=()=>reject(get.error);
      tx.oncomplete=()=>db.close();
    };
  }));
  assert.equal(configured,rook);
  console.log('Fresh profile: the pinned DogeHub stored the Rook default.');
  {
    await embed.evaluate(async (engine) => {
      const db=await new Promise((resolve,reject)=>{const request=indexedDB.open('dub-opt');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
      await new Promise((resolve,reject)=>{const tx=db.transaction('kv','readwrite');const store=tx.objectStore('kv');const request=store.get('options');request.onsuccess=()=>store.put({...request.result,prType:engine},'options');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});db.close();
    },engine);
    await page.goto(wrapper,{waitUntil:'domcontentloaded',timeout:20000});
    embed=await (await page.locator('#appframe').elementHandle()).contentFrame();
    await embed.waitForURL(cdn,{waitUntil:'domcontentloaded',timeout:15000});
  }
  const attempts=Number(process.env.DOGEHUB_NAV_ATTEMPTS || '1');
  assert.ok(Number.isInteger(attempts) && attempts>=1 && attempts<=10, 'invalid navigation count');
  for (let attempt=1;attempt<=attempts;attempt++) {
    stage=`navigate a public page through Rook and verify rendered content (attempt ${attempt}/${attempts})`;
    rendered=false;
    // Reloading the wrapper keeps this browser profile and its saved settings,
    // while exercising a new search from the application's home screen.
    const currentEmbed=attempt===1 ? embed : await (async()=>{
      await page.goto(wrapper,{waitUntil:'domcontentloaded',timeout:20000});
      const next=await (await page.locator('#appframe').elementHandle()).contentFrame();
      await next.waitForURL(cdn,{waitUntil:'domcontentloaded',timeout:15000});
      return next;
    })();
    const input=currentEmbed.getByPlaceholder('Search Google or type URL',{exact:true});
    await input.waitFor({state:'visible',timeout:20000});
    await input.fill(probe.url);
    await input.press('Enter');
    const deadline=Date.now()+35000;
    while(Date.now()<deadline && !rendered) {
      for(const frame of page.frames()) {
        if(!proxyRoute(frame.url())) continue;
        attemptedProxyFrame=true;
        try {
          const identity = probe.title ? (await frame.title()) === probe.title :
            await frame.getByRole('heading',{name:probe.heading,exact:true}).isVisible();
          if(identity && await frame.getByText(probe.text).first().isVisible()) rendered=true;
        } catch (_) { /* A navigation may replace the frame during this poll. */ }
      }
      if(!rendered) await new Promise(resolve=>setTimeout(resolve,300));
    }
    if(!rendered) throw new Error(`The destination did not render on attempt ${attempt}/${attempts}`);
    if (testScram) {
      const badge=currentEmbed.locator('#scramjet-runtime-version');
      await badge.waitFor({state:'visible',timeout:10000});
      assert.equal(await badge.textContent(),'scram-jet 2.1.0 initialized','badge must report the initialized engine version');
      assert.equal(await currentEmbed.evaluate(()=>globalThis.$scramjet?.versionInfo?.version),'2.1.0','runtime must report the expected engine version');
    }
    console.log(`PASS: real Rook navigation ${attempt}/${attempts} rendered expected content.`);
  }
  for (const frame of page.frames().filter(frame=>proxyRoute(frame.url()))) {
    try {
      const text=await frame.evaluate(()=>document.body?.innerText || '');
      for (const signal of ['Example Domain','IANA-managed Reserved Domains','Failed to fetch','Error','Access Denied','Invalid response','Connection refused','timeout','Service Worker','WebSocket','Rook','Ultraviolet','Scramjet','certificate']) {
        if(text.toLowerCase().includes(signal.toLowerCase())) pageSignals.add(signal);
      }
    } catch (_) { /* The test records transport evidence even after frame replacement. */ }
  }
  await Promise.all(responseInspection);
  if(process.env.DOGEHUB_LAUNCHER_TEST_FILE){
    const checks=await Promise.all(launcherModuleChecks);
    assert.ok(checks.some(c=>c.status===200 && c.digest===process.env.DOGEHUB_LAUNCHER_EXPECTED_SHA),'content-keyed launcher module must match candidate bytes');
    console.log('::notice title=Content-keyed launcher::Browser loaded the verified candidate launcher module using its content key.');
  }
  serviceWorkers=context.serviceWorkers().length;
} catch (error) {
  probeError=error;
} finally {
  await browser.close();
}

try {
  // Chromium NetLog includes WebSockets owned by workers; page-level CDP
  // events do not always include those connections. Never publish the log.
  const {constants,events}=JSON.parse(await readFile(log,'utf8'));
  const types=constants.logEventTypes;
  const moduleRequests=events.filter(event=>event.type===types.URL_REQUEST_START_JOB && event.params?.url===pinnedBase+'x/a.mjs').length;
  const workerRequests=events.filter(event=>event.type===types.URL_REQUEST_START_JOB && event.params?.url===pinnedBase+'y/a.js').length;
  const socketIds=new Set(events.filter(event=>event.type===types.URL_REQUEST_START_JOB && event.params?.url===rook).map(event=>event.source.id));
  const transport=events.filter(event=>socketIds.has(event.source.id));
  const upgrades=transport.filter(event=>event.type===types.HTTP_TRANSACTION_READ_RESPONSE_HEADERS && event.params?.headers?.some(line=>/^HTTP\/\S+ 101\b/.test(line))).length;
  const transportStatus=transport.filter(event=>event.type===types.HTTP_TRANSACTION_READ_RESPONSE_HEADERS)
    .flatMap(event=>(event.params?.headers??[]).filter(line=>/^HTTP\/\S+ \d{3}\b/.test(line)).map(line=>line.split(' ')[1]));
  const count=type=>transport.filter(event=>event.type===type && [1,2].includes(event.params?.opcode) && event.params.payload_length>0).length;
  const sent=count(types.WEBSOCKET_SENT_FRAME_HEADER), received=count(types.WEBSOCKET_RECV_FRAME_HEADER);
  const evidence=`target=${probe.url}; page signals=${[...pageSignals].join(', ')||'none'}; rendered=${rendered}; proxy frame=${attemptedProxyFrame}; proxy responses=${[...proxyResponses].join(', ')||'none'}; error signatures=${[...failureSignals].join(', ')||'none'}; candidate module requests=${moduleRequests}, worker requests=${workerRequests}; service workers=${serviceWorkers}; Rook socket attempts=${socketIds.size}, status=${transportStatus.join(', ')||'none'}, upgrades=${upgrades}, data sent=${sent}, received=${received}`;
  if(probeError || !rendered || !socketIds.size || !sent || !received || failureCount || (patchedTransport && (!moduleRequests || !workerRequests))) {
    console.error(`::error title=Rook browser smoke::Failed to ${stage}. ${evidence}.`);
    throw probeError ?? new Error(failureCount ? 'A navigation returned a server error.' : 'The real Rook navigation was not verified.');
  }
  console.log(`::notice title=Rook browser smoke::Expected public page content rendered in the pinned proxy frame, with real Rook WebSocket data in both directions. Only the sign-in reply and candidate Cosmic wrapper were fixtures. ${evidence}.`);
} finally {
  await rm(temp,{recursive:true,force:true});
}
