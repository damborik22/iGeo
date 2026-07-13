# cgeo web — PWA + Raspberry Pi proxy

A c:geo-like geocaching client that runs in Safari on your iPhone with
**nothing to install or sign**. A small FastAPI server on a Raspberry Pi does
the geocaching.com work through [pycaching](https://github.com/tomasbedrich/pycaching)
and serves the web app from the same origin (so there is no CORS anywhere).

```
iPhone Safari ──HTTPS (Tailscale)──▶ Raspberry Pi
                                      ├─ FastAPI  /api/…   (pycaching → geocaching.com)
                                      └─ static   /        (the PWA)
Browser ──────────────────────────▶ api.mapy.com (map tiles, direct)
```

Features: Mapy.com outdoor/basic/aerial/winter maps, live cache search as you
pan, cache detail with hint + waypoints, log submission with an offline queue,
compass navigation, "save offline" caches in the browser's IndexedDB, and
visited map tiles cached for offline use.

## 1. Raspberry Pi setup (one time, ~20 minutes)

Any Pi with network works (Zero 2 W, 3, 4, 5) running Raspberry Pi OS
(Bookworm or newer; Python 3.9+).

```bash
# on the Pi
sudo apt update && sudo apt install -y git python3-venv
git clone https://github.com/damborik22/iOS_geo.git
cd iOS_geo/web
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

cp .env.example .env
nano .env        # fill in GC_USERNAME, GC_PASSWORD, MAPY_API_KEY
```

Get the free Mapy.com key at <https://developer.mapy.com> (Basic tier,
250k credits/month — plenty for one person; tiles requested by the app are
also cached on the phone).

Smoke-test it:

```bash
.venv/bin/uvicorn server.main:app --host 0.0.0.0 --port 8747
# then open http://<pi-ip>:8747 from a computer on the same network
```

Note: plain `http://` is fine for a smoke test, but Safari only allows GPS on
`https://` or `localhost` — the app becomes fully usable after step 2.

Run it as a service:

```bash
sudo cp cgeo-web.service /etc/systemd/system/   # edit paths/user inside if needed
sudo systemctl daemon-reload
sudo systemctl enable --now cgeo-web
journalctl -u cgeo-web -f                        # watch logs
```

## 2. Reach the Pi from anywhere: Tailscale

You need this because (a) you geocache in the field on cellular, not on your
home Wi-Fi, and (b) Safari requires HTTPS for GPS access. Tailscale solves
both with zero port-forwarding and no public exposure:

```bash
# on the Pi
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up                # log in with Google/GitHub/etc. (free plan)

# enable HTTPS certificates for your tailnet once in the admin console:
# https://login.tailscale.com/admin/dns  → Enable HTTPS

# publish the local server with a real HTTPS cert:
sudo tailscale serve --bg localhost:8747
tailscale serve status           # shows your URL, e.g. https://raspberrypi.tail1234.ts.net
```

On the iPhone: install the Tailscale app from the App Store, sign in to the
same tailnet, toggle the VPN on. That's it — the Pi's HTTPS URL now works at
home, on cellular, anywhere.

## 3. iPhone setup (one time, ~2 minutes)

1. Safari → open `https://<your-pi>.ts.net`
2. Share button → **Add to Home Screen**
3. Open it from the home screen (standalone, full-screen)
4. Tap the ◎ button → allow location. Tap Navigate on a cache → allow motion
   & orientation (compass).

## Development without a Pi

```bash
cd web
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
GC_FAKE=1 .venv/bin/uvicorn server.main:app --reload
# open http://localhost:8000 — generated demo caches, no gc.com traffic
```

## Notes & limitations

- **One account, one user.** The proxy logs in with the credentials from
  `.env` and serializes all geocaching.com requests. Keep the app to manual,
  human-paced use — scraping is against geocaching.com's ToS and heavy
  automated traffic could get the account flagged.
- **Session persistence:** cookies are stored in `web/data/cookies.pkl` so the
  Pi does not re-login on every restart; delete the file to force a fresh login.
- **Premium-only caches** return 403 (`premium_only`) for basic members —
  same limitation c:geo has.
- **Offline:** previously viewed map tiles and explicitly saved caches work
  offline; new areas/searches need connectivity (Tailscale over cellular
  counts as connectivity — offline means genuinely no signal).
- **Cache descriptions** are rendered as HTML from geocaching.com without
  extra sanitization — acceptable for a personal single-user app, worth
  revisiting if this is ever exposed to others.
- Attribution: keep the Mapy.com attribution visible on the map (it is wired
  into the Leaflet layer; Mapy's terms also ask for their logo — see
  <https://developer.mapy.com> if you want to add the image badge).
