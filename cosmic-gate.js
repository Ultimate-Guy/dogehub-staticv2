/*
 * Cosmic Pr-xy login gate.
 *
 * Shows one "Login with your Cosmic account" form. The Pr-xy bundle
 * (UqXob4bh.js) loads only after a Cosmic login succeeds.
 *
 * Two login paths:
 *  - On the GitHub Pages origin (allowed by Cosmic CORS): direct POST to Cosmic.
 *  - On cdn.jsdelivr.net (not allowed by Cosmic CORS): credentials go to a
 *    Cosmic-hosted bridge page via postMessage, pinned to Cosmic's origin. The
 *    reply is kept in memory only. Nothing is written to localStorage on the CDN origin.
 *
 * The password is never stored.
 */

/*
 * Best-effort popup guard, loaded before the Pr-xy bundle. It blocks
 * window.open calls with no user click and popups to known ad networks.
 * It cannot see popups created inside a cross-origin frame.
 */
(() => {
  if (window.__COSMIC_POPUP_GUARD__) return;
  window.__COSMIC_POPUP_GUARD__ = true;
  const nativeOpen = window.open;
  const AD_HOSTS = /(^|\.)(popads|popcash|propellerads|adsterra|monetag|exoclick|onclickads|juicyads|trafficjunky|hilltopads|adcash|clickadu|revcontent|taboola|outbrain|doubleclick|googlesyndication|highperformanceformat|profitableratecpm|effectivegatecpm)\.[a-z.]+$/i;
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

  const API = 'https://cosmicv2.v75ultimate.workers.dev';
  const BRIDGE_URL = API + '/pr-xy-login-bridge.html';
  const ACCOUNT_KEY = 'cosmicCloudAccountV1';
  const CURRENT_USER_KEY = 'cosmicCurrentUserV1';
  const DEVICE_KEY = 'cosmicDeviceIdV1';
  const APP_ENTRY = './UqXob4bh.js';
  const IS_CDN = location.hostname === 'cdn.jsdelivr.net';

  const gate = document.getElementById('cosmic-gate');
  if (!gate) return;
  const form = document.getElementById('cg-form');
  const message = document.getElementById('cg-message');
  const submit = document.getElementById('cg-submit');

  const ERRORS = {
    'invalid-credentials': 'Username or password is incorrect.',
    'rate-limited': 'Too many attempts. Wait a little while, then try again.',
    'site-banned': 'This account has been blocked from Cosmic.',
    'device-id-required': 'Cosmic could not identify this browser. Refresh and try again.',
    'bridge-timeout': 'Cosmic login did not respond. Try again, or use the Pages login page.',
    'bridge-unavailable': 'Cosmic login is not reachable from this address. Use the Pages login page.'
  };

  // In-memory only on the CDN origin.
  let memorySession = null;

  function deviceId() {
    try {
      let id = String(localStorage.getItem(DEVICE_KEY) || '').toLowerCase();
      if (!/^[a-f0-9]{32}$/.test(id)) {
        id = Array.from(crypto.getRandomValues(new Uint8Array(16)))
          .map(n => n.toString(16).padStart(2, '0')).join('');
        localStorage.setItem(DEVICE_KEY, id);
      }
      return id;
    } catch (_) {
      return '';
    }
  }

  function headers(extra) {
    const h = new Headers(extra || {});
    const id = deviceId();
    if (id) h.set('X-Cosmic-Device', id);
    return h;
  }

  function savedAccount() {
    if (IS_CDN) return null;
    try {
      const a = JSON.parse(localStorage.getItem(ACCOUNT_KEY) || 'null');
      const token = String(a?.account_token || a?.accountToken || '');
      return a?.username && token ? { username: String(a.username), token } : null;
    } catch (_) {
      return null;
    }
  }

  function clearAccount() {
    try { localStorage.removeItem(ACCOUNT_KEY); } catch (_) {}
  }

  function say(text) {
    message.textContent = text;
  }

  function openPrxy() {
    gate.remove();
    const theme = document.createElement('link');
    theme.rel = 'stylesheet';
    theme.href = new URL('./cosmic-theme.css', document.baseURI).href;
    (document.head || document.documentElement).appendChild(theme);
    const script = document.createElementNS('http://www.w3.org/1999/xhtml', 'script');
    script.type = 'module';
    script.src = APP_ENTRY;
    (document.querySelector('body') || document.documentElement).appendChild(script);
  }

  // Direct login (Pages origin, or any origin Cosmic allows).
  async function loginDirect(username, password) {
    const res = await fetch(API + '/api/accounts/login', {
      method: 'POST',
      headers: headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ username, password }),
      cache: 'no-store',
      credentials: 'omit',
      signal: AbortSignal.timeout(15000)
    });
    const type = (res.headers.get('content-type') || '').toLowerCase();
    const data = type.includes('application/json') ? await res.json().catch(() => ({})) : {};
    return { status: res.status, data };
  }

  // Login through the Cosmic-hosted bridge page (used on the CDN origin).
  function loginViaBridge(username, password) {
    return new Promise((resolve, reject) => {
      const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)))
        .map(n => n.toString(16).padStart(2, '0')).join('');
      const frame = document.createElement('iframe');
      frame.setAttribute('aria-hidden', 'true');
      frame.style.cssText = 'position:absolute;width:0;height:0;border:0;visibility:hidden';
      let done = false;
      const finish = (fn, value) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        window.removeEventListener('message', onMessage);
        frame.remove();
        fn(value);
      };
      const onMessage = event => {
        if (event.origin !== new URL(BRIDGE_URL).origin || event.source !== frame.contentWindow) return;
        const d = event.data;
        if (!d || d.type !== 'cosmic-pr-xy:login-result' || d.nonce !== nonce) return;
        finish(resolve, { status: d.status || 0, data: d.data || {} });
      };
      const timer = setTimeout(() => finish(reject, new Error('bridge-timeout')), 20000);
      frame.onerror = () => finish(reject, new Error('bridge-unavailable'));
      window.addEventListener('message', onMessage);
      frame.onload = () => {
        frame.contentWindow.postMessage({
          type: 'cosmic-pr-xy:login',
          nonce,
          username,
          password,
          device: deviceId()
        }, new URL(BRIDGE_URL).origin);
      };
      frame.src = BRIDGE_URL;
      document.body.appendChild(frame);
    });
  }

  // 'ok' | 'invalid' | 'unknown'
  async function verify(account) {
    try {
      const res = await fetch(API + '/api/cosmic-profile?username=' + encodeURIComponent(account.username), {
        method: 'GET',
        headers: headers({ Authorization: 'Bearer ' + account.token }),
        cache: 'no-store',
        credentials: 'omit',
        signal: AbortSignal.timeout(8000)
      });
      if (res.ok) return 'ok';
      return res.status === 401 || res.status === 403 ? 'invalid' : 'unknown';
    } catch (_) {
      return 'unknown';
    }
  }

  async function start() {
    if (IS_CDN) return;
    const account = savedAccount();
    if (!account) return;
    say('Checking your Cosmic session…');
    const result = await verify(account);
    if (result === 'ok') return openPrxy();
    if (result === 'invalid') {
      clearAccount();
      say('Your Cosmic session has ended. Log in again.');
    } else {
      say('Could not reach Cosmic to check your session. Try again.');
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const username = form.elements.username.value.normalize('NFC').trim();
    const password = form.elements.password.value;
    if (!username || !password) {
      say('Enter your Cosmic username and password.');
      return;
    }
    submit.disabled = true;
    say('Logging in with Cosmic…');
    try {
      const { status, data } = IS_CDN
        ? await loginViaBridge(username, password)
        : await loginDirect(username, password);
      if (data.pending === true) {
        say('This browser is waiting for approval from the Cosmic owner. Log in again after it is approved.');
        return;
      }
      if (status === 0 || !data.account_token) {
        say(ERRORS[data.error || data.code] || 'Login failed. Check your username and password.');
        return;
      }
      const name = String(data.username || username);
      if (IS_CDN) {
        memorySession = { username: name, token: String(data.account_token) };
      } else {
        localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ username: name, account_token: String(data.account_token) }));
        localStorage.setItem(CURRENT_USER_KEY, name);
      }
      form.elements.password.value = '';
      openPrxy();
    } catch (error) {
      const code = error && error.message;
      say(ERRORS[code] || 'Could not reach Cosmic. Check your connection and try again.');
    } finally {
      submit.disabled = false;
    }
  });

  start();
})();
