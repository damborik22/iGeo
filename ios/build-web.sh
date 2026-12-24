#!/bin/sh
# Assembles the app's web content: the shared UI from web/static plus the
# native glue, and the files of the offline map.
# Output: ios/App/www and ios/App/map (generated, not committed).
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

# The offline map: look, icons and letters. A missing part of a font would stop
# the drawing of a whole piece of map, so the parts not in ios/map are added empty.
MAP=ios/App/map
rm -rf "$MAP"
cp -R ios/map "$MAP"
rm "$MAP/make-style.js"
python3 - "$MAP/fonts" <<'PY'
import os, sys
for font in os.listdir(sys.argv[1]):
    for start in range(0, 65536, 256):
        part = f"{start}-{start + 255}"
        path = os.path.join(sys.argv[1], font, part + ".pbf")
        if not os.path.exists(path):
            stack = b"".join(bytes([tag, len(text)]) + text.encode() for tag, text in ((0x0A, font), (0x12, part)))
            open(path, "wb").write(bytes([0x0A, len(stack)]) + stack)
PY
