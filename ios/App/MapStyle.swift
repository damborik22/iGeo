import Foundation

/// The map as MapLibre reads it: a base (offline or from tiles) with the pins over it.
enum MapStyle {
    enum Base: Equatable {
        case offline(file: URL, lang: String)
        case tiles(String)          // https://…/{z}/{x}/{y}
    }

    static let pins = "pins", marks = "marks"       // sources, filled by MapController
    static let nothing: [String: Any] = ["type": "FeatureCollection", "features": [Any]()]

    /// `assets`: the folder ios/App/map in the app.
    static func json(_ base: Base, assets: URL) throws -> String {
        var style: [String: Any] = ["version": 8]
        var sources: [String: Any] = [
            pins: ["type": "geojson", "data": nothing, "cluster": true, "clusterRadius": 46, "clusterMaxZoom": 13],
            marks: ["type": "geojson", "data": nothing],
        ]
        var layers: [Any]
        switch base {
        case .offline(let file, let lang):
            sources["map"] = ["type": "vector", "url": "pmtiles://" + file.absoluteString]
            style["glyphs"] = folder(assets) + "fonts/{fontstack}/{range}.pbf"
            style["sprite"] = folder(assets) + "light"
            layers = try JSONSerialization.jsonObject(with: Data(contentsOf: assets.appendingPathComponent("style-\(lang).json"))) as? [Any] ?? []
        case .tiles(let url):
            sources["map"] = ["type": "raster", "tiles": [url], "tileSize": 256, "maxzoom": 19]
            layers = [["id": "background", "type": "background", "paint": ["background-color": "#e2dfda"]],
                      ["id": "map", "type": "raster", "source": "map"]]
        }
        layers += overlay
        style["sources"] = sources
        style["layers"] = layers
        return String(decoding: try JSONSerialization.data(withJSONObject: style), as: UTF8.self)
    }

    private static func folder(_ url: URL) -> String { url.absoluteString.hasSuffix("/") ? url.absoluteString : url.absoluteString + "/" }

    private static func only(_ kind: String) -> [Any] { ["==", ["get", "kind"], kind] }

    /// Icon names are answered with pictures by `PinPicture`.
    private static let overlay: [Any] = [
        ["id": "way", "type": "line", "source": marks, "filter": only("way"),
         "paint": ["line-color": "#e53935", "line-width": 3, "line-dasharray": [2, 2]] as [String: Any]] as [String: Any],
        ["id": "clusters", "type": "symbol", "source": pins, "filter": ["has", "point_count"],
         "layout": icon(["concat", "cluster|", ["to-string", ["get", "point_count"]]])] as [String: Any],
        ["id": "pins", "type": "symbol", "source": pins, "filter": ["!", ["has", "point_count"]] as [Any],
         "layout": icon(["get", "icon"]).merging(["icon-anchor": "bottom", "symbol-z-order": "viewport-y"]) { $1 }] as [String: Any],
        // the tapped pin again, larger; MapController sets which
        ["id": "selected", "type": "symbol", "source": pins, "filter": ["==", ["get", "wp"], ""] as [Any],
         "layout": icon(["get", "icon"]).merging(["icon-anchor": "bottom", "icon-size": 1.35]) { $1 }] as [String: Any],
        ["id": "target", "type": "circle", "source": marks, "filter": only("target"),
         "paint": ["circle-radius": 24, "circle-opacity": 0, "circle-stroke-color": "#e53935", "circle-stroke-width": 3] as [String: Any]] as [String: Any],
        ["id": "place", "type": "symbol", "source": marks, "filter": only("place"),
         "layout": icon(["get", "icon"]).merging(["icon-anchor": "bottom"]) { $1 }] as [String: Any],
    ]

    private static func icon(_ name: [Any]) -> [String: Any] {
        ["icon-image": name, "icon-allow-overlap": true, "icon-ignore-placement": true]
    }

    /// Where the map has to be so that all points are seen in `width` × `height`.
    static func fit(_ points: [Geo.Point], width: Double, height: Double, maxZoom: Double) -> (center: Geo.Point, zoom: Double)? {
        guard !points.isEmpty, width > 0, height > 0 else { return nil }
        // Mercator, the whole world being 1 × 1
        let xs = points.map { $0.lon / 360 + 0.5 }
        let ys = points.map { 0.5 - log(tan(.pi / 4 + $0.lat * .pi / 360)) / (2 * .pi) }
        let (left, right, top, bottom) = (xs.min()!, xs.max()!, ys.min()!, ys.max()!)
        let zoom = min(log2(width / 512 / max(right - left, 1e-9)), log2(height / 512 / max(bottom - top, 1e-9)), maxZoom)
        let y = (top + bottom) / 2
        return (.init(lat: atan(sinh(.pi * (1 - 2 * y))) * 180 / .pi, lon: ((left + right) / 2 - 0.5) * 360), zoom)
    }
}

/// What is on the map besides the map, as ios/web/ui.js describes it.
struct MapScreen: Decodable, Equatable {
    struct Texts: Decodable, Equatable { var search, clear, list, filters, more, locate, nearest, radar, live, save, close: String }
    struct Target: Decodable, Equatable { var name, distance: String }
    struct Place: Decodable, Equatable, Identifiable {
        var id, title: String
        var subtitle: String?
    }

    var texts: Texts
    var filterCount: Int
    var isRadarOn, isLive, isFollowing: Bool
    var busy: String?               // searching, or saving an area: a tap stops that
    var alert: String?              // a cache the radar has just found
    var target: Target?             // of the compass
    var places: [Place]             // found by the search
    var card: Screen.Row?           // the tapped cache

    init(json: String) throws { self = try JSONDecoder().decode(MapScreen.self, from: Data(json.utf8)) }
}
