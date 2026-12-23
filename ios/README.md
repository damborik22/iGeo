# iGeo – the iPhone app

The same UI as the web app, packaged as a native app that talks to
geocaching.com directly: no server, no VPN, no computer. You sign in on
geocaching.com's own page inside the app.

| Path | What |
|---|---|
| `App/` | Swift shell: web view, sign-in, HTTP, GPS/compass, radar alerts, tile store |
| `App/OfflineMap.swift` | downloads and stores the offline map of Czechia |
| `web/gc.js` | geocaching.com client (port of `web/server`) |
| `web/native.js` | connects the shared UI (`web/static`) to the Swift side |
| `build-web.sh` | assembles `App/www` |
| `tests/` | `parity.py` compares `gc.js` with the Python server on recorded pages; `app.js` drives the assembled app; `trouble.js` checks what happens with no signal, lost answers and an expired sign-in (`fake-logs.js` stands in for the Swift log queue); `unit/` tests the log queue, the map download and range reads; `map_fixture.py` makes a tiny made-up map for them |

## Tabs, lists, settings and filters
`Screens.swift` draws them natively over the map; also the
cache page and the log form. `app.js` still fills its own cache page, hidden, and the
native one reads and operates that, so drafts, sending and errors have one set of rules.
Descriptions are shown by `HTMLView.swift`, a web view of their own without scripts. What they show comes from `web/ui.js` as plain rows (`ScreenModel.swift`); taps go
back there, so the rules stay in one place. The HTML tabs in `web/static` are for the PC
version and stay hidden here.

## Map
`MapController.swift` runs MapLibre, `MapOverlay.swift` draws the search, buttons and the
card of a tapped cache, `PinPicture.swift` the pins. `web/map.js` gives `app.js` the few
functions of a Leaflet map it uses and turns caches into pins, so loading, filters and radar
stay in one place. The web view runs unseen below the map.

`MapStyle.swift` puts pins over the base: the offline map straight from its file, or tiles,
which `TileStore` keeps. The look of the offline map (`map/`: style, fonts, icons) is made
by `map/make-style.js`; `tests/map-render.js` draws it on Linux with the engine the app uses.

Licences of all of it: `map/licenses.txt`, in the app under Settings.

## Logs
`LogQueue.swift` keeps waiting logs and drafts in one file (`logs.json`, with a spare
copy) and is the only place that sends new logs, through `LogClient.swift`. If an answer
gets lost, it looks in your own logbook before it sends again. `LogSender.swift` sends
what waits when you leave the app, and asks iOS for another try later; iOS decides when.
The list of sent logs, finds and half-typed texts are used from the web view's storage and
copied to files (`KeptValues`). Changing a log already sent still happens in `gc.js`.

Both Swift files are plain Foundation, so their tests also run with Swift on Linux.

## Compass
`CompassScreen.swift` draws it, `CompassModel.swift` reads position and heading while it is
open, `Geo.swift` has the sums. The web side (`openCompass`) opens it and brings the texts.
The HTML compass in `web/static` is only for the PC version.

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
simulator on every change (`ios-start.yml` starts it, so that GitHub does not
email about builds that only lacked a free Mac). On `master` it also uploads to TestFlight once these
repository secrets exist (Settings › Secrets and variables › Actions):

| Secret | Value |
|---|---|
| `APPLE_TEAM_ID` | 10-character Team ID from developer.apple.com › Membership details |
| `ASC_KEY_ID` | Key ID of an App Store Connect **team** API key with the **Admin** role |
| `ASC_ISSUER_ID` | Issuer ID shown above the list of keys |
| `ASC_KEY_P8` | full text of the downloaded `AuthKey_….p8` file |

The bundle ID is `cz.damborik.igeo`.

## Renewal

TestFlight builds expire after 90 days, so the same workflow uploads a fresh
build on the 3rd of every month, after the simulator check. If one month
fails, the next still comes about 30 days before the old build expires.

- **No free Mac:** GitHub drops a build when it has no Mac for it. On every
  branch, `ios-retry.yml` then starts it again up to 4 times over a few hours.
- **If it still fails**, GitHub opens an issue called "TestFlight renewal failed",
  assigned to the repository owner. Fix the cause, then use Actions › iPhone app ›
  Run workflow on `master`.
- **Staying switched on:** GitHub stops schedules in public repositories after
  60 days without activity. Each renewal commits `last-renewal.txt` to count
  as activity (GitHub does not define the term exactly). If renewals fail for
  two months and nothing else is pushed, GitHub may switch the schedule off:
  press Enable workflow on the same page.
- **Still manual:** renewing the Apple Developer membership, accepting new Apple
  agreements, and replacing the API key if it is revoked.

## Radar with the phone locked

While radar is on, the app keeps receiving its location in the background and
`App/Radar.swift` checks the distance to the caches that were on the map and
match the filter. iOS shows its location indicator meanwhile. Turning radar off
(or closing the app from the app switcher) ends it. New caches are not
downloaded while locked: load or save the area first. Each cache gets its own
notification; when several arrive together, only one per 30 seconds makes a sound.

The radar chime (`App/Chime.swift`) also sounds in silent mode, on screen and
with the phone locked. It follows the media volume and goes to headphones when
they are connected. iOS allows this only while the app is running, as it is with
radar on; the notification's own sound stays quiet in silent mode.

The nearest cache not found yet, its distance and direction also stay on the lock
screen and in the Dynamic Island (`App/RadarDisplay.swift`, drawn by `Widget/`, shared
parts in `Shared/`). iOS ends this after 8 hours; switch radar off and on to get it back.
