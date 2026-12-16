# Cosmic sign-in gate

The jsDelivr `index.svg` shows a sign-in gate before the Pr-xy engine loads.

## How it works

1. `cosmic-gate.js` asks the check page on GitHub Pages whether the browser is signed in
   to Cosmic with Entry. The check page only reports two booleans.
2. Signed in with Entry: the gate is removed and `./UqXob4bh.js` loads on the same page.
3. Otherwise: "Continue with Cosmic" opens Cosmic's login page in the top window. After
   sign-in, the user returns to the same `index.svg` link.

The check page address is derived from the jsDelivr address, so a copy of the repo under
another owner or name uses its own GitHub Pages site.

## Files

| File | Purpose |
| --- | --- |
| `index.svg` | Built file served by jsDelivr. Do not edit by hand. |
| `index.html` | GitHub Pages check page (same as `docs/index.html`). |
| `cosmic-gate.js` | Gate logic. |
| `cosmic-theme.css` | Theme for the gate. |
| `scripts/svg-body.html`, `scripts/svg-shim.js` | Inputs to the build. |
| `scripts/build-index-svg.py` | Builds `index.svg`. |

## Rebuild

```
python3 scripts/build-index-svg.py
```

Commit the rebuilt `index.svg`. The `index-svg-check` workflow fails if it is out of date.

## Cache

After merging to `main`, the purge workflow asks jsDelivr to refresh `@main/index.svg` and
waits until the new file is served.
