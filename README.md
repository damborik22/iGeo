# cgeo web — a c:geo-style geocaching app for iPhone

A personal geocaching app for the iPhone in the spirit of
[c:geo](https://github.com/cgeo/cgeo) for Android: live map of
geocaching.com caches on **Mapy.com** outdoor maps, compass navigation, logging,
and offline use in the field. English and Czech interface.

It runs as a **web app** (PWA) in Safari, added to the home screen, so there is
nothing to install from the App Store, no Mac, Xcode or developer account. A
small server on your own PC or Raspberry Pi does the talking to
geocaching.com (through [pycaching](https://github.com/tomasbedrich/pycaching)),
and [Tailscale](https://tailscale.com) connects the phone to it from anywhere.

<p>
  <img src="docs/screenshots/list.png" width="250" alt="Cache list with distance and direction">
  <img src="docs/screenshots/detail.png" width="250" alt="Cache detail with hint and recent logs">
  <img src="docs/screenshots/compass.png" width="250" alt="Compass navigation">
</p>

## Features

- **Live map**: caches load as you pan, type-coloured pins, clustering,
  callout cards with difficulty / terrain / size; found caches marked with a
  smiley. Map and list view, filters (type, found, disabled, D/T).
- **Maps**: Mapy.com outdoor, basic, aerial and winter, or an **offline
  OpenStreetMap map of the whole Czech Republic** (~470 MB, stored on the phone).
- **Cache detail**: hint and quick log at the top, description, waypoints,
  recent logs with photos; opens instantly from what the app
  already knows.
- **Navigation**: compass with distance and bearing, switch between compass
  and map with the chosen cache, screen lock for the compass, nearest-unfound
  shortcut, handoff to the Mapy.com app (navigate, or just show the pin).
- **Logging**: Found it / DNF / note, offline queue that uploads when signal
  returns, one-tap field drafts from the compass, duplicate protection.
- **Offline**: save single caches or everything in view (with map tiles),
  refresh saved caches, GPX export, map memory across restarts.
- **Radar**: chime and banner when an unfound cache is near (while the app is
  open; the iPhone app also alerts with the phone locked).
- **Search**: GC codes, place names (Mapy.com geocoding) and coordinates.

## Getting started

See **[`web/README.md`](web/README.md)** for setup: the server as a
Windows exe (prebuilt by GitHub Actions), from source on Windows/macOS/Linux,
or on a Raspberry Pi; Tailscale; adding the app to the iPhone home screen.

You need a geocaching.com account and, for Mapy.com maps, a free
[Mapy.com API key](https://developer.mapy.com). Credentials stay in a `.env`
file on your own server and are never committed.

## Repository layout

| Path | What |
|---|---|
| [`web/server/`](web/server/) | FastAPI server: geocaching.com bridge, offline map builder |
| [`web/static/`](web/static/) | The web app (Leaflet, no build step) |
| [`ios/`](ios/) | iPhone app: the same UI without a server (in development) |
| [`.github/workflows/`](.github/workflows/) | Windows exe build, offline map for the iPhone app |
| [`CgeoIOS/`](CgeoIOS/), [`docs/native-app.md`](docs/native-app.md) | Earlier native SwiftUI attempt, parked |

## Please note

This is a hobby project for personal use. It reads geocaching.com the way a
browser does, which is not an official API and is against geocaching.com's
terms of use; keep usage personal and human-paced (the app paces bulk
downloads and backs off when rate-limited). Not affiliated with Groundspeak,
Seznam.cz / Mapy.com or the c:geo project. Map data © OpenStreetMap
contributors, © Seznam.cz.
