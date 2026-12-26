// Real public destination + real Rook, using fresh fixture-only sign-in profiles.
// No user credentials or persistent production account data are read.
import assert from 'node:assert/strict';
import {chromium} from '../experiments/scramjet-2/node_modules/playwright-core/index.mjs';
const wrapper='https://cosmicpr-xy.v75.workers.dev/';
const cdn='https://cdn.jsdelivr.net/gh/Ultimate-Guy/dogehub-staticv2@main/';
const target='https://playdaily.org/noillirk';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox']});
async function inspect(frame){
  return frame.evaluate(()=>({title:document.title,body:(document.body?.innerText||'').replace(/\s+/g,' ').slice(0,500),buttons:[...document.querySelectorAll('button,input[type=submit]')].map(e=>({text:(e.innerText||e.value||e.getAttribute('aria-label')||'').trim().slice(0,60),disabled:e.disabled,visible:!!e.getClientRects().length})).slice(0,35),inputs:[...document.querySelectorAll('input,textarea')].map(e=>({type:e.type,placeholder:e.placeholder,disabled:e.disabled,visible:!!e.getClientRects().length})).slice(0,15),canvases:document.querySelectorAll('canvas').length}));
}
try {
  const compare=process.env.TEST_WRAPPER_COMPARE==='1';
  for(const mode of (compare?['direct','auto','embedded-auto']:['direct','scr','uv','auto'])) {
    const context=await browser.newContext({viewport:{width:1366,height:768}});const page=await context.newPage();
    const failures=[];const issues=[];const net=[];const sockets=[];const api=[];
    page.on('response',async r=>{let u;try{u=decodeURIComponent(r.url())}catch{u=r.url()}if(u.includes('playdaily.org/api/noillirk')){let kind='';try{const text=await r.text();kind=/challenge-platform|just a moment|cloudflare/i.test(text)?'challenge':text.trim().startsWith('{')?'json':text.trim().startsWith('<')?'html':'other'}catch{}api.push({path:u.match(/api\/noillirk\/[a-z-]+/)?.[0],status:r.status(),kind})}});
    const safe=u=>{try{const x=new URL(u);return {host:x.host,path:x.pathname.slice(0,120)}}catch{return {host:'invalid'}}};
    page.on('requestfailed',r=>{if(failures.length<25)failures.push({where:safe(r.url()),kind:r.resourceType(),error:r.failure()?.errorText})});
    page.on('request',r=>{if(['xhr','fetch','websocket'].includes(r.resourceType())&&net.length<80)net.push({method:r.method(),where:safe(r.url()),kind:r.resourceType()})});
    page.on('websocket',w=>{const a={where:safe(w.url()),errors:[],closed:false,sent:0,received:0};sockets.push(a);w.on('socketerror',e=>a.errors.push(String(e).slice(0,160)));w.on('close',()=>a.closed=true);w.on('framesent',()=>a.sent++);w.on('framereceived',()=>a.received++)});
    page.on('console',e=>{if(/sandbox.*form|form.*sandbox/i.test(e.text()) && issues.length<12)issues.push(e.text().slice(0,160))});
    page.on('pageerror',e=>{if(issues.length<12)issues.push(e.name+': '+e.message.slice(0,100).replace(/https?:\/\/\S+/g,'[url]'))});
    page.on('response',r=>{if(r.status()>=500 && failures.length<12)failures.push({status:r.status(),kind:r.request().resourceType()})});
    let game,started=Date.now();
    try {
      if(mode==='direct') {await page.goto(target,{waitUntil:'domcontentloaded',timeout:45000});game=page.mainFrame();}
      else {
        if(process.env.TEST_ALLOW_FORMS==='1') await context.route(wrapper,async r=>{const res=await r.fetch();const body=(await res.text()).replace('allow-scripts allow-same-origin allow-top-navigation-by-user-activation','allow-scripts allow-same-origin allow-top-navigation-by-user-activation allow-forms');await r.fulfill({response:res,body})});
        await context.route('https://ultimate-guy.github.io/dogehub-staticv2/',r=>r.fulfill({contentType:'text/html',body:`<script>addEventListener('message',e=>{if(e.data?.type==='dogehub-cosmic-check-request')e.source.postMessage({type:'dogehub-cosmic-check',signedIn:true,entry:true},e.origin)})</script>`}));
        const embedded=mode==='embedded-auto';
        const parent='https://cosmicv2.v75ultimate.workers.dev/dogehub-diagnostic-fixture';
        if(embedded) await context.route(parent,r=>r.fulfill({contentType:'text/html',body:`<iframe sandbox="allow-scripts allow-same-origin allow-top-navigation-by-user-activation" src="${wrapper}" style="width:100vw;height:100vh;border:0"></iframe>`}));
        const open=async()=>{await page.goto(embedded?parent:wrapper,{waitUntil:'domcontentloaded',timeout:30000});let f;for(let i=0;i<300&&!f;i++){f=page.frames().find(f=>f.url().startsWith(cdn+'index.svg'));if(!f)await page.waitForTimeout(100)}assert.ok(f,'launcher missing');if(compare){const wf=page.frames().find(x=>x.url()===wrapper);assert.ok(wf,'Worker frame missing');console.log(`::notice title=Noillirk sandbox ${mode}::`+JSON.stringify({outer:embedded?await page.locator('iframe').getAttribute('sandbox'):null,inner:await wf.locator('#appframe').getAttribute('sandbox')}));}await f.getByPlaceholder('Search Google or type URL',{exact:true}).waitFor({timeout:45000});return f};
        let embed=await open();await embed.evaluate(async m=>{const db=await new Promise((ok,no)=>{const r=indexedDB.open('dub-opt');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});await new Promise((ok,no)=>{const t=db.transaction('kv','readwrite'),s=t.objectStore('kv'),r=s.get('options');r.onsuccess=()=>s.put({...r.result,prType:m,wServer:'wss://rook.hciledcloud.com/sync/'},'options');t.oncomplete=ok;t.onerror=()=>no(t.error)});db.close()},mode==='embedded-auto'?'auto':mode);
        embed=await open();const input=embed.getByPlaceholder('Search Google or type URL',{exact:true});started=Date.now();await input.fill(target);await input.press('Enter');
        for(let i=0;i<450&&!game;i++){game=page.frames().find(f=>f.url().startsWith(cdn+'sj2-route/')||f.url().startsWith(cdn+'q/r/'));if(!game)await page.waitForTimeout(100)}assert.ok(game,'no engine frame');
      }
      await page.waitForTimeout(10000);
      const consent=game.getByRole('button',{name:'Consent',exact:true}).first();
      if(await consent.isVisible().catch(()=>false)) await consent.click({timeout:5000}).catch(()=>{});
      const begin=game.getByRole('button',{name:/BEGIN ASCENT/i}).first();
      await begin.waitFor({state:'visible',timeout:15000});
      const beginAt=Date.now();await begin.click({timeout:10000});
      const textInput=game.locator('input:not([type=hidden]),textarea').filter({visible:true}).first();
      const climb=game.getByRole('button',{name:/^climb$/i}).first();
      await textInput.waitFor({state:'visible',timeout:25000});
      await climb.waitFor({state:'visible',timeout:10000});
      const before=await inspect(game);let interaction='not attempted';const began=Date.now();
      await game.evaluate(()=>{window.__probeClicks=[];document.addEventListener('submit',e=>window.__probeClicks.push({submit:true,trusted:e.isTrusted}),true);document.addEventListener('click',e=>{if((e.target?.textContent||'').trim().toLowerCase()==='climb')window.__probeClicks.push({trusted:e.isTrusted,tag:e.target.tagName,prevented:e.defaultPrevented})},true)});
      await textInput.pressSequentially('smile',{delay:50,timeout:8000});const entered=await textInput.inputValue();assert.equal(entered,'smile');await climb.focus();await page.keyboard.press('Enter');
      let timeToResultMs=null;try{await textInput.waitFor({state:'hidden',timeout:7000});timeToResultMs=Date.now()-began}catch{}
      interaction='typed and activated Climb';
      const after=await inspect(game);
      if(process.env.TEST_ALLOW_FORMS==='1') assert.ok(!after.inputs.some(i=>i.visible),'Climb did not advance after the answer');
      const clickDetails=await game.evaluate(()=>({clicks:window.__probeClicks}));
      console.log(`::notice title=Noillirk ${mode}::${JSON.stringify({loadMs:beginAt-started,startGameMs:began-beginAt,interaction,timeToResultMs,interactionMs:Date.now()-began,frameRoute:mode==='direct'?'direct':game.url().includes('/sj2-route/')?'scram-jet':'ultra-violet',advanced:!after.inputs.some(i=>i.visible),issues})}`);
      console.log(`::notice title=Noillirk click ${mode}::${JSON.stringify({clickDetails})}`);
      console.log(`::notice title=Noillirk network ${mode}::${JSON.stringify({api,failures:failures.slice(0,6),net:net.slice(-3),sockets})}`);
    }catch(e){console.log(`::warning title=Noillirk ${mode} diagnostic::${String(e.message).replace(/\n/g,' ').slice(0,300)}; errors=${JSON.stringify(issues)}; failures=${JSON.stringify(failures)}`);if(process.env.TEST_ALLOW_FORMS==='1')process.exitCode=1}
    finally {await context.close()}
  }
} finally {await browser.close()}
