import Foundation
import SwiftData
import CoreLocation

enum WaypointType: String, Codable, CaseIterable {
    case parking
    case stage
    case finalLocation
    case trailhead
    case referencePoint
    case questionToAnswer
    case userNote
}

@Model
final class Waypoint {
    var id: UUID
    var name: String
    var waypointTypeRaw: String
    var latitude: Double
    var longitude: Double
    var note: String?
    var createdAt: Date

    var cache: Cache?

    init(
        id: UUID = UUID(),
        name: String,
        type: WaypointType = .userNote,
        latitude: Double,
        longitude: Double,
        note: String? = nil,
        createdAt: Date = .now,
        cache: Cache? = nil
    ) {
        self.id = id
        self.name = name
        self.waypointTypeRaw = type.rawValue
        self.latitude = latitude
        self.longitude = longitude
        self.note = note
        self.createdAt = createdAt
        self.cache = cache
    }

    var type: WaypointType {
        get { WaypointType(rawValue: waypointTypeRaw) ?? .userNote }
        set { waypointTypeRaw = newValue.rawValue }
    }

    var coordinate: CLLocationCoordinate2D {
        CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
    }
}
