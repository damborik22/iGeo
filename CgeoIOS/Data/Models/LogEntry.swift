import Foundation
import SwiftData

enum LogType: String, Codable, CaseIterable {
    case found
    case didNotFind
    case note
    case needsMaintenance
    case needsArchived
    case ownerMaintenance
    case willAttend
    case attended
}

enum LogStatus: String, Codable {
    case draft
    case pendingUpload
    case uploaded
    case imported
}

@Model
final class LogEntry {
    var id: UUID
    var logTypeRaw: String
    var statusRaw: String
    var loggedAt: Date
    var text: String
    var author: String?

    var cache: Cache?

    init(
        id: UUID = UUID(),
        type: LogType,
        status: LogStatus = .draft,
        loggedAt: Date = .now,
        text: String,
        author: String? = nil,
        cache: Cache? = nil
    ) {
        self.id = id
        self.logTypeRaw = type.rawValue
        self.statusRaw = status.rawValue
        self.loggedAt = loggedAt
        self.text = text
        self.author = author
        self.cache = cache
    }

    var type: LogType {
        get { LogType(rawValue: logTypeRaw) ?? .note }
        set { logTypeRaw = newValue.rawValue }
    }

    var status: LogStatus {
        get { LogStatus(rawValue: statusRaw) ?? .draft }
        set { statusRaw = newValue.rawValue }
    }
}
