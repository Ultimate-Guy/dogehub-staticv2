// End-to-end launcher tests. Cosmic status is a fixture; relay and destination
// are restricted to loopback. Each scenario gets a fresh service-worker origin.
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright-core';
import {server as wisp} from '@mercuryworkshop/wisp-js/server';
import {createServer} from 'vite';
const repo=new URL('../../../',import.meta.url).pathname;
const basePath=process.env.TEST_NESTED_PATH ? '/nested/repo@main' : '';
const stale=process.env.TEST_STALE_ASSET ? execFileSync('git',['show','4072b6b602e2c7b9569862219080f92d26bb417c:chunks/DBPK3IxI.js'],{cwd:repo}) : null;
const original=await readFile(new URL('../../../index.svg',import.meta.url),'utf8');
const needle='  const checkUrl = checkPageUrl();';
assert.equal(original.split(needle).length,2);
const svg=original.replace(needle,'  finish(true,true); return;\n'+needle);
const listen=s=>new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',()=>resolve(s.address().port));});
const close=s=>new Promise(resolve=>s.close(resolve));
let origin,relay,browser,vite;
try {
  let requests=0;
  origin=http.createServer((req,res)=>{
    requests++;
    if(req.url==='/redirect'){res.writeHead(302,{location:'/landing'});res.end();return;}
    if(req.url==='/slow-image'){setTimeout(()=>{if(!res.destroyed)res.writeHead(200,{'content-type':'image/gif'}).end(Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64'))},35000);return;}
    res.writeHead(req.url==='/notfound'?404:200,{'content-type':'text/html'});
    res.end(req.url==='/notfound'?'<h1>REAL_404</h1>':`<!doctype html><h1>AUTO_TARGET_OK</h1><input aria-label="Unsent fixture text"><a href="/after-navigation">Next fixture page</a>${req.url==='/slow-page'?'<img src="/slow-image">':''}${req.url==='/legit-uv-id'?'<span id="uvHostname">Legitimate site content</span>':''}`);
  });
  const originPort=await listen(origin);
  wisp.options.allow_loopback_ips=true;wisp.options.hostname_whitelist=[/^127\.0\.0\.1$/];
  wisp.options.port_whitelist=[originPort];wisp.options.allow_udp_streams=false;
  let rejectCount=0;
  relay=http.createServer((req,res)=>res.writeHead(404).end());
  relay.on('upgrade',(req,socket,head)=>{if(rejectCount>0){rejectCount--;socket.destroy();}else wisp.routeRequest(req,socket,head);});
  const relayPort=await listen(relay);
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox']});
  async function scenario({failScr=false,failUv=false,rejectScrTransport=false,rejectBoth=false,path="/",mode="auto",stallScr=false}) {
    rejectCount=rejectBoth?2:rejectScrTransport?1:0;
    vite=await createServer({root:repo,cacheDir:new URL('../node_modules/.vite-auto-test',import.meta.url).pathname,logLevel:'error',server:{host:'127.0.0.1',port:0},plugins:[{
      name:'fixtures',configureServer(server){server.middlewares.use((req,res,next)=>{
        if(basePath && req.url.startsWith(basePath+'/')) req.url=req.url.slice(basePath.length);
        if(req.url==='/index.svg'){res.writeHead(200,{'content-type':'image/svg+xml'});res.end(svg);}
        else if(req.url==='/test-setup'){res.writeHead(200,{'content-type':'text/html'});res.end('<!doctype html>');}
        else if(failUv && req.url==='/q/d.js'){res.writeHead(200,{'content-type':'text/javascript'});res.end(`self.UVServiceWorker=class{route(){return true}async fetch(){return new Response('<!doctype html><h1 id="errorTitle">transport error</h1><span id="uvHostname"></span><textarea id="errorTrace"></textarea>',{headers:{'Content-Type':'text/html'}})}}`);}
        else next();
      });}
    }]});
    await vite.listen(); const base=`http://127.0.0.1:${vite.httpServer.address().port}${basePath}`;
    const context=await browser.newContext();
    let versionedLauncher=false;const observedModules=[];
    await context.route('**/*',route=>{
      const u=new URL(route.request().url());
      if(u.pathname.endsWith('/chunks/DBPK3IxI.js')) {
        observedModules.push(u.pathname+u.search);
        if(u.searchParams.has('cosmic_asset')) versionedLauncher=true;
        else if(stale) return route.fulfill({status:200,contentType:'text/javascript',body:stale});
      }
      if(stallScr && u.pathname.endsWith('/sj2/scramjet.js')) return new Promise(resolve=>setTimeout(resolve,35000)).then(()=>route.abort()).catch(()=>{});
      if(failScr && u.pathname.endsWith('/sj2/scramjet.js'))return route.abort();
      if(u.hostname==='127.0.0.1')return route.continue();
      if(u.hostname==='fonts.googleapis.com')return route.fulfill({contentType:'text/css',body:''});
      return route.abort();
    });
    const page=await context.newPage();await page.goto(base+'/test-setup');
    await page.evaluate(async ({url,mode})=>{
      const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('dub-opt',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
      await new Promise((resolve,reject)=>{const tx=db.transaction('kv','readwrite');tx.objectStore('kv').put({version:'5.0.42',wServer:url,quickLinks:[],prType:mode},'options');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});db.close();
    },{url:`ws://127.0.0.1:${relayPort}/`,mode});
    await page.goto(base+'/index.svg');
    const input=page.getByPlaceholder('Search Google or type URL',{exact:true});
    await input.waitFor({state:'visible',timeout:30000});
    await input.fill(`http://127.0.0.1:${originPort}${path}`);await input.press('Enter');
    return {context,page,hasVersionedLauncher:()=>versionedLauncher,observedModules};
  }
  {
    const {context,page,hasVersionedLauncher,observedModules}=await scenario({});
    // Vite rewrites imports to root-absolute URLs in the nested fixture; the
    // production CDN serves the checked-in files without this transformation.
    if(!basePath) assert.ok(hasVersionedLauncher(),'launcher must request a content-keyed module; observed: '+JSON.stringify(observedModules));
    await page.waitForFunction(()=>Array.from(document.querySelectorAll('iframe')).some(f=>f.src.includes('/sj2-route/')),{timeout:30000});
    let f;for(let i=0;i<150&&!f;i++){f=page.frames().find(f=>f.url().includes('/sj2-route/'));if(!f)await page.waitForTimeout(100);}
    assert.ok(f,'automatic mode must use scram-jet first');
    await f.getByText('AUTO_TARGET_OK').waitFor({timeout:30000});
    assert.equal(page.frames().some(f=>f.url().includes('/q/r/')),false,'do not fall back on success');
    await context.close();await vite.close();vite=null;
    console.log('PASS: automatic mode starts with scram-jet');
  }
  if(process.env.TEST_UV_STABILITY) {
    const {context,page}=await scenario({mode:'uv',path:'/legit-uv-id'});
    let f;for(let i=0;i<300&&!f;i++){const candidate=page.frames().find(x=>x.url().includes('/q/r/'));if(candidate&&await candidate.getByText('Legitimate site content').isVisible().catch(()=>false))f=candidate;else await page.waitForTimeout(100)}
    assert.ok(f,'explicit ultra-violet fixture did not render');
    const count=requests;let repeated=0;page.on('framenavigated',frame=>{if(frame===f)repeated++});
    await page.waitForTimeout(3000);
    assert.equal(requests,count,'legitimate page must not be requested again because of its element IDs');
    assert.equal(repeated,0,'legitimate page must not reload automatically');
    await context.close();await vite.close();vite=null;
    console.log('PASS: explicit ultra-violet preserves a legitimate page with a common element ID');
    const failure=await scenario({mode:'uv',failUv:true});
    let errorFrame;for(let i=0;i<300&&!errorFrame;i++){const candidate=failure.page.frames().find(x=>x.url().includes('/q/r/'));if(candidate&&await candidate.getByText('transport error').isVisible().catch(()=>false))errorFrame=candidate;else await failure.page.waitForTimeout(100)}
    assert.ok(errorFrame,'explicit ultra-violet failure must remain visible');
    let repeatedFailure=0;failure.page.on('framenavigated',frame=>{if(frame===errorFrame)repeatedFailure++});
    await failure.page.waitForTimeout(3000);
    assert.equal(repeatedFailure,0,'explicit ultra-violet failure must not retry in a loop');
    await errorFrame.getByText('transport error').waitFor({timeout:5000});
    await failure.context.close();await vite.close();vite=null;
    console.log('PASS: explicit ultra-violet failure remains visible without repeated navigation');
  }
  if(process.env.TEST_REDIRECT_STABILITY) {
    for(const targetPath of ['/redirect','/slow-page']) {
      const {context,page}=await scenario({path:targetPath});
      let f;for(let i=0;i<300&&!f;i++){const candidate=page.frames().find(x=>x.url().includes('/sj2-route/'));if(candidate&&await candidate.getByText('AUTO_TARGET_OK').isVisible().catch(()=>false))f=candidate;else await page.waitForTimeout(100)}
      assert.ok(f,'scram-jet fixture did not show initial content for '+targetPath);
      if(targetPath==='/redirect'){
        await f.getByText('Next fixture page').click();
        await f.getByText('AUTO_TARGET_OK').waitFor({timeout:15000});
      }
      const field=f.getByLabel('Unsent fixture text');await field.fill('preserve unsent text');
      const initialUrl=f.url();let reloaded=0;
      page.on('framenavigated',frame=>{if(frame===f)reloaded++});
      await page.waitForTimeout(32000);
      assert.ok(page.frames().includes(f),'active scram-jet frame was replaced after '+targetPath);
      assert.equal(f.url(),initialUrl,'active document navigated unexpectedly after '+targetPath);
      assert.equal(await field.inputValue(),'preserve unsent text','active document reloaded or lost its state after '+targetPath);
      assert.equal(reloaded,0,'active document navigated again after '+targetPath);
      assert.equal(page.frames().some(frame=>frame.url().includes('/q/r/')),false,'active document was switched to ultra-violet after '+targetPath);
      await context.close();await vite.close();vite=null;
      console.log('PASS: active page state and engine remain stable beyond fallback timeout for '+targetPath);
    }
  }
  if(process.env.TEST_SLOW_TIMEOUT) {
    const {context,page}=await scenario({stallScr:true});
    let f;for(let i=0;i<360&&!f;i++){f=page.frames().find(f=>f.url().includes('/q/r/'));if(!f)await page.waitForTimeout(100);}
    assert.ok(f,'a stalled scram-jet startup must fall back after the timeout');
    await f.getByText('AUTO_TARGET_OK').waitFor({timeout:30000});
    await page.waitForTimeout(6000);
    assert.ok(page.frames().some(frame=>frame.url().includes('/q/r/')),'late scram-jet failure must not replace the fallback');
    assert.equal(await page.locator('[data-engine-fallback-error]').count(),0);
    await context.close();await vite.close();vite=null;
    console.log('PASS: stalled startup times out and its late failure does not replace ultra-violet');
  }
  {
    const {context,page}=await scenario({path:'/notfound'});
    let f;for(let i=0;i<150&&!f;i++){f=page.frames().find(f=>f.url().includes('/sj2-route/'));if(!f)await page.waitForTimeout(100);}
    assert.ok(f,'scram-jet frame must exist');await f.getByText('REAL_404').waitFor({timeout:30000});
    assert.equal(page.frames().some(f=>f.url().includes('/q/r/')),false,'a site HTTP 404 must not trigger fallback');
    await context.close();await vite.close();vite=null;
    console.log('PASS: a real HTTP 404 is not treated as an engine failure');
  }
  {
    const {context,page}=await scenario({rejectScrTransport:true});
    let f;for(let i=0;i<300&&!f;i++){f=page.frames().find(f=>f.url().includes('/q/r/'));if(!f)await page.waitForTimeout(100);}
    assert.ok(f,'transport failure must trigger ultra-violet');
    await f.getByText('AUTO_TARGET_OK').waitFor({timeout:30000});
    await context.close();await vite.close();vite=null;
    console.log('PASS: rejected scram-jet transport falls back to ultra-violet');
  }
  {
    const {context,page}=await scenario({failScr:true,path:'/redirect'});
    let f;for(let i=0;i<150&&!f;i++){f=page.frames().find(f=>f.url().includes('/q/r/'));if(!f)await page.waitForTimeout(100);}
    assert.ok(f,'redirect test must enter ultra-violet');await f.getByText('AUTO_TARGET_OK').waitFor({timeout:30000});
    await page.waitForTimeout(process.env.TEST_LONG_TIMEOUT ? 31000 : 1000);
    assert.equal(await page.locator('[data-engine-fallback-error]').count(),0,'a successfully redirected page must not show an error');
    await context.close();await vite.close();vite=null;
    console.log('PASS: ultra-violet fallback follows a redirect');
  }
  {
    const {context,page}=await scenario({failScr:true});
    let f;for(let i=0;i<150&&!f;i++){f=page.frames().find(f=>f.url().includes('/q/r/'));if(!f)await page.waitForTimeout(100);}
    assert.ok(f,'automatic mode must fall back after scram-jet fails');
    await f.getByText('AUTO_TARGET_OK').waitFor({timeout:30000});
    assert.equal(await page.locator('[data-engine-fallback-error]').count(),0);
    await context.close();await vite.close();vite=null;
    console.log('PASS: failed scram-jet startup falls back to ultra-violet');
  }
  {
    const {context,page}=await scenario({failScr:true,mode:'scr'});
    await page.waitForTimeout(3000);
    assert.equal(page.frames().some(f=>f.url().includes('/q/r/')),false,'scram-jet only must not switch engines');
    assert.equal(await page.locator('[data-engine-fallback-error]').count(),0,'automatic error UI must not appear in explicit mode');
    await context.close();await vite.close();vite=null;
    console.log('PASS: scram-jet only mode does not fall back');
  }
  {
    const {context,page}=await scenario({rejectBoth:true});
    await page.getByRole('alert').filter({hasText:'Unable to open this page with either'}).waitFor({timeout:50000});
    const retry=page.getByPlaceholder('Search with Google or enter address',{exact:true});
    await retry.fill(`http://127.0.0.1:${originPort}/retry`);await retry.press('Enter');
    await page.waitForFunction(()=>Array.from(document.querySelectorAll('iframe')).some(f=>f.src.includes('/sj2-route/')),{timeout:30000});
    let f;for(let i=0;i<150&&!f;i++){f=page.frames().find(f=>f.url().includes('/sj2-route/'));if(!f)await page.waitForTimeout(100);}
    assert.ok(f,'retry should create a new scram-jet navigation');
    await f.getByText('AUTO_TARGET_OK').waitFor({timeout:30000});
    assert.equal(await page.locator('[data-engine-fallback-error]').count(),0,'a new navigation must clear the prior error');
    await context.close();await vite.close();vite=null;
    console.log('PASS: both transports failing produce an error, and a later navigation recovers');
  }
  {
    const {context,page}=await scenario({failScr:true,failUv:true});
    let fallbackNavigations=0;page.on('framenavigated',f=>{if(f.url().includes('/q/r/'))fallbackNavigations++;});
    await page.getByRole('alert').filter({hasText:'Unable to open this page with either'}).waitFor({timeout:30000});
    const before=requests;await page.waitForTimeout(2000);assert.equal(requests,before,'failed fallback must not loop or keep re-requesting');assert.ok(fallbackNavigations<=1,'failed fallback must not repeatedly navigate');
    await context.close();await vite.close();vite=null;
    console.log('PASS: both failed engines produce an error without a retry loop');
  }
} finally {
  await browser?.close();await vite?.close();if(relay?.listening)await close(relay);if(origin?.listening)await close(origin);
}
