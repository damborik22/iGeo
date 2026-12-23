import SwiftUI
import XCTest
@testable import iGeo

@MainActor
final class CompassTests: XCTestCase {
    /// Draws the screen in the app's window. The pictures (ios/compass-*.png) are kept with the CI run.
    func testCompassIsDrawn() async throws {
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let texts = ["bearing": "Azimut {0}°", "quicklog_btn": "Nalezeno! (uložit koncept)", "mapy_nav": "Navigovat v Mapy.cz", "mapy_show": "Ukázat v Mapy.cz",
                     "gps_waiting": "Čekám na GPS…", "no_heading": "Bez kompasu, šipka vůči severu", "dir_n": "S", "dir_e": "V", "dir_s": "J", "dir_w": "Z"]
        for (name, style) in [("light", UIUserInterfaceStyle.light), ("dark", .dark)] {
            let model = CompassModel(target: .init(wp: "GC1", name: "Keš s hodně dlouhým názvem u starého dubu nad rybníkem", point: .init(lat: 50.09, lon: 14.42)))
            let host = UIHostingController(rootView: CompassScreen(model: model, texts: texts, isAwake: false) { _, _ in })
            let window = UIWindow(windowScene: scene)
            window.overrideUserInterfaceStyle = style
            window.rootViewController = host
            window.makeKeyAndVisible()
            try await Task.sleep(for: .seconds(2))
            let image = UIGraphicsImageRenderer(bounds: window.bounds).image { _ in window.drawHierarchy(in: window.bounds, afterScreenUpdates: true) }
            let folder = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            try? image.pngData()?.write(to: folder.appendingPathComponent("compass-\(name).png"))
            XCTAssertGreaterThan(host.view.intrinsicContentSize.height, 0)
            window.isHidden = true
        }
    }
}
