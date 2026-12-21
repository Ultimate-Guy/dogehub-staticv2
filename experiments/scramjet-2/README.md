# Scramjet 2 isolated spike (not production)

This is an **unverified experiment**, separate from the DogeHub launcher. It does not upgrade the production engine, change its settings, or deploy anything. It uses Scramjet 2.1.0, the separately published reference controller 0.1.0 (whose package lists Scramjet 2.1.0 as a development dependency), and Epoxy transport 3.0.2. The upstream controller supplies the page and service-worker integration missing from the core package; this corrects the earlier claim that no controller was published.

To try on a development machine with Node 20.19+ or 22.12+:

```sh
cd experiments/scramjet-2
npm ci
npm run dev
```

Open the local URL Vite prints. Enter a Wisp server you are authorized to use and an ordinary test address. The default is Rook. An isolated Chromium smoke test rendered a public page through the real Rook endpoint; this was not the Cosmic launcher. For a local relay test, use a local test-only Wisp server and a local test origin. Never expose a relay that permits loopback/private destinations to untrusted users. Check both a working address and an invalid address. Navigation requested is **not** proof of success: inspect the frame and network activity.

Use a dedicated local origin and browser profile: the experiment registers a service worker at `/sw.js` for the origin and may otherwise interfere with other applications on that origin. To clean up, unregister that worker in browser developer tools and close the test profile. Do not host this experiment on the production launcher origin. It has no Cosmic sign-in gate, is not security-reviewed, and is not intended for deployment.

## Validation and limitations

- `npm ci` and `npm run build` passed in the development environment. Vite warns about an unresolved `epoxy.wasm` URL; the package's bundled initializer embeds WASM, but the local browser test initialized it successfully; other deployment environments remain unverified.
- A headless Chromium test rendered a local HTML page and executed its JavaScript through a loopback-only Wisp server. A fresh-profile negative control using a closed relay port did not reach the origin or render the sentinel. Run `CHROME_PATH=/path/to/chromium npm run test:local` (Chromium system libraries must be installed). This tests only the isolated experiment, not the production launcher or Rook.
- A GitHub Actions Chromium smoke test rendered one public page through the real Rook endpoint with bidirectional socket traffic: https://github.com/Ultimate-Guy/dogehub-staticv2/actions/runs/50644322374/job/156271358561. It did not test Cosmic, its sign-in, or production integration. Compatibility with the existing launcher and real account sign-in remain untested for this spike. The separate `npm run test:gate` checks the existing launcher gate and saved Wisp handling with fixture-only sign-in and a stub engine; it does not test the 2.1.0 integration.
- Stable `@mercuryworkshop/scramjet` was 2.1.0 when checked; 3.0.0-alpha.1 was also tagged alpha. This spike intentionally avoids alpha releases.

The pre-PR #27 rollback commit is [86a8d8fb2872460e0cc9f6d89c31833dbd783fbb](https://github.com/Ultimate-Guy/dogehub-staticv2/commit/86a8d8fb2872460e0cc9f6d89c31833dbd783fbb). This experiment does not alter that commit or Cosmic.

The separate `npm run test:legacy` exercises the existing 1.1.0 route with a local-only Wisp and origin. It uses an in-memory test-only sign-in bypass, not the live sign-in flow. `npm run test:gate` checks the gate separately with fixture messages and a stub engine. Set `CHROME_PATH` to a Chromium executable for both.

The local test also changes the Wisp relay on an already-initialized 2.1.0 controller and verifies that a second restricted local relay receives the request. This remains an isolated test, not integration with the production launcher or Cosmic.
