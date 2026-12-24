import CryptoKit
import Foundation

/// The offline map of Czechia: one PMTiles file, downloaded from this project's
/// "offline-map" GitHub release (see .github/workflows/offline-map.yml).
///
/// The file arrives in small ranges added to `<version>.part`, so a lost signal
/// or a closed app never costs more than one range. The stored map stays usable
/// until a newer one is complete and its checksum fits.
actor OfflineMap {
    static let shared = OfflineMap()

    /// cz.json in the release: describes the current map.
    struct Release: Codable, Equatable {
        let version, file, sha256, builtAt: String
        let size: Int64
        let maxZoom: Int

        /// For the web side.
        var details: [String: Any] { ["version": version, "size": size, "maxZoom": maxZoom, "builtAt": builtAt] }

        /// Both end up in file names and URLs.
        var isSane: Bool {
            [version, file].allSatisfy { $0.range(of: #"^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$"#, options: .regularExpression) != nil }
                && size > 0
        }
    }

    enum Problem: Error, Equatable {
        case network, missing, damaged, failed, space(needed: Int64)

        var name: String {
            switch self {
            case .network: "network"
            case .missing: "missing"
            case .damaged: "damaged"
            case .failed: "failed"
            case .space: "space"
            }
        }
    }

    private static let spare: Int64 = 200_000_000       // always leave this much free

    private let folder: URL
    private let source: URL
    private let session: URLSession
    private let rangeSize: Int64
    private let retryDelays: [Duration]
    private let freeSpace: (URL) -> Int64?

    private var installed: Release?
    private var part: Release?
    private var download: Task<Void, Never>?
    private var problem: Problem?

    init(folder: URL = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("offline-map", isDirectory: true),
         source: URL = OfflineMap.releaseURL,
         session: URLSession = OfflineMap.makeSession(),
         rangeSize: Int64 = 4 << 20,
         retryDelays: [Duration] = [.seconds(1), .seconds(2), .seconds(5), .seconds(10)],
         freeSpace: @escaping (URL) -> Int64? = OfflineMap.freeSpace) {
        self.folder = folder
        self.source = source
        self.session = session
        self.rangeSize = rangeSize
        self.retryDelays = retryDelays
        self.freeSpace = freeSpace

        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var url = folder
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? url.setResourceValues(values)

        installed = Self.read(folder.appendingPathComponent("installed.json"))
        if let map = installed, Self.size(folder.appendingPathComponent(map.version + ".pmtiles")) != map.size { installed = nil }
        part = Self.read(folder.appendingPathComponent("part.json"))
    }

    // MARK: What the app asks for

    /// The stored map, if it is this version (the web side may still ask for a replaced one).
    func file(version: String?) -> URL? {
        guard let installed, installed.version == version else { return nil }
        return mapFile(installed)
    }

    func status() -> [String: Any] {
        var out: [String: Any] = ["state": download == nil ? "idle" : "downloading"]
        if let installed { out["installed"] = installed.details }
        if let part { out["part"] = ["have": Self.size(partFile(part)) ?? 0, "size": part.size] }
        if let problem { out["problem"] = problem.name }
        if case .space(let needed) = problem { out["needed"] = needed }
        return out
    }

    func latest() async throws -> Release {
        let (data, status) = try await get(source.appendingPathComponent("cz.json"))
        guard status == 200 else { throw status == 404 ? Problem.missing : Problem.network }
        guard let release = try? JSONDecoder().decode(Release.self, from: data), release.isSane else { throw Problem.missing }
        return release
    }

    func start() {
        guard download == nil else { return }
        problem = nil
        download = Task { await run() }
    }

    func pause() async {
        download?.cancel()
        await download?.value
    }

    func delete() async {
        await pause()
        installed = nil
        part = nil
        problem = nil
        removeAll(except: [])
    }

    /// Resolves when the running download has ended, well or not.
    func finished() async { await download?.value }

    // MARK: Download

    private func run() async {
        defer { download = nil }
        do {
            try await fetch()
        } catch {
            guard !Task.isCancelled else { return }        // paused by the user
            problem = Self.problem(for: error)
            if problem == .damaged { dropPart() }
        }
    }

    private func fetch() async throws {
        let release = try await latest()
        guard release != installed else { return dropPart() }
        if part != release || (Self.size(partFile(release)) ?? 0) > release.size {
            dropPart()
            try JSONEncoder().encode(release).write(to: folder.appendingPathComponent("part.json"), options: .atomic)
            part = release
        }
        let target = partFile(release)
        if Self.size(target) == nil { try Data().write(to: target) }
        var have = Self.size(target) ?? 0

        if let free = freeSpace(folder), free < release.size - have + Self.spare {
            throw Problem.space(needed: release.size - have + Self.spare - free)
        }
        let out = try FileHandle(forWritingTo: target)
        defer { try? out.close() }
        try out.seekToEnd()
        while have < release.size {
            try Task.checkCancellation()
            let data = try await range(of: release, from: have, to: min(have + rangeSize, release.size) - 1)
            try out.write(contentsOf: data)
            have += Int64(data.count)
        }
        try out.synchronize()

        guard try await Self.checksum(target) == release.sha256 else { throw Problem.damaged }
        try Task.checkCancellation()
        let map = mapFile(release)
        try? FileManager.default.removeItem(at: map)
        try FileManager.default.moveItem(at: target, to: map)
        // From here on the new map is the stored one.
        try JSONEncoder().encode(release).write(to: folder.appendingPathComponent("installed.json"), options: .atomic)
        installed = release
        part = nil
        removeAll(except: [map.lastPathComponent, "installed.json"])
    }

    /// One range. Short outages, and iOS suspending the app, are retried here.
    private func range(of release: Release, from: Int64, to: Int64) async throws -> Data {
        var delays = retryDelays[...]
        while true {
            do {
                let (data, status) = try await get(source.appendingPathComponent(release.file), range: "bytes=\(from)-\(to)")
                if status == 206, Int64(data.count) == to - from + 1 { return data }
                if status == 404 { throw Problem.missing }
                throw Problem.network
            } catch Problem.network {
                try Task.checkCancellation()
                guard let delay = delays.popFirst() else { throw Problem.network }
                try await Task.sleep(for: delay)
            }
        }
    }

    private func get(_ url: URL, range: String? = nil) async throws -> (Data, Int) {
        var request = URLRequest(url: url)
        if let range { request.setValue(range, forHTTPHeaderField: "Range") }
        do {
            let (data, response) = try await session.data(for: request)
            return (data, (response as? HTTPURLResponse)?.statusCode ?? 0)
        } catch {
            throw Problem.network
        }
    }

    // MARK: Files

    /// For the native map; the web one asks for ranges.
    var installedFile: URL? { installed.map(mapFile) }
    private func mapFile(_ release: Release) -> URL { folder.appendingPathComponent(release.version + ".pmtiles") }
    private func partFile(_ release: Release) -> URL { folder.appendingPathComponent(release.version + ".part") }

    private func dropPart() {
        if let part { try? FileManager.default.removeItem(at: partFile(part)) }
        try? FileManager.default.removeItem(at: folder.appendingPathComponent("part.json"))
        part = nil
    }

    private func removeAll(except keep: Set<String>) {
        for name in (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? [] where !keep.contains(name) {
            try? FileManager.default.removeItem(at: folder.appendingPathComponent(name))
        }
    }

    private static func read(_ url: URL) -> Release? {
        guard let data = try? Data(contentsOf: url), let release = try? JSONDecoder().decode(Release.self, from: data),
              release.isSane else { return nil }
        return release
    }

    private static func size(_ url: URL) -> Int64? {
        ((try? FileManager.default.attributesOfItem(atPath: url.path))?[.size] as? NSNumber)?.int64Value
    }

    /// Off the actor: takes about a second for the whole map.
    private static func checksum(_ url: URL) async throws -> String {
        try await Task.detached {
            let file = try FileHandle(forReadingFrom: url)
            defer { try? file.close() }
            var hash = SHA256()
            while try autoreleasepool(invoking: {
                guard let block = try file.read(upToCount: 1 << 20), !block.isEmpty else { return false }
                hash.update(data: block)
                return true
            }) {}
            return hash.finalize().map { String(format: "%02x", $0) }.joined()
        }.value
    }

    private static func problem(for error: Error) -> Problem {
        if let problem = error as? Problem { return problem }
        if (error as? CocoaError)?.code == .fileWriteOutOfSpace || (error as? POSIXError)?.code == .ENOSPC {
            return .space(needed: spare)
        }
        return .failed
    }

    static func freeSpace(_ folder: URL) -> Int64? {
        // A new URL each time: URLs remember values they were asked for.
        let keys: Set<URLResourceKey> = [.volumeAvailableCapacityForImportantUsageKey, .volumeAvailableCapacityKey]
        guard let values = try? URL(fileURLWithPath: folder.path).resourceValues(forKeys: keys) else { return nil }
        if let free = values.volumeAvailableCapacityForImportantUsage, free > 0 { return free }
        return values.volumeAvailableCapacity.map(Int64.init)       // the simulator answers 0 above
    }

    static func makeSession() -> URLSession {
        let config = URLSessionConfiguration.ephemeral
        config.httpAdditionalHeaders = ["User-Agent": "iGeo/1.0 (personal iPhone app; github.com/damborik22/iGeo)"]
        config.timeoutIntervalForRequest = 30
        return URLSession(configuration: config)
    }

    static var releaseURL: URL {
        #if DEBUG
        // The simulator check downloads a tiny made-up map from the build machine.
        if let test = ProcessInfo.processInfo.environment["OFFLINE_MAP_URL"], let url = URL(string: test) { return url }
        #endif
        return URL(string: "https://github.com/damborik22/iGeo/releases/download/offline-map/")!
    }
}

/// Answers an HTTP range request from a file, reading only the bytes asked for.
enum ByteRange {
    private static let limit: Int64 = 32 << 20      // a map tile or index is far smaller

    static func read(_ file: URL?, _ header: String?) -> (Int, [String: String], Data) {
        func reply(_ status: Int, _ data: Data = Data(), _ extra: [String: String] = [:]) -> (Int, [String: String], Data) {
            (status, ["Content-Type": "application/octet-stream", "Content-Length": "\(data.count)",
                      "Accept-Ranges": "bytes", "Cache-Control": "no-store"].merging(extra) { $1 }, data)
        }
        guard let file, let handle = try? FileHandle(forReadingFrom: file) else { return reply(404) }
        defer { try? handle.close() }
        guard let end = try? handle.seekToEnd() else { return reply(404) }
        let size = Int64(end)
        guard let (from, to) = parse(header, size: size) else { return reply(416, Data(), ["Content-Range": "bytes */\(size)"]) }
        guard (try? handle.seek(toOffset: UInt64(from))) != nil,
              let data = try? handle.read(upToCount: Int(min(to - from + 1, limit))), !data.isEmpty else { return reply(404) }
        return reply(206, data, ["Content-Range": "bytes \(from)-\(from + Int64(data.count) - 1)/\(size)"])
    }

    /// "bytes=a-b", "bytes=a-" or "bytes=-n", as first and last byte.
    static func parse(_ header: String?, size: Int64) -> (Int64, Int64)? {
        guard let header, header.hasPrefix("bytes=") else { return nil }
        let ends = header.dropFirst(6).split(separator: "-", omittingEmptySubsequences: false)
        guard ends.count == 2 else { return nil }
        if ends[0].isEmpty {
            guard let last = Int64(ends[1]), last > 0, size > 0 else { return nil }
            return (max(0, size - last), size - 1)
        }
        guard let from = Int64(ends[0]), from >= 0, from < size else { return nil }
        if ends[1].isEmpty { return (from, size - 1) }
        guard let to = Int64(ends[1]), to >= from else { return nil }
        return (from, min(to, size - 1))
    }
}
