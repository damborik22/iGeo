import Foundation

/// A list screen as ios/web/ui.js describes it.
struct Screen: Decodable, Equatable {
    struct Section: Decodable, Equatable {
        var title: String?
        var footer: String?
        var rows: [Row]
    }

    struct Row: Decodable, Equatable, Identifiable {
        enum Kind: String, Decodable {
            case item, button, text, toggle, picker, slider, field      // lists and settings
            case header, actions, reveal, link, log                     // cache page
            case segments, date, editor                                 // log form
        }
        struct Badge: Decodable, Equatable { var text, color: String }
        struct Option: Decodable, Equatable { var value, label: String }

        var id: String
        var kind: Kind
        var title: String
        var subtitle, note: String?
        var trailing, detail: String?       // right side: distance and direction
        var badge: Badge?
        var value: String?                  // "1" and "0" for a toggle
        var options: [Option]?
        var min, max, step: Double?
        var isDanger, canDelete, isProminent, isDisabled: Bool?
        var text: String?                   // of a log, or hidden until tapped (hint)
        var images: [String]?
    }

    var title: String
    var sections: [Section]
    var menu: [Row]?
    var empty: String?
    var html: String?                       // instead of rows: a cache description

    var isEmpty: Bool { sections.allSatisfy(\.rows.isEmpty) }

    init(json: String) throws { self = try JSONDecoder().decode(Screen.self, from: Data(json.utf8)) }

    /// Shown at once; the web side confirms with a new screen a moment later.
    mutating func set(_ id: String, _ value: String) {
        for s in sections.indices {
            for r in sections[s].rows.indices where sections[s].rows[r].id == id { sections[s].rows[r].value = value }
        }
    }
}

/// "#3d9948" as red, green and blue from 0 to 1.
func rgb(_ hex: String) -> (Double, Double, Double) {
    let n = Int(hex.dropFirst(), radix: 16) ?? 0x9E9E9E
    return (Double(n >> 16 & 255) / 255, Double(n >> 8 & 255) / 255, Double(n & 255) / 255)
}
