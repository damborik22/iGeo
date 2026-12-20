import Foundation
import CoreLocation

/// Builds a Mapy.com Universal Link that opens the iOS Mapy app at a point
/// (or Safari as a fallback). Note: Mapy URLs use lon,lat order in `id`.
enum MapyHandoff {
    static func pointURL(_ coord: CLLocationCoordinate2D, zoom: Int = 16) -> URL {
        var components = URLComponents(string: "https://mapy.com/")!
        components.queryItems = [
            URLQueryItem(name: "source", value: "coor"),
            URLQueryItem(name: "id", value: "\(coord.longitude),\(coord.latitude)"),
            URLQueryItem(name: "z", value: String(zoom))
        ]
        return components.url!
    }
}
