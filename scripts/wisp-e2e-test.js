// Local end-to-end test: loads the Pr-xy engine in headless Chromium, seeds the
// Wisp server, and checks that a page proxied through it renders. Needs a test
// copy of index.svg with the sign-in gate bypassed (never commit that copy).
// Usage: node scripts/wisp-e2e-test.js <target-url> <wisp-url>
const chromium = require('@sparticuz/chromium');
const puppeteer = require('puppeteer-core');
const [,, target, wisp] = process.argv;
(async () => {
  const browser = await puppeteer.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true, defaultViewport: { width: 1366, height: 900 } });
  const ws = [];
  const hook = async (t) => { try { const s = await t.createCDPSession(); await s.send('Network.enable'); s.on('Network.webSocketCreated', e => ws.push(e.url)); } catch (e) {} };
  browser.on('targetcreated', t => hook(t));
  const page = await browser.newPage();
  await hook(page.target());
  await page.setRequestInterception(true);
  page.on('request', r => { if (/fonts\.|googletagmanager|jsdelivr|googleapis|wikimedia|google\.com|storage\.googleapis/.test(r.url())) return r.respond({ status: 200, contentType: 'text/css', body: '' }); r.continue(); });
  const base = 'http://127.0.0.1:8791';
  await page.goto(base + '/robots.txt', { waitUntil: 'load' }).catch(() => {});
  await page.evaluate(async (w) => {
    const db = await new Promise((ok, no) => { const q = indexedDB.open('dub-opt', 1); q.onupgradeneeded = () => { if (!q.result.objectStoreNames.contains('kv')) q.result.createObjectStore('kv'); }; q.onsuccess = () => ok(q.result); q.onerror = () => no('x'); });
    await new Promise((ok) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put({ version: '5.0.42', wServer: w, quickLinks: [] }, 'options'); tx.oncomplete = ok; });
    db.close();
  }, wisp);
  await page.goto(base + '/index.svg', { waitUntil: 'load', timeout: 60000 }).catch(() => {});
  await new Promise(r => setTimeout(r, 8000));
  const input = await page.$('input');
  if (input) { await input.click({ clickCount: 3 }); await input.type(target); await page.keyboard.press('Enter'); }
  await new Promise(r => setTimeout(r, 30000));
  const frames = [];
  for (const f of page.frames()) { try { frames.push({ url: f.url().slice(0, 100), text: (await f.evaluate(() => document.body ? document.body.innerText : '')).replace(/\s+/g, ' ').slice(0, 160) }); } catch (e) {} }
  const top = (await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '))).slice(-200);
  const proxied = frames.some(f => f.text.includes('WISP-TEST-PAGE-OK'));
  console.log(JSON.stringify({ target, wisp, proxiedPageRendered: proxied, wsTargets: [...new Set(ws)].slice(0, 3), wsCount: ws.length, frames, topTail: top }));
  await browser.close();
})().catch(e => { console.log('ERR', String(e).slice(0, 300)); process.exit(1); });
