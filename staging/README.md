# DogeHub private staging draft — NOT production

**Status: draft for review, not authorized for upload.** This directory prepares
separate DogeHub staging code from pinned Git commit
`4a289615d71d4eb6e39a8bec2c88eecc78200ddb`. It does not update production
Workers, routes, secrets, or PRs. Cosmic's matching candidate is
`53733ed47695b4752534ac95d83b05842bb92ff9`. The staging builder itself is a
new change and must be reviewed independently before use. The pinned `4a28961`
source predates the later ultra-violet reload-loop fix (`dbeed13`), so this
staging bundle does **not** test or contain that fix. Coordinate and review a
new candidate pin before using staging to validate any later changes. It does
not contain or deploy the Cosmic staging patch, account registry, Entry secrets
or Access policies. No real-account, retained personal profile or Cloudflare test has
been performed by this repository's offline tests.

## What this draft builds

`build-private-stage.py` reads **only** the exact pinned Git tree, applies
staging-only origin substitutions in a temporary directory, rebuilds the SVG,
and creates:

* `assets/` (44 runtime files), `asset-worker.mjs`, and a manifest of hashes of
  the transformed staging bytes. The asset Worker checks every served path and
  its content before responding, and rejects paths not in the manifest. The
  generated Wrangler config uses `run_worker_first = true`; bypassing the
  Worker to serve static files bypasses verification and is not acceptable.
* `companion.mjs`, which checks the staged SVG bytes via the `ASSET_SERVICE`
  service binding against its compiled digest and returns 503 on mismatch,
  missing binding, wrong origin or missing secrets. It has **no GitHub or
  production CDN fallback**. Its iframe URL and allowed parent values are read
  from Cloudflare secrets (`CDN_URL`, `ALLOWED_EMBED_ORIGIN`), and hashes pin
  the specific private staging origins used at build time. The shell, source
  checks, parent message protocol and restrictive CSP remain in place.
* `relay-worker.mjs`, serving the staging-only relay on its exact origin with
  a script hash and exact allowed frame ancestors, and `relay.html` for review.
* Three isolated Wrangler configs. They contain no routes or secrets, disable
  workers.dev and preview URLs, and bind the staging companion only to the
  staging asset Worker. The fixed names **must not collide with existing
  Workers**. The configs are examples requiring review; they do not create
  Access applications or bind custom domains.

`manifest.json` is a reproducibility and byte-check record, **not a signature
or an independent attestation**. Review the source commit, builder, generated
files, hashes, service binding and Cloudflare configuration. Integrity depends
on the deployed asset Worker actually receiving **every** request and using the
unchanged manifest; the browser itself does not independently authenticate the
entire bundle. Runtime asset requests not in the manifest fail closed. Whether
all engine routes and upstream resources work in the private environment has
not yet been verified. The temporary git archive and fake test domains are not
production data.

## Before any Cloudflare upload

1. Have Cosmic review its separately isolated staging patch and specify four
   distinct exact HTTPS custom origins: Cosmic, assets, relay, and companion.
   They must not be production hosts. Ensure the hostnames, Worker names, DNS
   routes, account registry, Entry settings and secrets are staging-only.
2. Configure and review Cloudflare Access policies **for each staging host**
   before routing traffic. The browser must be able to authenticate to all
   hosts in the intended nested-frame context. Third-party-cookie restrictions
   or Access interstitials can break this chain; failure must stay closed, not
   be fixed by disabling Access or loosening production origin checks.
3. Locally create an ignored `staging/private-origins.local.json` by copying
   `staging/test-origins.example.json` and replacing its four values. Use exact
   origins only: HTTPS, no paths, queries, credentials or ports. Never paste
   passwords, tokens, cookies or secrets into chat or Git. Staging hostnames
   will appear in the generated browser documents and relay Worker, so they
   are not secret once served. Keep the generated directory private and out of
   Git.
4. From a checkout containing the pinned commit, run:

   ```sh
   python3 staging/test-builder.py
   python3 staging/build-private-stage.py staging/private-origins.local.json staging/private-output
   node staging/test-private-stage.mjs staging/private-output
   ```

   The output directory must not already exist. Inspect `manifest.json`, the
   source and origin transformations, all Worker scripts, and Wrangler configs.
   Repeat the build to a second fresh directory with the same inputs and compare
   manifests. `test-private-stage.mjs` uses mocked bindings only; its success is
   not a Cloudflare deployment approval. `staging/test-staging-browser.mjs`
   uses fake origins and fixture identities, not real Cosmic accounts.
5. Before proceeding, coordinate with Cosmic to verify its staging patch accepts
   **only** the exact staging relay parent in its session status iframe; its
   launcher embeds **only** the exact staging companion root; its top-level
   handoff validates that companion's origin and iframe source; its popup shell
   uses that same companion root; and the login allowlist returns to precisely
   `https://<staging-companion>/`. The four generated origins and source commit
   must match the values reviewed on Cosmic's side. Keep the ordinary embed and
   popup outer sandboxes without `allow-forms`.

## Operator sequence after independent review and authorization

These are staged services only; **do not use a production Worker name, secret,
route, registry or hostname**. The operator signs into their own Cloudflare
account through their usual approved process; do not share credentials here.

1. Confirm `dogehub-pr40-stage-assets`, `dogehub-pr40-stage-relay`, and
   `dogehub-pr40-stage-companion` do not name existing services. If they do,
   stop and review unique names and the companion service binding first.
   Check that the four staging-only Access applications are already enforced.
2. In the generated output directory, run:

   ```sh
   cd staging/private-output
   npx wrangler@4 deploy --dry-run --config assets.wrangler.toml
   npx wrangler@4 deploy --dry-run --config relay.wrangler.toml
   npx wrangler@4 deploy --dry-run --config companion.wrangler.toml
   ```

   Verify that assets use the `ASSETS` binding with Worker-first routing,
   companion uses only `ASSET_SERVICE` for `dogehub-pr40-stage-assets`, and no
   production routes or secrets are listed. The three configs install no route.
3. Only after approval, and after confirming Wrangler targets the isolated
   staging account, run from the generated output directory:

   ```sh
   npx wrangler@4 deploy --config assets.wrangler.toml
   npx wrangler@4 deploy --config relay.wrangler.toml
   npx wrangler@4 deploy --config companion.wrangler.toml
   npx wrangler@4 secret put CDN_URL --config companion.wrangler.toml
   npx wrangler@4 secret put ALLOWED_EMBED_ORIGIN --config companion.wrangler.toml
   ```

   Enter values only in Wrangler's private prompts: `CDN_URL` is the reviewed
   staging asset origin plus `/index.svg`; `ALLOWED_EMBED_ORIGIN` is the exact
   staging Cosmic origin. The companion returns 503 until both secrets are set.
   Do not put values in chat, Git, shell arguments, or Wrangler config files.
4. Attach only the matching private staging custom domains in Cloudflare, with
   their reviewed Access policies already enforced. Confirm workers.dev and
   preview URLs remain disabled and that no production domain or route changed.
   Configure the separate staging Cosmic Worker and registry according to its
   independently reviewed staging instructions.
5. Check negative cases first: no Access session is rejected; wrong origins,
   absent/incorrect secrets, missing asset binding, and mismatched asset bytes
   fail closed; no code falls back to production. Test Access from the nested
   iframe chain as well as the top level. Do not continue if any check fails.
6. In an approved browser, sign in **directly to the verified staging Cosmic
   host** with the authorized staging account; do not export or copy production
   cookies. Check Entry and exact staging Worker-root return. Save settings in
   the staging origin, close and reopen that same profile, and exercise both
   cloak modes, blocked and cancelled popups, no redirect before readiness, and
   redirect or user-click fallback after readiness. Use a separate profile and
   ordinary staging account with a saved cloak choice to verify no setting or
   popup. Keep native forms blocked. Do not clear preferences to make a test
   pass. Capture no passwords, tokens, cookies, or sensitive browser traces.
7. A staging profile cannot establish that an existing **production** session
   or production-origin settings work with the candidate. That production
   retained-profile and real-account gate needs a separately reviewed plan.
   Both PRs stay unmerged until all agreed checks pass. The production
   companion Worker is a **separate manual deployment** after sign-off.
