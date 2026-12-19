// Exercise the bundled message worker with fake ports and controlled transports.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
const source = await readFile(new URL('../y/a.js', import.meta.url), 'utf8');

function setup({ timeoutImmediately = false } = {}) {
  class Port { constructor() { this.messages = []; } postMessage(data) { this.messages.push(data); } }
  class BroadcastChannel { postMessage() {} }
  const self = {};
  const sandbox = { self, MessagePort: Port, MessageChannel, BroadcastChannel, ReadableStream, Response, ArrayBuffer, URL, Error, Promise,
    setTimeout: timeoutImmediately ? callback => setTimeout(callback, 0) : setTimeout, clearTimeout };
  vm.runInNewContext(source, sandbox);
  const inbound = new Port(); self.onconnect({ ports: [inbound] });
  const send = (message, port = new Port()) => { inbound.onmessage({ data: { message, port } }); return port; };
  const tick = () => new Promise(resolve => setTimeout(resolve, 20));
  return { Port, send, tick };
}
const fetchMessage = {type:'fetch', fetch:{remote:'https://example.invalid/', method:'GET', body:null, headers:{}}};
const socketMessage = {type:'websocket', websocket:{url:'wss://example.invalid/',protocols:[],requestHeaders:{},channel:null}};
const registration = {type:'set', client:{function:'return [class { ready = true; async request() { return { body: new ArrayBuffer(0), headers: {}, status: 200, statusText: "OK" }; } connect() { return [()=>{},()=>{}]; } }, "fixture"];', args:[]}};
{
  const { Port, send, tick } = setup();
  const early = send(fetchMessage);
  const socket = send({...socketMessage, websocket:{...socketMessage.websocket, channel:new Port()}});
  await tick(); assert.equal(early.messages.length, 0, 'early fetch waits for registration');
  const result = send(registration);
  await tick();
  assert.equal(result.messages[0]?.type, 'set');
  assert.equal(early.messages[0]?.type, 'fetch');
  assert.equal(early.messages[0]?.fetch.status, 200);
  assert.equal(socket.messages[0]?.type, 'websocket', 'early sockets also wait for transport');
  const later = send(fetchMessage); await tick();
  assert.equal(later.messages[0]?.type, 'fetch', 'later fetch uses registered transport');
}
{
  const { send, tick } = setup({ timeoutImmediately: true });
  const early = send(fetchMessage); await tick();
  assert.equal(early.messages[0]?.type, 'error');
  assert.match(early.messages[0].error.message, /no bare clients/, 'missing transport must fail after bounded wait');
}
console.log('PASS: early requests wait for registration; missing transport fails after timeout');
