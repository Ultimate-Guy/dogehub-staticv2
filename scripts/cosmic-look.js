/*
 * Cosmic look for the Pr-xy engine. Cosmetic only: it does not change how the
 * engine works.
 *  - Applies cosmic-theme.css (it was stored but never inserted before).
 *  - Renames the brand text "dogeub" to "Cosmic Pr-xy" and the page title.
 *  - Hides the Discord, Bookmarks, Support us and Disable Ads items.
 * Hiding an item does not turn off anything the engine does. The engine's own
 * code is not modified.
 */
(() => {
  'use strict';
  if (window.__COSMIC_LOOK__) return;
  window.__COSMIC_LOOK__ = true;

  const HIDE_LABELS = ['Discord', 'Bookmarks', 'Support us', 'Disable Ads'];
  const BRAND_FROM = 'dogeub';
  const BRAND_TO = 'Cosmic Pr-xy';
  const HIDE_ATTR = 'data-cosmic-hidden';

  function applyTheme() {
    const css = typeof window.__COSMIC_THEME_CSS__ === 'string' ? window.__COSMIC_THEME_CSS__ : '';
    if (!css || document.getElementById('cosmic-theme-style')) return;
    const style = document.createElement('style');
    style.id = 'cosmic-theme-style';
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  }

  // Hide the item that holds a label, but not a larger container that holds other items.
  function hideLabelItem(el, label) {
    let target = el;
    while (target.parentElement && target.parentElement.textContent.trim() === label
           && target.parentElement !== document.body) {
      target = target.parentElement;
    }
    target.setAttribute(HIDE_ATTR, '1');
  }

  function tidy() {
    if (!document.body) return;
    const style = document.createElement('style');
    style.id = 'cosmic-hide-style';
    if (!document.getElementById(style.id)) {
      style.textContent = '[' + HIDE_ATTR + ']{display:none !important}';
      (document.head || document.documentElement).appendChild(style);
    }

    for (const el of document.body.querySelectorAll('*')) {
      if (el.children.length !== 0 || el.hasAttribute(HIDE_ATTR)) continue;
      const text = el.textContent.trim();
      if (HIDE_LABELS.includes(text)) hideLabelItem(el, text);
    }

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const pending = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.nodeValue.trim().toLowerCase() === BRAND_FROM) pending.push(node);
    }
    for (const node of pending) {
      node.nodeValue = node.nodeValue.replace(/dogeub/i, BRAND_TO);
    }

    if (document.title !== BRAND_TO) document.title = BRAND_TO;
  }

  // Block links that go to known ad hosts, including ones opened in a new tab.
  const AD_HOST = /(^|\.)(overhearappointdare\.com|popads\.net|popcash\.net|propellerads\.com|adsterra\.com|monetag\.com|exoclick\.com|onclickads\.net|juicyads\.com|trafficjunky\.net|hilltopads\.net|adcash\.com|clickadu\.com)$/i;
  document.addEventListener('click', (event) => {
    const link = event.target && event.target.closest ? event.target.closest('a[href]') : null;
    if (!link) return;
    let host = '';
    try { host = new URL(link.href, location.href).hostname; } catch (_) {}
    if (AD_HOST.test(host)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);

  applyTheme();
  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    setTimeout(() => { queued = false; applyTheme(); tidy(); }, 50);
  }
  const start = () => {
    tidy();
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, characterData: true });
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
})();
