# Native SwiftUI app (parked)

The project started as a native iOS app. It is kept here for reference; the
active app is the web app in [`web/`](../web/).

The native app below is complete as a scaffold but was never compiled (needs
a Mac), and code review found its `/api/proxy/web/*` calls lack the OAuth
bearer token geocaching.com requires. It stays in the repo in case a Mac
workflow ever materializes.

## Status (native app)

| Step | Status |
|---|---|
| 1. Project skeleton (XcodeGen, SwiftUI, iOS 26.5) | Done |
| 2. Mapy.com outdoor tile overlay | Done |
| 3. SwiftData models (Cache, Waypoint, LogEntry, Trackable) | Done |
| 4. Long-press → custom waypoint | Done |
| 5. GPX import (share sheet + file picker) | Done |
| 6. CoreLocation wrapper (GPS + heading) | Done |
| 7. Cache list + detail (ROT13 hint) | Done |
| 8. `GCClient` (login + cookie jar) | Done |
| 9. `GCParser` (port c:geo selectors to SwiftSoup) | Done |
| 10. Live map search against geocaching.com bbox | Done |
| 11. Compass navigation screen | Done |
| 12. Log submission with offline queue | Done |

See [`docs/PLAN.md`](PLAN.md) for design decisions, conventions, and the
implementation plan for the next steps.

## Setup (macOS, one time)

```bash
# 1. Get a free Mapy.com API key
#    https://developer.mapy.com → My Account → Project and API keys
#    Free Basic tier = 250k credits/month.

# 2. Copy the secrets template and paste your key
cp Configs/Secrets.xcconfig.example Configs/Secrets.xcconfig
# then edit Configs/Secrets.xcconfig

# 3. Generate the Xcode project + open
./bootstrap.sh
open CgeoIOS.xcodeproj
```

The app runs without the Mapy key — it falls back to Apple Maps and shows a
banner reminding you to add the key. Drop it in and the outdoor tiles appear
on next launch.

## Stack

| Layer | Choice |
|---|---|
| UI | SwiftUI (iOS 26.5+) |
| Map | MapKit + `MKTileOverlay` over Mapy.com raster tiles |
| Storage | SwiftData (`@Model`) |
| Location | CoreLocation (`@Observable` wrapper) |
| HTTP (planned) | `URLSession` + shared `HTTPCookieStorage` |
| HTML parsing (planned) | [SwiftSoup](https://github.com/scinfu/SwiftSoup) |
| GPX parsing | `XMLParser` (built-in) |
| Project gen | [XcodeGen](https://github.com/yonaskolb/XcodeGen) |

## Layout

```
project.yml                   XcodeGen spec
bootstrap.sh                  one-shot setup
Configs/
  Shared.xcconfig             base build settings
  Secrets.xcconfig.example    template (real file is gitignored)
CgeoIOS/
  App/                        @main + RootView (TabView)
  Core/
    Secrets.swift             reads MAPY_API_KEY from Info.plist
    Location/                 CLLocationManager wrapper
    GPX/                      XMLParser-based importer
  Data/
    Models/                   Cache, Waypoint, LogEntry, Trackable
    Store.swift               SwiftData ModelContainer
  Features/
    Map/                      MapView + MapyTileOverlay + attribution
    CacheList/                list + delete + import GPX
    CacheDetail/              description + ROT13 hint + waypoints
    Waypoints/                add-waypoint sheet
  Resources/Assets.xcassets/  AppIcon + AccentColor placeholders
  Info.plist                  location usage strings + GPX UTI
```

## License / use

Personal project. Respects geocaching.com terms by being non-distributed
single-user tooling and by limiting request rate to manual user actions.
