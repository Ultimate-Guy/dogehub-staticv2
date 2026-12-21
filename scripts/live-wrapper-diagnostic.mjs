// Non-deploying probe: fetch the browser-visible wrapper and compare the exact
// CDN response it embeds with this checkout. No credentials are used.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {chromium} from '../experiments/scramjet-2/node_modules/playwright-core/index.mjs';

const wrapper=process.env.FRAME_PROBE_URL;
assert.ok(wrapper && new URL(wrapper).protocol==='https:','Configure the public frame probe URL');
const prefix='https://cdn.jsdelivr.net/gh/Ultimate-Guy/dogehub-staticv2@main/index.svg';
const expected=createHash('sha256').update(await readFile('index.svg')).digest('hex');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:['--no-sandbox']});
let failed=false;
try {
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
  // Fixture only: simulate a verified status, without accessing any accounts.
  await context.route('https://ultimate-guy.github.io/dogehub-staticv2/',route=>route.fulfill({contentType:'text/html',body:`<script>addEventListener('message',e=>{if(e.data?.type==='dogehub-cosmic-check-request')e.source.postMessage({type:'dogehub-cosmic-check',signedIn:true,entry:true},e.origin)})</script>`}));
  await page.goto(wrapper,{waitUntil:'domcontentloaded',timeout:30000});
  const frameElement=page.locator('iframe').first();
  const source=await frameElement.getAttribute('src');
  const url=new URL(source,wrapper);
  const bare=new URL(url);bare.search='';bare.hash='';
  const correctSource=bare.href===prefix;
  console.log(`::notice title=Worker iframe source::${correctSource?'exact @main path':'not the expected @main path'}; query=${!!url.search}`);
  if(!correctSource) throw new Error('Worker does not embed the exact @main launcher path');
  const frame=await (await frameElement.elementHandle()).contentFrame();
  await frame.getByPlaceholder('Search Google or type URL',{exact:true}).waitFor({state:'visible',timeout:45000});
  await frame.waitForTimeout(3000);
  const appearance=await frame.evaluate(()=>({look:!!window.__COSMIC_LOOK_RAN__,title:document.title,cosmicLogo:[...document.images].some(img=>img.alt==='Cosmic Pr-xy'),visibleGames:[...document.querySelectorAll('span')].some(el=>el.textContent.trim()==='Games'&&getComputedStyle(el).display!=='none'&&el.getClientRects().length>0)}));
  console.log(`::notice title=CDN response::${JSON.stringify(responseInfo)}`);
  console.log(`::notice title=Rendered appearance::${JSON.stringify(appearance)}`);
  assert.ok(responseInfo?.same,'Live CDN response differs from checked out main');
  assert.ok(appearance.look && appearance.cosmicLogo && !appearance.visibleGames,'Live CDN page did not display the expected Cosmic appearance');
  await context.close();
} catch(error) { failed=true;console.log(`::error title=Live wrapper diagnostic::${String(error.message).replace(/\n/g,' ').slice(0,500)}`); }
finally {await browser.close();}
if(failed) process.exitCode=1;
