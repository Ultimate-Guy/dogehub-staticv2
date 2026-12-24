// Full fixture-browser test. Sign-in is deliberately stubbed; no credentials.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from '../experiments/scramjet-2/node_modules/playwright-core/index.mjs';
import worker from '../workers/private-frame/release-worker.mjs';
const base='https://cdn.jsdelivr.net/gh/Ultimate-Guy/dogehub-staticv2@main/';
const wrapper='https://cosmicpr-xy.v75.workers.dev/';
const env={CDN_URL:base+'index.svg',ALLOWED_EMBED_ORIGIN:'https://parent.test'};
const oldFetch=globalThis.fetch;
globalThis.fetch=async u=>{if(String(u).includes('github.com')){if(process.env.TEST_REF_FAILURE==='1')throw new Error('GitHub unavailable');return new Response('0040'+'a'.repeat(40)+' refs/heads/main\n')}return new Response('same')};
const responses={};
for(const suffix of ['','?cosmic_cloak_shell=1']){
  const response=await worker.fetch(new Request(wrapper+suffix),env);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('x-dogehub-release-mode'),process.env.TEST_REF_FAILURE==='1'?'content-fallback':'verified');
  responses[suffix]={status:200,headers:Object.fromEntries(response.headers),body:await response.text()};
}
globalThis.fetch=oldFetch;
const candidate=await readFile(new URL('../index.svg',import.meta.url),'utf8');
const settings=await readFile(new URL('../chunks/fcuaFGHF.js',import.meta.url),'utf8');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox']});
async function launcher(page){for(let i=0;i<400;i++){const f=page.frames().find(x=>x.url().startsWith(base+'index.svg'));if(f&&await f.getByPlaceholder('Search Google or type URL',{exact:true}).isVisible().catch(()=>false))return f;await page.waitForTimeout(100)}throw new Error('launcher missing')}
try {
 for(const mode of ['privacy-ui','none','blank','blob','not-ready']){
  const context=await browser.newContext({viewport:{width:1366,height:768}});
  let page, popupSignedIn=true;
  await context.addInitScript(()=>{window.__stops=[];for(const name of ['stopPropagation','stopImmediatePropagation']){const old=Event.prototype[name];Event.prototype[name]=function(){if(this.type==='click')window.__stops.push({name,stack:new Error().stack});return old.call(this)}}});
  await context.route('https://parent.test/',r=>r.fulfill({contentType:'text/html',body:`<iframe src="${wrapper}" style="width:100vw;height:100vh;border:0"></iframe>`}));
  await context.route('https://www.google.com/**',r=>r.fulfill({contentType:'text/html',body:'<h1>GOOGLE_FIXTURE</h1>'}));
  await context.route(wrapper+'**',r=>{const u=new URL(r.request().url());return r.fulfill(responses[u.searchParams.get('cosmic_cloak_shell')==='1'?'?cosmic_cloak_shell=1':''])});
  await context.route(base+'index.svg*',r=>r.fulfill({contentType:'image/svg+xml',body:candidate}));
  await context.route(base+'chunks/fcuaFGHF.js*',r=>r.fulfill({contentType:'text/javascript',body:settings}));
  await context.route('https://ultimate-guy.github.io/dogehub-staticv2/',r=>r.fulfill({contentType:'text/html',body:`<script>addEventListener('message',e=>{if(e.data?.type==='dogehub-cosmic-check-request')e.source.postMessage({type:'dogehub-cosmic-check',signedIn:${r.request().frame().page()===page || popupSignedIn},entry:${r.request().frame().page()===page || popupSignedIn}},e.origin)})</script>`}));
  page=await context.newPage();await page.goto('https://parent.test/');let frame=await launcher(page);
  if(mode==='privacy-ui'){
    await frame.evaluate(()=>{window.__clickTrace=[];window.addEventListener('click',e=>window.__clickTrace.push({target:e.target?.outerHTML?.slice(0,500),path:e.composedPath().slice(0,6).map(x=>x.nodeName||'window')}),true)});
    await frame.getByText('Settings',{exact:true}).first().click();
    try {
      const privacy=frame.getByText('Privacy',{exact:true}).first();await privacy.waitFor({state:'visible',timeout:12000});await privacy.click();
      await frame.getByText('Launch cloaking',{exact:true}).waitFor({state:'visible',timeout:10000});
      console.log('PASS: real Privacy settings UI');
    } catch(e) {
      console.error('Privacy UI state', JSON.stringify(await Promise.all(page.frames().map(async f=>({url:f.url().split('?')[0],body:await f.evaluate(()=>document.body?.innerText?.slice(0,2000)||'').catch(()=>'' ),detail:await f.evaluate(()=>({trace:window.__clickTrace,stops:window.__stops,settings:[...document.querySelectorAll('span')].filter(e=>e.textContent.trim()==='Settings').map(e=>{let a=e,rows=[];for(let i=0;a&&i<5;i++,a=a.parentElement){const key=Object.keys(a).find(k=>k.startsWith('__reactProps'));rows.push({outer:a.outerHTML.slice(0,600),onClick:key&&String(a[key].onClick).slice(0,700)})}return rows})})).catch(()=>null)})))));throw e;
    }
    await context.close();continue;
  }
  await frame.evaluate(async chosen=>{
    const db=await new Promise((ok,no)=>{const r=indexedDB.open('dub-opt');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
    await new Promise((ok,no)=>{const tx=db.transaction('kv','readwrite'),s=tx.objectStore('kv'),r=s.get('options');r.onsuccess=()=>s.put({...r.result,cosmicCloakMode:chosen,cloakFixtureMarker:'preserve-me'},'options');tx.oncomplete=ok;tx.onerror=()=>no(tx.error)});db.close();
  },mode==='not-ready'?'blank':mode);
  let popup=null;page.on('popup',p=>{popup=p});
  if(mode==='not-ready')popupSignedIn=false;
  await page.reload();
  if(mode==='none'){
    frame=await launcher(page);await page.waitForTimeout(1500);
    assert.equal(await frame.locator('#cosmic-cloak-prompt').count(),0,'no-cloak must not prompt');
    assert.equal(page.url(),'https://parent.test/');assert.equal(popup,null);
  } else {
    // Some browser contexts retain activation across reload; others block the
    // automatic popup. Accept either and exercise the trusted retry if needed.
    let button=null;
    for(let i=0;i<200&&!popup&&!button;i++){
      for(const f of page.frames()){
        if(!f.url().startsWith(base+'index.svg'))continue;
        const b=f.getByRole('button',{name:'Open cloaked tab'});
        if(await b.isVisible().catch(()=>false)){frame=f;button=b;break}
      }
      if(!popup&&!button)await page.waitForTimeout(100);
    }
    if(!popup){
      assert.ok(button,'expected automatic popup or retry prompt');
      assert.equal(page.url(),'https://parent.test/');
      const popupPromise=page.waitForEvent('popup',{timeout:10000});
      await button.focus();await page.keyboard.press('Enter');popup=await popupPromise;
    }
    await popup.waitForURL(mode==='blob'?/^blob:/:/^about:blank$/, {timeout:10000});
    const child=popup.locator('#dogehub-cloak-frame');await child.waitFor({timeout:10000});
    assert.equal(await child.getAttribute('sandbox'),'allow-scripts allow-same-origin allow-top-navigation-by-user-activation allow-forms');
    assert.equal(new URL(await child.getAttribute('src')).searchParams.get('cosmic_cloak_shell'),'1');
    if(mode==='not-ready'){
      await page.waitForTimeout(3000);assert.equal(page.url(),'https://parent.test/','never redirect before signed-in shell is ready');
    } else {
      const inner=await launcher(popup);
      assert.ok(new URL(inner.url()).searchParams.get('cosmic_cloak_shell')==='1','shell marker prevents recursive cloaking');
      await page.waitForURL('https://www.google.com/',{timeout:25000});
      assert.equal(await popup.evaluate(()=>window.opener===null),true);
      const stored=await inner.evaluate(async()=>{const db=await new Promise(ok=>{const r=indexedDB.open('dub-opt');r.onsuccess=()=>ok(r.result)});return await new Promise(ok=>{const r=db.transaction('kv').objectStore('kv').get('options');r.onsuccess=()=>{db.close();ok(r.result)}})});
      assert.equal(stored.cosmicCloakMode,mode);assert.equal(stored.cloakFixtureMarker,'preserve-me');
    }
  }
  console.log('PASS: '+mode+' fixture');await context.close();
 }
} finally {await browser.close()}
