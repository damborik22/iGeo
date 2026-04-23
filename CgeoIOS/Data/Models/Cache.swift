import Foundation
import SwiftData
import CoreLocation

enum CacheType: String, Codable, CaseIterable {
    case traditional
    case multi
    case mystery
    case letterbox
    case event
    case wherigo
    case earth
    case virtual
    case webcam
    case cito
    case unknown
}

enum CacheSize: String, Codable, CaseIterable {
    case micro, small, regular, large, other, notChosen, virtual
}

enum CacheOrigin: String, Codable {
    case geocachingCom
    case opencaching
    case gpxImport
    case userCreated
}

@Model
final class Cache {
    #Index<Cache>([\.code])
    #Unique<Cache>([\.code])

    var code: String
    var name: String
    var cacheTypeRaw: String
    var cacheSizeRaw: String
    var originRaw: String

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
    var personalNote: String?

    var lastFetched: Date?

    @Relationship(deleteRule: .cascade, inverse: \Waypoint.cache)
    var waypoints: [Waypoint] = []

    @Relationship(deleteRule: .cascade, inverse: \LogEntry.cache)
    var logs: [LogEntry] = []

    init(
        code: String,
        name: String,
        type: CacheType = .unknown,
        size: CacheSize = .notChosen,
        origin: CacheOrigin = .userCreated,
        latitude: Double,
        longitude: Double,
        difficulty: Double = 1.0,
        terrain: Double = 1.0,
        owner: String? = nil,
        hiddenOn: Date? = nil,
        disabled: Bool = false,
        archived: Bool = false,
        found: Bool = false,
        shortDescription: String? = nil,
        longDescription: String? = nil,
        hint: String? = nil
    ) {
        self.code = code
        self.name = name
        self.cacheTypeRaw = type.rawValue
        self.cacheSizeRaw = size.rawValue
        self.originRaw = origin.rawValue
        self.latitude = latitude
        self.longitude = longitude
        self.difficulty = difficulty
        self.terrain = terrain
        self.owner = owner
        self.hiddenOn = hiddenOn
        self.disabled = disabled
        self.archived = archived
        self.found = found
        self.shortDescription = shortDescription
        self.longDescription = longDescription
        self.hint = hint
    }

    var type: CacheType {
        get { CacheType(rawValue: cacheTypeRaw) ?? .unknown }
        set { cacheTypeRaw = newValue.rawValue }
    }

    var size: CacheSize {
        get { CacheSize(rawValue: cacheSizeRaw) ?? .notChosen }
        set { cacheSizeRaw = newValue.rawValue }
    }

    var origin: CacheOrigin {
        get { CacheOrigin(rawValue: originRaw) ?? .userCreated }
        set { originRaw = newValue.rawValue }
    }

    var coordinate: CLLocationCoordinate2D {
        CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
    }
}
