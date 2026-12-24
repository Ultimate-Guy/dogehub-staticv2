import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import worker from './release-worker.mjs';
const sha='a'.repeat(40), sha2='b'.repeat(40);
const env={CDN_URL:'https://cdn.jsdelivr.net/gh/Ultimate-Guy/dogehub-staticv2@main/index.svg',ALLOWED_EMBED_ORIGIN:'https://parent.test'};
const req=(method='GET')=>new Request('https://worker.test/',{method});
let version=sha, refsDown=false, apiDown=false, cdnDown=false, pinnedMismatch=false, fallbackMismatch=false;
globalThis.fetch=async input=>{
  const url=new URL(String(input));
  if(url.hostname==='github.com') {
    if(refsDown) throw new Error('git ref unavailable');
    return new Response('0040'+version+' refs/heads/main\n');
  }
  if(url.hostname==='api.github.com') {
    if(apiDown) throw new Error('API unavailable');
    return Response.json({sha:version});
  }
  if(url.hostname!=='cdn.jsdelivr.net' || cdnDown) throw new Error('CDN unavailable');
  if(url.pathname.includes('@main/')) {
    if(url.searchParams.get('cosmic_release')?.startsWith('content-') && fallbackMismatch) return new Response('different');
    return new Response('launcher');
  }
  if(url.pathname.includes('@'+version+'/')) return new Response(pinnedMismatch?'different':'launcher');
  throw new Error('unexpected fetch');
};
let result=await worker.fetch(req(),env);
assert.equal(result.status,200);assert.equal(result.headers.get('x-dogehub-release-mode'),'verified');
const csp=result.headers.get('content-security-policy');
assert.ok(csp.includes("frame-ancestors 'self' https://parent.test;"));assert.ok(csp.includes("frame-src 'self' https://cdn.jsdelivr.net;"));
assert.equal(result.headers.get('x-frame-options'),null);assert.equal(result.headers.get('cache-control'),'no-store');
let html=await result.text();assert.ok(html.includes('cosmic_release='+sha+'&amp;cosmic_wrapper_return=https%3A%2F%2Fworker.test%2F'));
assert.match(html,/sandbox="allow-scripts allow-same-origin allow-top-navigation-by-user-activation allow-forms"/);
assert.doesNotMatch(html,/allow-popups|allow-top-navigation(?:[ "])/);
assert.equal(result.headers.get('referrer-policy'),'strict-origin-when-cross-origin');
assert.equal((await worker.fetch(req('HEAD'),env)).status,200);assert.equal((await worker.fetch(req('POST'),env)).status,405);
const shell=await worker.fetch(new Request('https://worker.test/?cosmic_cloak_shell=1'),env);assert.ok((await shell.text()).includes('&amp;cosmic_cloak_shell=1'),'shell marker must reach launcher');
version=sha2;result=await worker.fetch(req(),env);assert.ok((await result.text()).includes('cosmic_release='+sha2),'new main is automatic');
refsDown=true;result=await worker.fetch(req(),env);assert.equal(result.headers.get('x-dogehub-release-mode'),'verified','GitHub API is an independent ref fallback');
apiDown=true;result=await worker.fetch(req(),env);assert.equal(result.status,200);assert.equal(result.headers.get('x-dogehub-release-mode'),'content-fallback');
const digest=createHash('sha256').update('launcher').digest('hex');assert.ok((await result.text()).includes('cosmic_release=content-'+digest),'fallback keys the actual launcher bytes');
refsDown=false;apiDown=false;pinnedMismatch=true;result=await worker.fetch(req(),env);assert.equal(result.headers.get('x-dogehub-release-mode'),'content-fallback','do not pretend a mismatched commit is verified');
fallbackMismatch=true;assert.equal((await worker.fetch(req(),env)).status,503,'do not serve inconsistent fallback bytes');
fallbackMismatch=false;cdnDown=true;assert.equal((await worker.fetch(req(),env)).status,503,'unavailable CDN still fails safely');cdnDown=false;
for(const invalid of [{},{...env,CDN_URL:'javascript:alert(1)'},{...env,CDN_URL:'https://cdn.test/index.svg'},{...env,ALLOWED_EMBED_ORIGIN:'https://parent.test/a'},{...env,ALLOWED_EMBED_ORIGIN:'https://parent.test/?x=1'},{...env,ALLOWED_EMBED_ORIGIN:'https://name:pw@parent.test/'},{...env,ALLOWED_EMBED_ORIGIN:'http://parent.test'}])assert.equal((await worker.fetch(req(),invalid)).status,503);
console.log('PASS: verified release, GitHub alternative, content fallback, CDN failure, CSP and methods');
