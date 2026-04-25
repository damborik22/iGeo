import Foundation

struct GCParsedWaypoint: Sendable, Equatable {
    var name: String
    var prefix: String?
    var type: WaypointType
    var latitude: Double?
    var longitude: Double?
    var note: String?
}

struct GCParsedCache: Sendable, Equatable {
    var code: String
    var name: String
    var type: CacheType
    var size: CacheSize
    var latitude: Double
    var longitude: Double
    var difficulty: Double
    var terrain: Double

    var owner: String?
    var hiddenOn: Date?
    var disabled: Bool
    var archived: Bool
    var found: Bool

    var shortDescription: String?
    var longDescription: String?
    var hint: String?

    var waypoints: [GCParsedWaypoint]
}
