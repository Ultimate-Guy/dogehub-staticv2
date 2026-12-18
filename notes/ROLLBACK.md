# Rollback record: Rook Wisp default (PR #27)

## Restore point (commit before PR #27)

- Commit: `86a8d8fb2872460e0cc9f6d89c31833dbd783fbb`
- GitHub: https://github.com/Ultimate-Guy/dogehub-staticv2/commit/86a8d8fb2872460e0cc9f6d89c31833dbd783fbb
- Launcher file at that commit (pinned, works without any change):
  https://cdn.jsdelivr.net/gh/Ultimate-Guy/dogehub-staticv2@86a8d8fb2872460e0cc9f6d89c31833dbd783fbb/index.svg

This is the state before the Rook Wisp default, the Ultraviolet 3.2.10 update, and the starfield theme.

## What PR #27 changed

Merge commit: `ecf14fac8401b4ee5256481f428bac2cf0ac1789` (parents: `86a8d8f` and `95e2b80`).

- `8fe96b8` Ultraviolet 3.2.7 -> 3.2.10 (`q/a.js` to `q/d.js`; config `q/e.js` unchanged)
- `7e22509` Cosmic starfield and header glow (`cosmic-theme.css`)
- `95e2b80` Default Wisp server `wss://rook.hciledcloud.com/sync/` seeded when no custom Wisp is saved (`cosmic-gate.js`)

## Cosmic Pr-xy status

- Cosmic's Apps card (`apps/apps.json` in `Ultimate-Guy/cosmic`) is pinned to the restore point above, so it still serves the pre-PR launcher. Rook is not reached through the Apps card until Cosmic is repointed.
- Cosmic's login allowlist (`apps/cosmic-pr-xy/login.js`) includes the restore-point pin and `@main`. It does not include `ecf14fa`.

## How to restore

1. Preferred: revert the merge on `main` with a new commit (no force push):
   `git revert -m 1 ecf14fa`
2. Or revert only the Wisp default: `git revert 95e2b80`. Then re-run `python3 scripts/build-index-svg.py` and commit `index.svg`.
3. Cosmic needs no change while its Apps card stays pinned to `86a8d8fb`.

## Checks run

- Real build, no bypass: the sign-in gate shows and the engine does not load.
- Fresh profile: `options.wServer` is seeded to Rook; the engine opens WebSockets to the Rook URL.
- Saved custom Wisp: kept as-is; the engine uses it.
- Restore-point build: no seed; the engine shows the previous "No working Wisp server" message.
- Not verified: pages loading through Rook, and what jsDelivr serves. The test sandbox cannot reach either.
