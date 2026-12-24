import CryptoKit
import Foundation
import WebKit

/// Serves igeo://localhost/… : the bundled web UI, and map tiles under
/// /__tile/<host>/<path>, kept on the phone so visited areas work offline, and
/// byte ranges of the downloaded map of Czechia under /offline/cz.pmtiles.
final class LocalFiles: NSObject, WKURLSchemeHandler {
    static let scheme = "igeo"
    private static let tileHosts: Set<String> = ["api.mapy.com", "tile.openstreetmap.org"]
    private var running: [ObjectIdentifier: Task<Void, Never>] = [:]

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let id = ObjectIdentifier(task)
        running[id] = Task { @MainActor [weak self] in
            let (status, headers, data) = await Self.answer(task.request)
            // A stopped task must never be answered: WebKit throws.
            guard let self, self.running.removeValue(forKey: id) != nil, let url = task.request.url,
                  let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers) else { return }
            task.didReceive(response)
            task.didReceive(data)
            task.didFinish()
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
        running.removeValue(forKey: ObjectIdentifier(task))?.cancel()
    }

    private static func answer(_ request: URLRequest) async -> (Int, [String: String], Data) {
        if let url = request.url, url.path == "/offline/cz.pmtiles" {
            let version = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "v" }?.value
            return ByteRange.read(await OfflineMap.shared.file(version: version), request.value(forHTTPHeaderField: "Range"))
        }
        let (status, type, data) = await load(request.url)
        return (status, ["Content-Type": type, "Content-Length": "\(data.count)", "Cache-Control": "no-cache"], data)
    }

    private static func load(_ url: URL?) async -> (Int, String, Data) {
        let missing = (404, "text/plain", Data())
        guard let url else { return missing }
        if url.path.hasPrefix("/__tile/") {
            let rest = url.absoluteString.components(separatedBy: "/__tile/").dropFirst().joined(separator: "/__tile/")
            guard let remote = URL(string: "https://" + rest), tileHosts.contains(remote.host ?? "") else { return missing }
            guard let data = await TileStore.shared.tile(remote) else { return (504, "text/plain", Data()) }
            return (200, data.starts(with: [0x89, 0x50]) ? "image/png" : "image/jpeg", data)
        }
        guard let root = Bundle.main.url(forResource: "www", withExtension: nil)?.standardizedFileURL else { return missing }
        let file = root.appendingPathComponent(url.path).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else { return missing }
        let types = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8",
                     "css": "text/css; charset=utf-8", "png": "image/png"]
        return (200, types[file.pathExtension] ?? "application/octet-stream", data)
    }
}

/// Map tiles on disk: stored copy first, network otherwise.
actor TileStore {
    static let shared = TileStore()
    private static let limit = 800_000_000          // bytes
    private let folder: URL
    private var writes = 0
    private let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpAdditionalHeaders = ["User-Agent": "iGeo/1.0 (personal iPhone app; github.com/damborik22/iGeo)"]
        config.timeoutIntervalForRequest = 20
        return URLSession(configuration: config)
    }()

    init() {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        folder = base.appendingPathComponent("tiles", isDirectory: true)
        Self.prepare(folder)
    }

    private static func prepare(_ folder: URL) {
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var url = folder
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? url.setResourceValues(values)
    }

    func tile(_ url: URL) async -> Data? {
        let (status, data) = await answer(url)
        return status == 200 ? data : nil
    }

    /// status nil: no connection.
    func answer(_ url: URL) async -> (status: Int?, data: Data) {
        // The key is not part of the name, so changing it keeps stored tiles.
        let name = SHA256.hash(data: Data("\(url.host ?? "")\(url.path)".utf8)).map { String(format: "%02x", $0) }.joined()
        let file = folder.appendingPathComponent(name)
        if let data = try? Data(contentsOf: file) { return (200, data) }
        guard let (data, response) = try? await session.data(from: url), let status = (response as? HTTPURLResponse)?.statusCode else { return (nil, Data()) }
        guard status == 200, !data.isEmpty else { return (status == 200 ? 404 : status, Data()) }
        try? data.write(to: file, options: .atomic)
        writes += 1
        if writes % 500 == 0 { trim() }
        return (200, data)
    }

    func clear() {
        try? FileManager.default.removeItem(at: folder)
        Self.prepare(folder)
    }

    private func trim() {
        let keys: Set<URLResourceKey> = [.fileSizeKey, .contentModificationDateKey]
        let files = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: Array(keys))) ?? []
        var entries = files.compactMap { file -> (URL, Int, Date)? in
            guard let v = try? file.resourceValues(forKeys: keys) else { return nil }
            return (file, v.fileSize ?? 0, v.contentModificationDate ?? .distantPast)
        }
        var total = entries.reduce(0) { $0 + $1.1 }
        guard total > Self.limit else { return }
        entries.sort { $0.2 < $1.2 }
        for (file, size, _) in entries where total > Self.limit * 9 / 10 {
            try? FileManager.default.removeItem(at: file)
            total -= size
        }
    }
}
