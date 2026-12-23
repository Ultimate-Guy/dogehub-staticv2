// Diagnostic only: live Worker and real Rook; Cosmic status is a fixture.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from '../experiments/scramjet-2/node_modules/playwright-core/index.mjs';
const wrapper='https://cosmicpr-xy.v75.workers.dev/';
const cdn='https://cdn.jsdelivr.net/gh/Ultimate-Guy/dogehub-staticv2@main/';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox']});
try {
  const context=await browser.newContext();
  // Simulate a previously cached launcher without touching any real user data.
  if(process.env.STALE_LAUNCHER_FILE) {
    const old=await readFile(process.env.STALE_LAUNCHER_FILE);
    await context.route(cdn+'chunks/DBPK3IxI.js',r=>r.fulfill({status:200,contentType:'text/javascript',body:old}));
  }
  await context.route('https://ultimate-guy.github.io/dogehub-staticv2/',r=>r.fulfill({contentType:'text/html',body:`<script>addEventListener('message',e=>{if(e.data?.type==='dogehub-cosmic-check-request')e.source.postMessage({type:'dogehub-cosmic-check',signedIn:true,entry:true},e.origin)})</script>`}));
  const page=await context.newPage();
  const events=[];
  page.on('framenavigated',f=>{let u=f.url(); if(u.startsWith(cdn+'sj2-route/')) events.push('scram-jet frame'); else if(u.startsWith(cdn+'q/r/')) events.push('ultra-violet frame');});
  page.on('response',r=>{const u=r.url();if(r.request().isNavigationRequest() && (u.startsWith(cdn+'sj2-route/')||u.startsWith(cdn+'q/r/'))) events.push(`${u.includes('/sj2-route/')?'scram-jet':'ultra-violet'} HTTP ${r.status()}`);});
  page.on('console',m=>{if(m.type()==='error' && /scram-jet 2 initialization failed/i.test(m.text())) events.push('scram-jet initialization error: '+m.text().slice(0,200));});
  async function open(){
    await page.goto(wrapper,{waitUntil:'domcontentloaded',timeout:30000});
    const end=Date.now()+30000;let f;
    while(Date.now()<end&&!f){f=page.frames().find(f=>f.url().startsWith(cdn+'index.svg'));if(!f)await page.waitForTimeout(100);}
    assert.ok(f,'launcher frame not found');
    await f.getByPlaceholder('Search Google or type URL',{exact:true}).waitFor({timeout:45000});return f;
  }
  let frame=await open();
  await frame.evaluate(async()=>{
    const db=await new Promise((ok,no)=>{const r=indexedDB.open('dub-opt');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
    await new Promise((ok,no)=>{const t=db.transaction('kv','readwrite'),s=t.objectStore('kv'),r=s.get('options');r.onsuccess=()=>s.put({...r.result,prType:'auto',wServer:'wss://rook.hciledcloud.com/sync/'},'options');t.oncomplete=ok;t.onerror=()=>no(t.error)});db.close();
  });
  frame=await open();
  const input=frame.getByPlaceholder('Search Google or type URL',{exact:true});await input.fill('https://poki.com/');await input.press('Enter');
  await page.waitForTimeout(45000);
  const paths=page.frames().map(f=>f.url()).filter(u=>u.startsWith(cdn+'sj2-route/')||u.startsWith(cdn+'q/r/')).map(u=>u.startsWith(cdn+'sj2-route/')?'scram-jet':'ultra-violet');
  const inspected=[];
  for(const child of page.frames().filter(f=>f.url().startsWith(cdn+'sj2-route/')||f.url().startsWith(cdn+'q/r/'))) {
    try { inspected.push(await child.evaluate(()=>({title:document.title,textLength:document.body?.innerText?.length||0,links:[...document.querySelectorAll('a[href]')].slice(0,30).map(a=>{try{let p=new URL(a.href).pathname;return p.includes('/q/r/')?'uv':p.includes('/sj2-route/')?'scr':'other'}catch{return 'invalid'}})}))); } catch {inspected.push({unavailable:true});}
  }
  const evidence={staleLauncher:!!process.env.STALE_LAUNCHER_FILE,events,activeRoutes:paths,inspected,initializedVersion:await frame.evaluate(()=>globalThis.$scramjet?.versionInfo?.version || null),mode:'auto'};
  console.log('::notice title=Automatic Poki probe::'+JSON.stringify(evidence));
  if(process.env.STALE_LAUNCHER_FILE) {
    assert.ok(paths.includes('ultra-violet'),'Expected old launcher to select ultra-violet');
    assert.ok(!events.some(e=>e.startsWith('scram-jet')),'Old launcher unexpectedly tried scram-jet');
  } else {
    assert.ok(events.some(e=>e.startsWith('scram-jet')), 'No observable scram-jet navigation');
  }
  console.log('Diagnostic used real Rook, live CDN and Worker; Cosmic sign-in was a fixture.');
} finally {await browser.close();}
