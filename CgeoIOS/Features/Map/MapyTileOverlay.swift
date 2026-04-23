import MapKit

enum MapySet: String, CaseIterable, Identifiable {
    case outdoor
    case basic
    case aerial
    case winter

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .outdoor: "Outdoor"
        case .basic:   "Basic"
        case .aerial:  "Aerial"
        case .winter:  "Winter"
        }
    }
}

final class MapyTileOverlay: MKTileOverlay {
    let mapSet: MapySet
    private let apiKey: String

    init(mapSet: MapySet, apiKey: String) {
        self.mapSet = mapSet
        self.apiKey = apiKey
        let template = "https://api.mapy.com/v1/maptiles/\(mapSet.rawValue)/256/{z}/{x}/{y}?apikey=\(apiKey)"
        super.init(urlTemplate: template)
        self.canReplaceMapContent = true
        self.minimumZ = 0
        self.maximumZ = 19
        self.tileSize = CGSize(width: 256, height: 256)
    }

    override func url(forTilePath path: MKTileOverlayPath) -> URL {
        guard !apiKey.isEmpty else {
            return URL(string: "about:blank")!
        }
        return super.url(forTilePath: path)
    }
}
