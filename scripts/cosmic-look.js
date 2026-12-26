/*
 * Cosmic look for the Pr-xy engine. Cosmetic and popup guard only; the engine's
 * own code is not modified.
 *  - Applies cosmic-theme.css (blue and black).
 *  - Replaces the outlined logo image and the page title with a Cosmic wordmark.
 *  - Hides the bottom bar items, the Discord tile and the Games section.
 *  - Blocks popups: window.open is disabled and clicks on new-tab links are
 *    cancelled, so ad pages cannot open in a new tab.
 */
(() => {
  'use strict';
  if (window.__COSMIC_LOOK__) return;
  window.__COSMIC_LOOK__ = true;

  const BRAND = 'Cosmic Pr-xy';
  const HIDE_LABELS = ['Discord', 'Bookmarks', 'Support us', 'Disable Ads', 'Games'];
  const HIDE_ATTR = 'data-cosmic-hidden';
  const norm = (t) => String(t || '').replace(/[\s\u00a0\u200b]+/g, ' ').trim().toLowerCase();
  // Matched inside short leaf labels, so icons or extra spacing still match.
  const HIDE_PARTIAL = ['Support us', 'Disable Ads', 'Discord', 'Bookmarks'];
  const LOGO_SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" width="260" height="56" viewBox="0 0 260 56">' +
    '<text x="0" y="40" font-family="Inter,Segoe UI,Arial,sans-serif" font-size="34" font-weight="700" fill="#e6f4ff">Cosmic Pr-xy</text>' +
    '</svg>';
  const LOGO_URI = 'data:image/svg+xml;utf8,' + encodeURIComponent(LOGO_SVG);

  const AD_HOST = /(^|\.)(overhearappointdare\.com|fancapitalize\.com|popads\.net|popcash\.net|propellerads\.com|adsterra\.com|monetag\.com|exoclick\.com|onclickads\.net|juicyads\.com|trafficjunky\.net|hilltopads\.net|adcash\.com|clickadu\.com)$/i;

  function applyTheme() {
    const css = typeof window.__COSMIC_THEME_CSS__ === 'string' ? window.__COSMIC_THEME_CSS__ : '';
    if (!css || document.getElementById('cosmic-theme-style')) return;
    const style = document.createElement('style');
    style.id = 'cosmic-theme-style';
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  }

  // Popup guard. Nothing may open a new window from this page.
  const blockedOpen = function () { return null; };
  try { window.open = blockedOpen; } catch (_) {}
  document.addEventListener('click', (event) => {
    const link = event.target && event.target.closest ? event.target.closest('a[href]') : null;
    if (!link) return;
    let host = '';
    try { host = new URL(link.href, location.href).hostname; } catch (_) {}
    if (link.target === '_blank' || AD_HOST.test(host)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  document.addEventListener('auxclick', (event) => {
    if (event.target && event.target.closest && event.target.closest('a[href]')) event.preventDefault();
  }, true);

  // The Privacy setting is stored with the existing options. A popup opened
  // without user activation may be blocked; offer a retry without losing the
  // current tab rather than navigating it away prematurely.
  let cloakChecked = false;
  let cloakPrompt = null;
  function showCloakPrompt(mode, message, navigationOnly = false) {
    if (!document.body) return;
    cloakPrompt?.remove();
    const box = document.createElement('section');
    box.id = 'cosmic-cloak-prompt';
    box.setAttribute('aria-label', 'Auto Cloak');
    box.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:grid;place-content:center;gap:12px;padding:24px;background:#061638;color:#edf5ff;text-align:center;font:16px system-ui';
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.textContent = message;
    const button = document.createElement(navigationOnly ? 'a' : 'button');
    if (navigationOnly) { button.href = 'https://www.google.com/'; button.target = '_top'; }
    else { button.type = 'button'; button.addEventListener('click', e => { if (e.isTrusted) requestCloak(mode); }); }
    button.textContent = navigationOnly ? 'Continue to Google' : 'Open cloaked tab';
    button.style.cssText = 'cursor:pointer;padding:10px 16px;border:1px solid #67a6e8;border-radius:6px;background:#103c70;color:white;font:inherit;text-decoration:none';
    const cancel = document.createElement('button');
    cancel.type = 'button'; cancel.textContent = 'Continue here for now';
    cancel.style.cssText = 'cursor:pointer;padding:8px;border:0;background:transparent;color:#edf5ff;font:inherit';
    cancel.addEventListener('click', () => box.remove());
    box.append(status, button, cancel);
    document.body.appendChild(box);
    cloakPrompt = box;
  }

  function requestCloak(mode) {
    let origin;
    try {
      if (window.parent === window) throw new Error('no wrapper');
      const hinted = new URL(new URL(location.href).searchParams.get('cosmic_wrapper_return'));
      origin = new URL(document.referrer).origin;
      if (hinted.origin !== origin || hinted.pathname !== '/' || hinted.search || hinted.hash) throw new Error('untrusted wrapper');
    } catch (_) { showCloakPrompt(mode, 'Open this app from Cosmic to use Auto Cloak.'); return; }
    let settled = false;
    const handler = message => {
      if (message.source !== window.parent || message.origin !== origin || message.data?.type !== 'dogehub-cloak-result') return;
      if (message.data.status === 'prompted') { settled = true; cloakPrompt?.remove(); return; }
      settled = true; window.removeEventListener('message', handler);
      if (message.data.status === 'blocked') showCloakPrompt(mode, 'Your browser blocked the cloaked tab. Allow pop-ups, then try again.');
      else if (message.data.status === 'failed') showCloakPrompt(mode, 'The cloaked tab was not ready. Try again; this tab has not been redirected.');
      else if (message.data.status === 'parent-unavailable') showCloakPrompt(mode, 'Cosmic could not open a cloaked tab from this embedded view. Continue here or open the pr00xy directly.');
      else if (message.data.status === 'navigation-blocked') showCloakPrompt(mode, 'The cloaked tab is ready. Your browser blocked the automatic redirect.', true);
    };
    window.addEventListener('message', handler);
    window.parent.postMessage({type:'dogehub-auto-cloak', mode}, origin);
    setTimeout(() => {
      window.removeEventListener('message', handler);
      if (!settled) showCloakPrompt(mode, 'The cloaking handoff did not respond. The Worker may need an update.');
    }, 125000);
  }

  function maybeAutoCloak() {
    if (cloakChecked || !document.body || document.getElementById('cosmic-gate')) return;
    cloakChecked = true;
    if (window.__COSMIC_ALLOW_AUTO_CLOAK__ !== true || new URL(location.href).searchParams.get('cosmic_cloak_shell') === '1' || !window.indexedDB) return;
    try {
      const request = indexedDB.open('dub-opt');
      request.onerror = () => {};
      request.onsuccess = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('kv')) { db.close(); return; }
        const get = db.transaction('kv').objectStore('kv').get('options');
        get.onsuccess = () => {
          let options = get.result;
          try { if (typeof options === 'string') options = JSON.parse(options); } catch (_) { options = null; }
          const mode = options?.cosmicCloakMode;
          if (mode === 'blank' || mode === 'blob') requestCloak(mode);
        };
        get.onerror = () => {};
        get.transaction.oncomplete = () => db.close();
      };
    } catch (_) { /* Existing settings and the current tab stay intact. */ }
  }

  // Hide the item that holds a label, but not a larger container that holds other items.
  function hideLabelItem(el, label) {
    let target = el;
    while (target.parentElement && target.parentElement !== document.body
           && target.parentElement.textContent.trim() === label) {
      target = target.parentElement;
    }
    target.setAttribute(HIDE_ATTR, '1');
  }

  function swapLogos() {
    for (const img of document.querySelectorAll('img')) {
      const src = img.getAttribute('src') || '';
      if (/logo\.svg(\?|$)/i.test(src) && img.src !== LOGO_URI) {
        img.src = LOGO_URI;
        img.alt = BRAND;
      }
    }
  }

  function renameBrand() {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const pending = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (/dogeu?b/i.test(node.nodeValue)) pending.push(node);
    }
    for (const node of pending) node.nodeValue = node.nodeValue.replace(/dogeu?b(\s*[a-z]*)?/gi, BRAND);
    for (const el of document.querySelectorAll('[title],[aria-label],[alt]')) {
      for (const attr of ['title', 'aria-label', 'alt']) {
        const v = el.getAttribute(attr);
        if (v && /dogeu?b/i.test(v)) el.setAttribute(attr, v.replace(/dogeu?b/gi, BRAND));
      }
    }
    if (document.title !== BRAND) document.title = BRAND;
  }

  function tidy() {
    if (!document.body) return;
    maybeAutoCloak();
    if (!document.getElementById('cosmic-hide-style')) {
      const style = document.createElement('style');
      style.id = 'cosmic-hide-style';
      style.textContent = '[' + HIDE_ATTR + ']{display:none !important}';
      (document.head || document.documentElement).appendChild(style);
    }
    // A Games heading hides its whole section, including the game tiles.
    for (const h of document.body.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
      if (h.textContent.trim() !== 'Games' || h.hasAttribute(HIDE_ATTR)) continue;
      const box = h.closest('section,[role="region"]') || h.parentElement;
      if (box && box !== document.body) box.setAttribute(HIDE_ATTR, '1');
    }
    // The DogeHub Games link (exact text, may have an icon). Cosmic's back button is "← Games", so it doesn't match.
    for (const el of document.body.querySelectorAll('a,button,div,li,span')) {
      if (el.hasAttribute(HIDE_ATTR) || el.textContent.trim() !== 'Games') continue;
      const inner = [...el.querySelectorAll('*')].some((c) => c.textContent.trim() === 'Games');
      if (!inner) hideLabelItem(el, 'Games');
    }
    for (const el of document.body.querySelectorAll('*')) {
      if (el.closest('#cosmic-blank-settings') || el.children.length !== 0 || el.hasAttribute(HIDE_ATTR)) continue;
      const text = norm(el.textContent);
      // Games is an exact match, so Cosmic's "← Games" back button is kept.
      if (text === 'games') { hideLabelItem(el, el.textContent.trim()); continue; }
      const hit = HIDE_PARTIAL.find((label) => text.includes(label.toLowerCase()));
      if (hit && text.length <= hit.length + 24) hideLabelItem(el, el.textContent.trim());
    }
    // Bottom bar: any fixed-position bar at the bottom that carries these labels.
    for (const el of document.body.querySelectorAll('div,footer,nav,section,aside')) {
      if (el.id === 'cosmic-blank-settings' || el.closest('#cosmic-blank-settings') || el.hasAttribute(HIDE_ATTR)) continue;
      const cs = getComputedStyle(el);
      if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
      const text = norm(el.textContent);
      if (HIDE_PARTIAL.some((label) => text.includes(label.toLowerCase()))) el.setAttribute(HIDE_ATTR, '1');
    }
    swapLogos();
    renameBrand();
  }

  applyTheme();
  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    setTimeout(() => { queued = false; applyTheme(); tidy(); }, 50);
  }
  // Watch the whole document, not one body element: the engine can replace
  // the body after it loads. A timer re-checks in case a change is missed.
  const start = () => {
    if (window.__COSMIC_LOOK_RAN__) return;
    window.__COSMIC_LOOK_RAN__ = true;
    tidy();
    new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['src', 'title', 'aria-label', 'alt'] });
    setInterval(() => { applyTheme(); tidy(); }, 1500);
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
  setTimeout(start, 3000);
})();
