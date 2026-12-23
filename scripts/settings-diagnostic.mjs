import {chromium} from '../experiments/scramjet-2/node_modules/playwright-core/index.mjs';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox']});
try {
  const page=await browser.newPage({viewport:{width:1366,height:768}});
  await page.route('https://ultimate-guy.github.io/dogehub-staticv2/',r=>r.fulfill({contentType:'text/html',body:`<script>addEventListener('message',e=>{if(e.data?.type==='dogehub-cosmic-check-request')e.source.postMessage({type:'dogehub-cosmic-check',signedIn:true,entry:true},e.origin)})</script>`}));
  await page.goto('https://cosmicpr-xy.v75.workers.dev/');
  let frame;for(let i=0;i<300&&!frame;i++){frame=page.frames().find(f=>f.url().includes('@main/index.svg'));if(!frame)await page.waitForTimeout(100)}
  await frame.getByPlaceholder('Search Google or type URL',{exact:true}).waitFor({timeout:45000});
  console.log('::notice title=Settings links::'+JSON.stringify(await frame.evaluate(()=>[...document.querySelectorAll('a,button')].map(e=>({tag:e.tagName,text:e.textContent.trim().slice(0,50),title:e.title,aria:e.getAttribute('aria-label'),href:e.getAttribute('href')})).slice(0,60))));
  console.log('::notice title=Settings candidates::'+JSON.stringify(await frame.evaluate(()=>[...document.querySelectorAll('*')].filter(e=>e.children.length===0&&/settings/i.test(e.textContent||e.getAttribute('title')||e.getAttribute('aria-label')||'')).map(e=>e.parentElement?.outerHTML.slice(0,700)).slice(0,15))));
  const loc=frame.getByText('Settings',{exact:true}).first();await loc.click({timeout:10000});await page.waitForTimeout(3000);
  console.log('::notice title=Settings DOM::'+JSON.stringify(await frame.evaluate(()=>({url:location.href,body:document.body.innerText.slice(0,2500),headings:[...document.querySelectorAll('h1,h2,h3')].map(x=>x.outerHTML.slice(0,500)),links:[...document.querySelectorAll('a,button')].map(e=>({tag:e.tagName,text:e.textContent.trim().slice(0,50),href:e.getAttribute('href')})).slice(0,40)}))));
} finally {await browser.close()}
