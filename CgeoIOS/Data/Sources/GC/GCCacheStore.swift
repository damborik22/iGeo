import Foundation
import SwiftData

enum GCCacheStore {
    @MainActor @discardableResult
    static func upsert(_ parsed: GCParsedCache, into context: ModelContext) throws -> Cache {
        let code = parsed.code
        let descriptor = FetchDescriptor<Cache>(predicate: #Predicate { $0.code == code })
        let existing = try context.fetch(descriptor).first

        let cache = existing ?? Cache(
            code: parsed.code,
            name: parsed.name,
            type: parsed.type,
            size: parsed.size,
            origin: .geocachingCom,
            latitude: parsed.latitude,
            longitude: parsed.longitude
        )

        cache.name = parsed.name
        cache.type = parsed.type
        cache.size = parsed.size
        cache.origin = .geocachingCom
        cache.latitude = parsed.latitude
        cache.longitude = parsed.longitude
        cache.difficulty = parsed.difficulty
        cache.terrain = parsed.terrain
        cache.owner = parsed.owner
        cache.hiddenOn = parsed.hiddenOn
        cache.disabled = parsed.disabled
        cache.archived = parsed.archived
        cache.found = parsed.found
        cache.shortDescription = parsed.shortDescription
        cache.longDescription = parsed.longDescription
        cache.hint = parsed.hint
        cache.lastFetched = .now

        if existing == nil {
            context.insert(cache)
        }

        mergeWaypoints(parsed.waypoints, into: cache)
        try context.save()
        return cache
    }

    @MainActor
    private static func mergeWaypoints(_ parsed: [GCParsedWaypoint], into cache: Cache) {
        guard !parsed.isEmpty else { return }
        let existingByName = Dictionary(cache.waypoints.map { ($0.name, $0) }, uniquingKeysWith: { first, _ in first })
        for item in parsed {
            guard let lat = item.latitude, let lon = item.longitude else { continue }
            if let match = existingByName[item.name] {
                match.latitude = lat
                match.longitude = lon
                match.type = item.type
            } else {
                let waypoint = Waypoint(
                    name: item.name,
                    type: item.type,
                    latitude: lat,
                    longitude: lon,
                    note: item.note,
                    cache: cache
                )
                cache.waypoints.append(waypoint)
            }
        }
    }
}
