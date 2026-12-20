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

Features (Cachly-inspired UI): Mapy.com outdoor/basic/aerial/winter maps,
search bar (GC codes, place names via Mapy geocoding, coordinates in decimal
or N/E minute format), marker clustering when zoomed out, automatic
rate-limit backoff with countdown/resume, in-app update prompt,
live cache search as you pan with type/D/T/found filters (Map + List views),
type-colored pins with callout cards, cache detail with hint and quick-log on
top, recent logs on demand (found/DNF/maintenance history for cache status),
log submission with an offline queue, compass navigation, one-tap
handoff to turn-by-turn navigation in the Mapy.cz app, radar mode (proximity
chime + banner while the app is open; the screen is kept awake), "save
offline" per cache plus bulk save of everything in view (capped at 50 per
run) which also downloads the area's map tiles (zoom up to 16, max 600
tiles/run) for offline use, a live-loading pause switch (explore distant
areas without burning the gc.com rate limit), the user's find count in
Settings, instant offline startup from the last known configuration,
downloadable Czechia base map, map memory (seen caches persist across
restarts with zero re-requests), nearest-unfound compass shortcut, quick
field-log drafts from the compass, GPX export of saved caches (share into
the Mapy.com app), photos attached to logs (cached for offline), and an
English/Czech interface (auto-detected, switchable in Settings).

The server runs on **any computer with Python 3.9+** — a Raspberry Pi, a
Windows/Mac/Linux PC, a NAS, or a small cloud VM. Sections 1a/1b show the two
common setups; everything after that is identical.

### Do I need it running while I'm out caching?

Only for *live* map search and instant log upload. Everything else works
offline thanks to the PWA: the app itself opens from the phone's cache,
"saved offline" caches and visited map tiles are stored on the phone, GPS and
compass are local, and logs you write queue up and upload automatically the
next time the server is reachable. So a PC that's only on while you're at
home gives you the classic c:geo workflow: **browse the area and save caches
in the evening, hunt them offline during the day, logs sync when you're back.**
If you want live search in the field, the machine just has to stay on (or use
a Pi/VPS later — nothing else changes).

## 1a. PC setup (Windows / macOS / Linux)

### Easiest on Windows: the prebuilt exe

Every push touching `web/` makes GitHub Actions build a standalone
`cgeo-web.exe` (Python bundled inside, nothing to install):

1. Repo → **Actions** → newest "Build Windows exe" run → download the
   `cgeo-web-windows` artifact and unzip it into a folder of your choice.
2. Double-click `cgeo-web.exe`. First run creates a `.env` file next to the
   exe and opens it — fill in your gc.com credentials + Mapy key, save.
   (Windows SmartScreen will warn about an unknown app: More info → Run anyway.
   It is unsigned because it is your own build from your own repo.)
3. Double-click again — the server runs at `http://localhost:8747` with logs
   in the console window. Close the window to stop it.
4. Continue with section 2 (Tailscale) to reach it from the iPhone.

Cookies and data are stored in a `data/` folder next to the exe.

### From source

```powershell
# Windows (PowerShell). Install Python from python.org first (check "Add to PATH").
git clone -b master https://github.com/damborik22/iOS_geo.git
cd iOS_geo\web
py -m venv .venv
.venv\Scripts\pip install -r requirements.txt
copy .env.example .env
notepad .env                       # fill in GC_USERNAME, GC_PASSWORD, MAPY_API_KEY
.venv\Scripts\uvicorn server.main:app --host 127.0.0.1 --port 8747
```

On macOS/Linux the commands are the same as the Pi section below (venv, pip,
`.env`, uvicorn). To start it automatically: Windows Task Scheduler ("At log
on", run the uvicorn command above), macOS `launchd`, or just keep a terminal
window running — it's a personal server, simple is fine.

Then do section 2 (Tailscale) on the same machine — the Windows/Mac Tailscale
app includes the `tailscale serve` command in its CLI.

## 1b. Raspberry Pi setup (one time, ~20 minutes)

Any Pi with network works (Zero 2 W, 3, 4, 5) running Raspberry Pi OS
(Bookworm or newer; Python 3.9+).

```bash
# on the Pi
sudo apt update && sudo apt install -y git python3-venv
git clone -b master https://github.com/damborik22/iOS_geo.git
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

## Offline OSM map of Czechia (optional)

Besides the Mapy.com styles there is a fifth map style, **OSM offline (ČR)**:
a vector map of the whole Czech Republic from OpenStreetMap (Protomaps
basemap). Both kinds of maps stay available; pick one in Settings › Map style.

1. Settings › *Offline OSM map* › **Prepare OSM map on server**. The server
   (your PC) downloads the official `pmtiles` tool from GitHub and cuts
   Czechia out of the latest daily OpenStreetMap build on
   build.protomaps.com. It takes several minutes; the file ends up in
   `data/cz.pmtiles`. Run it again any time to update the map data.
2. **Download OSM map to phone**: stored in the app's storage in 4 MB
   pieces; pausable and resumable. After that the map works with no signal.
   Until then the style still works online, streamed from your PC.

The map detail level is set by `OFFLINE_MAX_ZOOM` in `.env` (default below);
the map stays sharp when zoomed in further.

## Development without a Pi

```bash
cd web
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
GC_FAKE=1 .venv/bin/uvicorn server.main:app --reload
# open http://localhost:8000 — generated demo caches, no gc.com traffic
```

## Always-on alternatives

- **Cheap VPS** (Hetzner ~3 EUR/mo, Oracle Cloud "Always Free" ARM VM):
  same Linux setup as the Pi. One caveat: geocaching.com may treat
  datacenter IPs with more suspicion (captchas) than home connections —
  it usually works, but home hosting is the safe default.
- **NAS with Docker** (Synology/QNAP): run `python:3.12-slim`, mount the
  `web/` folder, same commands.

## Why not just use an official-API app?

Apps from the App Store (including paid ones like Cachly) must use the
official Geocaching API, which limits **basic members to full details of 3
caches per 24 hours** (premium members get thousands). This project talks to
the geocaching.com website itself — the same approach as c:geo on Android —
so that API cap does not apply. The trade-off: it is against gc.com's ToS,
so keep usage personal and human-paced, or buy premium if you ever want the
fully sanctioned route.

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
