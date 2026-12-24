import SwiftUI
import XCTest
@testable import iGeo

@MainActor
final class ScreenTests: XCTestCase {
    /// Draws a screen in the app's window. The pictures (ios/screen-*.png) are kept with the CI run.
    private func draw(_ name: String, _ screen: some View) async throws {
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let folder = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        for (mode, style) in [("light", UIUserInterfaceStyle.light), ("dark", .dark)] {
            let window = UIWindow(windowScene: scene)
            window.overrideUserInterfaceStyle = style
            window.rootViewController = UIHostingController(rootView: screen)
            window.makeKeyAndVisible()
            try await Task.sleep(for: .seconds(2))
            let image = UIGraphicsImageRenderer(bounds: window.bounds).image { _ in window.drawHierarchy(in: window.bounds, afterScreenUpdates: true) }
            try XCTUnwrap(image.pngData()).write(to: folder.appendingPathComponent("screen-\(name)-\(mode).png"))
            window.isHidden = true
        }
    }

    func testCompass() async throws {
        let texts = ["bearing": "Azimut {0}°", "quicklog_btn": "Nalezeno! (uložit koncept)", "mapy_nav": "Navigovat v Mapy.cz", "mapy_show": "Ukázat v Mapy.cz",
                     "gps_waiting": "Čekám na GPS…", "no_heading": "Bez kompasu, šipka vůči severu", "dir_n": "S", "dir_e": "V", "dir_s": "J", "dir_w": "Z"]
        let model = CompassModel(target: .init(wp: "GC1", name: "Keš s hodně dlouhým názvem u starého dubu nad rybníkem", point: .init(lat: 50.09, lon: 14.42)))
        try await draw("compass", CompassScreen(model: model, texts: texts, locked: { _ in }) { _, _ in })
    }

    func testListScreens() async throws {
        let hub = ScreenHub()
        let rows = """
        [{"id":"GC1","kind":"item","title":"Keš s hodně dlouhým názvem u starého dubu nad rybníkem","subtitle":"GC1 · D1.5 T2 · small · 3 dny","badge":{"text":"T","color":"#3d9948"},"trailing":"350 m","detail":"SV","canDelete":true},
         {"id":"p1","kind":"item","title":"Refused log","subtitle":"Nalezeno · 2026-12-23","note":"geocaching.com log nepřijal","badge":{"text":"☺","color":"#f9a825"},"trailing":"Koncept"},
         {"id":"t","kind":"toggle","title":"Tradiční","value":"1","badge":{"text":"T","color":"#3d9948"}},
         {"id":"s","kind":"slider","title":"Max obtížnost","value":"3.5","min":1,"max":5,"step":0.5},
         {"id":"l","kind":"picker","title":"Jazyk","value":"cs","options":[{"value":"cs","label":"Čeština"},{"value":"en","label":"English"}]},
         {"id":"f","kind":"field","title":"API klíč Mapy.com","value":"abc"},
         {"id":"x","kind":"text","title":"Přihlášen jako x"},
         {"id":"b","kind":"button","title":"Smazat mapu","isDanger":true}]
        """
        _ = try hub.answer("uiScreen", ["name": "all", "json": "{\"title\":\"Seznam\",\"sections\":[{\"title\":\"Oddíl\",\"footer\":\"Patička\",\"rows\":\(rows)}],\"menu\":[{\"id\":\"m\",\"kind\":\"button\",\"title\":\"M\"}]}"])
        try await draw("lists", NavigationStack { ScreenView(hub: hub, name: "all") }.tint(.brand))
    }

    func testCachePage() async throws {
        let hub = ScreenHub()
        _ = try hub.answer("uiScreen", ["name": "cache", "json": """
        {"title":"GC1ABCD","sections":[{"rows":[
          {"id":"head","kind":"header","title":"Keš s hodně dlouhým názvem u starého dubu nad rybníkem","subtitle":"Tradiční · Založil Autor · 2020-05-01","note":"⚠ deaktivovaná · offline kopie","badge":{"text":"T","color":"#3d9948"},
           "options":[{"label":"Obtížnost","value":"1.5"},{"label":"Terén","value":"2"},{"label":"Velikost","value":"small"},{"label":"♥","value":"12"},{"label":"☺","value":"345"}]},
          {"id":"coords","kind":"item","title":"N 50° 05.123' E 014° 25.456'","subtitle":"Klepnutím zkopíruješ","trailing":"350 m","detail":"SV"}]},
         {"rows":[{"id":"cache-log","kind":"button","title":"Zalogovat keš","isProminent":true},
          {"id":"go","kind":"actions","title":"","options":[{"value":"compass","label":"Kompas"},{"value":"mapy","label":"Navigovat"},{"value":"mapy-show","label":"Mapy.cz"}]}]},
         {"rows":[{"id":"hint","kind":"reveal","title":"Nápověda","text":"pod kamenem"},{"id":"cache-desc","kind":"link","title":"Popis"},{"id":"cache-logs","kind":"link","title":"Poslední logy","trailing":"☺ 2026-12-01"}]},
         {"rows":[{"id":"save","kind":"button","title":"Uložit offline"}]}]}
        """])
        try await draw("cache", NavigationStack { ScreenView(hub: hub, name: "cache").navigationBarTitleDisplayMode(.inline) }.tint(.brand))
        _ = try hub.answer("uiScreen", ["name": "log", "json": """
        {"title":"Zalogovat keš","sections":[{"title":"Keš u dubu","rows":[
          {"id":"type","kind":"segments","title":"","value":"note","options":[{"value":"found_it","label":"Nalezeno"},{"value":"didnt_find_it","label":"DNF"},{"value":"note","label":"Poznámka"}]},
          {"id":"date","kind":"date","title":"Datum","value":"2026-07-01"},{"id":"text","kind":"editor","title":"TFTC!","value":"Díky za keš!"},
          {"id":"send","kind":"button","title":"Odeslat log","isProminent":true},{"id":"status","kind":"text","title":"Něco se pokazilo","isDanger":true}]},
          {"rows":[{"id":"l0","kind":"log","title":"Nálezce","subtitle":"Nalezeno · 2026-12-01","badge":{"text":"☺","color":"#3d9948"},"text":"Pěkné místo.\\nDíky!","trailing":"Upravit"}]}]}
        """])
        try await draw("log", NavigationStack { ScreenView(hub: hub, name: "log").navigationBarTitleDisplayMode(.inline) }.tint(.brand))
    }

    func testMapOverlay() async throws {
        let map = MapController()
        func screen(_ more: String) -> String {
            """
            {"texts":{"search":"GC kód, místo nebo souřadnice","clear":"x","list":"Seznam","filters":"Filtry","more":"Další","locate":"Poloha","nearest":"Nejbližší","radar":"Radar","live":"Načítat","save":"Uložit","close":"Zavřít"},
             "filterCount":2,"isRadarOn":true,"isLive":true,"isFollowing":true,\(more)}
            """
        }
        _ = try await map.answer("mapScreen", ["json": screen("""
        "busy":"Hledám…","places":[],"target":{"name":"Keš s hodně dlouhým názvem u starého dubu","distance":"1.3 km"},
        "card":{"id":"GC1","kind":"item","title":"Keš s hodně dlouhým názvem u starého dubu nad rybníkem","badge":{"text":"T","color":"#3d9948"},"note":"",
                "options":[{"label":"Vzdálenost","value":"350 m"},{"label":"D","value":"1.5"},{"label":"T","value":"2"},{"label":"Velikost","value":"small"},{"label":"♥","value":"12"}]}
        """)])
        try await draw("map", MapOverlay(map: map).background(Color.green.opacity(0.3)).tint(.brand))
        _ = try await map.answer("mapScreen", ["json": screen("""
        "alert":"Keš u dubu – 33 m","places":[{"id":"0","title":"Beroun","subtitle":"Středočeský kraj, Česko"},{"id":"1","title":"Beroun-Závodí"}]
        """)])
        try await draw("map-search", MapOverlay(map: map).background(Color.green.opacity(0.3)).tint(.brand))
    }

    func testPins() throws {
        for name in ["pin|T|#3d9948|", "pin|☺|#fbc02d|", "pin|?|#26418f|faded", "pin|⌖|#d81b60|", "cluster|7", "cluster|1234"] { XCTAssertNotNil(PinPicture.image(named: name), name) }
        XCTAssertNil(PinPicture.image(named: "park"))
    }

    func testRadarOnTheLockScreen() async throws {
        try await draw("radar", VStack {
            RadarBanner(state: .init(name: "Keš u starého dubu", distance: "35 m", direction: "JV", isNear: true), isStale: false)
            RadarBanner(state: .init(name: "Keš s hodně dlouhým názvem u starého dubu nad rybníkem", distance: "1.3 km", direction: "S"), isStale: true)
        })
    }
}
