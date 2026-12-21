// Isolated smoke test only. The relay binds loopback and may reach only the
// ephemeral local origin; never reuse its permissive settings on a public host.
import assert from 'node:assert/strict';
import http from 'node:http';
import { chromium } from 'playwright-core';
import { server as wisp } from '@mercuryworkshop/wisp-js/server';
import { createServer } from 'vite';

const listen = server => new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => resolve(server.address().port));
});
const close = server => new Promise(resolve => server.close(resolve));
let requests = [];
const origin = http.createServer((request, response) => {
  requests.push(request.url);
  if (request.url === '/script.js') {
    response.writeHead(200, { 'content-type': 'text/javascript' });
    response.end("document.querySelector('#script-result').textContent='LOCAL_SCRIPT_OK';");
  } else {
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end(`<!doctype html><h1>${request.url==='/second'?'SECOND_CONTENT_OK':'LOCAL_CONTENT_OK'}</h1><p id="script-result">waiting</p><script src="/script.js"></script>`);
  }
});
let relay, relayB, vite, browser;
try {
  const originPort = await listen(origin);
  wisp.options.allow_loopback_ips = true;
  wisp.options.hostname_whitelist = [/^127\.0\.0\.1$/];
  wisp.options.port_whitelist = [originPort];
  wisp.options.allow_udp_streams = false;
  let connections = 0;
  relay = http.createServer((req, res) => { res.writeHead(404).end(); });
  relay.on('upgrade', (request, socket, head) => { connections++; wisp.routeRequest(request, socket, head); });
  const relayPort = await listen(relay);
  let secondConnections = 0;
  relayB = http.createServer((req, res) => { res.writeHead(404).end(); });
  relayB.on('upgrade', (request, socket, head) => { secondConnections++; wisp.routeRequest(request, socket, head); });
  const relayPortB = await listen(relayB);
  vite = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
  await vite.listen();
  const appPort = vite.httpServer.address().port;
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${appPort}/`);
  await page.fill('#wisp', `ws://127.0.0.1:${relayPort}/`);
  await page.fill('#target', `http://127.0.0.1:${originPort}/`);
  await page.click('button');
  const frame = page.frameLocator('#frame');
  await frame.getByRole('heading', { name: 'LOCAL_CONTENT_OK' }).waitFor({ timeout: 30000 });
  await frame.getByText('LOCAL_SCRIPT_OK').waitFor({ timeout: 15000 });
  assert.ok(connections > 0, 'local relay must receive a WebSocket');
  assert.ok(requests.includes('/') && requests.includes('/script.js'), 'HTML and JavaScript must reach the test origin');
  assert.deepEqual(errors, [], 'no uncaught page errors');
  console.log('PASS: local page and its script rendered through the local Wisp server.');
  // Change the configured relay in the same page/controller. This is still an
  // isolated test; it does not exercise the production settings integration.
  await page.fill('#wisp', `ws://127.0.0.1:${relayPortB}/`);
  await page.fill('#target', `http://127.0.0.1:${originPort}/second`);
  await page.click('button');
  await frame.getByRole('heading', { name: 'SECOND_CONTENT_OK' }).waitFor({ timeout: 30000 });
  await frame.getByText('LOCAL_SCRIPT_OK').waitFor({ timeout: 15000 });
  assert.ok(secondConnections > 0, 'updated controller must use the second local relay');
  assert.ok(requests.includes('/second'), 'second route must reach the local origin');
  assert.deepEqual(errors, [], 'no uncaught errors while changing relay');
  console.log('PASS: existing 2.1.0 controller switched to a different local Wisp server.');
  await page.close();

  // A fresh profile with an unavailable relay must not render the sentinel.
  const closedPortServer = http.createServer();
  const closedPort = await listen(closedPortServer);
  await close(closedPortServer);
  const baseline = requests.length;
  const negative = await browser.newPage();
  await negative.goto(`http://127.0.0.1:${appPort}/`);
  await negative.fill('#wisp', `ws://127.0.0.1:${closedPort}/`);
  await negative.fill('#target', `http://127.0.0.1:${originPort}/`);
  await negative.click('button');
  await negative.waitForTimeout(6000);
  assert.equal(await negative.frameLocator('#frame').getByText('LOCAL_CONTENT_OK').count(), 0, 'closed relay must not render content');
  assert.equal(requests.length, baseline, 'closed relay must not reach origin');
  console.log('PASS: unavailable relay negative control did not render or reach the test origin.');
  await negative.close();
} finally {
  await browser?.close();
  await vite?.close();
  if (relay?.listening) await close(relay);
  if (relayB?.listening) await close(relayB);
  if (origin.listening) await close(origin);
}
