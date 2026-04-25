import Foundation
import SwiftData

enum GCLogQueue {
    @MainActor
    static func enqueue(type: LogType, text: String, loggedAt: Date, cache: Cache, in context: ModelContext) throws -> LogEntry {
        let entry = LogEntry(
            type: type,
            status: .pendingUpload,
            loggedAt: loggedAt,
            text: text,
            cache: cache
        )
        context.insert(entry)
        try context.save()
        return entry
    }

    @MainActor
    static func flushPending(in context: ModelContext) async {
        guard GCClient.shared.isSignedIn() else { return }

        let descriptor = FetchDescriptor<LogEntry>(predicate: #Predicate { $0.statusRaw == "pendingUpload" })
        let pending: [LogEntry]
        do {
            pending = try context.fetch(descriptor)
        } catch {
            print("Log queue fetch failed: \(error.localizedDescription)")
            return
        }

        for entry in pending {
            guard let cache = entry.cache else {
                entry.status = .draft
                continue
            }
            let payload = GCClient.LogPayload(
                code: cache.code,
                type: entry.type,
                text: entry.text,
                loggedAt: entry.loggedAt
            )
            do {
                try await GCClient.shared.postLog(payload)
                entry.status = .uploaded
            } catch {
                print("Log upload failed for \(cache.code): \(error.localizedDescription)")
                // Leave as pendingUpload; next flush retries.
            }
        }
        try? context.save()
    }
}
