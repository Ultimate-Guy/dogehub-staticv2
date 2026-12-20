// Exercise the actual bundled transport class with a controllable runtime.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
const source = await readFile(new URL('../x/a.mjs', import.meta.url), 'utf8');
const classStart = source.indexOf('var LibcurlClient = class {');
const classEnd = source.indexOf('\nexport {', classStart);
assert.ok(classStart >= 0 && classEnd > classStart, 'transport class must be present');

function runtime(ready = false, { timeoutImmediately = false } = {}) {
  const events = new EventTarget();
  let sessions = 0;
  const websocketCalls = [];
  const libcurl = {
    ready, events,
    set_websocket(url) { websocketCalls.push(url); },
    HTTPSession: class {
      constructor(options) {
        assert.equal(libcurl.ready, true, 'session must not be created before runtime is ready');
        sessions++; this.options = options;
      }
      set_connections(...args) { this.connections = args; }
    }
  };
  const sandbox = { libcurl, URL, Error, TypeError, String, setTimeout: timeoutImmediately ? callback => setTimeout(callback, 0) : setTimeout, clearTimeout };
  vm.runInNewContext(source.slice(classStart, classEnd) + '\nglobalThis.Transport=LibcurlClient;', sandbox);
  return { libcurl, Client: sandbox.Transport, sessions: () => sessions, websocketCalls };
}
{
  const r = runtime();
  const client = new r.Client({ wisp: 'ws://localhost:1234/', proxy: 'http://localhost:88', connections: [2, 3] });
  const first = client.init(), second = client.init();
  assert.equal(r.sessions(), 0);
  assert.equal(client.ready, false);
  r.libcurl.ready = true; r.libcurl.events.dispatchEvent(new Event('libcurl_load'));
  await Promise.all([first, second]);
  assert.equal(r.sessions(), 1, 'concurrent initialization must create one session');
  assert.equal(client.ready, true);
  assert.equal(client.session.options.proxy, 'http://localhost:88');
  assert.deepEqual(Array.from(client.session.connections), [2, 3]);
  assert.deepEqual(r.websocketCalls, ['ws://localhost:1234/']);
  await client.init(); assert.equal(r.sessions(), 1);
}
{
  const r = runtime(true);
  const client = new r.Client({ wisp: 'wss://example.invalid/' });
  await client.init(); assert.equal(r.sessions(), 1); assert.equal(client.ready, true);
}
{
  const r = runtime();
  const first = new r.Client({ wisp: 'ws://localhost:1234/' });
  const second = new r.Client({ wisp: 'ws://localhost:1234/' });
  const pending = Promise.all([first.init(), second.init()]);
  r.libcurl.ready = true; r.libcurl.events.dispatchEvent(new Event('libcurl_load'));
  await pending; assert.equal(r.sessions(), 2, 'both clients initialize on the same load event');
}
{
  const r = runtime(); const client = new r.Client({ wisp: 'ws://localhost:1234/' });
  const pending = client.init();
  r.libcurl.events.dispatchEvent(new CustomEvent('libcurl_abort', { detail: 'test failure' }));
  await assert.rejects(pending, /WASM initialization failed/);
  assert.equal(client.ready, false); assert.equal(r.sessions(), 0);
  r.libcurl.ready = true; await client.init();
  assert.equal(client.ready, true); assert.equal(r.sessions(), 1, 'a later retry can initialize');
}
{
  const r = runtime(false, { timeoutImmediately: true });
  const client = new r.Client({ wisp: 'ws://localhost:1234/' });
  await assert.rejects(client.init(), /WASM initialization timed out/);
  assert.equal(client.ready, false); assert.equal(r.sessions(), 0);
  r.libcurl.ready = true; await client.init(); assert.equal(client.ready, true);
}
console.log('PASS: delayed, concurrent, ready, aborted, and timed-out WASM initialization');
