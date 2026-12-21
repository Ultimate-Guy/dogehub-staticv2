// Verify that the production engine assets match the published package. The
// launcher's separate config intentionally remains project-specific.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const pkg=new URL('../node_modules/@titaniumnetwork-dev/ultraviolet/',import.meta.url);
const meta=JSON.parse(await readFile(new URL('package.json',pkg),'utf8'));
assert.equal(meta.version,'3.2.10');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
for(const [local,upstream] of [
  ['q/a.js','dist/uv.handler.js'],['q/b.js','dist/uv.client.js'],
  ['q/c.js','dist/uv.bundle.js'],['q/d.js','dist/uv.sw.js']
]) {
  const actual=await readFile(new URL('../../../'+local,import.meta.url));
  const expected=await readFile(new URL(upstream,pkg));
  assert.equal(digest(actual),digest(expected),`${local} differs from the published 3.2.10 asset`);
}
console.log('PASS: all four production ultra-violet engine assets match the published 3.2.10 package.');
