# cgeo iOS — Plan & Design Memory

This document captures decisions made so far and the implementation plan for
the next steps. **Read this first** when resuming work in a fresh chat
session — it should bring a new Claude up to speed without re-relitigating
choices.

---

## 1. Goal & Constraints

- **Personal iOS app** for geocaching, not for App Store distribution.
- Targets **iOS 26.5+** (latest), single device (developer's iPhone).
- **Map provider: Mapy.com** (formerly Mapy.cz) — outdoor style is the
  primary view because it has contour lines, hiking trails, and shaded
  relief — ideal for cache hunts.
- **Cache data: scrape geocaching.com** (the c:geo approach). No partner
  API access, no plan to apply for one.
- Owner: `damborik22`. Bundle ID: `cz.damborik.cgeoios`.
- Repo (renamed): `damborik22/iOS_geo`. Branch:
  `claude/cgeo-ios-research-lakST`.

### Why these choices

| Decision | Rationale |
|---|---|
| iOS 26.5 only | Personal use → no need to support older OS. Unlocks SwiftData macros, the new `Map` SwiftUI APIs, `@Observable`, strict concurrency. |
| MapKit + `MKTileOverlay` (not MapLibre) | Get clustering, callouts, user-tracking, compass for free. Just swap the tile layer. |
| SwiftData (not Core Data, not GRDB) | Built-in, schema is small, `@Model` macros are clean. |
| XcodeGen (not handwritten pbxproj) | `project.yml` is reviewable and reproducible. Personal-only project, so contributor friction doesn't matter. |
| SwiftSoup for HTML parsing (planned) | Direct port path from c:geo's jsoup selectors — saves weeks of trial-and-error parsing. |
| HTML scraping (not GC partner API) | Personal app → not subject to App Store review or partner agreement. c:geo's parser is battle-tested. |

---

## 2. Architecture

```
┌─────────────────── SwiftUI views ───────────────────┐
│  RootView (TabView)                                 │
│    ├─ MapScreen      (MapView wrapper, tiles)       │
│    ├─ CacheListView                                 │
│    └─ CacheDetailView                               │
└──────┬──────────────────────────────────────────────┘
       │  reads / writes
       ▼
┌─────────────────── SwiftData store ─────────────────┐
│  Cache · Waypoint · LogEntry · Trackable            │
└──────▲──────────────────────────────────────────────┘
       │  populated by
       │
┌──────┴────────────────────────────────────────────┐
│  GeocachingSource  (protocol — to be added)       │
│   ├─ GCScrapeSource    (login, search, detail)    │
│   ├─ GPXImportSource   (already exists)           │
│   └─ ManualSource      (long-press waypoints)     │
└───────────────────────────────────────────────────┘
       │
       ▼
┌──────────────────── Networking ───────────────────┐
│  URLSession + shared HTTPCookieStorage            │
│  SwiftSoup for HTML parsing                       │
│  Keychain for credentials                         │
└───────────────────────────────────────────────────┘
```

The view layer always reads from SwiftData via `@Query`. Data sources are
"writers" that fetch + persist. This keeps the UI offline-first by default.

---

## 3. What's Done

See `README.md` "Status" table for the human-readable list. In code terms:

| File | Purpose |
|---|---|
| `project.yml`, `Configs/Shared.xcconfig`, `bootstrap.sh` | Build setup |
| `Configs/Secrets.xcconfig.example` | Template for `MAPY_API_KEY` |
| `CgeoIOS/Info.plist` | Location usage strings, GPX UTI, `MAPY_API_KEY` substitution |
| `CgeoIOS/App/CgeoIOSApp.swift` | `@main` + GPX share-sheet handler |
| `CgeoIOS/App/RootView.swift` | TabView (Map / Caches), file importer |
| `CgeoIOS/Core/Secrets.swift` | Reads `MAPY_API_KEY` from `Bundle` |
| `CgeoIOS/Core/Location/LocationManager.swift` | `@Observable` CLLocationManager |
| `CgeoIOS/Core/GPX/GPXImporter.swift` | XMLParser-based GPX import |
| `CgeoIOS/Data/Models/*.swift` | `@Model` types |
| `CgeoIOS/Data/Store.swift` | `ModelContainer` factory |
| `CgeoIOS/Features/Map/MapyTileOverlay.swift` | MKTileOverlay using `https://api.mapy.com/v1/maptiles/...` |
| `CgeoIOS/Features/Map/MapView.swift` | `MKMapView` wrapper, long-press gesture |
| `CgeoIOS/Features/Map/MapAttributionView.swift` | Mapy.com attribution badge |
| `CgeoIOS/Features/CacheList/CacheListView.swift` | List of caches |
| `CgeoIOS/Features/CacheDetail/CacheDetailView.swift` | Detail + ROT13 hint |
| `CgeoIOS/Features/Waypoints/AddWaypointSheet.swift` | New waypoint form |
| `CgeoIOS/Core/Keychain.swift` | Generic-password Keychain wrapper + `GCCredentials` |
| `CgeoIOS/Data/Sources/GC/GCEndpoints.swift` | gc.com URLs + shared User-Agent |
| `CgeoIOS/Data/Sources/GC/GCClient.swift` | `actor` with cookie-jar session, `signIn` / `isSignedIn` / `signOut` / `fetchCache` |
| `CgeoIOS/Data/Sources/GC/GCParsedCache.swift` | Sendable DTOs returned by the parser |
| `CgeoIOS/Data/Sources/GC/GCParser.swift` | SwiftSoup-based cache-page parser (selectors ported from c:geo) |
| `CgeoIOS/Data/Sources/GC/GCCacheStore.swift` | `@MainActor` upsert from parsed DTO + search-result summary upsert (preserves description/hint) |
| `CgeoIOS/Data/Sources/GC/GCMapSearch.swift` | `GCBoundingBox`, `GCSearchResult`, JSON decode for search/v2 |
| `CgeoIOS/Features/Compass/CompassView.swift` | Heading-aware compass with bearing + distance to a target |
| `CgeoIOS/Data/Sources/GC/GCLogQueue.swift` | Enqueue `LogEntry` as `pendingUpload`, flush pending via `GCClient.postLog` |
| `CgeoIOS/Features/Logs/LogSubmissionView.swift` | Compose + submit a log; wired from `CacheDetailView` |
| `CgeoIOS/Features/Settings/LoginView.swift` | Settings tab: sign-in form + sign-out |
| `CgeoIOS/Features/CacheDetail/CacheDetailView.swift` | "Refresh from gc.com" toolbar button hooked to fetchCache + upsert |

---

## 4. Next Steps (in order)

### Step 8 — `GCClient` (login + session)

Goal: authenticate against geocaching.com and reuse session cookies for
subsequent requests.

- Add SwiftSoup as an SPM dependency in `project.yml`:
  ```yaml
  packages:
    SwiftSoup:
      url: https://github.com/scinfu/SwiftSoup
      from: 2.7.0
  targets:
    CgeoIOS:
      dependencies:
        - package: SwiftSoup
  ```
- New file `CgeoIOS/Data/Sources/GC/GCClient.swift`:
  - `actor GCClient` to serialize requests.
  - Holds a `URLSession` configured with a shared `HTTPCookieStorage`.
  - `func signIn(username:password:) async throws` — POSTs to
    `https://www.geocaching.com/account/signin`, follows redirects, parses
    the resulting page to confirm login (look for the user's avatar /
    username in the header).
  - `func isSignedIn() -> Bool` — checks for the `gspkauth` cookie.
  - `func signOut()` — clears cookies.
- New file `CgeoIOS/Core/Keychain.swift`:
  - Tiny wrapper around `SecItemAdd` / `SecItemCopyMatching` to store GC
    username + password under `kSecClassGenericPassword`.
- New view `CgeoIOS/Features/Settings/LoginView.swift` — username/password
  form, calls `GCClient.signIn`, stores in Keychain on success.

**Reference for selectors / URLs**: c:geo source is at
[`cgeo/cgeo`](https://github.com/cgeo/cgeo), specifically:
- `main/src/main/java/cgeo/geocaching/connector/gc/GCLogin.java`
- `main/src/main/java/cgeo/geocaching/connector/gc/GCParser.java`
- `main/src/main/java/cgeo/geocaching/connector/gc/GCAuthorizationException.java`

The login flow there is well-commented. Port it 1:1 in Swift.

### Step 9 — `GCParser` (cache detail)

Goal: given a GC code, fetch and parse the full cache page into our
`Cache` model.

- New file `CgeoIOS/Data/Sources/GC/GCParser.swift`:
  - `func parseCachePage(_ html: String) throws -> Cache` using SwiftSoup
    CSS selectors.
  - Translate selectors from `GCParser.java` — the CSS paths are the same;
    SwiftSoup's API mirrors jsoup almost identically.
- New file `CgeoIOS/Data/Sources/GC/GCEndpoints.swift`:
  - `static func cacheURL(code:) -> URL` returning
    `https://www.geocaching.com/geocache/<code>`.

Persist into SwiftData as part of the same transaction. Caches keep their
`origin = .geocachingCom` and a fresh `lastFetched` timestamp.

### Step 10 — Map bbox search

Goal: when the map is panned, query GC for caches in the visible region.

- GC's web search uses a JSON endpoint; the most stable one for c:geo is
  currently `https://www.geocaching.com/api/proxy/web/search/v2`. Confirm
  by reading c:geo's `MapTokens.java` / `Tile.java` flow — they handle
  rate limiting and tile-based fetching.
- New file `CgeoIOS/Data/Sources/GC/GCMapSearch.swift`:
  - `func search(bbox: MKMapRect, filters: SearchFilter) async throws -> [Cache]`.
  - Insert/update results into SwiftData. The map view's `@Query` picks
    them up automatically.
- Wire to `MapViewRepresentable.Coordinator.mapView(_:regionDidChangeAnimated:)`,
  but **debounce** (e.g. 800 ms) — no spamming GC on every pan.

### Step 11 — Compass navigation

- New view `CgeoIOS/Features/Compass/CompassView.swift`.
- Subscribes to `LocationManager.heading` and computes bearing/distance to
  a target `CLLocationCoordinate2D`.
- Reachable from `CacheDetailView` via a "Navigate" button.

### Step 12 — Logging (offline queue)

- Reuse the `LogEntry` `status` enum (`draft` / `pendingUpload` /
  `uploaded`).
- `GCClient.postLog(_ entry: LogEntry) async throws` — POST to
  `/play/geocache/<code>/log` with the right form fields.
- Background task to flush `pendingUpload` logs when network returns.

---

## 5. Conventions

- **No external network** in unit tests; always go through a protocol
  that can be swapped for a fake.
- **Credentials live in Keychain only.** Never `UserDefaults`, never
  in source.
- **Mapy attribution** must stay visible whenever Mapy tiles are shown.
  See `MapAttributionView.swift`.
- **No emojis in code or commits.**
- **Commits are scope-prefixed:** `map: ...`, `data: ...`, `gc: ...`,
  etc., to make `git log` readable.
- **One feature per commit** where practical. Failing to compile is
  never acceptable on any commit on the working branch.

---

## 6. Open Questions / TODOs

- [ ] Confirm Mapy.com tile URL format for `winter` map set — docs at
      `https://developer.mapy.com/rest-api-mapy-cz/function/map-tiles/`
      should list valid `mapset` IDs.
- [ ] Decide: support OpenCaching (OKAPI) as a secondary `GeocachingSource`?
      Currently scoped out, but the protocol design should not preclude it.
- [ ] Adventure Labs: Groundspeak hides this behind a separate, undocumented
      API. c:geo has limited support. Defer until the GC scraping path is
      solid.
- [ ] Decide on a navigation library for offline routing (BRouter equivalent?).
      For MVP, "navigate via Apple Maps URL" is enough.

---

## 7. Pointers for a Fresh Claude Session

When you open this repo in a new chat:

1. Read this file and `README.md` in full.
2. Run `git log --oneline` to see what's already shipped.
3. The current branch is **`claude/cgeo-ios-research-lakST`** — keep
   developing there unless instructed otherwise.
4. The user is on iPhone, so they cannot run Xcode locally during chat.
   You should not ask them to "try it and tell me what happens" — write
   code that you're confident compiles, and lean on tight reviews.
5. Mapy.com API key: the user does not yet have one when this doc was
   written. Setup instructions in `README.md`. Don't block on it — the
   app falls back to Apple Maps without it.
6. The repo was renamed from `drone-thermal-camera` to `iOS_geo`. The
   sandboxed git proxy in older sessions may still be pinned to the old
   name; new sessions should be started against the new name.
