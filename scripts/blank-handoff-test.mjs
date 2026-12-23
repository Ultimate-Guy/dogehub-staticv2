import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from '../experiments/scramjet-2/node_modules/playwright-core/index.mjs';
import worker from '../workers/private-frame/release-worker.mjs';
const base='https://cdn.jsdelivr.net/gh/Ultimate-Guy/dogehub-staticv2@main/';
const wrapper='https://cosmicpr-xy.v75.workers.dev/';
const env={CDN_URL:base+'index.svg',ALLOWED_EMBED_ORIGIN:'https://parent.test'};
const oldFetch=globalThis.fetch;
globalThis.fetch=async u=>String(u).includes('api.github.com')?Response.json({sha:'a'.repeat(40)}):new Response('same');
const response=await worker.fetch(new Request(wrapper),env);
globalThis.fetch=oldFetch;
assert.equal(response.status,200);
const body=await response.text(),headers=Object.fromEntries(response.headers);
const candidate=await readFile(new URL('../index.svg',import.meta.url),'utf8');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox']});
try {
 const context=await browser.newContext({viewport:{width:1366,height:768}});
 await context.route('https://parent.test/',r=>r.fulfill({contentType:'text/html',body:`<iframe src="${wrapper}" style="width:100vw;height:100vh;border:0"></iframe>`}));
 await context.route(wrapper,r=>r.fulfill({status:200,headers,body}));
 await context.route(base+'index.svg*',r=>r.fulfill({contentType:'image/svg+xml',body:candidate}));
 await context.route('https://ultimate-guy.github.io/dogehub-staticv2/',r=>r.fulfill({contentType:'text/html',body:`<script>addEventListener('message',e=>{if(e.data?.type==='dogehub-cosmic-check-request')e.source.postMessage({type:'dogehub-cosmic-check',signedIn:true,entry:true},e.origin)})</script>`}));
 const page=await context.newPage();await page.goto('https://parent.test/');
 let frame;for(let i=0;i<300&&!frame;i++){frame=page.frames().find(f=>f.url().startsWith(base+'index.svg'));if(!frame)await page.waitForTimeout(100)}assert.ok(frame);
 await frame.getByPlaceholder('Search Google or type URL',{exact:true}).waitFor({timeout:45000});
 await frame.evaluate(()=>{window.__testClicks=[];window.addEventListener('click',e=>window.__testClicks.push({target:e.target?.outerHTML?.slice(0,300),link:e.target?.closest?.('a[href]')?.outerHTML?.slice(0,500),trusted:e.isTrusted}),true)});
 await frame.getByText('Settings',{exact:true}).first().evaluate(el=>el.click());
 const button=frame.getByRole('button',{name:'Open in about:blank'});try {await button.waitFor({state:'visible',timeout:10000});} catch(e) {console.error('UI diagnostic',JSON.stringify(await frame.evaluate(()=>({look:window.__COSMIC_LOOK__,candidate:document.documentElement.textContent.includes('Additional settings'),clicks:window.__testClicks,panel:document.getElementById('cosmic-blank-settings')?.outerHTML,items:[...document.querySelectorAll('*')].filter(e=>e.children.length===0&&e.textContent.trim()==='Settings').map(e=>e.outerHTML)}))));throw e}
 const popupPromise=page.waitForEvent('popup',{timeout:10000});await button.focus();await page.keyboard.press('Enter');const popup=await popupPromise;
 await popup.waitForURL('about:blank',{timeout:10000});assert.equal(popup.url(),'about:blank');
 await frame.getByRole('status').getByText('Opened in a new tab.').waitFor({timeout:5000});
 const child=popup.locator('iframe[title="App"]');await child.waitFor();
 assert.equal(await child.getAttribute('sandbox'),'allow-scripts allow-same-origin allow-top-navigation-by-user-activation allow-forms');
 const url=new URL(await child.getAttribute('src'));assert.equal(url.origin,'https://cdn.jsdelivr.net');assert.equal(url.searchParams.get('cosmic_wrapper_return'),wrapper);
 let embedded;for(let i=0;i<200&&!embedded;i++){embedded=popup.frames().find(f=>f.url().startsWith(base+'index.svg'));if(!embedded)await popup.waitForTimeout(100)}assert.ok(embedded,'popup launcher should load');
 await embedded.getByPlaceholder('Search Google or type URL',{exact:true}).waitFor({timeout:45000});
 assert.equal(await popup.evaluate(()=>window.opener===null),true);
 console.log('PASS: user-activated Settings handoff opens sandboxed about:blank launcher with fixture sign-in');
 await context.close();
} finally {await browser.close()}
