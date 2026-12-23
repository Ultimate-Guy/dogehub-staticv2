import assert from 'node:assert/strict';
import worker from './release-worker.mjs';
const env = { CDN_URL:'https://cdn.test/path?a=1&b=2', ALLOWED_EMBED_ORIGIN:'https://parent.test' };
const req=(method='GET')=>new Request('https://worker.test/',{method});
const result=await worker.fetch(req(),env);
assert.equal(result.status,200);
const csp=result.headers.get('content-security-policy');
assert.ok(csp.includes('frame-ancestors https://parent.test;'));
assert.ok(csp.includes('frame-src https://cdn.test;'));
assert.equal(result.headers.get('x-frame-options'),null);
assert.equal(result.headers.get('cache-control'),'no-store');
const html=await result.text();
assert.match(html,/src="https:\/\/cdn\.test\/path\?a=1&amp;b=2&amp;cosmic_release=1965124320f6088bd3ecc770ac8fe7a466c172b2&amp;cosmic_wrapper_return=https%3A%2F%2Fworker\.test%2F"/);
assert.equal(result.headers.get('referrer-policy'),'strict-origin-when-cross-origin');
assert.equal((await worker.fetch(req('HEAD'),env)).status,200);
assert.equal((await worker.fetch(req('POST'),env)).status,405);
for (const invalid of [
  {}, {...env, CDN_URL:'javascript:alert(1)'}, {...env, CDN_URL:'https://name:pw@cdn.test/'},
  {...env, ALLOWED_EMBED_ORIGIN:'https://parent.test/a'},
  {...env, ALLOWED_EMBED_ORIGIN:'https://parent.test/?x=1'},
  {...env, ALLOWED_EMBED_ORIGIN:'https://name:pw@parent.test/'},
  {...env, ALLOWED_EMBED_ORIGIN:'https://parent.test/;frame-ancestors *'},
  {...env, ALLOWED_EMBED_ORIGIN:'http://parent.test'}
]) assert.equal((await worker.fetch(req(),invalid)).status,503);
console.log('PASS: configuration validation, embedding policy, escaping, methods, and no-store');
