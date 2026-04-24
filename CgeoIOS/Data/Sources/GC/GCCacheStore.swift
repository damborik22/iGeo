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
    static func upsertSearchResults(_ results: [GCSearchResult], into context: ModelContext) throws {
        guard !results.isEmpty else { return }
        let codes = results.map(\.code)
        let descriptor = FetchDescriptor<Cache>(predicate: #Predicate { codes.contains($0.code) })
        let existing = try context.fetch(descriptor)
        let existingByCode = Dictionary(existing.map { ($0.code, $0) }, uniquingKeysWith: { first, _ in first })

        for result in results {
            if let cache = existingByCode[result.code] {
                cache.name = result.name
                cache.type = result.type
                cache.size = result.size
                cache.latitude = result.latitude
                cache.longitude = result.longitude
                cache.difficulty = result.difficulty
                cache.terrain = result.terrain
                cache.found = result.found
                cache.disabled = result.disabled
                cache.archived = result.archived
                if cache.owner == nil { cache.owner = result.owner }
                // Preserve existing description / hint / hiddenOn / lastFetched
            } else {
                let cache = Cache(
                    code: result.code,
                    name: result.name,
                    type: result.type,
                    size: result.size,
                    origin: .geocachingCom,
                    latitude: result.latitude,
                    longitude: result.longitude,
                    difficulty: result.difficulty,
                    terrain: result.terrain,
                    owner: result.owner,
                    disabled: result.disabled,
                    archived: result.archived,
                    found: result.found
                )
                context.insert(cache)
            }
        }
        try context.save()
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
