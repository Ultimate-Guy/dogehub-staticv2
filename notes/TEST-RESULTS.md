# Test results: Pr-xy engine with a local Wisp server

Environment: headless Chromium 131 (`@sparticuz/chromium`) with a test-only copy of
`index.svg` where the sign-in gate is bypassed. The copy is not committed. Local
origin: `http://127.0.0.1:8801/` (a page titled "Wisp Test Origin"). Local Wisp
server: `@mercuryworkshop/wisp-js` 0.5.4 (`wisp-js-server`), loopback allowed for
this test only.

| Check | Result |
| --- | --- |
| Engine proxies a local page through Wisp (Ultraviolet route `/q/r/`, Ultraviolet 3.2.10) | Pass: page text rendered in the proxied frame; one Wisp WebSocket opened |
| Negative control: invalid host | Pass: error page shown, test text not rendered |
| Real sign-in gate, no bypass | Pass: gate shown, engine not loaded |
| Fresh profile seeds Rook default | Pass (earlier run): `options.wServer` set; WebSocket to `wss://rook.hciledcloud.com/sync/` |
| Saved custom Wisp is kept | Pass (earlier run) |
| Scramjet 1.1.0 route (`/k/`) | Not tested: the route is only chosen for listed game domains or an unexposed setting, and game domains need real internet access |
| Scramjet 2.1.0 | Not done: the npm package has no page controller or service worker API, so the engine would need a new integration |
| Rook server end-to-end | Not tested: the sandbox can't reach Rook |

Run: `node scripts/wisp-e2e-test.js http://127.0.0.1:8801/ ws://127.0.0.1:8800/`
