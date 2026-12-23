# iGeo – the iPhone app

The same UI as the web app, packaged as a native app that talks to
geocaching.com directly: no server, no VPN, no computer. You sign in on
geocaching.com's own page inside the app.

| Path | What |
|---|---|
| `App/` | Swift shell: web view, sign-in, HTTP, GPS/compass, tile store |
| `App/OfflineMap.swift` | downloads and stores the offline map of Czechia |
| `web/gc.js` | geocaching.com client (port of `web/server`) |
| `web/native.js` | connects the shared UI (`web/static`) to the Swift side |
| `build-web.sh` | assembles `App/www` |
| `tests/` | `parity.py` compares `gc.js` with the Python server on recorded pages; `app.js` drives the assembled app; `unit/` tests the map download and range reads; `map_fixture.py` makes a tiny made-up map for them |

## Offline map of Czechia

Settings › *Offline map of Czechia* downloads one ~470 MB file (OpenStreetMap
data, Protomaps basemap) from this repository's `offline-map` release. It is
kept outside iCloud backups, survives an interrupted download, and can be
deleted in the same place. *OSM offline* in Map style then works with no signal.

To publish the map, or a newer one: **Actions › Offline map › Run workflow**,
leave "Publish the map" ticked, **Run workflow**. It takes a few minutes; the
app then offers the new map.

## Building

No Mac needed: `.github/workflows/ios.yml` compiles the app and runs it in a
simulator on every change. On `master` it also uploads to TestFlight once these
repository secrets exist (Settings › Secrets and variables › Actions):

| Secret | Value |
|---|---|
| `APPLE_TEAM_ID` | 10-character Team ID from developer.apple.com › Membership details |
| `ASC_KEY_ID` | Key ID of an App Store Connect **team** API key with the **Admin** role |
| `ASC_ISSUER_ID` | Issuer ID shown above the list of keys |
| `ASC_KEY_P8` | full text of the downloaded `AuthKey_….p8` file |

The bundle ID is `cz.damborik.igeo`. TestFlight builds expire after 90 days.
