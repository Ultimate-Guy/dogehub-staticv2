// Rebuild or check the checked-in launcher adapter and upstream runtime files.
// Run npm ci in experiments/scramjet-2 first, then node scripts/build-sj2.mjs
// (add --check in CI). The package lock pins all upstream dependencies.
import {createRequire} from 'node:module';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
process.chdir(root);
const require=createRequire(resolve(root,'experiments/scramjet-2/package.json'));
const esbuild=require('esbuild');
const check=process.argv.includes('--check');
const built=await esbuild.build({entryPoints:['experiments/scramjet-2/launcher-adapter.js'],bundle:true,format:'esm',target:'es2020',outfile:'sj2/adapter.js',write:false,logLevel:'silent'});
const modules='experiments/scramjet-2/node_modules/@mercuryworkshop';
const files=[
  ['sj2/adapter.js',built.outputFiles[0].contents],
  ...await Promise.all([
    ['sj2/scramjet.js',`${modules}/scramjet/dist/scramjet.js`],
    ['sj2/scramjet.wasm',`${modules}/scramjet/dist/scramjet.wasm`],
    ...['controller.api.js','controller.inject.js','controller.sw.js'].map(name=>[`sj2/${name}`,`${modules}/scramjet-controller/dist/${name}`])
  ].map(async ([dest,src])=>[dest,await readFile(src)]))
];
for(const [dest,bytes] of files) {
  if(check) {
    const existing=await readFile(dest);
    if(!existing.equals(Buffer.from(bytes))) throw new Error(`${dest} differs from pinned build`);
  } else await writeFile(dest,bytes);
}
console.log(check?'scram-jet runtime files match pinned packages and adapter build':'built scram-jet runtime files');
