import assert from 'node:assert/strict';
import worker from '../workers/private-frame/release-worker.mjs';
const env={CDN_URL:'https://cdn.jsdelivr.net/gh/Ultimate-Guy/dogehub-staticv2@main/index.svg',ALLOWED_EMBED_ORIGIN:'https://parent.test'};
const r=await worker.fetch(new Request('https://worker.test/'),env);
assert.equal(r.status,200,'GitHub and both jsDelivr release bytes must be reachable and match');
const body=await r.text();assert.match(body,/cosmic_release=[a-f0-9]{40}/);console.log('PASS: live main SHA and jsDelivr release bytes verified');
