import CryptoKit
import XCTest
@testable import iGeo

/// A pretend GitHub release: answers ranges of `map`, or whatever `intercept` says.
private final class FakeRelease: URLProtocol {
    static var map = Data()
    static var json = Data()
    static var ranges: [String] = []
    static var intercept: ((_ rangeRequests: Int) throws -> Int?)?

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    override func startLoading() {
        var status = 200
        var body = Self.json
        if let range = request.value(forHTTPHeaderField: "Range") {
            Self.ranges.append(range)
            do {
                if let forced = try Self.intercept?(Self.ranges.count) {
                    status = forced
                    body = Data()
                } else {
                    let ends = range.dropFirst(6).split(separator: "-").compactMap { Int($0) }
                    status = 206
                    body = Self.map.subdata(in: ends[0]..<ends[1] + 1)
                }
            } catch { client?.urlProtocol(self, didFailWithError: error); return }
        } else if body.isEmpty { status = 404 }
        let response = HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: body)
        client?.urlProtocolDidFinishLoading(self)
    }
}

final class OfflineMapTests: XCTestCase {
    private var folder: URL!

    override func setUp() {
        folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        FakeRelease.ranges = []
        FakeRelease.intercept = nil
        publish("one", bytes: 1000)
    }

    override func tearDown() { try? FileManager.default.removeItem(at: folder) }

    @discardableResult
    private func publish(_ version: String, bytes: Int, sha: String? = nil) -> Data {
        let map = Data((0..<bytes).map { UInt8(truncatingIfNeeded: $0 &* 7 &+ version.count) })
        let hash = SHA256.hash(data: map).map { String(format: "%02x", $0) }.joined()
        FakeRelease.map = map
        FakeRelease.json = try! JSONEncoder().encode(OfflineMap.Release(
            version: version, file: "cz-\(version).pmtiles", sha256: sha ?? hash, builtAt: "2026-12-23", size: Int64(bytes), maxZoom: 13))
        return map
    }

    private func store(retries: Int = 0, free: Int64? = nil) -> OfflineMap {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [FakeRelease.self]
        return OfflineMap(folder: folder, source: URL(string: "https://example.test/map/")!, session: URLSession(configuration: config),
                          rangeSize: 300, retryDelays: Array(repeating: .milliseconds(1), count: retries), freeSpace: { _ in free })
    }

    private func download(_ store: OfflineMap) async { await store.start(); await store.finished() }
    private func problem(_ store: OfflineMap) async -> String? { await store.status()["problem"] as? String }
    private func have(_ store: OfflineMap) async -> Int64? { (await store.status()["part"] as? [String: Any])?["have"] as? Int64 }
    private var names: [String] { (try? FileManager.default.contentsOfDirectory(atPath: folder.path).sorted()) ?? [] }

    func testDownloadsStoresAndRemembers() async throws {
        let store = store()
        await download(store)
        XCTAssertEqual(FakeRelease.ranges, ["bytes=0-299", "bytes=300-599", "bytes=600-899", "bytes=900-999"])
        let file = await store.file(version: "one")
        XCTAssertEqual(try Data(contentsOf: XCTUnwrap(file)), FakeRelease.map)
        XCTAssertEqual(names, ["installed.json", "one.pmtiles"])
        let afterRestart = await self.store().file(version: "one")
        XCTAssertEqual(afterRestart, file)
        let otherVersion = await store.file(version: "two")
        XCTAssertNil(otherVersion)
        XCTAssertEqual(try URL(fileURLWithPath: folder.path).resourceValues(forKeys: [.isExcludedFromBackupKey]).isExcludedFromBackup, true)
    }

    func testShortOutageIsRetried() async {
        FakeRelease.intercept = { n in
            if n == 2 { throw URLError(.networkConnectionLost) }
            return n == 3 ? 503 : nil
        }
        let store = store(retries: 2)
        await download(store)
        let file = await store.file(version: "one")
        XCTAssertNotNil(file)
    }

    func testInterruptedDownloadContinuesAfterRestart() async throws {
        FakeRelease.intercept = { n in if n > 2 { throw URLError(.notConnectedToInternet) }; return nil }
        let first = store()
        await download(first)
        let why = await problem(first), kept = await have(first)
        XCTAssertEqual(why, "network")
        XCTAssertEqual(kept, 600)

        FakeRelease.intercept = nil
        FakeRelease.ranges = []
        let second = store()
        await download(second)
        XCTAssertEqual(FakeRelease.ranges.first, "bytes=600-899")
        let file = await second.file(version: "one")
        XCTAssertEqual(try Data(contentsOf: XCTUnwrap(file)), FakeRelease.map)
    }

    func testPauseKeepsWhatArrived() async {
        let store = store()
        let paused = expectation(description: "paused")
        FakeRelease.intercept = { n in
            if n == 2 { Task { await store.pause(); paused.fulfill() }; Thread.sleep(forTimeInterval: 0.3) }
            return nil
        }
        await store.start()
        await fulfillment(of: [paused], timeout: 10)
        let status = await store.status(), kept = await have(store)
        XCTAssertEqual(status["state"] as? String, "idle")
        XCTAssertNil(status["problem"])
        XCTAssertEqual(kept, 300)
    }

    func testLowStorage() async {
        let store = store(free: 150_000_000)
        await download(store)
        let status = await store.status()
        XCTAssertEqual(status["problem"] as? String, "space")
        XCTAssertEqual(status["needed"] as? Int64, 50_001_000)
        XCTAssertEqual(FakeRelease.ranges, [])
    }

    func testDamagedMapIsRemoved() async {
        publish("bad", bytes: 1000, sha: "00")
        let store = store()
        await download(store)
        let why = await problem(store), file = await store.file(version: "bad")
        XCTAssertEqual(why, "damaged")
        XCTAssertNil(file)
        XCTAssertEqual(names, [])
    }

    func testNotPublishedYet() async {
        FakeRelease.json = Data()
        let store = store()
        await download(store)
        let why = await problem(store)
        XCTAssertEqual(why, "missing")
    }

    func testNewerMapReplacesTheOldOnlyWhenComplete() async throws {
        let store = store()
        await download(store)
        let newer = publish("newer", bytes: 700)
        FakeRelease.ranges = []
        FakeRelease.intercept = { n in n > 1 ? 503 : nil }
        await download(store)
        let old = await store.file(version: "one")
        XCTAssertNotNil(old, "the old map must keep working")
        FakeRelease.intercept = nil
        await download(store)
        let file = await store.file(version: "newer")
        XCTAssertEqual(try Data(contentsOf: XCTUnwrap(file)), newer)
        XCTAssertEqual(names, ["installed.json", "newer.pmtiles"])
    }

    func testDelete() async {
        let store = store()
        await download(store)
        await store.delete()
        let status = await store.status()
        XCTAssertNil(status["installed"])
        XCTAssertEqual(names, [])
    }

    func testByteRanges() throws {
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try Data("0123456789".utf8).write(to: file)
        defer { try? FileManager.default.removeItem(at: file) }
        func read(_ range: String?) -> String {
            let (status, headers, data) = ByteRange.read(file, range)
            return "\(status) \(headers["Content-Range"] ?? "-") \(String(decoding: data, as: UTF8.self))"
        }
        XCTAssertEqual(read("bytes=2-4"), "206 bytes 2-4/10 234")
        XCTAssertEqual(read("bytes=8-99"), "206 bytes 8-9/10 89")
        XCTAssertEqual(read("bytes=7-"), "206 bytes 7-9/10 789")
        XCTAssertEqual(read("bytes=-3"), "206 bytes 7-9/10 789")
        for bad in ["bytes=10-12", "bytes=5-2", "bytes=x-1", "items=0-1", "bytes=0-1,3-4", nil] {
            XCTAssertEqual(read(bad), "416 bytes */10 ")
        }
        XCTAssertEqual(ByteRange.read(nil, "bytes=0-1").0, 404)
    }
}
