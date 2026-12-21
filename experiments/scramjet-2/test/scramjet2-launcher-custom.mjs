// Test the actual production scram-jet 2.1.0 route through two loopback-only W-sp
// relays. The local launcher uses a fixture-only Cosmic status response.
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {server as wisp} from '@mercuryworkshop/wisp-js/server';
import {createServer} from 'vite';
const repo=new URL('../../../',import.meta.url).pathname;
const basePath=process.env.TEST_NESTED_PATH ? '/nested/repo@main' : '';
const original=await readFile(new URL('../../../index.svg',import.meta.url),'utf8');
const needle='  const checkUrl = checkPageUrl();';
assert.equal(original.split(needle).length,2);
const svg=original.replace(needle,'  finish(true,true); return;\n'+needle);
const listen=server=>new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>resolve(server.address().port));});
const close=server=>new Promise(resolve=>server.close(resolve));
let requests=0;
const origin=http.createServer((request,response)=>{
  requests++;
  if(request.url==='/script.js') {response.writeHead(200,{'content-type':'text/javascript'});response.end("document.querySelector('#result').textContent='SCR2_SCRIPT_OK';");}
  else {response.writeHead(200,{'content-type':'text/html'});response.end(`<!doctype html><h1>${request.url.startsWith('/next')?'NEXT_PAGE_OK':'SCR2_PAGE_OK'}</h1><a href="/next?x=1">Go next</a><p id="result">waiting</p><script src="/script.js"></script>`);}
});
let serverA,serverB,vite,browser;
try {
  const originPort=await listen(origin);
  wisp.options.allow_loopback_ips=true;
  wisp.options.hostname_whitelist=[/^127\.0\.0\.1$/];
  wisp.options.port_whitelist=[originPort];
  wisp.options.allow_udp_streams=false;
  let a=0,b=0;
  serverA=http.createServer((req,res)=>res.writeHead(404).end());
  serverA.on('upgrade',(req,socket,head)=>{a++;wisp.routeRequest(req,socket,head);});
  const portA=await listen(serverA);
  serverB=http.createServer((req,res)=>res.writeHead(404).end());
  serverB.on('upgrade',(req,socket,head)=>{b++;wisp.routeRequest(req,socket,head);});
  const portB=await listen(serverB);
  vite=await createServer({root:repo,cacheDir:new URL('../node_modules/.vite-scr-launcher-test',import.meta.url).pathname,logLevel:'error',server:{host:'127.0.0.1',port:0},plugins:[{
    name:'scr-fixtures',configureServer(server){server.middlewares.use((req,res,next)=>{
      if (basePath && req.url.startsWith(basePath+'/')) req.url=req.url.slice(basePath.length);
      if(req.url==='/index.svg'){res.writeHead(200,{'content-type':'image/svg+xml'});res.end(svg);}
      else if(req.url==='/test-setup'){res.writeHead(200,{'content-type':'text/html'});res.end('<!doctype html><title>setup</title>');}
      else next();
    });}
  }]});
  await vite.listen();
  const base=`http://127.0.0.1:${vite.httpServer.address().port}${basePath}`;
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox']});
  async function openAndNavigate(relayPort){
    const context=await browser.newContext();
    await context.route('**/*',route=>{
      const host=new URL(route.request().url()).hostname;
      if(host==='127.0.0.1')return route.continue();
      if(host==='fonts.googleapis.com')return route.fulfill({contentType:'text/css',body:''});
      return route.abort();
    });
    const page=await context.newPage();
    const errors=[];
    await page.goto(base+'/test-setup');
    await page.evaluate(async url=>{
      const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('dub-opt',1);req.onupgradeneeded=()=>req.result.createObjectStore('kv');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
      await new Promise((resolve,reject)=>{const tx=db.transaction('kv','readwrite');tx.objectStore('kv').put({version:'5.0.42',wServer:url,quickLinks:[],prType:'scr'},'options');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});db.close();
    },`ws://127.0.0.1:${relayPort}/`);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base+'/index.svg');
    const address=page.getByPlaceholder('Search Google or type URL',{exact:true});
    await address.waitFor({state:'visible',timeout:30000});
    assert.equal(await page.locator('#scramjet-runtime-version').count(),0,'badge must not appear before scram-jet initializes');
    await address.fill(`http://127.0.0.1:${originPort}/`);await address.press('Enter');
    const deadline=Date.now()+30000;let frame;
    while(Date.now()<deadline&&!frame){frame=page.frames().find(f=>{try{return new URL(f.url()).pathname.startsWith(basePath+'/sj2-route/');}catch{return false;}});if(!frame)await page.waitForTimeout(100);}
    assert.ok(frame,'scram-jet search frame was not created');
    return {context,page,frame,errors};
  }
  const test=await openAndNavigate(portA);
  await test.frame.getByText('SCR2_PAGE_OK').waitFor({timeout:30000});
  await test.frame.getByText('SCR2_SCRIPT_OK').waitFor({timeout:15000});
  const badge=test.page.locator('#scramjet-runtime-version');
  await badge.waitFor({state:'visible',timeout:10000});
  assert.equal(await badge.textContent(),'scram-jet 2.1.0 initialized');
  assert.equal(await test.page.evaluate(()=>globalThis.$scramjet.versionInfo.version),'2.1.0');
  await test.frame.getByText('Go next').click();
  await test.frame.getByText('NEXT_PAGE_OK').waitFor({timeout:30000});
  await test.frame.evaluate(()=>history.back());
  await test.frame.getByText('SCR2_PAGE_OK').waitFor({timeout:30000});
  await test.frame.evaluate(()=>history.forward());
  await test.frame.getByText('NEXT_PAGE_OK').waitFor({timeout:30000});
  const address=test.page.getByPlaceholder('Search with Google or enter address',{exact:true});
  await test.page.waitForFunction((target)=>Array.from(document.querySelectorAll('input')).some(x=>x.value.includes(target)), `/next?x=1`, {timeout:10000});
  // Reopen the first target after an in-frame link; this catches stale marker state.
  await address.fill(`http://127.0.0.1:${originPort}/`);await address.press('Enter');
  await test.frame.getByText('SCR2_PAGE_OK').waitFor({timeout:30000});
  await test.frame.getByText('Go next').click();
  await test.frame.getByText('NEXT_PAGE_OK').waitFor({timeout:30000});
  await test.page.evaluate(async url=>{
    const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('dub-opt');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
    await new Promise((resolve,reject)=>{const tx=db.transaction('kv','readwrite');const store=tx.objectStore('kv');const req=store.get('options');req.onsuccess=()=>store.put({...req.result,wServer:url},'options');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});db.close();
  },`ws://127.0.0.1:${portB}/`);
  await address.fill(`http://127.0.0.1:${originPort}/second`);await address.press('Enter');
  await test.frame.getByText('SCR2_PAGE_OK').waitFor({timeout:30000});
  await test.frame.getByText('SCR2_SCRIPT_OK').waitFor({timeout:15000});
  await test.page.keyboard.press('Alt+n');
  const newAddress=test.page.getByPlaceholder('Search Google or type URL',{exact:true});
  await newAddress.waitFor({state:'visible',timeout:10000});
  await newAddress.fill(`http://127.0.0.1:${originPort}/next?tab=2`);await newAddress.press('Enter');
  await test.page.waitForFunction((basePath)=>Array.from(document.querySelectorAll('iframe')).filter(f=>f.contentWindow?.location.href.includes(basePath+'/sj2-route/')).length >= 2,basePath,{timeout:30000});
  const routed=test.page.frames().filter(f=>{try{return new URL(f.url()).pathname.startsWith(basePath+'/sj2-route/');}catch{return false;}});
  assert.ok(routed.length>=2,'both launcher tabs must have independently registered frames');
  await Promise.all(routed.map(f=>f.getByText('SCR2_SCRIPT_OK').waitFor({timeout:30000})));
  assert.ok(a>0&&b>0,'both local relays must receive traffic in the same launcher session');
  assert.ok(requests>=6,'both navigations and their scripts must reach the test origin');
  assert.deepEqual(test.errors,[],'no uncaught launcher errors');
  await test.context.close();
  console.log('PASS: candidate 2.1.0 launcher followed a link and switched local relays in one session.');
} finally {
  await browser?.close();await vite?.close();
  if(serverA?.listening)await close(serverA);
  if(serverB?.listening)await close(serverB);
  if(origin.listening)await close(origin);
}
