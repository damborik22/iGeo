import Foundation
import SwiftData

@Model
final class Trackable {
    var code: String
    var name: String
    var owner: String?
    var goal: String?
    var lastSeen: Date?

    init(code: String, name: String, owner: String? = nil, goal: String? = nil) {
        self.code = code
        self.name = name
        self.owner = owner
        self.goal = goal
    }
}
