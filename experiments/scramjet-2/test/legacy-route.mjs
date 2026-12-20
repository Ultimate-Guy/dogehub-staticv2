// Local-only test of the existing launcher scram--jet route. The sign-in gate
// is bypassed in an in-memory fixture; no production file or credentials change.
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { server as wisp } from '@mercuryworkshop/wisp-js/server';
import { createServer } from 'vite';

const repo = new URL('../../../', import.meta.url).pathname;
const originalSvg = await readFile(new URL('../../../index.svg', import.meta.url), 'utf8');
const needle = '  const checkUrl = checkPageUrl();';
assert.equal(originalSvg.split(needle).length, 2, 'test-only gate bypass must match once');
const svg = originalSvg.replace(needle, '  finish(true,true); return;\n' + needle);
const listen = server => new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => resolve(server.address().port));
});
const close = server => new Promise(resolve => server.close(resolve));
let originRequests = 0, relayConnections = 0;
const origin = http.createServer((req, res) => {
  originRequests++;
  if (req.url === '/test.js') {
    res.writeHead(200, {'content-type':'text/javascript'});
    res.end("document.querySelector('#result').textContent='LEGACY_SCRIPT_OK';");
  } else {
    res.writeHead(200, {'content-type':'text/html'});
    res.end('<!doctype html><h1>LEGACY_PAGE_OK</h1><p id="result">waiting</p><script src="/test.js"></script>');
  }
});
let relay, vite, browser;
try {
  const originPort = await listen(origin);
  wisp.options.allow_loopback_ips = true;
  wisp.options.hostname_whitelist = [/^127\.0\.0\.1$/];
  wisp.options.port_whitelist = [originPort];
  wisp.options.allow_udp_streams = false;
  relay = http.createServer((req, res) => res.writeHead(404).end());
  relay.on('upgrade', (req, socket, head) => { relayConnections++; wisp.routeRequest(req, socket, head); });
  const relayPort = await listen(relay);
  vite = await createServer({root:repo, cacheDir:new URL('../node_modules/.vite-legacy-test',import.meta.url).pathname, logLevel:'error', server:{host:'127.0.0.1',port:0}, plugins:[{
    name:'local-launcher-test-fixtures', configureServer(server) {
      server.middlewares.use((req,res,next) => {
        if (req.url === '/index.svg') {res.writeHead(200,{'content-type':'image/svg+xml'});res.end(svg);}
        else if (req.url === '/test-setup') {res.writeHead(200,{'content-type':'text/html'});res.end('<!doctype html><title>setup</title>');}
        else next();
      });
    }
  }]});
  await vite.listen();
  const base=`http://127.0.0.1:${vite.httpServer.address().port}`;
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH || undefined,headless:true,args:['--no-sandbox']});

  async function launch(wispUrl) {
    const context=await browser.newContext();
    await context.route('**/*', route => {
      const host=new URL(route.request().url()).hostname;
      if (host === '127.0.0.1') return route.continue();
      if (host === 'fonts.googleapis.com') return route.fulfill({contentType:'text/css',body:''});
      return route.abort();
    });
    const page=await context.newPage();
    await page.goto(base+'/test-setup');
    await page.evaluate(async server => {
      const db=await new Promise((resolve,reject) => {
        const req=indexedDB.open('dub-opt',1);
        req.onupgradeneeded=()=>req.result.createObjectStore('kv');
        req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
      });
      await new Promise((resolve,reject)=>{
        const tx=db.transaction('kv','readwrite');
        tx.objectStore('kv').put({version:'5.0.42',wServer:server,quickLinks:[]},'options');
        tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
      });
      db.close();
    },wispUrl);
    await page.goto(base+'/index.svg');
    await page.waitForFunction(()=>!!window.scr?.db,null,{timeout:30000});
    await page.evaluate(async () => {
      const deadline=Date.now()+30000;
      while(Date.now()<deadline) {
        const registrations=await navigator.serviceWorker.getRegistrations();
        if(registrations.some(reg=>reg.active?.scriptURL.endsWith('/s_sw.js'))) return;
        await new Promise(resolve=>setTimeout(resolve,100));
      }
      throw new Error('Existing scram--jet service worker did not activate');
    });
    const nextFrame=page.waitForEvent('frameattached').catch(()=>null);
    await page.evaluate(target=>{
      const frame=window.scr.createFrame();
      frame.frame.id='legacy-route-test';
      document.body.append(frame.frame);
      frame.go(target);
    },`http://127.0.0.1:${originPort}/`);
    return {context,page,frame:await nextFrame};
  }

  const good=await launch(`ws://127.0.0.1:${relayPort}/`);
  try { await good.frame.getByText('LEGACY_PAGE_OK').waitFor({timeout:30000}); } catch (error) {
    for (const frame of good.page.frames()) console.log('DEBUG', frame.url(), (await frame.locator('body').innerText().catch(()=>'' )).slice(0,300));
    throw error;
  }
  await good.frame.getByText('LEGACY_SCRIPT_OK').waitFor({timeout:15000});
  assert.ok(new URL(good.frame.url()).pathname.startsWith('/k/'), 'expected the existing scram--jet route');
  assert.ok(relayConnections > 0 && originRequests >= 2, 'relay and local origin must be used');
  console.log('PASS: existing scram--jet route rendered local page and JavaScript through local Wisp.');
  await good.context.close();

  const unused=http.createServer();const closedPort=await listen(unused);await close(unused);
  const before=originRequests;
  const bad=await launch(`ws://127.0.0.1:${closedPort}/`);
  await bad.page.waitForTimeout(6000);
  assert.equal(await bad.frame.getByText('LEGACY_PAGE_OK').count(),0,'closed relay must not render sentinel');
  assert.equal(originRequests,before,'closed relay must not reach local origin');
  console.log('PASS: existing scram--jet route negative control did not render or reach origin.');
  await bad.context.close();
} finally {
  await browser?.close();await vite?.close();
  if (relay?.listening) await close(relay);
  if (origin.listening) await close(origin);
}
