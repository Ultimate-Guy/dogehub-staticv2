# Cosmic Pr-xy login gate

Visitors see one screen, "Login with your Cosmic account", before the Pr-xy app
loads. There is no sign-up option in this gate: Cosmic creates and manages accounts.

## Files

| File | Role |
| --- | --- |
| `index.html` | Themed shell with the gate markup. Does not load the app bundle directly. |
| `index.svg` | Same gate markup inside SVG `foreignObject`. Renders as a static login card on GitHub; the live login works when opened from jsDelivr. |
| `cosmic-gate.js` | Gate logic. Verifies or creates the saved session, then loads `./UqXob4bh.js`. |
| `favicon.ico` | Cosmic favicon. |

The Pr-xy engine files are unchanged: `UqXob4bh.js`, `chunks/`, `assets/`, `q/`,
`x/`, `y/`, `z/`, `sw.js`, `s_sw.js`, `loadersw.js`, `logo.svg`, `icon.svg`.

## Cosmic contract used

- API base: `https://cosmicv2.v75ultimate.workers.dev`
- Login: `POST /api/accounts/login` with `{username, password}` and header
  `X-Cosmic-Device`. Success returns `{username, account_token}`. Failure returns
  an error code. `{pending: true}` means the new browser awaits owner approval.
- Session check: `GET /api/cosmic-profile?username=…` with `Authorization: Bearer <token>`.
  A 401 or 403 clears the saved session. Other failures keep the gate up with a retry message.
- Storage: `localStorage.cosmicCloudAccountV1 = {username, account_token}`, the same
  key Cosmic uses, so a Cosmic sign-in on the same origin is recognised.
- The password is never stored by this gate.

## Limits

- This is a client-side gate. It keeps the app from loading in normal use. It is
  not a security boundary, because anyone can read the static files.
- Access checks happen only against Cosmic's API. Cosmic's own bans and device
  approval apply.
- The live login was not tested against the real Cosmic API from the build
  sandbox, which has no route to that host.

## Open items for the Cosmic side

- `HANDOFF.md` is not present at Cosmic commit `e2114de905cff915b1cbf1438cf36a48348ca8e`.
- The `Ultimate-Guy/cosmicpr0xy` companion repo was not readable from this sandbox
  (HTTP 403). Its visual theme was not copied. The theme here follows the Cosmic
  Pr-xy palette in `apps/cosmic-pr-xy/browser.css` (navy `#080f1b`/`#050b11`,
  blue-violet gradient mark).
- The bundled Pr-xy UI itself was not re-skinned. It is compiled output, and the
  theme applies to the shell and gate only.
- jsDelivr caches `@main` files. After this branch is merged, purge
  `https://purge.jsdelivr.net/gh/Ultimate-Guy/dogehub-staticv2@main/index.svg`
  or wait for the cache to expire.

## Cosmic theme (second pass)

- `cosmic-theme.css` overrides the Pr-xy bundle's theme variables and page background
  with the Cosmic palette from `Ultimate-Guy/cosmic@e2114de` (`cosmic-hub.css`,
  `apps/cosmic-pr-xy/browser.css`). The gate loads it right before the bundle.
- `index.svg` again includes the SVG namespace shims from the original file. Without them
  the bundle could fail to mount inside the SVG `foreignObject`.
- The Cosmic `lessons.html` / `apps.html` pages depend on Cosmic-only scripts
  (`settings-engine.js`, `cosmic-poki-catalog.js`, etc.) that are not in this repo, so they
  are not copied. Their colours and layout are reproduced in the theme instead.
- A visual check in a real browser is still required. The sandbox could not render the page.

## Login origin (third pass)

- Cosmic's Worker returns CORS headers only for `https://ultimate-guy.github.io` and its own origin.
  A page on `https://cdn.jsdelivr.net` therefore cannot call `/api/accounts/login`, and the gate
  showed "Could not reach Cosmic".
- Do not add `cdn.jsdelivr.net` to Cosmic's allowlist. jsDelivr serves every GitHub project, and
  localStorage on that origin is shared by all of them, so an account token stored there could be
  read by unrelated pages.
- The gate now disables login on `cdn.jsdelivr.net`, clears any stored token there, and links to
  `https://ultimate-guy.github.io/dogehub-staticv2/`. That page needs GitHub Pages enabled
  (Settings → Pages → Deploy from branch `main`, folder `/`).

## Popup guard (fourth pass)

- `cosmic-gate.js` wraps `window.open` before the Pr-xy bundle loads. It blocks calls without a
  user click and popups to a short list of ad-network domains.
- Limit: it cannot see popups opened from inside a cross-origin frame, which is where proxied
  destination sites usually run their ads. A complete fix needs the proxied sites to be sandboxed
  without `allow-popups`, which requires changing the bundle.

## CDN login bridge (fifth pass)

On `cdn.jsdelivr.net`, the gate cannot call Cosmic's API directly because Cosmic's CORS allowlist
does not include that origin, and that origin is shared by all of jsDelivr. The gate instead loads a
Cosmic-hosted page in a hidden iframe and talks to it with `postMessage`.

**Cosmic must host** `https://cosmicv2.v75ultimate.workers.dev/pr-xy-login-bridge.html`. The page must:

1. Accept `message` events only from the CDN origin `https://cdn.jsdelivr.net`. Check `event.origin`
   and that the message is `type: 'cosmic-pr-xy:login'` with `nonce`, `username`, `password`, `device`.
2. Call `POST /api/accounts/login` on its own origin (same-origin, no CORS). Send the header
   `X-Cosmic-Device: <device>` and the body `{username, password}`.
3. Reply to `event.source` with `postMessage`, target origin `https://cdn.jsdelivr.net`:
   `{type: 'cosmic-pr-xy:login-result', nonce, status, data}`. `data` is the login JSON
   (`account_token`, `username`, `pending`, or `error`). Do not add the password to the reply.
4. Never store the password or token. Do not log them.

The gate keeps the returned token in memory only, so the CDN origin's localStorage is never written.
Until the bridge is deployed, CDN logins fail with "Cosmic login did not respond" or
"not reachable from this address".

## Current CDN behaviour (supersedes the bridge section)

The CDN login bridge was removed. Cosmic has not deployed `pr-xy-login-bridge.html`. A bridge would
still send the typed password and the returned `account_token` through a page on the shared
`cdn.jsdelivr.net` origin, so it was not a safe design.

On `cdn.jsdelivr.net`, the gate:
- Hides the password form and clears any stored Cosmic token on that origin.
- Shows "Continue with Cosmic", which opens `https://cosmicv2.v75ultimate.workers.dev/apps/apps.html`.
  The user signs in on Cosmic and launches Cosmic Pr-xy from there.

The Pr-xy bundle does not open on the CDN origin. The direct login on the GitHub Pages origin
(`https://ultimate-guy.github.io/dogehub-staticv2/`) is unchanged.

## Single-file SVG build (sixth pass)

jsDelivr cached an old `cosmic-gate.js` after the CDN change, so the CDN page kept showing the
password form. `index.svg` now inlines the gate, theme and namespace shim. Only one file is served.

- Source files: `cosmic-gate.js`, `cosmic-theme.css`, `scripts/svg-shim.js`, `scripts/svg-body.html`.
- Rebuild after editing them: `python3 scripts/build-index-svg.py`.
- After merging, purge `https://purge.jsdelivr.net/gh/Ultimate-Guy/dogehub-staticv2@main/index.svg`.
  That is the only file the CDN page needs.

## Script order fix (seventh pass)

The build put the gate script before the login markup, so `getElementById('cosmic-gate')` returned
null, the script exited, and the form submitted natively. The browser then reloaded the page and
cleared the fields with no error. The build now places the theme and gate scripts after the markup.

## Same-tab Cosmic sign-in (eighth pass)

The gate no longer takes a password on any origin. It shows "Continue with Cosmic", which opens
`https://cosmicv2.v75ultimate.workers.dev/apps/apps.html` in the same tab. The user signs in on Cosmic
and launches Cosmic Pr-xy from its Apps page.

Reason: Cosmic Pr-xy opens only inside Cosmic's app wrapper, which needs a Cosmic session on the
Cosmic origin. A DogeHub page cannot hand that session across origins.

Consequence: the DogeHub proxy bundle (`UqXob4bh.js`) is no longer loaded by the gate. Keeping it
reachable would need a Cosmic-side change.

## Standalone Pr-xy sign-in (ninth pass)

The "Continue with Cosmic" button now opens `https://cosmicv2.v75ultimate.workers.dev/apps/cosmic-pr-xy/login.html`
in the top window (`target="_top"`), so it also works when DogeHub is framed in Cosmic Apps.

- The login page is public and standalone. It signs in with Cosmic's account API and does not
  grant Entry. A signed-in user without Entry sees the Entry-required message, not a broken page.
- The return link is limited to the pinned jsDelivr `index.svg` and the GitHub Pages DogeHub paths.
- `cosmic-gate.js` is no longer active on the page: it exits early because the password form it
  expects was removed. Its `apps/apps.html` constant is stale and is kept only as dead code.
- The earlier "Same-tab Cosmic sign-in" section describes the previous `apps/apps.html` flow.
