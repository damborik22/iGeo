import Foundation
import SwiftSoup

enum GCParseError: Error, LocalizedError {
    case codeNotFound
    case nameNotFound
    case coordinatesNotFound
    case soup(Error)

    var errorDescription: String? {
        switch self {
        case .codeNotFound: "Cache page is missing the GC code."
        case .nameNotFound: "Cache page is missing a name."
        case .coordinatesNotFound: "Cache page is missing coordinates."
        case .soup(let e): "HTML parse failed: \(e.localizedDescription)"
        }
    }
}

enum GCParser {
    static func parseCachePage(_ html: String) throws -> GCParsedCache {
        let doc: Document
        do {
            doc = try SwiftSoup.parse(html)
        } catch {
            throw GCParseError.soup(error)
        }

        let code = try parseCode(doc)
        let name = try parseName(doc)
        let (lat, lon) = try parseCoordinates(doc)

        return GCParsedCache(
            code: code,
            name: name,
            type: parseType(doc),
            size: parseSize(doc),
            latitude: lat,
            longitude: lon,
            difficulty: parseRating(doc, id: "Difficulty_uxLegendScale") ?? 1.0,
            terrain: parseRating(doc, id: "Terrain_uxLegendScale") ?? 1.0,
            owner: parseOwner(doc),
            hiddenOn: parseHiddenDate(doc),
            disabled: parseIsDisabled(doc),
            archived: parseIsArchived(doc),
            found: parseIsFound(doc),
            shortDescription: parseHTMLBlock(doc, id: "ctl00_ContentBody_ShortDescription"),
            longDescription: parseHTMLBlock(doc, id: "ctl00_ContentBody_LongDescription"),
            hint: parseHint(doc),
            waypoints: parseWaypoints(doc)
        )
    }

    // MARK: - Field parsers

    private static func parseCode(_ doc: Document) throws -> String {
        if let text = text(first(doc, "#ctl00_ContentBody_CoordInfoLinkControl1_uxCoordInfoCode")) {
            return text
        }
        if let canonical = first(doc, "link[rel=canonical]"),
           let href = try? canonical.attr("href"),
           let match = href.range(of: #"GC[0-9A-Z]+"#, options: .regularExpression) {
            return String(href[match])
        }
        throw GCParseError.codeNotFound
    }

    private static func parseName(_ doc: Document) throws -> String {
        if let name = text(first(doc, "#ctl00_ContentBody_CacheName")) {
            return name
        }
        if let meta = first(doc, "meta[property=og:title]"),
           let value = try? meta.attr("content"), !value.isEmpty {
            return value
        }
        throw GCParseError.nameNotFound
    }

    private static func parseCoordinates(_ doc: Document) throws -> (Double, Double) {
        for selector in ["#uxLatLon", "span.LatLong"] {
            if let t = text(first(doc, selector)), let coord = parseGCLatLon(t) {
                return coord
            }
        }
        throw GCParseError.coordinatesNotFound
    }

    private static func parseType(_ doc: Document) -> CacheType {
        if let img = first(doc, ".cacheImage img, .CacheDetailNavigationWidget img"),
           let src = try? img.attr("src") {
            return cacheType(fromIconURL: src)
        }
        if let meta = first(doc, "meta[name=og:type]"),
           let value = try? meta.attr("content") {
            return cacheType(fromIconURL: value)
        }
        return .unknown
    }

    private static func cacheType(fromIconURL url: String) -> CacheType {
        let lower = url.lowercased()
        if lower.contains("tradi") { return .traditional }
        if lower.contains("multi") { return .multi }
        if lower.contains("mystery") || lower.contains("unknown") { return .mystery }
        if lower.contains("letterbox") { return .letterbox }
        if lower.contains("event") || lower.contains("mega") || lower.contains("giga") { return .event }
        if lower.contains("wherigo") { return .wherigo }
        if lower.contains("earth") { return .earth }
        if lower.contains("virtual") { return .virtual }
        if lower.contains("webcam") { return .webcam }
        if lower.contains("cito") { return .cito }
        return .unknown
    }

    private static func parseSize(_ doc: Document) -> CacheSize {
        guard let img = first(doc, ".minorCacheDetails img[src*=icons/container], span.minorCacheDetails img"),
              let src = try? img.attr("src") else {
            return .notChosen
        }
        let lower = src.lowercased()
        if lower.contains("micro") { return .micro }
        if lower.contains("small") { return .small }
        if lower.contains("regular") { return .regular }
        if lower.contains("large") { return .large }
        if lower.contains("virtual") { return .virtual }
        if lower.contains("other") { return .other }
        return .notChosen
    }

    private static func parseRating(_ doc: Document, id: String) -> Double? {
        guard let img = first(doc, "#\(id) img, span#\(id) img") else { return nil }
        if let alt = try? img.attr("alt"), let value = extractLeadingDouble(alt) {
            return value
        }
        if let src = try? img.attr("src"),
           let match = src.range(of: #"(\d)(_\d)?(?=\.(?:png|gif))"#, options: .regularExpression) {
            let raw = src[match].replacingOccurrences(of: "_", with: ".")
            if let d = Double(raw) { return d }
        }
        return nil
    }

    private static func parseOwner(_ doc: Document) -> String? {
        text(first(doc, "#ctl00_ContentBody_mcd1 a, div.CacheInformationTable a[href*=/profile/]"))
    }

    private static func parseHiddenDate(_ doc: Document) -> Date? {
        guard let raw = text(first(doc, "#ctl00_ContentBody_mcd2")) else { return nil }
        let cleaned = raw
            .replacingOccurrences(of: "Hidden :", with: "")
            .replacingOccurrences(of: "A cache by", with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let formats = ["MM/dd/yyyy", "M/d/yyyy", "yyyy-MM-dd", "d MMMM yyyy"]
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        for format in formats {
            formatter.dateFormat = format
            if let d = formatter.date(from: cleaned) { return d }
        }
        return nil
    }

    private static func parseIsDisabled(_ doc: Document) -> Bool {
        guard let t = text(first(doc, "#ctl00_ContentBody_disabledMessage, p.OldWarning")) else {
            return false
        }
        return t.range(of: "temporarily", options: .caseInsensitive) != nil
            || t.range(of: "disabled", options: .caseInsensitive) != nil
    }

    private static func parseIsArchived(_ doc: Document) -> Bool {
        guard let t = text(first(doc, "#ctl00_ContentBody_archivedMessage, p.OldWarning")) else {
            return false
        }
        return t.range(of: "archived", options: .caseInsensitive) != nil
    }

    private static func parseIsFound(_ doc: Document) -> Bool {
        first(doc, ".FoundStatus, #ctl00_ContentBody_GeoNav_logText") != nil
    }

    private static func parseHTMLBlock(_ doc: Document, id: String) -> String? {
        guard let el = first(doc, "#\(id)"),
              let html = try? el.html(),
              !html.isEmpty else {
            return nil
        }
        return html
    }

    private static func parseHint(_ doc: Document) -> String? {
        text(first(doc, "#div_hint"))
    }

    private static func parseWaypoints(_ doc: Document) -> [GCParsedWaypoint] {
        guard let rows = try? doc.select("table.Table tr.BorderBottom, #ctl00_ContentBody_Waypoints tr").array() else {
            return []
        }
        var results: [GCParsedWaypoint] = []
        for row in rows {
            guard let cells = try? row.select("td").array(), cells.count >= 7 else { continue }

            let prefix = text(cells[safe: 3])
            let typeAlt = alt(of: cells[safe: 2]) ?? ""
            let name = text(cells[safe: 5]) ?? ""
            let coord = parseGCLatLon(text(cells[safe: 6]) ?? "")

            results.append(
                GCParsedWaypoint(
                    name: name,
                    prefix: prefix,
                    type: waypointType(fromAlt: typeAlt),
                    latitude: coord?.0,
                    longitude: coord?.1,
                    note: nil
                )
            )
        }
        return results
    }

    private static func waypointType(fromAlt alt: String) -> WaypointType {
        let lower = alt.lowercased()
        if lower.contains("parking") { return .parking }
        if lower.contains("trailhead") { return .trailhead }
        if lower.contains("stage") { return .stage }
        if lower.contains("final") { return .finalLocation }
        if lower.contains("question") { return .questionToAnswer }
        if lower.contains("reference") { return .referencePoint }
        return .userNote
    }

    // MARK: - Helpers

    static func parseGCLatLon(_ text: String) -> (Double, Double)? {
        let pattern = #"([NS])\s*(\d{1,2})[°\s]+(\d{1,2}\.\d+)\s*([EW])\s*(\d{1,3})[°\s]+(\d{1,2}\.\d+)"#
        guard let regex = try? NSRegularExpression(pattern: pattern),
              let match = regex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)),
              match.numberOfRanges == 7 else {
            return nil
        }
        func group(_ i: Int) -> String? {
            guard let range = Range(match.range(at: i), in: text) else { return nil }
            return String(text[range])
        }
        guard let ns = group(1), let latDegStr = group(2), let latMinStr = group(3),
              let ew = group(4), let lonDegStr = group(5), let lonMinStr = group(6),
              let latDeg = Double(latDegStr), let latMin = Double(latMinStr),
              let lonDeg = Double(lonDegStr), let lonMin = Double(lonMinStr) else {
            return nil
        }
        var lat = latDeg + latMin / 60.0
        if ns.uppercased() == "S" { lat = -lat }
        var lon = lonDeg + lonMin / 60.0
        if ew.uppercased() == "W" { lon = -lon }
        return (lat, lon)
    }

    private static func extractLeadingDouble(_ text: String) -> Double? {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        let scanner = Scanner(string: trimmed)
        scanner.locale = Locale(identifier: "en_US_POSIX")
        return scanner.scanDouble()
    }

    private static func first(_ doc: Document, _ selector: String) -> Element? {
        guard let elements = try? doc.select(selector) else { return nil }
        return elements.first()
    }

    private static func text(_ element: Element?) -> String? {
        guard let element, let raw = try? element.text() else { return nil }
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }

    private static func alt(of element: Element?) -> String? {
        guard let element,
              let img = (try? element.select("img"))?.first(),
              let value = try? img.attr("alt") else {
            return nil
        }
        return value
    }
}

private extension Array {
    subscript(safe index: Int) -> Element? {
        indices.contains(index) ? self[index] : nil
    }
}
