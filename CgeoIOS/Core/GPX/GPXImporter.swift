import Foundation
import SwiftData

enum GPXImportError: Error {
    case parseFailed(String)
    case unreadable
}

struct GPXImportResult {
    var caches: [Cache]
    var standaloneWaypoints: [Waypoint]
}

final class GPXImporter: NSObject, XMLParserDelegate {
    private var caches: [Cache] = []
    private var standaloneWaypoints: [Waypoint] = []

    private var currentLat: Double?
    private var currentLon: Double?
    private var currentName: String?
    private var currentDesc: String?
    private var currentType: String?
    private var currentSym: String?
    private var currentCmt: String?
    private var currentGCCode: String?
    private var currentOwner: String?
    private var currentHint: String?
    private var currentDifficulty: Double?
    private var currentTerrain: Double?
    private var currentContainer: String?
    private var currentShortDesc: String?
    private var currentLongDesc: String?

    private var elementStack: [String] = []
    private var buffer: String = ""

    private var insideWpt = false
    private var insideCache = false

    func importFile(at url: URL, into context: ModelContext) throws -> GPXImportResult {
        guard let parser = XMLParser(contentsOf: url) else { throw GPXImportError.unreadable }
        parser.delegate = self
        parser.shouldProcessNamespaces = false
        parser.shouldResolveExternalEntities = false
        if !parser.parse() {
            throw GPXImportError.parseFailed(parser.parserError?.localizedDescription ?? "unknown")
        }
        for c in caches { context.insert(c) }
        for w in standaloneWaypoints { context.insert(w) }
        return GPXImportResult(caches: caches, standaloneWaypoints: standaloneWaypoints)
    }

    func parser(_ parser: XMLParser, didStartElement elementName: String,
                namespaceURI: String?, qualifiedName qName: String?,
                attributes attributeDict: [String : String] = [:]) {
        let local = elementName.components(separatedBy: ":").last ?? elementName
        elementStack.append(local)
        buffer = ""

        if local == "wpt" {
            resetCurrent()
            insideWpt = true
            currentLat = Double(attributeDict["lat"] ?? "")
            currentLon = Double(attributeDict["lon"] ?? "")
        } else if local == "cache" {
            insideCache = true
        }
    }

    func parser(_ parser: XMLParser, foundCharacters string: String) {
        buffer.append(string)
    }

    func parser(_ parser: XMLParser, didEndElement elementName: String,
                namespaceURI: String?, qualifiedName qName: String?) {
        let local = elementName.components(separatedBy: ":").last ?? elementName
        let text = buffer.trimmingCharacters(in: .whitespacesAndNewlines)

        switch local {
        case "name":
            if insideWpt { currentName = text }
            if currentGCCode == nil, text.uppercased().hasPrefix("GC") {
                currentGCCode = text.uppercased()
            }
        case "desc":
            if insideWpt { currentDesc = text }
        case "cmt":
            if insideWpt { currentCmt = text }
        case "type":
            if insideWpt { currentType = text }
        case "sym":
            if insideWpt { currentSym = text }
        case "owner":
            if insideCache { currentOwner = text }
        case "difficulty":
            if insideCache { currentDifficulty = Double(text) }
        case "terrain":
            if insideCache { currentTerrain = Double(text) }
        case "container":
            if insideCache { currentContainer = text }
        case "short_description":
            if insideCache { currentShortDesc = text }
        case "long_description":
            if insideCache { currentLongDesc = text }
        case "encoded_hints", "hint":
            if insideCache { currentHint = text }
        case "cache":
            insideCache = false
        case "wpt":
            finaliseWaypoint()
            insideWpt = false
        default:
            break
        }

        buffer = ""
        _ = elementStack.popLast()
    }

    private func finaliseWaypoint() {
        guard let lat = currentLat, let lon = currentLon else { return }
        let name = currentName ?? currentGCCode ?? "Waypoint"

        if let code = currentGCCode, insideCacheLikeWaypoint() {
            let cache = Cache(
                code: code,
                name: currentDesc ?? name,
                type: cacheType(from: currentType),
                size: cacheSize(from: currentContainer),
                origin: .gpxImport,
                latitude: lat,
                longitude: lon,
                difficulty: currentDifficulty ?? 1.0,
                terrain: currentTerrain ?? 1.0,
                owner: currentOwner,
                shortDescription: currentShortDesc,
                longDescription: currentLongDesc,
                hint: currentHint
            )
            caches.append(cache)
        } else {
            let wp = Waypoint(
                name: name,
                type: waypointType(from: currentSym ?? currentType),
                latitude: lat,
                longitude: lon,
                note: currentCmt ?? currentDesc
            )
            standaloneWaypoints.append(wp)
        }
    }

    private func insideCacheLikeWaypoint() -> Bool {
        if currentOwner != nil || currentDifficulty != nil || currentTerrain != nil { return true }
        if let sym = currentSym?.lowercased(), sym.contains("geocache") { return true }
        if let type = currentType?.lowercased(), type.contains("geocache") { return true }
        return false
    }

    private func resetCurrent() {
        currentLat = nil; currentLon = nil
        currentName = nil; currentDesc = nil; currentType = nil
        currentSym = nil; currentCmt = nil
        currentGCCode = nil; currentOwner = nil; currentHint = nil
        currentDifficulty = nil; currentTerrain = nil; currentContainer = nil
        currentShortDesc = nil; currentLongDesc = nil
    }

    private func cacheType(from s: String?) -> CacheType {
        guard let s = s?.lowercased() else { return .unknown }
        if s.contains("traditional")   { return .traditional }
        if s.contains("multi")         { return .multi }
        if s.contains("mystery") || s.contains("unknown") || s.contains("puzzle") { return .mystery }
        if s.contains("letterbox")     { return .letterbox }
        if s.contains("event")         { return .event }
        if s.contains("wherigo")       { return .wherigo }
        if s.contains("earth")         { return .earth }
        if s.contains("virtual")       { return .virtual }
        if s.contains("webcam")        { return .webcam }
        if s.contains("cito")          { return .cito }
        return .unknown
    }

    private func cacheSize(from s: String?) -> CacheSize {
        guard let s = s?.lowercased() else { return .notChosen }
        if s.contains("micro")   { return .micro }
        if s.contains("small")   { return .small }
        if s.contains("regular") { return .regular }
        if s.contains("large")   { return .large }
        if s.contains("virtual") { return .virtual }
        if s.contains("other")   { return .other }
        return .notChosen
    }

    private func waypointType(from s: String?) -> WaypointType {
        guard let s = s?.lowercased() else { return .userNote }
        if s.contains("parking")   { return .parking }
        if s.contains("stage")     { return .stage }
        if s.contains("final")     { return .finalLocation }
        if s.contains("trailhead") { return .trailhead }
        if s.contains("question")  { return .questionToAnswer }
        if s.contains("reference") { return .referencePoint }
        return .userNote
    }
}
