# Cosmic launcher update — proposed, not deployed

This patch is for review in `Ultimate-Guy/cosmic`, based on its `master` commit `3c52fa2ba9bf0eeb19231f88cf3577f40147d413`. It does **not** upgrade the existing engine to version 2.1.0. It points Cosmic at the existing DogeHub `main` commit `ecf14fac8401b4ee5256481f428bac2cf0ac1789`, which contains the Rook default but still uses the older engine. Review against the latest Cosmic tree before applying; Cosmic may have changed since this patch was prepared.

The app catalog, login return allowlist/retry, and Worker launcher allowlist/default must change together. The old pin `86a8d8fb2872460e0cc9f6d89c31833dbd783fbb` remains explicitly allowed in both the login script and Worker to keep the rollback launcher usable. Tests and live-check expectations are updated, with a local Worker route test for both pins. Historical fallback URLs deliberately remain unchanged.

## Checks run in a scratch checkout

- `node --check apps/cosmic-pr-xy/login.js` and `node --check worker.js`: passed.
- `node scripts/test-cosmic-prxy-session.mjs`: passed.
- `node scripts/test-futurniture-notes.mjs`: passed.
- `node scripts/test-rook-pin-local.mjs`: passed for both launcher pins and checks both are present in the login script. This is **not** a browser login-flow test.
- `git diff --check`: passed.

The browser and live tests were not run. No Cosmic commit, push, PR, merge, or deployment was made. Before shipping, run Cosmic's browser, Worker routing, sign-in, saved-setting, and end-to-end tests; separately verify that Rook allows and handles requests. Roll back the Cosmic catalog, Worker default, and login retry to the old pin together if needed, while keeping existing allowlist entries.

Restore commit: https://github.com/Ultimate-Guy/dogehub-staticv2/commit/86a8d8fb2872460e0cc9f6d89c31833dbd783fbb
