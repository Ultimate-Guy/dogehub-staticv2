// Configure CDN_URL and ALLOWED_EMBED_ORIGIN as Worker secrets. Browser-visible
// frame URLs and headers are not secret. This Worker has no embedded credentials.
const CDN = 'https://cdn.jsdelivr.net/gh/Ultimate-Guy/dogehub-staticv2@main/index.svg';
const REFS = 'https://github.com/Ultimate-Guy/dogehub-staticv2/info/refs?service=git-upload-pack';
const API = 'https://api.github.com/repos/Ultimate-Guy/dogehub-staticv2/commits/main';

// The launcher can request only the two fixed shell types. The original tab
// is never redirected until a signed-in launcher in the new shell is ready.
const HANDOFF_SCRIPT = `(() => {
  const frame = document.getElementById('appframe');
  const isShell = new URL(location.href).searchParams.get('cosmic_cloak_shell') === '1';
  const allowedParent = /*PARENT_ORIGIN*/;
  let pending = false, relayId = null, relayTimer = null;
  function reply(status) {
    frame.contentWindow.postMessage({type:'dogehub-cloak-result', status}, 'https://cdn.jsdelivr.net');
  }
  addEventListener('message', event => {
    if (event.source === window.parent && window.parent !== window && event.origin === allowedParent &&
        event.data?.type === 'dogehub-cloak-parent-result' && relayId && event.data.requestId === relayId &&
        ['prompted','cancelled','blocked','failed','navigation-blocked'].includes(event.data.status)) {
      clearTimeout(relayTimer); relayTimer = null;
      if (event.data.status !== 'prompted') { relayId = null; pending = false; }
      else relayTimer = setTimeout(() => { relayId = null; pending = false; reply('parent-unavailable'); }, 120000);
      reply(event.data.status);
      return;
    }
    if (event.source !== frame.contentWindow || event.origin !== 'https://cdn.jsdelivr.net') return;
    if (event.data?.type === 'dogehub-cloak-app-ready' && isShell) {
      document.documentElement.dataset.dogehubCloakReady = '1';
      if (window.parent !== window) {
        const ready = {type:'dogehub-cloak-shell-ready'};
        window.parent.postMessage(ready, allowedParent);
        if (allowedParent !== location.origin) window.parent.postMessage(ready, location.origin);
      }
      return;
    }
    if (event.data?.type !== 'dogehub-auto-cloak' || isShell || pending ||
        !['blank','blob'].includes(event.data.mode)) return;
    if (window.parent !== window) {
      pending = true;
      relayId = crypto.randomUUID();
      window.parent.postMessage({type:'dogehub-cloak-parent-request', requestId:relayId, mode:event.data.mode}, allowedParent);
      relayTimer = setTimeout(() => { relayId = null; pending = false; reply('parent-unavailable'); }, 3000);
      return;
    }
    if (!navigator.userActivation?.isActive) { reply('blocked'); return; }
    let popup = null, blobUrl = null, timer = null;
    const fail = () => {
      if (timer !== null) clearInterval(timer);
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      try { popup?.close(); } catch (_) {}
      pending = false;
      reply('failed');
    };
    try {
      popup = window.open('about:blank', '_blank');
      if (!popup || popup.closed) { reply('blocked'); return; }
      pending = true;
      const wrapper = new URL('/', location.href);
      wrapper.searchParams.set('cosmic_cloak_shell', '1');
      const sandbox = 'allow-scripts allow-same-origin allow-top-navigation-by-user-activation allow-forms';
      if (event.data.mode === 'blank') {
        const doc = popup.document;
        doc.title = 'Cosmic Pr-xy';
        const style = doc.createElement('style');
        style.textContent = 'html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#070d16}iframe{display:block;width:100%;height:100%;border:0}';
        doc.head.appendChild(style);
        const child = doc.createElement('iframe');
        child.id = 'dogehub-cloak-frame'; child.title = 'App';
        child.setAttribute('sandbox', sandbox); child.src = wrapper.href;
        doc.body.appendChild(child);
      } else {
        const safeUrl = wrapper.href.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
        const html = '<!doctype html><html><head><meta charset="utf-8"><title>Cosmic Pr-xy</title>' +
          '<style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#070d16}iframe{display:block;width:100%;height:100%;border:0}</style></head>' +
          '<body><iframe id="dogehub-cloak-frame" title="App" sandbox="' + sandbox + '" src="' + safeUrl + '"></iframe></body></html>';
        blobUrl = URL.createObjectURL(new Blob([html], {type:'text/html'}));
        popup.location.replace(blobUrl);
      }
      const started = Date.now();
      timer = setInterval(() => {
        try {
          if (popup.closed || Date.now() - started > 20000) { fail(); return; }
          const doc = popup.document;
          const child = doc.getElementById('dogehub-cloak-frame');
          if (!child || child.contentDocument?.documentElement?.dataset.dogehubCloakReady !== '1') return;
          clearInterval(timer); timer = null;
          if (blobUrl) { URL.revokeObjectURL(blobUrl); blobUrl = null; }
          try { popup.opener = null; } catch (_) {}
          pending = false;
          try {
            window.top.location.replace('https://www.google.com/');
            // If a browser silently ignores navigation, offer a user gesture.
            setTimeout(() => reply('navigation-blocked'), 1500);
          } catch (_) {
            reply('navigation-blocked');
          }
        } catch (_) {
          // The popup may still be committing its initial blob navigation.
          if (Date.now() - started > 20000) fail();
        }
      }, 100);
    } catch (_) { fail(); }
  });
})();`;

async function scriptHash(script) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(script)));
  return btoa(String.fromCharCode(...hash));
}

function loadConfig(env) {
  if (typeof env.CDN_URL !== 'string' || typeof env.ALLOWED_EMBED_ORIGIN !== 'string') return null;
  try {
    const target = new URL(env.CDN_URL.trim());
    const parent = new URL(env.ALLOWED_EMBED_ORIGIN.trim());
    // Release verification applies only to the reviewed stable launcher.
    if (target.href !== CDN) return null;
    if (parent.protocol !== 'https:' || parent.username || parent.password ||
        parent.pathname !== '/' || parent.search || parent.hash || parent.origin === 'null') return null;
    return { target: target.href, targetOrigin: target.origin, parentOrigin: parent.origin };
  } catch { return null; }
}

function escapeAttribute(value) {
  return value.replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}

async function checkedFetch(url, options = {}) {
  const response = await fetch(url, {...options, signal: AbortSignal.timeout(8000)});
  if (!response.ok) throw new Error('release upstream unavailable');
  return response;
}

function releaseUrl(key, returnTo) {
  const target = new URL(CDN);
  target.searchParams.set('cosmic_release', key);
  target.searchParams.set('cosmic_wrapper_return', returnTo);
  return target;
}

async function bytes(url) {
  const response = await checkedFetch(url);
  const result = await response.arrayBuffer();
  if (!result.byteLength || result.byteLength > 2_000_000) throw new Error('invalid launcher size');
  return new Uint8Array(result);
}

function equalBytes(a, b) {
  return a.length === b.length && !a.some((value, index) => value !== b[index]);
}

async function gitRef() {
  const response = await checkedFetch(REFS, {headers:{'User-Agent':'DogeHub-release-check','Cache-Control':'no-cache'}});
  const text = await response.text();
  if (text.length > 1_000_000) throw new Error('ref advertisement too large');
  const matches = [...text.matchAll(/([a-f0-9]{40}) refs\/heads\/main(?:\x00|\n|$)/g)];
  if (matches.length !== 1) throw new Error('invalid main ref');
  return matches[0][1];
}

async function apiRef() {
  const response = await checkedFetch(API, {headers:{'User-Agent':'DogeHub-release-check','Accept':'application/vnd.github+json','Cache-Control':'no-cache'}});
  const {sha} = await response.json();
  if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error('invalid main ref');
  return sha;
}

async function verifiedRelease(returnTo) {
  const sha = await Promise.any([gitRef(), apiRef()]);
  const target = releaseUrl(sha, returnTo);
  const immutable = CDN.replace('@main/', '@' + sha + '/');
  const [main, pinned] = await Promise.all([bytes(target.href), bytes(immutable)]);
  if (!equalBytes(main, pinned)) throw new Error('release bytes mismatch');
  return {key:sha, mode:'verified'};
}

async function contentRelease(returnTo) {
  // If the commit service is unavailable, use a fresh, content-addressed key
  // rather than strand users or pretend an unverified Git SHA was verified.
  const probe = new URL(CDN);
  probe.searchParams.set('cosmic_probe', crypto.randomUUID());
  const content = await bytes(probe.href);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', content));
  const digest = [...hash].map(value => value.toString(16).padStart(2, '0')).join('');
  const key = 'content-' + digest;
  const served = await bytes(releaseUrl(key, returnTo).href);
  if (!equalBytes(content, served)) throw new Error('content fallback bytes mismatch');
  return {key, mode:'content-fallback'};
}

export default {
  async fetch(request, env) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' } });
    }
    const config = loadConfig(env);
    if (!config) return new Response('Frame configuration unavailable', { status: 503, headers: { 'Cache-Control': 'no-store' } });
    const returnTo = new URL('/', request.url).href;
    let release;
    try { release = await verifiedRelease(returnTo); }
    catch (_) {
      try { release = await contentRelease(returnTo); }
      catch (_) { return new Response('Launcher temporarily unavailable. Please try again.', { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
    }
    const target = releaseUrl(release.key, returnTo);
    if (new URL(request.url).searchParams.get('cosmic_cloak_shell') === '1') target.searchParams.set('cosmic_cloak_shell', '1');
    const handoffScript = HANDOFF_SCRIPT.replace('/*PARENT_ORIGIN*/', JSON.stringify(config.parentOrigin));
    const hash = await scriptHash(handoffScript);
    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>App</title><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#070d16}iframe{display:block;width:100%;height:100%;border:0}</style></head>
<body><iframe id="appframe" title="App" src="${escapeAttribute(target.href)}" sandbox="allow-scripts allow-same-origin allow-top-navigation-by-user-activation allow-forms"></iframe><script>${handoffScript}</script></body></html>`;
    return new Response(request.method === 'HEAD' ? null : html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-Dogehub-Release-Mode': release.mode,
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Content-Security-Policy': `default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; frame-src 'self' ${config.targetOrigin}; frame-ancestors 'self' ${config.parentOrigin}; base-uri 'none'; form-action 'none'`
      }
    });
  }
};
