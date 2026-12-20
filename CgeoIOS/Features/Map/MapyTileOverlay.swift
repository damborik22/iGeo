import MapKit

final class MapyTileOverlay: MKTileOverlay {
    private let apiKey: String

    init(apiKey: String) {
        self.apiKey = apiKey
        let template = "https://api.mapy.com/v1/maptiles/outdoor/256/{z}/{x}/{y}?apikey=\(apiKey)"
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
