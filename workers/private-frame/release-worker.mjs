// Configure CDN_URL and ALLOWED_EMBED_ORIGIN as Worker secrets. Browser-visible
// frame URLs and headers are not secret. This Worker has no embedded credentials.
const CDN = 'https://cdn.jsdelivr.net/gh/Ultimate-Guy/dogehub-staticv2@main/index.svg';
const COMMITS = 'https://api.github.com/repos/Ultimate-Guy/dogehub-staticv2/commits/main';
const CACHE_KEY = 'https://dogehub-release-cache.invalid/verified-main';
const TTL_MS = 60_000;

// Only the launcher iframe can request a fixed about:blank shell, and only
// while the browser reports an active user gesture. It cannot choose a URL.
const HANDOFF_SCRIPT = `(() => {
  const frame = document.getElementById('appframe');
  addEventListener('message', event => {
    if (event.source !== frame.contentWindow || event.origin !== 'https://cdn.jsdelivr.net' ||
        event.data?.type !== 'dogehub-open-blank' || !navigator.userActivation?.isActive) return;
    let opened = false;
    try {
      const win = window.open('about:blank', '_blank');
      if (win) {
        win.opener = null;
        const doc = win.document;
        doc.title = 'Cosmic Pr-xy';
        const style = doc.createElement('style');
        style.textContent = 'html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#070d16}iframe{display:block;width:100%;height:100%;border:0}';
        doc.head.appendChild(style);
        const child = doc.createElement('iframe');
        child.title = 'App';
        child.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-top-navigation-by-user-activation allow-forms');
        child.src = frame.src;
        doc.body.appendChild(child);
        opened = true;
      }
    } catch (_) { /* Browser popup policy can deny the request. */ }
    event.source.postMessage({type:'dogehub-open-blank-result', opened}, event.origin);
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

async function verifiedRelease() {
  const cache = globalThis.caches?.default;
  let stored = null;
  try {
    const response = await cache?.match(CACHE_KEY);
    if (response) {
      const record = await response.json();
      if (/^[a-f0-9]{40}$/.test(record.sha) && Number.isFinite(record.time) && record.time <= Date.now()) stored = record;
    }
  } catch { /* Cache is optional. */ }
  if (stored && Date.now() - stored.time < TTL_MS) return stored.sha;
  try {
    const commitResponse = await checkedFetch(COMMITS, {headers:{'User-Agent':'DogeHub-release-check','Accept':'application/vnd.github+json'}});
    const {sha} = await commitResponse.json();
    if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error('invalid release SHA');
    const keyed = new URL(CDN); keyed.searchParams.set('cosmic_release', sha);
    const immutable = CDN.replace('@main/', '@' + sha + '/');
    const [main, pinned] = await Promise.all([checkedFetch(keyed.href), checkedFetch(immutable)]);
    const [a,b] = await Promise.all([main.arrayBuffer(),pinned.arrayBuffer()]);
    if (!a.byteLength || a.byteLength > 2_000_000 || a.byteLength !== b.byteLength) throw new Error('release size mismatch');
    const one = new Uint8Array(a), two = new Uint8Array(b);
    if (one.some((value, index) => value !== two[index])) throw new Error('release bytes mismatch');
    try { await cache?.put(CACHE_KEY, new Response(JSON.stringify({sha,time:Date.now()}), {headers:{'Cache-Control':'public, max-age=86400','Content-Type':'application/json'}})); } catch { /* Verification itself succeeded. */ }
    return sha;
  } catch {
    // An old SHA on an @main URL is not a pin: never claim it still matches.
    return null;
  }
}

export default {
  async fetch(request, env) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' } });
    }
    const config = loadConfig(env);
    if (!config) return new Response('Frame configuration unavailable', { status: 503, headers: { 'Cache-Control': 'no-store' } });
    const release = await verifiedRelease();
    if (!release) return new Response('Release verification temporarily unavailable', { status: 503, headers: { 'Cache-Control': 'no-store' } });
    const target = new URL(config.target);
    target.searchParams.set('cosmic_release', release);
    target.searchParams.set('cosmic_wrapper_return', new URL('/', request.url).href);
    const hash = await scriptHash(HANDOFF_SCRIPT);
    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>App</title><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#070d16}iframe{display:block;width:100%;height:100%;border:0}</style></head>
<body><iframe id="appframe" title="App" src="${escapeAttribute(target.href)}" sandbox="allow-scripts allow-same-origin allow-top-navigation-by-user-activation allow-forms"></iframe><script>${HANDOFF_SCRIPT}</script></body></html>`;
    return new Response(request.method === 'HEAD' ? null : html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Content-Security-Policy': `default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; frame-src ${config.targetOrigin}; frame-ancestors ${config.parentOrigin}; base-uri 'none'; form-action 'none'`
      }
    });
  }
};
