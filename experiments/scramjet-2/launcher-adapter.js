// Candidate launcher bridge. The 2.x controller owns each frame and the
// dedicated route worker; the legacy URL remains a launcher-side marker only.
import EpoxyTransport from '@mercuryworkshop/epoxy-transport';
const root = new URL('.', location.href);
const route = new URL('sj2-route/', root).pathname;
const legacy = new URL('k/', root).pathname;
const frames = new WeakMap();
let ready, currentRelay, navigationId = 0;
export function markNavigation(url) { return url + "#dhnav=" + (++navigationId); }

function path(url) {
  try { const u = new URL(url, location.href); return u.origin === location.origin ? u.pathname : ''; }
  catch { return ''; }
}
export function isRoute(url) { const p = path(url); return p.startsWith(legacy) || p.startsWith(route); }
export function frameSrc(url) { return isRoute(url) ? 'about:blank' : url; }
export function decodeRoute(url, decodeLegacy) {
  const p = path(url);
  try {
    if (p.startsWith(legacy)) return decodeLegacy(p.slice(legacy.length));
    if (p.startsWith(route)) return decodeURIComponent(p.slice(route.length).split('/').slice(2).join('/'));
  } catch {}
  return url;
}
function script(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script'); s.src = new URL(src, root).href;
    s.onload = resolve; s.onerror = () => reject(new Error(`Could not load ${src}`)); document.head.appendChild(s);
  });
}
async function relaySetting() {
  const db = await new Promise((resolve, reject) => {
    const r = indexedDB.open('dub-opt'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
  });
  try {
    const options = await new Promise((resolve, reject) => {
      const t = db.transaction('kv', 'readonly'); const r = t.objectStore('kv').get('options');
      r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
    });
    return (options?.wServer || '').trim() || 'wss://rook.hciledcloud.com/sync/';
  } finally { db.close(); }
}
// Temporary diagnostic: only show a version reported by the loaded runtime
// after its controller has completed initialization. It does not claim that a
// destination loaded successfully or that the currently selected tab uses it.
function showRuntimeVersion() {
  const version = globalThis.$scramjet?.versionInfo?.version;
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(version)) return;
  let badge = document.getElementById('scramjet-runtime-version');
  if (!badge) {
    badge = document.createElement('div');
    badge.id = 'scramjet-runtime-version';
    badge.setAttribute('role', 'status');
    badge.title = 'The engine initialized in this session. Loading a page is a separate check.';
    Object.assign(badge.style, {
      position: 'fixed', bottom: '8px', left: '8px', zIndex: '2147483647',
      padding: '5px 9px', borderRadius: '8px', border: '1px solid #4f9dbd',
      background: '#071827', color: '#c6f1ff', font: '600 12px system-ui, sans-serif',
      pointerEvents: 'none', boxShadow: '0 2px 8px #0008'
    });
    document.body.appendChild(badge);
  }
  badge.textContent = `scram-jet ${version} initialized`;
}
async function start() {
  await script('sj2/scramjet.js');
  await script('sj2/controller.api.js');
  const registration = await navigator.serviceWorker.register(new URL('sj2-route/sw.js', root), {scope: route});
  let worker = registration.active;
  if (!worker) {
    worker = registration.installing || registration.waiting;
    if (!worker) throw new Error('No scram-jet service worker');
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Service worker activation timed out')), 15000);
      const check = () => {
        if (worker.state === 'activated') { clearTimeout(timeout); resolve(); }
        else if (worker.state === 'redundant') { clearTimeout(timeout); reject(new Error('Service worker activation failed')); }
      };
      worker.addEventListener('statechange', check); check();
    });
  }
  currentRelay = await relaySetting();
  const controller = new globalThis.$scramjetController.Controller({
    serviceworker: worker, transport: new EpoxyTransport({wisp: currentRelay}),
    config: { prefix: route, scramjetPath: new URL('sj2/scramjet.js', root).pathname,
      injectPath: new URL('sj2/controller.inject.js', root).pathname,
      wasmPath: new URL('sj2/scramjet.wasm', root).pathname }
  });
  await controller.wait();
  showRuntimeVersion();
  return controller;
}
export function bindFrame(element, url, decodeLegacy) {
  if (!element) return;
  let state = frames.get(element);
  if (!isRoute(url)) {
    if (state) { state.sequence++; state.url = null; }
    return;
  }
  if (!state) { state = {url: null, frame: null, sequence: 0}; frames.set(element, state); }
  const p = path(url);
  if (!p.startsWith(legacy)) { state.url = null; return; }
  if (state.url === url) return;
  state.url = url;
  const sequence = ++state.sequence;
  (async () => {
    const controller = await (ready ||= start().catch(error => { ready = null; throw error; }));
    const relay = await relaySetting();
    if (relay !== currentRelay) { controller.setTransport(new EpoxyTransport({wisp: relay})); currentRelay = relay; }
    if (!element.isConnected || state.sequence !== sequence) return;
    state.frame ||= controller.createFrame(element);
    state.frame.go(decodeRoute(url, decodeLegacy));
  })().catch(error => { if (state.sequence === sequence) state.url = null; console.error('scram-jet 2 initialization failed:', error); });
}
