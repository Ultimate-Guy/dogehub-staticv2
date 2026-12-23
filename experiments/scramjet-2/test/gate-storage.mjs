// Tests the actual gate using intercepted, fixture-only origins. No credentials,
// external services, or production storage are used. The engine is a stub.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
const svg = await readFile(new URL('../../../index.svg', import.meta.url), 'utf8');
const cdn = 'https://cdn.jsdelivr.net';
const path = '/gh/Ultimate-Guy/dogehub-staticv2@ecf14fac8401b4ee5256481f428bac2cf0ac1789/';
const pages = 'https://ultimate-guy.github.io/dogehub-staticv2/';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true, args: ['--no-sandbox'] });
try {
  for (const scenario of [
    { name: 'signed out', signedIn: false, initial: null },
    { name: 'signed in without Entry', signedIn: true, entry: false, initial: null },
    { name: 'fresh signed in', signedIn: true, initial: null, expected: 'wss://rook.hciledcloud.com/sync/' },
    { name: 'saved custom Wisp', signedIn: true, initial: 'wss://custom.invalid/sync/', expected: 'wss://custom.invalid/sync/' }
  ]) {
    const context = await browser.newContext();
    await context.route('**/*', async route => {
      const url=route.request().url();
      if (url === cdn + path + 'index.svg') return route.fulfill({ contentType: 'image/svg+xml', body: svg });
      if (url === cdn + path + 'setup') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>test setup</title>' });
      if (url.startsWith(cdn + path + 'UqXob4bh.js?cosmic_asset=')) return route.fulfill({ contentType: 'text/javascript', body: "window.__testEngineLoaded = true;document.getElementById('root').appendChild(document.createElement('div'));" });
      if (url === pages) return route.fulfill({ contentType: 'text/html', body: `<!doctype html><script>addEventListener('message',e=>{if(e.origin==='${cdn}' && e.source===parent && e.data?.type==='dogehub-cosmic-check-request')e.source.postMessage({type:'dogehub-cosmic-check',signedIn:${scenario.signedIn},entry:${scenario.entry ?? scenario.signedIn}},e.origin)})</script>` });
      return route.abort();
    });
    const page=await context.newPage();
    await page.goto(cdn + path + 'setup');
    if (scenario.initial) await page.evaluate(async value => {
      const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('dub-opt');q.onupgradeneeded=()=>q.result.createObjectStore('kv');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
      await new Promise((resolve,reject)=>{const tx=db.transaction('kv','readwrite');tx.objectStore('kv').put({wServer:value,marker:'keep'},'options');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});db.close();
    },scenario.initial);
    await page.goto(cdn + path + 'index.svg');
    if (scenario.signedIn && scenario.entry !== false) {
      await page.waitForFunction(() => window.__testEngineLoaded === true, null, { timeout: 10000 });
      const options=await page.evaluate(async()=>{
        const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('dub-opt');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
        const value=await new Promise((resolve,reject)=>{const tx=db.transaction('kv');const q=tx.objectStore('kv').get('options');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});db.close();return value;
      });
      assert.equal(options.wServer,scenario.expected);
      if(scenario.initial) assert.equal(options.marker,'keep');
    } else {
      await page.locator('#cg-continue').waitFor({state:'visible',timeout:10000});
      assert.equal(await page.evaluate(()=>!!window.__testEngineLoaded),false);
      assert.equal((await page.evaluate(()=>indexedDB.databases())).some(db=>db.name==='dub-opt'),false);
    }
    console.log(`PASS: ${scenario.name}`);
    await context.close();
  }
} finally { await browser.close(); }
