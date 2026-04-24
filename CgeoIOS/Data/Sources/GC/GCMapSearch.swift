import Foundation
import CoreLocation

struct GCSearchResult: Sendable, Equatable {
    var code: String
    var name: String
    var latitude: Double
    var longitude: Double
    var type: CacheType
    var size: CacheSize
    var difficulty: Double
    var terrain: Double
    var owner: String?
    var found: Bool
    var disabled: Bool
    var archived: Bool
}

struct GCBoundingBox: Sendable, Equatable {
    var neLat: Double
    var neLon: Double
    var swLat: Double
    var swLon: Double

    /// `box` query string per gc.com search/v2: `<neLat>,<neLon>,<swLat>,<swLon>`.
    var boxParameter: String {
        "\(neLat),\(neLon),\(swLat),\(swLon)"
    }
}

enum GCMapSearch {
    struct RawResponse: Decodable {
        let results: [RawResult]
    }

    struct RawResult: Decodable {
        let code: String
        let name: String
        let postedCoordinates: RawCoord?
        let userCoordinates: RawCoord?
        let geocacheType: Int?
        let containerType: Int?
        let difficulty: Double?
        let terrain: Double?
        let userFound: Bool?
        let userDidNotFind: Bool?
        let owner: RawOwner?
        let cacheStatus: Int?
    }

    struct RawCoord: Decodable {
        let latitude: Double
        let longitude: Double
    }

    struct RawOwner: Decodable {
        let username: String?
    }

    static func decode(_ data: Data) throws -> [GCSearchResult] {
        let response = try JSONDecoder().decode(RawResponse.self, from: data)
        return response.results.compactMap { raw -> GCSearchResult? in
            let coord = raw.userCoordinates ?? raw.postedCoordinates
            guard let coord else { return nil }
            return GCSearchResult(
                code: raw.code,
                name: raw.name,
                latitude: coord.latitude,
                longitude: coord.longitude,
                type: cacheType(fromID: raw.geocacheType),
                size: cacheSize(fromID: raw.containerType),
                difficulty: raw.difficulty ?? 1.0,
                terrain: raw.terrain ?? 1.0,
                owner: raw.owner?.username,
                found: raw.userFound ?? false,
                disabled: raw.cacheStatus == 1,
                archived: raw.cacheStatus == 2
            )
        }
    }

    /// Groundspeak's cache-type IDs. Mirrors the table in c:geo's `GCConstants`.
    private static func cacheType(fromID id: Int?) -> CacheType {
        switch id {
        case 2: .traditional
        case 3: .multi
        case 4: .virtual
        case 5: .letterbox
        case 6, 453, 1304, 3653, 7005: .event
        case 8: .mystery
        case 11: .webcam
        case 13: .cito
        case 137: .earth
        case 1858: .wherigo
        default: .unknown
        }
    }

    /// Groundspeak's container-type IDs.
    private static func cacheSize(fromID id: Int?) -> CacheSize {
        switch id {
        case 1: .notChosen
        case 2: .micro
        case 3: .regular
        case 4: .large
        case 5: .virtual
        case 6: .other
        case 8: .small
        default: .notChosen
        }
    }
}
