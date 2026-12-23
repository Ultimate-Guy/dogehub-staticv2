# Cosmic wrapper candidate

`release-worker.mjs` is the copyable Cloudflare Worker module. Configure `CDN_URL` and `ALLOWED_EMBED_ORIGIN` as Worker **secrets**. The former must be the reviewed stable jsDelivr `@main/index.svg` URL; the latter must be the exact Cosmic HTTPS origin without a path. Values appear in browser-visible responses and are not private once served.

The Worker obtains the current full main SHA from GitHub and compares the bytes at the SHA-keyed stable URL with the immutable commit URL before using it. The verified result may be cached for 60 seconds. If verification cannot be completed after the cache expires, it returns 503 instead of claiming an unverified release. GitHub and jsDelivr availability and GitHub API rate limits are therefore operational dependencies. It does not clear any browser data.

A user-activated Settings handoff can open a fixed `about:blank` shell containing the same sandboxed launcher. The wrapper validates the message origin and source and requires transient browser user activation. The shell cannot specify a different destination. Popup-blocking or an outer sandbox can prevent it; the Settings panel reports failure. CSP and the original sandbox remain in force. Sign-in return remains the exact Worker root. The Cloudflare Worker must be deployed manually by an authorized operator; changing this template alone does not change production.

Tests: `node workers/private-frame/worker.test.mjs`. Browser and real-upstream candidate checks run in the dispatchable Rook diagnostic workflow. The browser test uses fixture sign-in, not a real Cosmic account. Always verify the real signed-in flow, a stale browser profile, CDN behavior, and the popup in the actual Cosmic embedding before deployment.
