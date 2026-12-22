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
  let readyTimer;
  try {
    await Promise.race([
      controller.wait(),
      new Promise((_, reject) => { readyTimer = setTimeout(() => reject(new Error('scram-jet controller timed out')), 15000); })
    ]);
  } finally { clearTimeout(readyTimer); }
  showRuntimeVersion();
  return controller;
}
// Only automatic, launcher-initiated GET navigations use fallback. A successful
// HTTP response (including a site's own 404/500) is not an engine failure.
const NAVIGATION_TIMEOUT = 30000;
export function suppressBuiltinRetry(element) {
  const state = frames.get(element);
  return !!state && state.mode === 'auto';
}
function removeError(element) {
  const box = element.parentElement?.querySelector('[data-engine-fallback-error]');
  box?.remove();
}
function showError(element, state) {
  clearTimeout(state.timer);
  state.stage = 'failed';
  if (!element.isConnected) return;
  removeError(element);
  const box = document.createElement('div');
  box.setAttribute('data-engine-fallback-error', '');
  box.setAttribute('role', 'alert');
  box.textContent = 'Unable to open this page with either scram-jet or ultra-violet. Check the W-sp connection and try again.';
  Object.assign(box.style, {position:'absolute',inset:'0',zIndex:'50',display:'grid',
    placeItems:'center',padding:'24px',textAlign:'center',background:'#07131f',
    color:'#eaf6ff',font:'600 16px system-ui, sans-serif'});
  element.parentElement?.appendChild(box);
}
function fallback(element, state, sequence) {
  if (!element.isConnected || state.sequence !== sequence || state.mode !== 'auto' || state.stage !== 'scr') return;
  clearTimeout(state.timer);
  state.stage = 'uv';
  element.src = new URL('q/r/' + state.encode(state.target), root).href;
  state.timer = setTimeout(() => { if (state.sequence === sequence && state.stage === 'uv') showError(element, state); }, NAVIGATION_TIMEOUT);
}
function monitorFrame(element, state) {
  element.addEventListener('load', () => {
    if (state.mode !== 'auto') return;
    let href, doc;
    try { href=element.contentWindow.location.href; doc=element.contentDocument; } catch { return; }
    if (state.stage === 'scr' && state.frame && path(href) === state.frame.prefix + encodeURIComponent(state.target)) {
      if (doc?.body?.textContent?.startsWith('Internal Service Worker Error:')) fallback(element,state,state.sequence);
      else { clearTimeout(state.timer); state.stage = 'done'; }
    } else if (state.stage === 'uv' && path(href).startsWith(new URL('q/r/', root).pathname) &&
               path(element.src) === new URL('q/r/' + state.encode(state.target), root).pathname) {
      if (doc?.getElementById('errorTitle') && doc?.getElementById('uvHostname') && doc?.getElementById('errorTrace')) showError(element,state);
      else { clearTimeout(state.timer); state.stage = 'done'; }
    }
  });
}
export function bindFrame(element, url, decodeLegacy, encodeUrl, mode = 'auto') {
  if (!element) return;
  let state = frames.get(element);
  if (!isRoute(url)) {
    if (state) { state.sequence++; state.url = null; clearTimeout(state.timer); state.stage = null; state.mode = null; removeError(element); }
    return;
  }
  if (!state) {
    state = {url: null, frame: null, sequence: 0, stage: null};
    frames.set(element, state);
    monitorFrame(element, state);
  }
  const p = path(url);
  if (!p.startsWith(legacy)) { state.url = null; return; }
  if (state.url === url) {
    if (state.mode !== mode) { clearTimeout(state.timer); state.mode = mode; state.stage = null; removeError(element); }
    return;
  }
  state.url = url;
  clearTimeout(state.timer);
  removeError(element);
  state.mode = mode;
  state.target = decodeRoute(url, decodeLegacy);
  state.encode = encodeUrl;
  state.stage = mode === 'auto' ? 'scr' : null;
  const sequence = ++state.sequence;
  if (mode === 'auto') state.timer = setTimeout(() => fallback(element,state,sequence), NAVIGATION_TIMEOUT);
  (async () => {
    const controller = await (ready ||= start().catch(error => { ready = null; throw error; }));
    const relay = await relaySetting();
    if (relay !== currentRelay) { controller.setTransport(new EpoxyTransport({wisp: relay})); currentRelay = relay; }
    if (!element.isConnected || state.sequence !== sequence || (mode === 'auto' && state.stage !== 'scr')) return;
    if (!state.frame) {
      state.frame = controller.createFrame(element);
      globalThis.$scramjet.Tap.tap(state.frame.hooks.fetch.response, ({request}) => {
        // Once the intended document responded, slow subresources are not an
        // engine timeout. A website's own HTTP errors are still its response.
        const expected = state.frame.prefix + encodeURIComponent(state.target);
        if (state.mode === 'auto' && state.stage === 'scr' && request.method === 'GET' &&
            request.rawDestination === 'iframe' && request.rawUrl.pathname === expected) {
          clearTimeout(state.timer);
          state.stage = 'done';
        }
      });
      globalThis.$scramjet.Tap.tap(state.frame.hooks.error.request, ({rawrequest}) => {
        // Ignore failed scripts, images, subframes and non-idempotent requests.
        const expected = state.frame.prefix + encodeURIComponent(state.target);
        if (state.mode === 'auto' && state.stage === 'scr' && rawrequest.method === 'GET' &&
            rawrequest.destination === 'iframe' && new URL(rawrequest.rawUrl).pathname === expected) {
          fallback(element,state,state.sequence);
        }
      });
    }
    state.frame.go(state.target);
  })().catch(error => {
    if (state.sequence !== sequence) return;
    if (mode === 'auto') fallback(element,state,sequence);
    else state.url = null;
    console.error('scram-jet 2 initialization failed:', error);
  });
}
