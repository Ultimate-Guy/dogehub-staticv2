// Non-deploying probe of the live wrapper, both direct and inside Cosmic.
// The session response is a local fixture. No accounts or credentials are used.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {chromium} from '../experiments/scramjet-2/node_modules/playwright-core/index.mjs';

const wrapper=process.env.FRAME_PROBE_URL;
assert.ok(wrapper && new URL(wrapper).protocol==='https:','Configure the public frame probe URL');
const prefix='https://cdn.jsdelivr.net/gh/Ultimate-Guy/dogehub-staticv2@main/index.svg';
const launcher='https://cosmicv2.v75ultimate.workers.dev/apps/app.html?'+new URLSearchParams({url:prefix,name:'Cosmic Pr-xy'});
// Compare production to main, not to a newer unmerged candidate.
const bytes=process.env.EXPECTED_INDEX_REF ? execFileSync('git',['show',`${process.env.EXPECTED_INDEX_REF}:index.svg`]) : await readFile('index.svg');
const expected=createHash('sha256').update(bytes).digest('hex');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
let failed=false;
try {
  for(const [label,start] of [['direct Worker',wrapper],['Cosmic launcher',launcher]]) {
    const context=await browser.newContext();
    const page=await context.newPage();
    let responseInfo=null;
    page.on('response',async res=>{
      if(res.url().startsWith(prefix) && res.request().isNavigationRequest()) {
        try {
          const hash=createHash('sha256').update(await res.body()).digest('hex');
          responseInfo={status:res.status(),same:hash===expected,query:!!new URL(res.url()).search,serviceWorker:res.fromServiceWorker()};
        } catch {responseInfo={error:'unable to read response'};}
      }
    });
    await context.route('https://ultimate-guy.github.io/dogehub-staticv2/',route=>route.fulfill({contentType:'text/html',body:`<script>addEventListener('message',e=>{if(e.data?.type==='dogehub-cosmic-check-request')e.source.postMessage({type:'dogehub-cosmic-check',signedIn:true,entry:true},e.origin)})</script>`}));
    try {
      await page.goto(start,{waitUntil:'domcontentloaded',timeout:30000});
      const deadline=Date.now()+30000;
      let frame;
      while(Date.now()<deadline && !frame) {
        frame=page.frames().find(f=>{try{const u=new URL(f.url());u.search='';u.hash='';return u.href===prefix;}catch{return false;}});
        if(!frame) await page.waitForTimeout(150);
      }
      assert.ok(frame,'The exact @main launcher was not found among the loaded frames');
      assert.ok(page.frames().some(f=>f.url()===wrapper),'The configured Worker was not loaded');
      await frame.getByPlaceholder('Search Google or type URL',{exact:true}).waitFor({state:'visible',timeout:45000});
      await frame.waitForTimeout(3000);
      const appearance=await frame.evaluate(()=>({look:!!window.__COSMIC_LOOK_RAN__,title:document.title,cosmicLogo:[...document.images].some(img=>img.alt==='Cosmic Pr-xy'),visibleGames:[...document.querySelectorAll('span')].some(el=>el.textContent.trim()==='Games'&&getComputedStyle(el).display!=='none'&&el.getClientRects().length>0)}));
      console.log(`::notice title=${label}: CDN response::${JSON.stringify(responseInfo)}`);
      console.log(`::notice title=${label}: appearance::${JSON.stringify(appearance)}`);
      assert.ok(responseInfo?.same,'Live CDN response differs from checked out main');
      assert.ok(appearance.look && appearance.cosmicLogo && !appearance.visibleGames,'Live CDN page did not display the expected Cosmic appearance');
      await frame.getByText('Settings',{exact:true}).first().click();
      await frame.waitForTimeout(2000);
      console.log(`::notice title=${label}: settings navigation::${JSON.stringify(await frame.evaluate(()=>({url:location.href, text:document.getElementById('root')?.innerText?.slice(0,2500), root:document.getElementById('root')?.innerHTML?.slice(0,1000)})))}`);
      await frame.getByText('Advanced',{exact:true}).first().click({timeout:10000});
      const setting=frame.getByText('Wisp Config',{exact:true});
      await setting.waitFor({state:'visible',timeout:15000});
      const row=setting.locator('xpath=..');
      const details=await row.evaluate(el=>({text:el.parentElement?.textContent,inputs:[...el.parentElement.querySelectorAll('input')].map(i=>({value:i.value,placeholder:i.placeholder}))}));
      console.log(`::notice title=${label}: default W-sp setting::${JSON.stringify(details)}`);
      assert.match(details.text||'',/Leave blank to use the default Rook server/,'Outdated settings description');
      assert.equal(details.inputs[0]?.value,'','Default server must display as blank');
    } catch(error) {failed=true;console.log(`::error title=${label} diagnostic::${String(error.message).replace(/\n/g,' ').slice(0,500)}`);}
    finally {await context.close();}
  }
} finally {await browser.close();}
if(failed) process.exitCode=1;
