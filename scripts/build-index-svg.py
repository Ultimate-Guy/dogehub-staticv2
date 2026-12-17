#!/usr/bin/env python3
"""Build index.svg as one self-contained file.

The gate script, theme CSS, and SVG namespace shim are inlined, so the jsDelivr
CDN has no separate gate or theme file to cache. Run after editing
cosmic-gate.js, cosmic-theme.css, or scripts/svg-shim.js:

    python3 scripts/build-index-svg.py
"""
import json
import pathlib

root = pathlib.Path(__file__).resolve().parent.parent
gate = (root / "cosmic-gate.js").read_text()
theme = (root / "cosmic-theme.css").read_text()
shim = (root / "scripts" / "svg-shim.js").read_text()
look = (root / "scripts" / "cosmic-look.js").read_text()
body = (root / "scripts" / "svg-body.html").read_text()

for name, text in (("cosmic-gate.js", gate), ("cosmic-theme.css", theme), ("svg-shim.js", shim), ("cosmic-look.js", look)):
    if "]]>" in text or "</script" in text.lower():
        raise SystemExit(f"{name} contains a sequence that breaks inline SVG")

theme_js = "window.__COSMIC_THEME_CSS__ = " + json.dumps(theme) + ";\n"
out = (
    '<?xml version="1.0" encoding="UTF-8"?>\n'
    '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" style="position: fixed; inset: 0;">\n'
    '  <foreignObject x="0" y="0" width="100%" height="100%">\n'
    + body.replace("%%SHIM%%", "<script><![CDATA[\n" + shim + "]]></script>")
            .replace("%%THEME%%", "<script><![CDATA[\n" + theme_js + "]]></script>")
            .replace("%%GATE%%", "<script><![CDATA[\n" + gate + "]]></script>")
            .replace("%%LOOK%%", "<script><![CDATA[\n" + look + "]]></script>")
    + '  </foreignObject>\n</svg>\n'
)
(root / "index.svg").write_text(out)
print("wrote index.svg", len(out), "bytes")
