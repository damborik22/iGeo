import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking      // unit tests on Linux
#endif

/// Logs waiting to be sent, and drafts. Kept in one file, so nothing the web view
/// does (or iOS does to it) can lose a log. Also the only place that sends logs.
actor LogQueue {
    static let shared = LogQueue()

    struct Entry: Codable, Equatable {
        var id = 0
        var wp, type, text, date: String
        var draft: Bool?
        var errorCode, errorText: String?       // why geocaching.com refused it

        /// The same log is never sent twice.
        var key: String { [wp.uppercased(), type, text.trimmingCharacters(in: .whitespacesAndNewlines), date].joined(separator: "|") }
    }

    /// What became of a waiting log, until the web side has shown it.
    struct News: Codable, Equatable {
        var entry: Entry
        var outcome: Outcome
        var ref: String?
        enum Outcome: String, Codable { case sent, alreadyFound, refused }
    }

    /// Stored on phones: anything added later must be optional, or old files cannot be read.
    private struct Contents: Codable {
        var nextID = 1
        var entries: [Entry] = []
        var news: [News] = []
        var posted: [String: Double] = [:]      // accepted by geocaching.com: key -> ms since 1970
        var unsure: [String: Double] = [:]      // sent, but no clear answer came back
        var imported = false                    // logs of versions before 0.3 were taken over
    }

    private let file: URL
    private let send: (Entry, _ check: Bool, _ willSend: () async throws -> Void) async throws -> String?
    private var contents = Contents()
    private var unreadable = false              // the file is there, but iOS does not hand it out yet
    private var last: Task<Void, Never>?

    init(file: URL = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("logs.json"),
         client: LogClient? = nil) {
        self.file = file
        try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        let client = client ?? LogClient()
        send = { entry, check, willSend in
            if check, let earlier = try await client.find(entry) { return earlier }
            return try await client.post(entry, willSend: willSend)
        }
        (contents, unreadable) = Self.load(file)
    }

    // MARK: The file

    private static func spare(_ file: URL) -> URL { file.appendingPathExtension("bak") }

    private static func load(_ file: URL) -> (Contents, unreadable: Bool) {
        let files = [file, spare(file)].filter { FileManager.default.fileExists(atPath: $0.path) }
        var unreadable = false
        for file in files {
            guard let data = try? Data(contentsOf: file) else { unreadable = true; continue }
            if let contents = try? JSONDecoder().decode(Contents.self, from: data) { return (contents, false) }
            try? data.write(to: file.appendingPathExtension("damaged"))
        }
        return (Contents(), unreadable)
    }

    /// Before the first unlock after a restart the file cannot be read: look again, never overwrite it.
    private func reload() {
        if unreadable { (contents, unreadable) = Self.load(file) }
    }

    /// Changes are kept only once they are on disk: a failed save throws and changes nothing.
    private func change<T>(_ body: (inout Contents) -> T) throws -> T {
        reload()
        guard !unreadable else { throw CocoaError(.fileReadNoPermission) }
        var new = contents
        let result = body(&new)
        let data = try JSONEncoder().encode(new)
        try data.write(to: file, options: .atomic)
        try? data.write(to: Self.spare(file), options: .atomic)
        contents = new
        return result
    }

    // MARK: Waiting logs and drafts

    func pending() -> [Entry] { reload(); return contents.entries }

    @discardableResult
    func add(_ entry: Entry) throws -> Int {
        try change { c in
            var entry = entry
            entry.id = c.nextID
            c.nextID += 1
            c.entries.append(entry)
            return entry.id
        }
    }

    func delete(_ id: Int) throws { try change { c in c.entries.removeAll { $0.id == id } } }

    // MARK: Taking over from the web view's storage, once

    var isImported: Bool { reload(); return contents.imported }

    func takeOver(_ entries: [Entry], posted: [String: Double], unsure: [String: Double]) throws {
        guard !contents.imported else { return }
        try change { c in
            for var entry in entries {
                // Half-typed changes to a draft are remembered under its number.
                if entry.id <= 0 || c.entries.contains(where: { $0.id == entry.id }) { entry.id = c.nextID }
                c.nextID = max(c.nextID, entry.id + 1)
                c.entries.append(entry)
            }
            c.posted.merge(posted) { max($0, $1) }
            c.unsure.merge(unsure) { max($0, $1) }
            c.imported = true
        }
    }

    // MARK: Sending

    /// Sends one log now. nil: accepted, but geocaching.com did not say under which code.
    func post(_ entry: Entry) async throws -> (ref: String?, repeated: Bool) {
        // One at a time, or the same log could go out twice at once.
        let before = last
        let turn = Task { () throws -> (String?, Bool) in
            await before?.value
            return try await self.postNow(entry)
        }
        last = Task { _ = try? await turn.value }
        let (ref, repeated) = try await withTaskCancellationHandler { try await turn.value } onCancel: { turn.cancel() }
        return (ref, repeated)
    }

    private func postNow(_ entry: Entry) async throws -> (String?, Bool) {
        let key = entry.key
        guard contents.posted[key] == nil else { return (nil, true) }
        let ref: String?
        var sent = false
        do {
            // An answer was lost before? Then look in the logbook first.
            ref = try await send(entry, contents.unsure[key] != nil) {
                try self.change { $0.unsure[key] = Self.now }       // cannot be noted: not sent
                sent = true
            }
        } catch let error as LogError {
            // Only an answer to the log itself counts, not one to the look in the logbook.
            if sent, error.isAnswer { try? change { $0.unsure[key] = nil } }
            throw error
        }
        try? change { c in
            let oldest = Self.now - 30 * 86_400_000
            c.posted = c.posted.filter { $0.value > oldest }
            c.unsure = c.unsure.filter { $0.value > oldest }
            c.posted[key] = Self.now
            c.unsure[key] = nil
        }
        return (ref, false)
    }

    /// Sends what waits. Returns what stopped it, if anything. Stops early when its task is cancelled.
    func flush() async -> LogError? {
        for entry in pending() where entry.draft != true {
            if Task.isCancelled { break }
            guard contents.entries.contains(entry) else { continue }        // deleted meanwhile
            do {
                let (ref, repeated) = try await post(entry)
                finish(entry, repeated ? nil : News(entry: entry, outcome: .sent, ref: ref))
            } catch let error as LogError {
                switch error.code {
                case "already_found": finish(entry, News(entry: entry, outcome: .alreadyFound))
                case _ where error.isRefusal:
                    var draft = entry
                    draft.draft = true
                    draft.errorCode = error.code
                    draft.errorText = error.message
                    try? change { c in
                        guard let i = c.entries.firstIndex(of: entry) else { return }
                        c.entries[i] = draft
                        c.news.append(News(entry: draft, outcome: .refused))
                    }
                case "network", "login_failed", "rate_limited": return error      // the rest would fail too
                default: continue
                }
            } catch { return LogError("failed", 500, error.localizedDescription) }
        }
        return nil
    }

    private func finish(_ entry: Entry, _ news: News?) {
        try? change { c in
            c.entries.removeAll { $0.id == entry.id }
            if let news { c.news.append(news) }
        }
    }

    /// Lets a log that is on its way arrive.
    func settle() async { await last?.value }

    var hasWaiting: Bool { reload(); return contents.entries.contains { $0.draft != true } }

    func news() -> [News] { contents.news }
    func newsShown(_ count: Int) throws { try change { $0.news.removeFirst(min(count, $0.news.count)) } }

    private static var now: Double { Date().timeIntervalSince1970 * 1000 }
}

/// Codes are the ones app.js knows (`friendlyError`).
struct LogError: Error, Equatable {
    let code: String
    let status: Int
    let message: String
    var retryAfter = 0

    init(_ code: String, _ status: Int, _ message: String, retryAfter: Int = 0) {
        self.code = code; self.status = status; self.message = message; self.retryAfter = retryAfter
    }

    /// Sending the same log again will not help.
    var isRefusal: Bool { (400..<500).contains(status) && status != 429 && code != "login_failed" }
    /// geocaching.com clearly did not take the log.
    var isAnswer: Bool { ["already_found", "log_rejected", "rate_limited", "login_failed"].contains(code) }
}

/// Small values of the web side that must outlive its own storage: the list of
/// sent logs, finds, half-typed texts. One file each.
struct KeptValues {
    static let standard = KeptValues(folder: FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("kept"))
    let folder: URL

    subscript(_ name: String) -> String? { try? String(contentsOf: folder.appendingPathComponent(name), encoding: .utf8) }

    var all: [String: String] {
        let names = (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []
        return names.reduce(into: [:]) { $0[$1] = self[$1] }
    }

    func set(_ name: String, _ value: String) throws {
        guard !name.isEmpty, name.allSatisfy({ $0.isASCII && $0.isLetter }) else { throw CocoaError(.fileWriteInvalidFileName) }
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try Data(value.utf8).write(to: folder.appendingPathComponent(name), options: .atomic)
    }
}

// MARK: - What ios/web/native.js asks for

extension LogQueue {
    /// nil: not a call about logs.
    nonisolated func answer(_ name: String, _ args: [String: Any], kept: KeptValues = .standard) async throws -> Any? {
        switch name {
        case "logsOpen": return ["imported": await isImported, "kept": kept.all] as [String: Any]
        case "logsTakeOver":
            try await takeOver(Self.decode([Entry].self, args["entries"]), posted: Self.decode([String: Double].self, args["posted"]),
                               unsure: Self.decode([String: Double].self, args["unsure"]))
        case "logsKeep": try kept.set(args["name"] as? String ?? "", args["value"] as? String ?? "")
        case "logsPending": return try Self.encode(await pending())
        case "logsAdd": return try await add(Self.decode(Entry.self, args["entry"]))
        case "logsDelete": try await delete(args["id"] as? Int ?? 0)
        case "logsPost":
            do {
                let (ref, repeated) = try await post(Self.decode(Entry.self, args["entry"]))
                return ["ref": ref ?? "", "repeated": repeated] as [String: Any]
            } catch let error as LogError { return ["error": error.details] }
        case "logsFlush":
            let error = await flush()
            return ["error": error?.details ?? [:], "news": try Self.encode(await news())] as [String: Any]
        case "logsNewsShown": try await newsShown(args["count"] as? Int ?? 0)
        default: return nil
        }
        return true
    }

    private static func encode(_ value: some Encodable) throws -> Any { try JSONSerialization.jsonObject(with: JSONEncoder().encode(value)) }
    private static func decode<T: Decodable>(_ type: T.Type, _ value: Any?) throws -> T {
        guard let value, JSONSerialization.isValidJSONObject(value) else { throw CocoaError(.coderInvalidValue) }
        return try JSONDecoder().decode(type, from: JSONSerialization.data(withJSONObject: value))
    }
}

private extension LogError {
    var details: [String: Any] { ["code": code, "status": status, "message": message, "retryAfter": retryAfter] }
}
