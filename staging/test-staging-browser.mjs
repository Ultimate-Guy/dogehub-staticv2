// Local routed-browser test for generated staging code. All identities are
// fixtures; this does not verify Cloudflare Access or a real account/profile.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from '../experiments/scramjet-2/node_modules/playwright-core/index.mjs';
import {parentCoordinator} from './fixture-parent.mjs';
const root=resolve(process.argv[2]||'');if(!process.argv[2])throw Error('output directory required');
const manifest=JSON.parse(await readFile(join(root,'manifest.json'),'utf8'));
const {asset,relay,companion,cosmic}=manifest.origins;
const [assetWorker,worker,relayWorker]=await Promise.all(['asset-worker.mjs','companion.mjs','relay-worker.mjs'].map(async p=>(await import(pathToFileURL(join(root,p)))).default));
const staticEnv={ASSETS:{async fetch(req){const p=new URL(req.url).pathname.slice(1);try{const b=await readFile(join(root,'assets',p));const type=p.endsWith('.svg')?'image/svg+xml':p.endsWith('.js')||p.endsWith('.mjs')?'text/javascript':p.endsWith('.css')?'text/css':p.endsWith('.wasm')?'application/wasm':'application/octet-stream';return new Response(b,{headers:{'Content-Type':type}})}catch{return new Response('not found',{status:404})}}}};
const env={CDN_URL:asset+'/index.svg',ALLOWED_EMBED_ORIGIN:cosmic,ASSET_SERVICE:{fetch:r=>assetWorker.fetch(r,staticEnv)}};
const responses={};for(const q of ['', '?cosmic_cloak_shell=1']){const r=await worker.fetch(new Request(companion+'/'+q),env);assert.equal(r.status,200);responses[q]={status:r.status,headers:Object.fromEntries(r.headers),body:await r.text()}}
const relayResponse=await relayWorker.fetch(new Request(relay+'/'),{});assert.equal(relayResponse.status,200);const relayPayload={status:200,headers:Object.fromEntries(relayResponse.headers),body:await relayResponse.text()};
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox']});
async function launcher(page){for(let i=0;i<350;i++){const f=page.frames().find(x=>x.url().startsWith(asset+'/index.svg'));if(f&&await f.getByPlaceholder('Search Google or type URL',{exact:true}).isVisible().catch(()=>false))return f;await page.waitForTimeout(100)}throw Error('staging launcher did not mount')}
try{
 for(const mode of ['signed-out','no-entry','settings-owner','settings-other','no-cloak','blank','blob','other-saved','shell-signed-out','blocked','cancelled']){
  const context=await browser.newContext({viewport:{width:1366,height:768}});let page;const entitled=!['settings-other','other-saved'].includes(mode);
  await context.route(cosmic+'/',r=>r.fulfill({contentType:'text/html',body:`<iframe sandbox="allow-scripts allow-same-origin allow-top-navigation-by-user-activation" src="${companion}/" style="width:100vw;height:100vh;border:0"></iframe><script>(${parentCoordinator.toString()})(${JSON.stringify(companion)},${JSON.stringify(mode==='blocked'?'blocked':'normal')})</script>`}));
  await context.route('https://www.google.com/**',r=>r.fulfill({contentType:'text/html',body:'<h1>GOOGLE_FIXTURE</h1>'}));
  await context.route(companion+'/**',r=>r.fulfill(responses[new URL(r.request().url()).searchParams.get('cosmic_cloak_shell')==='1'?'?cosmic_cloak_shell=1':'']));
  await context.route(relay+'/',r=>r.fulfill(relayPayload));
  await context.route(cosmic+'/apps/cosmic-pr-xy/session-check.html',r=>{const signed=mode!=='signed-out'&&(mode!=='shell-signed-out'||r.request().frame().page()===page), entry=signed&&mode!=='no-entry';return r.fulfill({contentType:'text/html',body:`<script>addEventListener('message',e=>{if(e.origin===${JSON.stringify(relay)}&&e.source===parent&&e.data?.type==='cosmic-prxy-session-request')parent.postMessage({type:'cosmic-prxy-session',signedIn:${signed},entry:${entry},allowAutoCloak:${signed&&entry&&entitled}},e.origin)})</script>`})});
  await context.route(asset+'/**',async r=>{const response=await assetWorker.fetch(new Request(r.request().url()),staticEnv);await r.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())})});
  page=await context.newPage();await page.goto(cosmic+'/');
  if(mode==='signed-out'||mode==='no-entry'){
    let gated;for(let i=0;i<150&&!gated;i++){gated=page.frames().find(f=>f.url().startsWith(asset+'/index.svg'));if(!gated)await page.waitForTimeout(100)}assert.ok(gated);
    const link=gated.getByRole('link',{name:'Continue with Cosmic'});await link.waitFor({state:'visible',timeout:12000});const login=new URL(await link.getAttribute('href'));
    assert.equal(login.origin,cosmic);assert.equal(login.pathname,'/apps/cosmic-pr-xy/login.html');assert.equal(login.searchParams.get('return'),companion+'/');
    if(mode==='no-entry')assert.match(await gated.locator('#cg-status').innerText(),/Entry is required|Entry.*required/i);
    await context.close();console.log('PASS '+mode+' exact Worker-root sign-in return');continue;
  }
  let frame=await launcher(page);
  if(mode.startsWith('settings-')){
    await frame.getByText('Settings',{exact:true}).first().click();if(!await frame.getByText('Privacy',{exact:true}).first().isVisible())await frame.getByText('Settings',{exact:true}).first().click();
    const p=frame.getByText('Privacy',{exact:true}).first();await p.waitFor({state:'visible',timeout:12000});const c=frame.getByText('Launch cloaking',{exact:true});
    if(entitled){if(!await c.isVisible())await p.click();await c.waitFor({state:'visible',timeout:10000})}else assert.equal(await c.count(),0);
    assert.equal(await frame.locator('#cosmic-blank-settings').count(),0);await context.close();console.log('PASS '+mode);continue;
  }
  const stored=mode==='no-cloak'?'none':mode==='blob'?'blob':'blank';
  await frame.evaluate(async chosen=>{const db=await new Promise((ok,no)=>{const r=indexedDB.open('dub-opt');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});await new Promise((ok,no)=>{const tx=db.transaction('kv','readwrite'),s=tx.objectStore('kv'),r=s.get('options');r.onsuccess=()=>s.put({...r.result,cosmicCloakMode:chosen,stageFixture:'preserve'},'options');tx.oncomplete=ok;tx.onerror=()=>no(tx.error)});db.close()},stored);
  let popup=null;page.on('popup',p=>{popup=p});await page.reload();
  if(mode==='no-cloak'||mode==='other-saved'){frame=await launcher(page);await page.waitForTimeout(1800);assert.equal(popup,null);assert.equal(page.url(),cosmic+'/')}
  else{
    const button=page.getByRole('button',{name:'Open cloaked tab'});await button.waitFor({state:'visible',timeout:20000});
    if(mode==='blocked'||mode==='cancelled'){
      if(mode==='blocked')await button.click();else await page.getByRole('button',{name:'Cancel cloak'}).click();
      await page.waitForTimeout(700);assert.equal(page.url(),cosmic+'/');assert.equal(popup,null);await context.close();console.log('PASS '+mode+' simulated parent');continue;
    }
    const pop=page.waitForEvent('popup');await button.click();popup=await pop;
    await popup.waitForURL(mode==='blob'?/^blob:/:/^about:blank$/,{timeout:10000});
    if(mode==='shell-signed-out'){await page.waitForTimeout(3500);assert.equal(page.url(),cosmic+'/')}
    else {const inner=await launcher(popup);assert.equal(new URL(inner.url()).searchParams.get('cosmic_cloak_shell'),'1');await page.waitForURL('https://www.google.com/',{timeout:20000});const saved=await inner.evaluate(async()=>{const db=await new Promise(ok=>{const r=indexedDB.open('dub-opt');r.onsuccess=()=>ok(r.result)});return await new Promise(ok=>{const r=db.transaction('kv').objectStore('kv').get('options');r.onsuccess=()=>{db.close();ok(r.result)}})});assert.equal(saved.cosmicCloakMode,stored);assert.equal(saved.stageFixture,'preserve')}
  }
  await context.close();console.log('PASS '+mode);
 }
}finally{await browser.close()}
