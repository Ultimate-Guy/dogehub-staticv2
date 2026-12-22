// Test the actual production ultra-violet route through two loopback-only W-sp
// relays. The local launcher uses a fixture-only Cosmic status response.
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {server as wisp} from '@mercuryworkshop/wisp-js/server';
import {createServer} from 'vite';
const repo=new URL('../../../',import.meta.url).pathname;
const original=await readFile(new URL('../../../index.svg',import.meta.url),'utf8');
const needle='  const checkUrl = checkPageUrl();';
assert.equal(original.split(needle).length,2);
const svg=original.replace(needle,'  finish(true,true); return;\n'+needle);
const listen=server=>new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>resolve(server.address().port));});
const close=server=>new Promise(resolve=>server.close(resolve));
let requests=0;
const origin=http.createServer((request,response)=>{
  requests++;
  if(request.url==='/script.js') {response.writeHead(200,{'content-type':'text/javascript'});response.end("document.querySelector('#result').textContent='UV_SCRIPT_OK';");}
  else {response.writeHead(200,{'content-type':'text/html'});response.end('<!doctype html><h1>UV_PAGE_OK</h1><p id="result">waiting</p><script src="/script.js"></script>');}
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
  vite=await createServer({root:repo,cacheDir:new URL('../node_modules/.vite-uv-custom-test',import.meta.url).pathname,logLevel:'error',server:{host:'127.0.0.1',port:0},plugins:[{
    name:'uv-fixtures',configureServer(server){server.middlewares.use((req,res,next)=>{
      if(req.url==='/index.svg'){res.writeHead(200,{'content-type':'image/svg+xml'});res.end(svg);}
      else if(req.url==='/test-setup'){res.writeHead(200,{'content-type':'text/html'});res.end('<!doctype html><title>setup</title>');}
      else next();
    });}
  }]});
  await vite.listen();
  const base=`http://127.0.0.1:${vite.httpServer.address().port}`;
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
    await page.goto(base+'/test-setup');
    await page.evaluate(async url=>{
      const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('dub-opt',1);req.onupgradeneeded=()=>req.result.createObjectStore('kv');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
      await new Promise((resolve,reject)=>{const tx=db.transaction('kv','readwrite');tx.objectStore('kv').put({version:'5.0.42',wServer:url,quickLinks:[],prType:'uv'},'options');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});db.close();
    },`ws://127.0.0.1:${relayPort}/`);
    await page.goto(base+'/index.svg');
    const address=page.getByPlaceholder('Search Google or type URL',{exact:true});
    await address.waitFor({state:'visible',timeout:30000});
    await address.fill(`http://127.0.0.1:${originPort}/`);await address.press('Enter');
    const deadline=Date.now()+30000;let frame;
    while(Date.now()<deadline&&!frame){frame=page.frames().find(f=>{try{return new URL(f.url()).pathname.startsWith('/q/r/');}catch{return false;}});if(!frame)await page.waitForTimeout(100);}
    assert.ok(frame,'ultra-violet search frame was not created');
    return {context,page,frame};
  }
  for(const port of [portA,portB]) {
    const test=await openAndNavigate(port);
    await test.frame.getByText('UV_PAGE_OK').waitFor({timeout:30000});
    await test.frame.getByText('UV_SCRIPT_OK').waitFor({timeout:15000});
    assert.equal(await test.page.locator('#scramjet-runtime-version').count(),0,'ultra-violet must not claim scram-jet initialized');
    await test.context.close();
  }
  assert.ok(a>0&&b>0,'both explicitly configured local relays must receive traffic');
  assert.ok(requests>=4,'both rendered pages and their scripts must reach the test origin');
  console.log('PASS: production ultra-violet route rendered through two separately configured local W-sp relays.');
} finally {
  await browser?.close();await vite?.close();
  if(serverA?.listening)await close(serverA);
  if(serverB?.listening)await close(serverB);
  if(origin.listening)await close(origin);
}
