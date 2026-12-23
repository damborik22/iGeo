#!/bin/sh
# Assembles the app's web content: the shared UI from web/static plus the
# native glue. Output: ios/App/www (generated, not committed).
set -e
cd "$(dirname "$0")/.."
OUT=ios/App/www
rm -rf "$OUT"
mkdir -p "$OUT"
cp -R web/static/. "$OUT/"
rm -f "$OUT/sw.js" "$OUT/manifest.webmanifest"
cp ios/web/gc.js ios/web/ui.js ios/web/map.js ios/web/native.js "$OUT/"
python3 - "$OUT/index.html" <<'PY'
import re, sys
p = sys.argv[1]
s = open(p, encoding="utf-8").read()
tag = '<script src="app.js"></script>'
assert tag in s
s = s.replace(tag, '<script src="gc.js"></script>\n  <script src="ui.js"></script>\n  <script src="map.js"></script>\n  <script src="native.js"></script>\n  ' + tag)
csp = ("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
       "img-src 'self' https: data: blob:; font-src 'self' https: data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'")
s = s.replace('<meta charset="utf-8">', f'<meta charset="utf-8">\n  <meta http-equiv="Content-Security-Policy" content="{csp}">')
s = re.sub(r'\s*<link rel="manifest"[^>]*>', '', s)
s = s.replace('</head>', '  <style>.native-ui{--tabbar-h:calc(49px + env(safe-area-inset-bottom))}.native-ui #tabbar,.native-ui #sheet{display:none}#nat-key{width:100%;font-size:16px;padding:10px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--fg)}</style>\n</head>')
open(p, "w", encoding="utf-8").write(s)
PY
