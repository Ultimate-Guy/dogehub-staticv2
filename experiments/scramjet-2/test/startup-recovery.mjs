// Exercise actual SVG startup using fixture-only sign-in and module responses.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
const svg=await readFile(new URL('../../../index.svg',import.meta.url),'utf8');
const base='https://cdn.jsdelivr.net/gh/Ultimate-Guy/dogehub-staticv2@main/';
const pages='https://ultimate-guy.github.io/dogehub-staticv2/';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox']});
try {
  for(const mode of ['normal','failed-module','no-mount']) {
    const context=await browser.newContext();
    let calls=0;
    if(mode==='no-mount') await context.addInitScript(()=>{
      const original=window.setTimeout;
      window.setTimeout=(callback,delay,...args)=>original(callback,delay===20000?200:delay,...args);
    });
    await context.route('**/*',async route=>{
      const url=route.request().url();
      if(url===base+'index.svg') return route.fulfill({contentType:'image/svg+xml',body:svg});
      if(url===pages) return route.fulfill({contentType:'text/html',body:`<script>addEventListener('message',e=>{if(e.data?.type==='dogehub-cosmic-check-request')e.source.postMessage({type:'dogehub-cosmic-check',signedIn:true,entry:true},e.origin)})</script>`});
      if(url.startsWith(base+'UqXob4bh.js?cosmic_asset=')) {
        calls++;
        if(mode==='failed-module' && calls===1) return route.fulfill({status:503,contentType:'text/plain',body:'unavailable'});
        return route.fulfill({contentType:'text/javascript',body:mode==='no-mount'?'window.__engineStarted=true;':"const el=document.createElement('div');el.id='engine-fixture';el.textContent='App ready';document.getElementById('root').appendChild(el);"});
      }
      return route.abort();
    });
    const page=await context.newPage();
    await page.goto(base+'index.svg');
    if(mode==='normal') {
      await page.locator('#engine-fixture').waitFor({state:'visible'});
      assert.equal(await page.locator('#cosmic-gate').count(),0);
    } else {
      const retry=page.getByRole('link',{name:'Retry',exact:true});
      await retry.waitFor({state:'visible',timeout:10000});
      await page.getByText('Cosmic Pr-xy could not start. Please try again.').waitFor();
      if(mode==='failed-module') {
        await retry.click();
        await page.locator('#engine-fixture').waitFor({state:'visible',timeout:10000});
        assert.equal(await page.locator('#cosmic-gate').count(),0);
        assert.equal(calls,2);
      }
    }
    console.log(`PASS: ${mode} startup`);
    await context.close();
  }
} finally {await browser.close();}
