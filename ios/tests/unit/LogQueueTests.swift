import XCTest
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import iGeo

/// A pretend geocaching.com with a logbook.
private final class FakeSite {
    var online = true, signedIn = true, refuse = false, already = false
    var loseAnswers = 0
    var posts = 0
    var book: [[String: Any]] = []
    var delay: Duration?
    var urls: [String] = []

    func fetch(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let url = request.url!
        urls.append(url.absoluteString)
        if let delay { try? await Task.sleep(for: delay) }
        func reply(_ body: Any, at: URL = url) throws -> (Data, HTTPURLResponse) {
            let data = try (body as? String).map { Data($0.utf8) } ?? JSONSerialization.data(withJSONObject: body)
            return (data, HTTPURLResponse(url: at, statusCode: 200, httpVersion: nil, headerFields: nil)!)
        }
        guard online else { throw URLError(.notConnectedToInternet) }
        guard signedIn else { return try reply("<html>", at: URL(string: "https://www.geocaching.com/account/signin?returnUrl=x")!) }
        if url.path == "/api/auth/csrf" { return try reply(["csrfToken": "t"]) }
        if url.path == "/seek/cache_details.aspx" { return try reply("<script>userToken = 'ABC+1';</script>") }
        if url.path == "/seek/geocache.logbook" {
            XCTAssert(url.absoluteString.contains("tkn=ABC%2B1"))
            return try reply(["status": "success", "data": book])
        }
        XCTAssertEqual(request.value(forHTTPHeaderField: "CSRF-Token"), "t")
        XCTAssert(url.absoluteString.hasSuffix("web.logs.createGeocacheLog?batch=1"))
        posts += 1
        if refuse { return try reply([["error": ["statusCode": 422, "errorMessage": "Failed; Text is not allowed"]]]) }
        if already { return try reply([["result": ["statusCode": 422, "errorMessage": "Cannot log duplicate FoundIt on same geocache."]]]) }
        let sent = try JSONSerialization.jsonObject(with: request.httpBody!) as! [String: [String: Any]]
        let log = sent["0"]!["body"] as! [String: Any]
        let day = (log["logDate"] as! String).prefix(10).split(separator: "-")
        book.append(["LogID": 900_000 + posts, "LogTypeImage": "\(log["logType"]!).png", "Visited": "\(day[1])/\(day[2])/\(day[0])", "LogText": Self.html(log["logText"] as! String)])
        if loseAnswers > 0 { loseAnswers -= 1; throw URLError(.timedOut) }
        return try reply([["result": ["data": ["logReferenceCode": "GLNEW\(posts)"]]]])
    }

    /// Roughly what the site makes of Markdown.
    static func html(_ text: String) -> String {
        let lines = text.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: "á", with: "&aacute;").replacingOccurrences(of: "ř", with: "&#345;")
            .replacingOccurrences(of: #"\*\*(.+?)\*\*"#, with: "<strong>$1</strong>", options: .regularExpression)
            .replacingOccurrences(of: #"\[(.+?)\]\(.+?\)"#, with: "<a href=\"#\">$1</a>", options: .regularExpression)
            .components(separatedBy: "\n")
        return lines.map { $0.replacingOccurrences(of: #"^(-|\d+\.) (.*)$"#, with: "<li>$2</li>", options: .regularExpression) }.joined(separator: "<br />")
    }
}

final class LogQueueTests: XCTestCase {
    private var file: URL!
    private var site: FakeSite!

    override func setUp() {
        file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString).appendingPathComponent("logs.json")
        site = FakeSite()
    }

    override func tearDown() { try? FileManager.default.removeItem(at: file.deletingLastPathComponent()) }

    private func queue() -> LogQueue { LogQueue(file: file, client: LogClient(userAgent: { "UA" }, fetch: site.fetch)) }
    private func log(_ text: String = "Díky", _ type: String = "note", date: String = "2026-01-02") -> LogQueue.Entry {
        LogQueue.Entry(wp: "GC1", type: type, text: text, date: date)
    }

    func testWaitingLogsSurviveRestartAndDamage() async throws {
        try await queue().add(log())
        var pending = await queue().pending()
        XCTAssertEqual(pending.map(\.text), ["Díky"])
        try Data("broken".utf8).write(to: file)
        pending = await queue().pending()
        XCTAssertEqual(pending.count, 1, "the spare copy is used")
    }

    func testFailedSaveIsReported() async throws {
        let q = queue()
        try FileManager.default.removeItem(at: file.deletingLastPathComponent())
        do { try await q.add(log()); XCTFail("should throw") } catch {}
        let pending = await q.pending()
        XCTAssertEqual(pending, [])
        do { _ = try await q.post(log()); XCTFail("should throw") } catch {}
        XCTAssertEqual(site.posts, 0, "not sent when that cannot be noted")
    }

    func testFlushSendsOnceAndTellsTheWebSide() async throws {
        let q = queue()
        try await q.add(log("a")); try await q.add(log("a")); try await q.add(log("b"))
        var draft = log("c"); draft.draft = true
        try await q.add(draft)
        let problem = await q.flush()
        XCTAssertNil(problem)
        XCTAssertEqual(site.posts, 2, "identical logs go out once, drafts not at all")
        let pending = await q.pending()
        XCTAssertEqual(pending.map(\.text), ["c"])
        let news = await queue().news()
        XCTAssertEqual(news.map(\.ref), ["GLNEW1", "GLNEW2"])
        try await q.newsShown(2)
        let after = await q.news()
        XCTAssertEqual(after, [])
    }

    func testLogsWaitWithoutSignalOrSignIn() async throws {
        let q = queue()
        try await q.add(log())
        site.online = false
        var problem = await q.flush()
        XCTAssertEqual(problem?.code, "network")
        site.online = true; site.signedIn = false
        problem = await q.flush()
        XCTAssertEqual(problem?.code, "login_failed")
        var waiting = await q.hasWaiting
        XCTAssert(waiting)
        site.signedIn = true
        _ = await q.flush()
        waiting = await q.hasWaiting
        XCTAssertFalse(waiting)
        XCTAssertEqual(site.book.count, 1)
    }

    func testRefusedLogBecomesADraft() async throws {
        let q = queue()
        try await q.add(log("x")); site.refuse = true
        _ = await q.flush(); _ = await q.flush()
        XCTAssertEqual(site.posts, 1)
        let pending = await q.pending()
        XCTAssertEqual(pending.first?.draft, true)
        XCTAssertEqual(pending.first?.errorText, "Text is not allowed")
        let news = await q.news()
        XCTAssertEqual(news.map(\.outcome), [.refused])
    }

    func testDuplicateFindIsDone() async throws {
        let q = queue()
        try await q.add(log("x", "found_it")); site.already = true
        _ = await q.flush()
        let news = await q.news(), waiting = await q.hasWaiting
        XCTAssertEqual(news.map(\.outcome), [.alreadyFound])
        XCTAssertFalse(waiting)
    }

    func testDeletedWhileSendingDoesNotComeBack() async throws {
        let q = queue()
        let id = try await q.add(log()); site.refuse = true; site.delay = .milliseconds(100)
        async let done = q.flush()
        try await Task.sleep(for: .milliseconds(50))
        try await q.delete(id)
        _ = await done
        let pending = await q.pending()
        XCTAssertEqual(pending, [])
    }

    func testLostAnswerIsNotSentTwice() async throws {
        let text = "Byl jsem tu, **díky** & řádně <3 (moc)!\n1. první\n- druhý [odkaz](https://example.com/a_b)"
        let q = queue()
        try await q.add(log(text)); site.loseAnswers = 1
        let problem = await q.flush()
        XCTAssertEqual(problem?.code, "network")
        _ = await queue().flush()       // also after a restart
        XCTAssertEqual(site.posts, 1)
        let news = await queue().news()
        XCTAssertEqual(news.map(\.ref), [LogClient.code(900_001)])
        // never arrived: sent again
        site.online = false
        do { _ = try await q.post(log("jiný")); XCTFail("offline") } catch {}
        site.online = true
        let again = try await q.post(log("jiný"))
        XCTAssertFalse(again.repeated)
        XCTAssertEqual(site.posts, 2)
    }

    func testFailedLookIsNoAnswer() async throws {
        let q = queue()
        try await q.add(log()); site.loseAnswers = 1
        _ = await q.flush()
        site.signedIn = false
        let problem = await q.flush()
        XCTAssertEqual(problem?.code, "login_failed")
        site.signedIn = true
        _ = await q.flush()
        XCTAssertEqual(site.posts, 1, "still looks in the logbook first")
    }

    func testChangesWhileSendingAreKept() async throws {
        let q = queue()
        for i in 0..<40 {
            site.loseAnswers = 1
            async let sending: Void = { _ = try? await q.post(self.log("s\(i)")) }()
            async let adding: Void = { for j in 0..<4 { _ = try? await q.add(self.log("\(i)-\(j)")) } }()
            _ = await (sending, adding)
        }
        let again = queue(), pending = await again.pending().count
        XCTAssertEqual(pending, 160)
        for i in 0..<40 { _ = try await again.post(log("s\(i)")) }
        XCTAssertEqual(site.posts, 40, "every lost answer was noted")
    }

    func testCancelledSendingStops() async throws {
        let q = queue()
        for i in 0..<5 { try await q.add(log("\(i)")) }
        site.delay = .milliseconds(100)
        let work = Task { await q.flush() }
        try await Task.sleep(for: .milliseconds(50))
        work.cancel()
        _ = await work.value
        XCTAssertLessThan(site.posts, 2)
        site.delay = nil
        _ = await q.flush()
        XCTAssertEqual(site.posts, 5)
    }

    func testSameTextOnAnotherDayIsSent() async throws {
        site.loseAnswers = 1
        site.book = [["LogID": 1, "LogTypeImage": "4.png", "Visited": "05/03/2025", "LogText": "TFTC"]]
        let q = queue()
        do { _ = try await q.post(log("TFTC")); XCTFail("lost") } catch {}
        site.book.removeLast()          // it had not arrived after all
        _ = try await q.post(log("TFTC"))
        XCTAssertEqual(site.posts, 2)
    }

    func testTwoSendersAtOnce() async throws {
        let q = queue()
        site.delay = .milliseconds(20)
        try await q.add(log())
        async let one = q.flush()
        async let two = q.flush()
        async let three = q.post(log())
        _ = try await (one, two, three)
        XCTAssertEqual(site.posts, 1)
    }

    func testTakeOverHappensOnce() async throws {
        let q = queue()
        let old = log("starý")
        try await q.takeOver([old], posted: [log("hotový").key: Date().timeIntervalSince1970 * 1000], unsure: [:])
        try await q.takeOver([old], posted: [:], unsure: [:])
        let pending = await q.pending()
        XCTAssertEqual(pending.count, 1)
        let repeated = try await q.post(log("hotový")).repeated
        XCTAssert(repeated)
    }

    /// The calls of native.js, with the kinds of values WebKit hands over.
    func testCallsFromTheWebSide() async throws {
        let q = queue(), kept = KeptValues(folder: file.deletingLastPathComponent().appendingPathComponent("kept"))
        func call(_ name: String, _ args: [String: Any] = [:]) async throws -> [String: Any] {
            let answer = try await q.answer(name, args, kept: kept)
            return answer as? [String: Any] ?? ["value": answer as Any]
        }
        let entry: [String: Any] = ["id": 0, "wp": "gc1", "type": "note", "text": "a", "date": "2026-01-02", "draft": NSNumber(value: false)]
        _ = try await call("logsKeep", ["name": "myLogs", "value": "[]"])
        do { _ = try await call("logsKeep", ["name": "../x", "value": ""]); XCTFail("outside its folder") } catch {}
        var open = try await call("logsOpen")
        XCTAssertEqual(open["kept"] as? [String: String], ["myLogs": "[]"])
        XCTAssertEqual(open["imported"] as? Bool, false)
        var old = entry
        old["id"] = 7; old["draft"] = true; old["errorText"] = "ne"
        _ = try await call("logsTakeOver", ["entries": [old], "posted": [String: Any](), "unsure": ["k": NSNumber(value: 1)]])
        open = try await call("logsOpen")
        XCTAssertEqual(open["imported"] as? Bool, true)
        let added = try await call("logsAdd", ["entry": entry])["value"] as? Int
        XCTAssertEqual(added, 8, "drafts keep their number")
        site.signedIn = false
        let refused = try await call("logsPost", ["entry": entry])["error"] as? [String: Any]
        XCTAssertEqual(refused?["code"] as? String, "login_failed")
        site.signedIn = true
        let flushed = try await call("logsFlush")
        XCTAssertEqual((flushed["error"] as? [String: Any])?.count, 0)
        XCTAssertEqual((flushed["news"] as? [[String: Any]])?.first?["outcome"] as? String, "sent")
        let left = try await call("logsPending")["value"] as? [[String: Any]]
        XCTAssertEqual(left?.map { $0["errorText"] as? String }, ["ne"])
        XCTAssert(JSONSerialization.isValidJSONObject(flushed))
        let unknown = try await q.answer("other", [:], kept: kept)
        XCTAssertNil(unknown)
    }

    func testDatesAndCodes() {
        for shown in ["2026-01-02", "1/2/2026", "02/01/2026", "2. 1. 2026", "02.Jan.2026", "Jan/02/2026", "02 Jan 26"] {
            XCTAssert(LogClient.sameDay("2026-01-02", shown), shown)
        }
        XCTAssertFalse(LogClient.sameDay("2026-01-02", "03/01/2026"))
        XCTAssertEqual(LogClient.bare(html: "<p>Stra&szlig;e &amp; k&oslash;b &#x159;&nbsp;</p>"), LogClient.bare(typed: "Straße & køb ř"))
        XCTAssertEqual(LogClient.code(1000), "GL3E8")
        XCTAssertEqual(LogClient.code(900_001), "GL1D0A7")     // as gc.js says
    }
}
