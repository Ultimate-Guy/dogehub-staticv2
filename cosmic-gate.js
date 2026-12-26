/*
 * DogeHub Cosmic Pr-xy gate (runs on the jsDelivr index.svg).
 *
 * 1. Asks the check page on GitHub Pages whether this browser is signed in to
 *    Cosmic with Entry. The check page only answers the parent that asked, and
 *    the reply carries status booleans, never a token or password.
 * 2. Signed in with Entry: removes this gate and loads the Pr-xy engine
 *    (./UqXob4bh.js) on this page, the same as the earlier CDN build.
 * 3. Otherwise: shows "Continue with Cosmic", which opens Cosmic's login page in
 *    the top window and returns here afterwards.
 *
 * The check page URL is derived from this file's jsDelivr address, so a copy of
 * the repo under another owner or name uses its own GitHub Pages site.
 * Nothing is stored by this script.
 */

/*
 * Best-effort popup guard. It blocks window.open calls with no user click and
 * popups to known ad networks. It cannot see popups created inside a
 * cross-origin frame.
 */
(() => {
  if (window.__COSMIC_POPUP_GUARD__) return;
  window.__COSMIC_POPUP_GUARD__ = true;
  const nativeOpen = window.open;
  const AD_HOSTS = /(^|\.)(overhearappointdare|popads|popcash|propellerads|adsterra|monetag|exoclick|onclickads|juicyads|trafficjunky|hilltopads|adcash|clickadu|revcontent|taboola|outbrain|doubleclick|googlesyndication|highperformanceformat|profitableratecpm|effectivegatecpm)\.[a-z.]+$/i;
  window.open = function (url, ...rest) {
    let host = '';
    try { host = new URL(String(url || ''), location.href).hostname; } catch (_) {}
    if (!navigator.userActivation || !navigator.userActivation.isActive) return null;
    if (AD_HOSTS.test(host)) return null;
    return nativeOpen.call(window, url, ...rest);
  };
})();

(() => {
  'use strict';
  if (window.__COSMIC_PRXY_GATE__) return;
  window.__COSMIC_PRXY_GATE__ = true;

  const COSMIC = 'https://cosmicv2.v75ultimate.workers.dev';
  const LOGIN_PATH = '/apps/cosmic-pr-xy/login.html';
  const CHECK_TIMEOUT_MS = 6000;

  const gate = document.getElementById('cosmic-gate');
  const button = document.getElementById('cg-continue');
  const status = document.getElementById('cg-status');
  if (!gate || !button || !status) return;

  // Only a jsDelivr GitHub file address gets a check page. Anything else signs out.
  function checkPageUrl() {
    const m = location.pathname.match(/^\/gh\/([^/]+)\/([^@/]+)@/);
    if (location.hostname !== 'cdn.jsdelivr.net' || !m) return null;
    return 'https://' + m[1].toLowerCase() + '.github.io/' + m[2] + '/';
  }

  // The optional wrapper hint only selects a return destination; Cosmic's
  // login must still independently allowlist it. A referrer match prevents a
  // top-level or unrelated page from silently changing the return target.
  const here = new URL(location.href);
  const hints = here.searchParams.getAll('cosmic_wrapper_return');
  const isCloakShell = here.searchParams.get('cosmic_cloak_shell') === '1';
  here.search = '';
  here.hash = '';
  let returnTo = here.href;
  if (hints.length === 1 && window.parent !== window) {
    try {
      const candidate = new URL(hints[0]);
      const referrer = new URL(document.referrer);
      if (candidate.protocol === 'https:' && !candidate.username && !candidate.password &&
          candidate.pathname === '/' && !candidate.search && !candidate.hash &&
          referrer.origin === candidate.origin && candidate.origin !== location.origin) {
        returnTo = candidate.href;
      }
    } catch (_) { /* Missing or invalid hints keep the original return. */ }
  }
  const loginUrl = new URL(LOGIN_PATH, COSMIC);
  loginUrl.searchParams.set('return', returnTo);
  button.href = loginUrl.href;
  button.target = '_top';
  button.rel = 'noopener';

  button.hidden = true;
  status.textContent = 'Checking your Cosmic sign-in...';

  let finished = false;
  let timer = null;
  let frame = null;
  let origin = null;

  // Default Wisp server for Pr-xy. The engine reads `wServer` from the saved
  // options (IndexedDB `dub-opt`, key `options`). A user's own choice in
  // Settings > Advanced > Wisp Config is kept; this only fills an empty value,
  // which replaces the engine's remote default server list.
  const WISP_DEFAULT = 'wss://rook.hciledcloud.com/sync/';

  function seedWisp() {
    return new Promise((resolve) => {
      if (!window.indexedDB) return resolve();
      const req = indexedDB.open('dub-opt');
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('kv')) req.result.createObjectStore('kv');
      };
      req.onerror = () => resolve();
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('kv')) { db.close(); return resolve(); }
        const tx = db.transaction('kv', 'readwrite');
        const store = tx.objectStore('kv');
        const get = store.get('options');
        get.onsuccess = () => {
          let opts = {};
          try {
            const raw = get.result;
            opts = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : {};
          } catch (e) { opts = {}; }
          if (!opts || typeof opts !== 'object') opts = {};
          if (!opts.wServer) {
            opts.wServer = WISP_DEFAULT;
            // The engine stores options as a plain object, not a JSON string.
            store.put(opts, 'options');
          }
        };
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = tx.onabort = () => { db.close(); resolve(); };
      };
    });
  }

  async function startEngine() {
    // Keep the gate visible until the app actually mounts. If a CDN request or
    // module initialization fails, removing it first leaves a blank page.
    status.textContent = 'Opening Cosmic Pr-xy...';
    button.hidden = true;
    const root = document.getElementById('root');
    let settled = false;
    let observer;
    let startupTimer;
    function complete() {
      if (settled || !root || !root.firstElementChild) return;
      settled = true;
      clearTimeout(startupTimer);
      observer.disconnect();
      gate.remove();
      // Tell only the referrer-validated wrapper that this cloaked shell has
      // passed the ordinary sign-in gate and mounted the launcher.
      if (isCloakShell && returnTo !== here.href) {
        try { window.parent.postMessage({type:'dogehub-cloak-app-ready'}, new URL(returnTo).origin); } catch (_) {}
      }
    }
    function failed() {
      if (settled) return;
      settled = true;
      clearTimeout(startupTimer);
      if (observer) observer.disconnect();
      status.textContent = 'Cosmic Pr-xy could not start. Please try again.';
      button.textContent = 'Retry';
      button.href = location.href;
      button.target = '_self';
      button.hidden = false;
      button.addEventListener('click', event => {
        event.preventDefault();
        location.reload();
      }, { once: true });
    }
    if (!root) return failed();
    observer = new MutationObserver(complete);
    observer.observe(root, { childList: true });
    startupTimer = setTimeout(failed, 20000);
    try { await seedWisp(); } catch (_) { /* Existing engine defaults remain available. */ }
    if (settled) return;
    // Map every launcher module to its content key before the first module
    // loads. URL-relative imports still share one instance (including cycles).
    // The SVG's own query string does not propagate to its subresources.
    const versions = window.__COSMIC_ASSET_VERSIONS__ || {};
    const imports = {};
    for (const [name, digest] of Object.entries(versions)) {
      if (!/^(?:UqXob4bh\.js|chunks\/[A-Za-z0-9_-]+\.js|sj2\/adapter\.js)$/.test(name) ||
          !/^[a-f0-9]{64}$/.test(digest)) continue;
      const plain = new URL('./' + name, location.href);
      const versioned = new URL(plain);
      versioned.searchParams.set('cosmic_asset', digest);
      imports[plain.href] = versioned.href;
    }
    const map = document.createElement('script');
    map.type = 'importmap';
    map.textContent = JSON.stringify({ imports });
    document.head.appendChild(map);
    const entry = document.createElement('script');
    entry.type = 'module';
    entry.setAttribute('crossorigin', '');
    entry.addEventListener('error', failed, { once: true });
    entry.src = imports[new URL('./UqXob4bh.js', location.href).href] || './UqXob4bh.js';
    document.body.appendChild(entry);
    complete();
  }

  function showSignIn(message) {
    status.textContent = message;
    button.hidden = false;
  }

  function finish(signedIn, entry, allowAutoCloak = false) {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    window.removeEventListener('message', onMessage);
    if (frame) frame.remove();
    if (signedIn && entry) {
      window.__COSMIC_ALLOW_AUTO_CLOAK__ = allowAutoCloak === true;
      startEngine();
    } else if (signedIn) {
      showSignIn('You are signed in to Cosmic, but Cosmic Entry is required to open Cosmic Pr-xy.');
    } else {
      showSignIn('Sign in on Cosmic to open Cosmic Pr-xy. Your password is not entered on this page.');
    }
  }

  function onMessage(event) {
    if (!frame || event.source !== frame.contentWindow || event.origin !== origin) return;
    const data = event.data;
    if (!data || data.type !== 'dogehub-cosmic-check') return;
    finish(data.signedIn === true, data.entry === true, data.allowAutoCloak === true);
  }

  const checkUrl = checkPageUrl();
  if (!checkUrl) {
    showSignIn('Sign in on Cosmic to open Cosmic Pr-xy. Your password is not entered on this page.');
    return;
  }
  origin = new URL(checkUrl).origin;

  frame = document.createElement('iframe');
  frame.title = 'Cosmic sign-in check';
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:absolute;width:0;height:0;border:0;visibility:hidden';
  frame.src = checkUrl;
  frame.addEventListener('load', () => {
    if (!finished && frame && frame.contentWindow) {
      frame.contentWindow.postMessage({ type: 'dogehub-cosmic-check-request' }, origin);
    }
  });
  window.addEventListener('message', onMessage);
  timer = setTimeout(() => finish(false, false), CHECK_TIMEOUT_MS);
  document.body.appendChild(frame);
})();
