# Frame Worker template

`worker.mjs` is a copyable Cloudflare Worker module. Configure Worker **secrets** called `CDN_URL` (the complete HTTPS launcher URL) and `ALLOWED_EMBED_ORIGIN` (one HTTPS origin, with no path or query). Do not put secret values in source or logs. The generated HTML embeds the configured URL; the CSP `frame-ancestors` directive permits only the configured origin, and the wrapper uses a restrictive iframe sandbox. Values are validated before use; missing or invalid settings return 503.

**This is an embedding restriction, not confidentiality or authentication.** A browser must receive the iframe URL and CSP header, so visitors can inspect them in the browser. Non-browser clients can ignore CSP and request the Worker or CDN directly. `frame-ancestors` also does not prevent a direct top-level visit to the Worker. Do not treat obscured URLs as credentials. The sign-in gate and authorization must remain enforced separately.

For a nested frame, every ancestor must satisfy the framed document's `frame-ancestors` policy. The CDN launcher, its sign-in status frames, and the outer Cosmic application may already have their own allowlists or CSP. Adding this Worker as an extra ancestor can therefore break sign-in or embedding until those policies and the launcher's exact return-target rules are reviewed and updated. This template does not change Cosmic or the CDN, and has not been verified with a real account or deployed. Do not loosen existing authorization or allowlists as a shortcut.

Run `node workers/private-frame/worker.test.mjs` from the repo root. All values used in the tests are synthetic.
