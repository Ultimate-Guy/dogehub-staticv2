// STAGING ONLY. The builder replaces both markers with a pinned manifest and
// a private exact origin. Never bind this Worker to a production route.
const MANIFEST = /*STAGING_MANIFEST*/;
const ORIGIN = /*STAGING_ASSET_ORIGIN*/;
export default {
  async fetch(request, env) {
    if (!['GET', 'HEAD'].includes(request.method)) return new Response('Method not allowed', {status:405, headers:{Allow:'GET, HEAD','Cache-Control':'no-store'}});
    const url = new URL(request.url);
    if (url.origin !== ORIGIN || url.pathname.includes('%') || url.pathname.includes('//')) return new Response('Not found', {status:404,headers:{'Cache-Control':'no-store'}});
    const name = url.pathname.slice(1);
    if (!Object.hasOwn(MANIFEST, name) || !env.ASSETS || typeof env.ASSETS.fetch !== 'function') return new Response('Not found', {status:404,headers:{'Cache-Control':'no-store'}});
    const response = await env.ASSETS.fetch(new Request(ORIGIN + '/' + name));
    if (!response.ok || response.redirected) return new Response('Staging asset unavailable', {status:503,headers:{'Cache-Control':'no-store'}});
    const advertised = Number(response.headers.get('Content-Length'));
    if (Number.isFinite(advertised) && advertised > 10_000_000) return new Response('Staging asset too large', {status:503,headers:{'Cache-Control':'no-store'}});
    const data = await response.arrayBuffer();
    if (data.byteLength > 10_000_000) return new Response('Staging asset too large', {status:503,headers:{'Cache-Control':'no-store'}});
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
    const actual = [...hash].map(x=>x.toString(16).padStart(2,'0')).join('');
    if (actual !== MANIFEST[name]) return new Response('Staging asset verification failed', {status:503,headers:{'Cache-Control':'no-store'}});
    const headers = new Headers(response.headers);
    headers.delete('Content-Encoding'); headers.delete('Content-Length'); headers.delete('Transfer-Encoding');
    headers.set('Cache-Control','no-store'); headers.set('X-Content-Type-Options','nosniff');
    return new Response(request.method==='HEAD'?null:data,{status:200,headers});
  }
};
