import XCTest
@testable import iGeo

final class MapStyleTests: XCTestCase {
    private let assets = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("../../App/map", isDirectory: true).standardizedFileURL

    private func style(_ base: MapStyle.Base) throws -> [String: Any] {
        let json = try MapStyle.json(base, assets: assets)
        if let folder = ProcessInfo.processInfo.environment["STYLE_OUT"] {        // to draw it with ios/tests/map-render.js
            var name = "tiles"
            if case .offline(_, let lang) = base { name = lang }
            try json.write(toFile: "\(folder)/\(name).json", atomically: true, encoding: .utf8)
        }
        return try XCTUnwrap(JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any])
    }

    func testOffline() throws {
        let file = URL(fileURLWithPath: ProcessInfo.processInfo.environment["STYLE_MAP"] ?? "/a b/cz.pmtiles")
        for lang in ["cs", "en"] {
            let style = try style(.offline(file: file, lang: lang))
            let sources = try XCTUnwrap(style["sources"] as? [String: [String: Any]])
            XCTAssertEqual(sources["map"]?["url"] as? String, "pmtiles://" + file.absoluteString)
            let layers = try XCTUnwrap(style["layers"] as? [[String: Any]])
            XCTAssertGreaterThan(layers.count, 50)
            XCTAssertEqual(Set(layers.compactMap { $0["id"] as? String }).count, layers.count)
            XCTAssertTrue(layers.allSatisfy { $0["source"] == nil || sources[$0["source"] as! String] != nil })
            // every font the style names is in the app
            let used = String(decoding: try JSONSerialization.data(withJSONObject: layers), as: UTF8.self)
            for font in ["Regular", "Medium", "Italic"] where used.contains("Noto Sans \(font)") {
                XCTAssertTrue(FileManager.default.fileExists(atPath: assets.appendingPathComponent("fonts/Noto Sans \(font)/256-511.pbf").path))
            }
            XCTAssertFalse(used.contains("Noto Sans Devanagari"))
        }
    }

    func testTiles() throws {
        let style = try style(.tiles("https://tile.openstreetmap.org/{z}/{x}/{y}.png"))
        XCTAssertNil(style["glyphs"])
        XCTAssertEqual((style["layers"] as? [[String: Any]])?.map { $0["id"] as? String }, ["background", "map", "way", "clusters", "pins", "selected", "target", "place"])
    }

    func testFit() throws {
        let a = Geo.Point(lat: 50.0, lon: 14.0), b = Geo.Point(lat: 50.1, lon: 14.2)
        let fit = try XCTUnwrap(MapStyle.fit([a, b], width: 300, height: 500, maxZoom: 16))
        XCTAssertEqual(fit.center.lat, 50.05, accuracy: 0.001)
        XCTAssertEqual(fit.center.lon, 14.1, accuracy: 0.0001)
        // 0.2 degrees fill the 300 points
        XCTAssertEqual(512 * pow(2, fit.zoom) * 0.2 / 360, 300, accuracy: 0.5)
        XCTAssertEqual(MapStyle.fit([a, a], width: 300, height: 500, maxZoom: 16)?.zoom, 16)
        XCTAssertNil(MapStyle.fit([a, b], width: 0, height: 0, maxZoom: 16))
    }
}
