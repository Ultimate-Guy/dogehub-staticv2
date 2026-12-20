import EpoxyClient from '@mercuryworkshop/epoxy-transport';
import { Controller } from '@mercuryworkshop/scramjet-controller';

const status = document.querySelector('#status');
let controller;
let frame;
document.querySelector('#form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = document.querySelector('button');
  button.disabled = true;
  try {
    const wisp = new URL(document.querySelector('#wisp').value);
    if (!['ws:', 'wss:'].includes(wisp.protocol)) throw new Error('Wisp URL must use ws or wss.');
    const target = new URL(document.querySelector('#target').value);
    if (!['http:', 'https:'].includes(target.protocol)) throw new Error('Test URL must use http or https.');
    status.textContent = 'Initializing service worker and transport…';
    const registration = await navigator.serviceWorker.register('/sw.js');
    const ready = await navigator.serviceWorker.ready;
    const worker = navigator.serviceWorker.controller || ready.active || registration.active;
    if (!worker) throw new Error('No active service worker.');
    const transport = new EpoxyClient({ wisp: wisp.href });
    if (!controller) {
      const candidate = new Controller({ serviceworker: worker, transport });
      await candidate.wait();
      frame = candidate.createFrame(document.querySelector('#frame'));
      controller = candidate;
    } else {
      controller.setTransport(transport);
    }
    frame.go(target.href);
    status.textContent = 'Navigation requested; inspect the frame to verify the page loaded.';
  } catch (error) {
    console.error(error);
    status.textContent = `Error: ${error.message}`;
  } finally {
    button.disabled = false;
  }
});
