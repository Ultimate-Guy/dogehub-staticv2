/*
 * Cosmic Pr-xy gate.
 *
 * Cosmic Pr-xy only opens inside Cosmic's own app wrapper, which needs a Cosmic
 * session on the Cosmic origin. This page cannot pass that session across
 * origins, so the gate does not take a password. It shows one button that opens
 * Cosmic's Apps page in the same tab. The user signs in on Cosmic and launches
 * Cosmic Pr-xy from there.
 *
 * Nothing is stored by this page.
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
  const COSMIC_APPS = API + '/apps/apps.html';
  const ACCOUNT_KEY = 'cosmicCloudAccountV1';
  const CURRENT_USER_KEY = 'cosmicCurrentUserV1';

  const gate = document.getElementById('cosmic-gate');
  const form = document.getElementById('cg-form');
  const message = document.getElementById('cg-message');
  if (!gate || !form || !message) return;

  // Remove any Cosmic token this page stored earlier. It is no longer used here.
  try {
    localStorage.removeItem(ACCOUNT_KEY);
    localStorage.removeItem(CURRENT_USER_KEY);
  } catch (_) {}

  form.hidden = true;
  const link = document.createElement('a');
  link.href = COSMIC_APPS;
  link.textContent = 'Continue with Cosmic';
  link.className = 'cg-primary';
  link.style.cssText = 'display:block;text-align:center;text-decoration:none;box-sizing:border-box;padding:13px;border-radius:12px;background:linear-gradient(135deg,#12a8c9,#356de6 72%,#6554dc);color:#fff;font-weight:800;margin-top:6px';
  form.parentNode.insertBefore(link, form.nextSibling);
  message.textContent = 'Sign in on Cosmic to open Cosmic Pr-xy. Your password is not entered on this page.';
})();
