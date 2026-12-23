// Real HTTP-cache regression: warm the old unversioned launcher and options,
// then reopen the new SVG in the same browser context. No storage is cleared.
// Only fixture sign-in and loopback relay/destination are used.
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {resolve, extname} from 'node:path';
import {chromium} from 'playwright-core';
import {server as wisp} from '@mercuryworkshop/wisp-js/server';
const repo=resolve(new URL('../../../',import.meta.url).pathname);
const old='4072b6b602e2c7b9569862219080f92d26bb417c';
const oldFiles=new Map(['UqXob4bh.js','chunks/DBPK3IxI.js','chunks/fcuaFGHF.js','sj2/adapter.js'].map(p=>[p,execFileSync('git',['show',`${old}:${p}`],{cwd:repo,maxBuffer:16*1024*1024})]));
const current=await readFile(resolve(repo,'index.svg'),'utf8');
const gate='  const checkUrl = checkPageUrl();';
assert.equal(current.split(gate).length,2);
const svg=current.replace(gate,'  finish(true,true); return;\n'+gate);
const listen=s=>new Promise((ok,no)=>{s.once('error',no);s.listen(0,'127.0.0.1',()=>ok(s.address().port))});
const close=s=>new Promise(ok=>s.close(ok));
let relay,app,origin,browser;
try {
  origin=http.createServer((req,res)=>{res.writeHead(200,{'content-type':'text/html'});res.end('<!doctype html><h1>STALE_PROFILE_CURRENT_ENGINE</h1>')});
  const targetPort=await listen(origin);
  wisp.options.allow_loopback_ips=true;wisp.options.hostname_whitelist=[/^127\.0\.0\.1$/];wisp.options.port_whitelist=[targetPort];wisp.options.allow_udp_streams=false;
  relay=http.createServer((req,res)=>res.writeHead(404).end());relay.on('upgrade',(req,socket,head)=>wisp.routeRequest(req,socket,head));
  const relayPort=await listen(relay);let oldPhase=true;const received=[];
  app=http.createServer(async(req,res)=>{
    try {
      const url=new URL(req.url,'http://127.0.0.1');const path=decodeURIComponent(url.pathname).replace(/^\/+/, '');
      if(path==='setup'){res.writeHead(200,{'content-type':'text/html','cache-control':'no-store'});return res.end('<!doctype html><title>Fixture setup</title>')}
      if(path==='index.svg'){res.writeHead(200,{'content-type':'image/svg+xml','cache-control':'no-store'});return res.end(svg)}
      const file=resolve(repo,path);if(!file.startsWith(repo+'/')){res.writeHead(403);return res.end()}
      received.push({path,query:url.search});
      const data=oldPhase&&oldFiles.has(path)?oldFiles.get(path):await readFile(file);
      const types={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.wasm':'application/wasm','.svg':'image/svg+xml'};
      res.writeHead(200,{'content-type':types[extname(path)]||'application/octet-stream','cache-control':'public, max-age=31536000'});res.end(data);
    }catch {res.writeHead(404);res.end()}
  });
  const port=await listen(app),base=`http://127.0.0.1:${port}/`;
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox']});
  const context=await browser.newContext();const page=await context.newPage();
  await page.goto(base+'setup');
  const setup=await page.evaluate(async ({paths,relay})=>{
    for(const path of paths){const r=await fetch(path);if(!r.ok)throw new Error('failed to warm '+path);await r.arrayBuffer()}
    const db=await new Promise((ok,no)=>{const r=indexedDB.open('dub-opt',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
    await new Promise((ok,no)=>{const tx=db.transaction('kv','readwrite');tx.objectStore('kv').put({version:'5.0.42',prType:'auto',wServer:relay,quickLinks:[],marker:'preserve-me'},'options');tx.oncomplete=ok;tx.onerror=()=>no(tx.error)});db.close();return true;
  },{paths:[...oldFiles.keys()],relay:`ws://127.0.0.1:${relayPort}/`});
  assert.ok(setup);oldPhase=false;received.length=0;
  await page.goto(base+'index.svg?cosmic_release=fixture-new');
  const input=page.getByPlaceholder('Search Google or type URL',{exact:true});await input.waitFor({timeout:30000});
  await input.fill(`http://127.0.0.1:${targetPort}/`);await input.press('Enter');
  let target;const deadline=Date.now()+30000;
  while(Date.now()<deadline&&!target){target=page.frames().find(f=>f.url().includes('/sj2-route/'));if(!target)await page.waitForTimeout(100)}
  assert.ok(target,'reopened profile should try scram-jet, not an old Automatic implementation');
  await target.getByText('STALE_PROFILE_CURRENT_ENGINE').waitFor({timeout:30000});
  assert.equal(page.frames().some(f=>f.url().includes('/q/r/')),false);
  assert.ok(received.some(r=>r.path==='chunks/DBPK3IxI.js'&&/cosmic_asset=[a-f0-9]{64}/.test(r.query)),'fresh content-keyed launcher must be requested');
  const options=await page.evaluate(async()=>{const db=await new Promise((ok,no)=>{const r=indexedDB.open('dub-opt');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});const v=await new Promise((ok,no)=>{const r=db.transaction('kv').objectStore('kv').get('options');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});db.close();return v});
  assert.equal(options.marker,'preserve-me');assert.equal(options.prType,'auto');assert.equal(options.wServer,`ws://127.0.0.1:${relayPort}/`);
  console.log('PASS: old unversioned launcher cached, same profile reopened without clearing, new module requested, Automatic used scram-jet, and settings preserved. Fixture sign-in and loopback relay.');
  await context.close();
} finally {await browser?.close();if(app?.listening)await close(app);if(relay?.listening)await close(relay);if(origin?.listening)await close(origin)}
