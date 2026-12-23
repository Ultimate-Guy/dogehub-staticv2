#!/usr/bin/env python3
"""Build index.svg as one self-contained file.

The gate script, theme CSS, and SVG namespace shim are inlined, so the jsDelivr
CDN has no separate gate or theme file to cache. Run after editing
cosmic-gate.js, cosmic-theme.css, or scripts/svg-shim.js:

    python3 scripts/build-index-svg.py
"""
import hashlib
import json
import pathlib
import sys

root = pathlib.Path(__file__).resolve().parent.parent
gate = (root / "cosmic-gate.js").read_text()
theme = (root / "cosmic-theme.css").read_text()
shim = (root / "scripts" / "svg-shim.js").read_text()
look = (root / "scripts" / "cosmic-look.js").read_text()
body = (root / "scripts" / "svg-body.html").read_text()

for name, text in (("cosmic-gate.js", gate), ("cosmic-theme.css", theme), ("svg-shim.js", shim), ("cosmic-look.js", look)):
    if "]]>" in text or "</script" in text.lower():
        raise SystemExit(f"{name} contains a sequence that breaks inline SVG")

# Each module gets a content-addressed browser-cache key. Import maps keep
# circular imports pointing to the same module instance. The entry script is
# not itself an import, so the gate uses its key directly.
assets = [root / "UqXob4bh.js", root / "sj2" / "adapter.js", *sorted((root / "chunks").glob("*.js"))]
versions = {str(p.relative_to(root)): hashlib.sha256(p.read_bytes()).hexdigest() for p in assets}
theme_js = "window.__COSMIC_THEME_CSS__ = " + json.dumps(theme) + ";\n"
asset_js = "window.__COSMIC_ASSET_VERSIONS__ = " + json.dumps(versions, sort_keys=True) + ";\n"
out = (
    '<?xml version="1.0" encoding="UTF-8"?>\n'
    '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" style="position: fixed; inset: 0;">\n'
    '  <foreignObject x="0" y="0" width="100%" height="100%">\n'
    + body.replace("%%SHIM%%", "<script><![CDATA[\n" + shim + "]]></script>")
            .replace("%%THEME%%", "<script><![CDATA[\n" + theme_js + asset_js + "]]></script>")
            .replace("%%GATE%%", "<script><![CDATA[\n" + gate + "]]></script>")
            .replace("%%LOOK%%", "<script><![CDATA[\n" + look + "]]></script>")
    + '  </foreignObject>\n</svg>\n'
)
dest = root / "index.svg"
if "--check" in sys.argv:
    if dest.read_text() != out:
        raise SystemExit("index.svg is out of date; run python3 scripts/build-index-svg.py")
    print("index.svg matches the source and current asset versions")
else:
    dest.write_text(out)
    print("wrote index.svg", len(out), "bytes")
