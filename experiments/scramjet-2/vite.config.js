import { defineConfig } from 'vite';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import { scramjetPath } from '@mercuryworkshop/scramjet/path';
import { controllerPath } from '@mercuryworkshop/scramjet-controller/path';

export default defineConfig({
  plugins: [viteStaticCopy({ targets: [
    { src: `${scramjetPath}/*`, dest: 'scramjet' },
    { src: `${controllerPath}/*`, dest: 'controller' }
  ] })]
});
