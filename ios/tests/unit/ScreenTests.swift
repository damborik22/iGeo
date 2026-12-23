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
        try await draw("compass", CompassScreen(model: model, texts: texts, isAwake: false) { _, _ in })
    }

    func testRadarOnTheLockScreen() async throws {
        try await draw("radar", VStack {
            RadarBanner(state: .init(name: "Keš u starého dubu", distance: "35 m", direction: "JV", isNear: true), isStale: false)
            RadarBanner(state: .init(name: "Keš s hodně dlouhým názvem u starého dubu nad rybníkem", distance: "1.3 km", direction: "S"), isStale: true)
        })
    }
}
