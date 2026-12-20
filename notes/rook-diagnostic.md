# Rook investigation

Cosmic PR #295 is a draft and was not deployed. Its browser smoke test at candidate commit `2aad421ad357bcd120a19b4b57721a729439e4fc` reported a successful IANA page and a failed Example Domain page. The test required **both** visible page text and a visible heading named `Example Domain`. The current Example Domain page has the title `Example Domain`, but the content available on 2026-12-19 does not show that heading. A 2026 redesign is described at https://www.debugbear.com/blog/example-dot-com-redesign-history; the page currently also warns against relying on its service for monitoring. This is a plausible false-negative condition, not proof that the failing run rendered correctly: its detailed job logs were unavailable from this environment.

`scripts/rook-live-smoke.mjs` is adapted from the candidate's `scripts/test-cosmic-rook-browser.mjs`. For the Example Domain probe it checks the page title and visible matching body text rather than an obsolete visible heading. It first checks the same expectation on the direct page, then requires real rendered content inside the candidate launcher and real Rook WebSocket traffic in both directions. Only the candidate wrapper and sign-in response are fixtures, as in the original test. The IANA probe retains its original heading and body assertions. The diagnostic workflow runs the tests in GitHub Actions against the specific reviewed Cosmic candidate; it never deploys anything. A passing probe is evidence for those pages and that moment, not universal compatibility or proof of actual account sign-in.

The isolated 2.1.0 experiment now uses the upstream reference controller's required browser scripts. A local browser test exercises HTML and JavaScript through a loopback-restricted Wisp server and checks a closed-relay negative control. It is not integrated with the production launcher, Cosmic sign-in, or the Rook server.

Rollback warning: the old launcher is still a rollback target, but browser storage may retain the Rook URL. Reopening that launcher does not guarantee the previous Wisp setting is restored.

## Results on 2026-12-19

The corrected [browser diagnostic](https://github.com/Ultimate-Guy/dogehub-staticv2/actions/runs/50526569811) rendered both public pages through the candidate launcher and exchanged data in both directions with the real Rook server. The Example Domain run reported a 200 service-worker navigation. The IANA run reported both a 500 and a 200 for the probe host before the expected page was rendered; the 500 body did not match the small set of recorded error signatures. An earlier run recorded a 500 and 200 for Example Domain too. Thus the obsolete heading assertion explains a plausible original false negative, but intermittent 500 responses remain unexplained. These checks use a fixture sign-in reply, not a live account.

No deployment was made: the observed intermittent errors and untested real-account/live rollout do not meet an error-free release criterion. Cosmic PR #295 remains the review point. Before deployment, investigate the 500 responses and rerun the real account sign-in and target page tests; do not rely exclusively on example.com, which advises against operational monitoring.

## Follow-up: initialization race

A stricter diagnostic decoded the engine's own error-page trace from a failed navigation: `Error: wasm not loaded yet, please call libcurl.load_wasm first`. The bundled transport previously constructed its `HTTPSession` before waiting for the WASM load, and the engine can initialize it concurrently. The candidate change in `x/a.mjs` waits for the existing runtime load event before constructing the session, shares the pending initialization per transport instance, and rejects on abort or timeout. `tests/libcurl-init.test.mjs` checks delayed load, concurrent calls, ready runtime, multiple clients, abort and retry using a controlled runtime. These tests do not themselves establish browser or production compatibility.

The live diagnostic loads the exact commit-pinned candidate from the CDN. It verifies the bytes of the two changed files against the branch and confirms both were requested by Chromium; a temporary test-only Cosmic wrapper is pointed at that commit. Browser tests of the gate use fixture sign-in and a stub engine: signed-out and no-Entry profiles do not start the engine or seed settings; fresh signed-in profiles get Rook; existing custom Wisp settings remain unchanged. No real credentials are involved.

## Follow-up: registration race and candidate checks

A subsequent live run with the first fix identified a second 500: `Error: there are no bare clients`. The message worker could receive a request before the transport was registered. The candidate in `y/a.js` waits up to 15 seconds for registration before failing; deterministic tests exercise early HTTP and socket requests and the timeout. This behavior changes the bundled worker and needs code review.

The exact candidate commit `37ff2b1fd59d5d8bc5047aad2321f8138719b6e2` was tested against the real Rook endpoint using a temporary candidate Cosmic wrapper and a fixture sign-in reply. Both public target pages rendered without navigation 500s in the [initial run and two reruns](https://github.com/Ultimate-Guy/dogehub-staticv2/actions/runs/50537998170). Chromium requested the exact candidate transport and worker files, verified against CDN bytes. This is meaningful evidence for those two pages, not a guarantee for all sites, real accounts, or the other engine route.

Local fixture-based gate tests passed for signed-out, signed-in-without-Entry, fresh signed-in, and saved custom Wisp scenarios. A local isolated 2.1.0 browser test also passed, including a closed-server negative control. The 2.1.0 experiment remains separate and is not deployed. Real-account Cosmic sign-in and a production rollout are still unverified; PR #295 continues to pin the old candidate, not this new fix. No deployment was made.

## Local existing-engine route check

`npm run test:legacy` in `experiments/scramjet-2` starts a loopback-only fixture origin and Wisp server restricted to that origin. It loads an in-memory test copy of the existing launcher with a fixture-only sign-in bypass, selects its existing 1.1.0 route through its real controller, and verifies local HTML and JavaScript render inside the `/k/` frame. A separate fresh profile with a closed Wisp port must not render the marker or reach the origin. This passed locally. It does not test real Rook, real Cosmic sign-in, the launcher's engine-selection UI, or scram--jet 2.1.0.

## Isolated 2.1.0 real-Rook test

A [Chromium smoke test](https://github.com/Ultimate-Guy/dogehub-staticv2/actions/runs/50644322374/job/156271358561) rendered a public page through the 2.1.0 reference controller and the real Rook endpoint, with bidirectional WebSocket traffic. This ran in the isolated experiment on a separate local origin: it did not exercise Cosmic sign-in, the production engine-selection UI, saved preferences, or the older engine's controller API. The existing launcher still uses the 1.1.0 API and cannot be upgraded just by substituting the 2.1.0 bundle. Integration needs a compatibility layer or engine rewrite, correct service-worker scope/assets, and tests for gate behavior, settings, both routes, rollback, and real sign-in before production deployment.
