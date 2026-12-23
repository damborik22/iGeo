import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking      // unit tests on Linux
#endif

/// Posts logs to geocaching.com the way its own log page does.
/// Reading caches (and editing sent logs) stays in ios/web/gc.js.
struct LogClient {
    typealias Fetch = (URLRequest) async throws -> (Data, HTTPURLResponse)

    /// Ends in the shared cookies, so it is signed in like the rest of the app.
    static let session: URLSession = {
        let config = URLSessionConfiguration.default
        config.httpCookieStorage = .shared
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.timeoutIntervalForRequest = 20       // without any data
        config.timeoutIntervalForResource = 60      // in all, on a trickling signal
        return URLSession(configuration: config)
    }()

    var userAgent: () async -> String? = { KeptValues.standard["userAgent"] }
    var fetch: Fetch = { request in
        let (data, response) = try await LogClient.session.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        return (data, http)
    }

    private static let base = "https://www.geocaching.com"
    static let types = ["found_it": 2, "didnt_find_it": 3, "note": 4, "will_attend": 9, "attended": 10, "needs_maintenance": 45]

    // MARK: Requests

    private func request(_ path: String, _ query: [(String, String)] = [], headers: [String: String] = [:], body: Data? = nil) async throws -> (String, HTTPURLResponse) {
        var parts = URLComponents(string: Self.base + path)!
        if !query.isEmpty { parts.queryItems = query.map { URLQueryItem(name: $0.0, value: $0.1) } }
        // URLComponents leaves "+" alone, but servers read it as a space.
        parts.percentEncodedQuery = parts.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        var request = URLRequest(url: parts.url!)
        request.httpMethod = body == nil ? "GET" : "POST"
        request.httpBody = body
        request.setValue("en-US,en;q=0.9", forHTTPHeaderField: "Accept-Language")
        if let agent = await userAgent() { request.setValue(agent, forHTTPHeaderField: "User-Agent") }
        headers.forEach { request.setValue($1, forHTTPHeaderField: $0) }

        let data: Data, response: HTTPURLResponse
        do { (data, response) = try await fetch(request) } catch { throw LogError("network", 0, error.localizedDescription) }
        if response.statusCode == 429 {
            let wait = max((Int(response.value(forHTTPHeaderField: "x-rate-limit-reset") ?? "") ?? 0) + 5, 15)
            throw LogError("rate_limited", 429, "geocaching.com rate limit - retry in ~\(wait) s", retryAfter: wait)
        }
        if response.statusCode == 401 || response.url?.path.lowercased().contains("/account/signin") == true {
            throw LogError("login_failed", 401, "not signed in to geocaching.com")
        }
        return (String(decoding: data, as: UTF8.self), response)
    }

    private static func json(_ text: String) -> Any? { try? JSONSerialization.jsonObject(with: Data(text.utf8), options: .fragmentsAllowed) }

    /// The first value under `key`, however deep: the answers are nested differently for each outcome.
    static func find(_ key: String, in node: Any?) -> Any? {
        if let dict = node as? [String: Any] {
            if let value = dict[key], !(value is NSNull) { return value }
            return dict.values.lazy.compactMap { find(key, in: $0) }.first
        }
        return (node as? [Any])?.lazy.compactMap { find(key, in: $0) }.first
    }

    // MARK: Posting

    /// `willSend` is called right before the log leaves the phone.
    func post(_ entry: LogQueue.Entry, willSend: () async throws -> Void) async throws -> String? {
        guard let type = Self.types[entry.type] else { throw LogError("bad_log_type", 400, "Unsupported log type \(entry.type)") }
        guard !entry.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { throw LogError("empty_text", 400, "Log text must not be empty") }
        guard entry.date.range(of: #"^\d{4}-\d\d-\d\d$"#, options: .regularExpression) != nil else { throw LogError("bad_date", 400, "date must be YYYY-MM-DD") }
        let wp = entry.wp.uppercased()
        let referer = "\(Self.base)/live/geocache/\(wp)/log"

        let (page, first) = try await request("/api/auth/csrf", headers: ["Accept": "application/json", "Referer": referer])
        guard first.statusCode < 400, let token = Self.find("csrfToken", in: Self.json(page)) as? String, !token.isEmpty else {
            throw LogError("log_failed", 502, "no CSRF token (HTTP \(first.statusCode))")
        }
        let log: [String: Any] = ["images": [String](), "logDate": "\(entry.date)T12:00:00", "logText": entry.text, "logType": type,
                                  "trackables": [String](), "geocacheReferenceCode": "", "usedFavoritePoint": false]
        let body = try JSONSerialization.data(withJSONObject: ["0": ["referenceCode": wp, "body": log] as [String: Any]])
        try await willSend()
        let (text, response) = try await request("/api/live/v1/trpc/web.logs.createGeocacheLog", [("batch", "1")], headers: [
            "CSRF-Token": token, "Content-Type": "application/json", "Accept": "application/json", "Origin": Self.base, "Referer": referer,
        ], body: body)

        let answer = Self.json(text)
        if let ref = Self.find("logReferenceCode", in: answer) as? String { return ref }
        let code = (Self.find("statusCode", in: answer) as? NSNumber)?.intValue ?? response.statusCode
        let reason = Self.find("errorMessage", in: answer) as? String ?? Self.find("statusMessage", in: answer) as? String ?? ""
        if reason.range(of: "duplicate", options: .caseInsensitive) != nil,
           reason.range(of: #"found\s*it"#, options: [.caseInsensitive, .regularExpression]) != nil {
            throw LogError("already_found", 409, reason)
        }
        if (400..<500).contains(code), !reason.isEmpty {
            let last = reason.split(separator: ";").last.map(String.init) ?? reason
            throw LogError("log_rejected", 422, String(last.trimmingCharacters(in: .whitespaces).prefix(200)))
        }
        throw LogError("log_failed", 502, "unexpected answer (HTTP \(response.statusCode)): \(text.prefix(200))")
    }

    // MARK: Looking a log up

    /// The code of this very log, if it already is in the user's own logbook for the cache.
    func find(_ entry: LogQueue.Entry) async throws -> String? {
        let (page, _) = try await request("/seek/cache_details.aspx", [("wp", entry.wp.uppercased())])
        guard let mark = page.range(of: #"userToken\s*=\s*'[^']+'"#, options: .regularExpression),
              let token = page[mark].split(separator: "'").last else { throw LogError("logs_failed", 502, "no logbook token") }
        let (text, _) = try await request("/seek/geocache.logbook", [
            ("tkn", String(token)), ("idx", "1"), ("num", "25"), ("decrypt", "true"), ("sp", "true"),
        ])
        guard let book = Self.json(text) as? [String: Any], book["status"] as? String == "success" else {
            throw LogError("logs_failed", 502, "logbook error")
        }
        for log in book["data"] as? [[String: Any]] ?? [] {
            let image = (log["LogTypeImage"] as? String ?? "").split(separator: "/").last?.split(separator: ".").first.map(String.init)
            guard image == Self.types[entry.type].map(String.init), Self.sameDay(entry.date, log["Visited"] as? String ?? ""),
                  Self.bare(html: log["LogText"] as? String ?? "") == Self.bare(typed: entry.text) else { continue }
            return (log["LogID"] as? NSNumber).map { Self.code($0.intValue) } ?? ""
        }
        return nil
    }

    /// The site writes dates the way the user's profile says, so the order of the parts is open.
    static func sameDay(_ iso: String, _ shown: String) -> Bool {
        let months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
        func parts(_ s: String) -> [Int] {
            s.lowercased().split { !$0.isLetter && !$0.isNumber }
                .compactMap { Int($0) ?? months.firstIndex(of: String($0)).map { $0 + 1 } }.map { $0 > 99 ? $0 % 100 : $0 }.sorted()
        }
        return parts(iso) == parts(shown)
    }

    /// Letters and digits only: the site turns Markdown into HTML, which drops link targets and list numbers.
    static func bare(typed text: String) -> String {
        letters(text.replacing(#"\]\([^)]*\)"#, "").replacing(#"(?m)^\s*\d+[.)]\s+"#, ""))
    }

    static func bare(html: String) -> String {
        var text = html.replacing(#"(?i)<br\s*/?>|</p>|</li>"#, "\n").replacing("<[^>]*>", "")
            .replacing("&([A-Za-z])(acute|grave|circ|tilde|uml|caron|ring|cedil);", "$1")
        while let mark = text.range(of: "&#[xX]?[0-9a-fA-F]+;", options: .regularExpression) {
            let digits = text[mark].dropFirst(2).dropLast()
            let value = digits.first.map { "xX".contains($0) } == true ? UInt32(digits.dropFirst(), radix: 16) : UInt32(digits)
            text.replaceSubrange(mark, with: value.flatMap(Unicode.Scalar.init).map { String(Character($0)) } ?? "")
        }
        for (name, letter) in ["szlig": "ß", "aelig": "æ", "AElig": "Æ", "oslash": "ø", "Oslash": "Ø", "eth": "ð", "ETH": "Ð", "thorn": "þ", "THORN": "Þ"] {
            text = text.replacingOccurrences(of: "&\(name);", with: letter)
        }
        return bare(typed: text.replacing("&[A-Za-z]+;", ""))
    }

    private static func letters(_ text: String) -> String {
        String(text.folding(options: .diacriticInsensitive, locale: nil).filter { $0.isLetter || $0.isNumber })
    }

    /// Log number to GL code, as geocaching.com does it (logCodeFromId in gc.js).
    static func code(_ id: Int) -> String {
        if id < 0x10000 { return "GL" + String(id, radix: 16).uppercased() }
        let digits = Array("0123456789ABCDEFGHJKMNPQRTVWXYZ")
        var n = id + 411_120
        var out = ""
        while n > 0 { out = String(digits[n % 31]) + out; n /= 31 }
        return "GL" + out
    }
}

private extension String {
    func replacing(_ pattern: String, _ template: String) -> String {
        replacingOccurrences(of: pattern, with: template, options: .regularExpression)
    }
}
