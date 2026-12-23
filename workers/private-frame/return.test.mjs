// Browser fixtures exercise the gate-to-wrapper hint, without a real login.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from '../../experiments/scramjet-2/node_modules/playwright-core/index.mjs';
import worker from './release-worker.mjs';
const svg=await readFile(new URL('../../index.svg',import.meta.url),'utf8');
const launcher='https://cdn.jsdelivr.net/gh/Ultimate-Guy/dogehub-staticv2@main/index.svg';
const wrapper='https://wrapper.test/';
const pages='https://ultimate-guy.github.io/dogehub-staticv2/';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || undefined,headless:true,args:['--no-sandbox']});
try {
  const context=await browser.newContext();
  await context.route('**/*',async route=>{
    const url=route.request().url(), parsed=new URL(url);
    if(url===wrapper){
      const response=await worker.fetch(new Request(url),{CDN_URL:launcher,ALLOWED_EMBED_ORIGIN:'https://parent.test'});
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
    }
    if(parsed.origin==='https://cdn.jsdelivr.net' && parsed.pathname===new URL(launcher).pathname) return route.fulfill({contentType:'image/svg+xml',body:svg});
    if(url===pages) return route.fulfill({contentType:'text/html',body:`<script>addEventListener('message',e=>{if(e.data?.type==='dogehub-cosmic-check-request')e.source.postMessage({type:'dogehub-cosmic-check',signedIn:false,entry:false},e.origin)})</script>`});
    if(parsed.origin==='https://cosmicv2.v75ultimate.workers.dev' && parsed.pathname==='/apps/cosmic-pr-xy/login.html') return route.fulfill({contentType:'text/html',body:'<title>fixture login</title>'});
    if(url==='https://evil.test/') {
      const src=new URL(launcher);src.searchParams.set('cosmic_wrapper_return',wrapper);
      return route.fulfill({contentType:'text/html',body:`<iframe src="${src.href}"></iframe>`});
    }
    return route.abort();
  });
  const page=await context.newPage();
  await page.goto(wrapper);
  const gate=page.frameLocator('iframe').locator('#cg-continue');
  await gate.waitFor({state:'visible',timeout:10000});
  const login=new URL(await gate.getAttribute('href'));
  assert.equal(login.searchParams.get('return'),wrapper,'wrapper return must be selected');
  await gate.click();
  await page.waitForURL(url=>url.pathname==='/apps/cosmic-pr-xy/login.html');
  assert.equal(new URL(page.url()).searchParams.get('return'),wrapper);
  console.log('PASS: direct wrapper forwards its return to the fixture login.');

  const direct=new URL(launcher);direct.searchParams.set('cosmic_wrapper_return',wrapper);
  await page.goto(direct.href);
  const directGate=page.locator('#cg-continue');await directGate.waitFor({state:'visible'});
  assert.equal(new URL(await directGate.getAttribute('href')).searchParams.get('return'),launcher,'top-level hint must be ignored');
  console.log('PASS: top-level forged wrapper hint is ignored.');

  await page.goto('https://evil.test/');
  const evilGate=page.frameLocator('iframe').locator('#cg-continue');await evilGate.waitFor({state:'visible'});
  assert.equal(new URL(await evilGate.getAttribute('href')).searchParams.get('return'),launcher,'mismatched parent must be ignored');
  console.log('PASS: mismatched iframe parent is ignored.');
  await context.close();
} finally {await browser.close();}
