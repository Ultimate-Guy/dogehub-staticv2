// Cloudflare Worker module. Configure these as Worker secrets:
//   CDN_URL               complete HTTPS URL for the embedded launcher
//   ALLOWED_EMBED_ORIGIN  one HTTPS origin permitted to embed this Worker
// Browser-visible iframe URLs and response headers cannot be kept secret.

// Example verified SHA only. Update to the newly verified main SHA before deploy.
// The @main path still follows main; this value is a browser cache key, not a pin.
const DOGEHUB_RELEASE = '1965124320f6088bd3ecc770ac8fe7a466c172b2';

function loadConfig(env) {
  if (typeof env.CDN_URL !== 'string' || typeof env.ALLOWED_EMBED_ORIGIN !== 'string') return null;
  try {
    const target = new URL(env.CDN_URL.trim());
    const parent = new URL(env.ALLOWED_EMBED_ORIGIN.trim());
    if (target.protocol !== 'https:' || target.username || target.password) return null;
    if (parent.protocol !== 'https:' || parent.username || parent.password ||
        parent.pathname !== '/' || parent.search || parent.hash || parent.origin === 'null') return null;
    return { target: target.href, targetOrigin: target.origin, parentOrigin: parent.origin };
  } catch { return null; }
}

function escapeAttribute(value) {
  return value.replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}

export default {
  async fetch(request, env) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' } });
    }
    const config = loadConfig(env);
    if (!config) return new Response('Frame configuration unavailable', { status: 503, headers: { 'Cache-Control': 'no-store' } });
    // The CDN gate verifies this hint against its actual parent referrer.
    // Cosmic's login must also independently allowlist this exact return URL.
    const target = new URL(config.target);
    target.searchParams.set('cosmic_release', DOGEHUB_RELEASE);
    target.searchParams.set('cosmic_wrapper_return', new URL('/', request.url).href);
    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>App</title><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#070d16}iframe{display:block;width:100%;height:100%;border:0}</style></head>
<body><iframe title="App" src="${escapeAttribute(target.href)}" sandbox="allow-scripts allow-same-origin allow-top-navigation-by-user-activation"></iframe></body></html>`;
    return new Response(request.method === 'HEAD' ? null : html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        // Pass only this wrapper's origin to the cross-origin launcher.
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; frame-src ${config.targetOrigin}; frame-ancestors ${config.parentOrigin}; base-uri 'none'; form-action 'none'`
      }
    });
  }
};
