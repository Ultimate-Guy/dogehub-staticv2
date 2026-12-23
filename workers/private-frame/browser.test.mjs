// All hosts are intercepted fixtures. Verifies browser CSP enforcement only.
import assert from 'node:assert/strict';
import {chromium} from '../../experiments/scramjet-2/node_modules/playwright-core/index.mjs';
import worker from './release-worker.mjs';
const env={CDN_URL:'https://content.test/page',ALLOWED_EMBED_ORIGIN:'https://allowed.test'};
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || undefined,headless:true,args:['--no-sandbox']});
try {
  const context=await browser.newContext();
  await context.route('**/*',async route=>{
    const url=route.request().url();
    if(url==='https://allowed.test/') return route.fulfill({contentType:'text/html',body:'<iframe id="outer" src="https://wrapper.test/"></iframe>'});
    if(url==='https://denied.test/') return route.fulfill({contentType:'text/html',body:'<iframe id="outer" src="https://wrapper.test/"></iframe>'});
    if(url==='https://nested.test/') return route.fulfill({contentType:'text/html',body:'<iframe src="https://allowed.test/"></iframe>'});
    if(url==='https://wrapper.test/') {
      const response=await worker.fetch(new Request(url),env);
      return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
    }
    if(new URL(url).origin==='https://content.test' && new URL(url).pathname==='/page') return route.fulfill({contentType:'text/html',body:'<h1>CONTENT_FIXTURE_OK</h1>'});
    return route.abort();
  });
  const allowed=await context.newPage();
  await allowed.goto('https://allowed.test/');
  await allowed.frameLocator('#outer').frameLocator('iframe').getByText('CONTENT_FIXTURE_OK').waitFor({timeout:10000});
  console.log('PASS: allowed origin embeds the wrapper and content.');
  await allowed.close();
  for(const host of ['denied.test','nested.test']) {
    const page=await context.newPage();
    const blocked=page.waitForEvent('console',{predicate:message=>/frame-ancestors/i.test(message.text()),timeout:10000});
    await page.goto(`https://${host}/`);
    await blocked;
    assert.equal(await page.getByText('CONTENT_FIXTURE_OK').count(),0);
    console.log(`PASS: ${host} ancestor blocked by browser policy.`);
    await page.close();
  }
  await context.close();
} finally { await browser.close(); }
