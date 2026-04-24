import Foundation
import SwiftSoup

enum GCAuthError: Error, LocalizedError {
    case missingVerificationToken
    case invalidResponse
    case invalidCredentials
    case captchaRequired
    case httpStatus(Int)
    case transport(Error)

    var errorDescription: String? {
        switch self {
        case .missingVerificationToken: "Could not find login form token."
        case .invalidResponse: "Unexpected response from geocaching.com."
        case .invalidCredentials: "Wrong username or password."
        case .captchaRequired: "geocaching.com is asking for a captcha. Sign in through Safari once, then retry."
        case .httpStatus(let code): "HTTP \(code) from geocaching.com."
        case .transport(let error): error.localizedDescription
        }
    }
}

actor GCClient {
    static let shared = GCClient()

    private let session: URLSession
    nonisolated(unsafe) private let cookieStorage: HTTPCookieStorage

    init(cookieStorage: HTTPCookieStorage = .shared) {
        self.cookieStorage = cookieStorage
        let config = URLSessionConfiguration.default
        config.httpCookieStorage = cookieStorage
        config.httpCookieAcceptPolicy = .always
        config.httpShouldSetCookies = true
        config.httpAdditionalHeaders = [
            "User-Agent": GCEndpoints.userAgent,
            "Accept-Language": "en-US,en;q=0.9"
        ]
        self.session = URLSession(configuration: config)
    }

    nonisolated func isSignedIn() -> Bool {
        guard let cookies = cookieStorage.cookies(for: GCEndpoints.base) else {
            return false
        }
        return cookies.contains { $0.name == "gspkauth" && !$0.value.isEmpty }
    }

    func signIn(username: String, password: String) async throws {
        let token = try await fetchVerificationToken()

        var request = URLRequest(url: GCEndpoints.signIn)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.setValue(GCEndpoints.signIn.absoluteString, forHTTPHeaderField: "Referer")
        request.setValue(GCEndpoints.base.absoluteString, forHTTPHeaderField: "Origin")

        let body = Self.formEncode([
            "__RequestVerificationToken": token,
            "UsernameOrEmail": username,
            "Password": password
        ])
        request.httpBody = body.data(using: .utf8)

        let (data, response) = try await send(request)

        guard let http = response as? HTTPURLResponse else {
            throw GCAuthError.invalidResponse
        }
        guard (200..<400).contains(http.statusCode) else {
            throw GCAuthError.httpStatus(http.statusCode)
        }

        if isSignedIn() { return }

        let html = String(data: data, encoding: .utf8) ?? ""
        if html.range(of: "captcha", options: .caseInsensitive) != nil {
            throw GCAuthError.captchaRequired
        }
        throw GCAuthError.invalidCredentials
    }

    func signOut() async {
        var request = URLRequest(url: GCEndpoints.signOut)
        request.httpMethod = "GET"
        _ = try? await send(request)
        clearCookies()
    }

    func searchMap(bbox: GCBoundingBox, take: Int = 500) async throws -> [GCSearchResult] {
        guard isSignedIn() else {
            throw GCAuthError.invalidCredentials
        }

        var components = URLComponents(url: GCEndpoints.mapSearch, resolvingAgainstBaseURL: false)!
        components.queryItems = [
            URLQueryItem(name: "box", value: bbox.boxParameter),
            URLQueryItem(name: "take", value: String(take)),
            URLQueryItem(name: "skip", value: "0"),
            URLQueryItem(name: "asc", value: "true"),
            URLQueryItem(name: "sort", value: "distance")
        ]
        guard let url = components.url else {
            throw GCAuthError.invalidResponse
        }

        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue(GCEndpoints.base.absoluteString, forHTTPHeaderField: "Referer")

        let (data, response) = try await send(request)
        guard let http = response as? HTTPURLResponse else {
            throw GCAuthError.invalidResponse
        }
        guard (200..<300).contains(http.statusCode) else {
            throw GCAuthError.httpStatus(http.statusCode)
        }
        return try GCMapSearch.decode(data)
    }

    struct LogPayload: Sendable {
        var code: String
        var type: LogType
        var text: String
        var loggedAt: Date
    }

    func postLog(_ payload: LogPayload) async throws {
        guard isSignedIn() else {
            throw GCAuthError.invalidCredentials
        }

        let body: [String: Any] = [
            "logType": groundspeakLogTypeID(payload.type),
            "logDate": Self.isoDateFormatter.string(from: payload.loggedAt),
            "logText": payload.text,
            "usedFavoritePoint": false,
            "trackables": []
        ]

        let json = try JSONSerialization.data(withJSONObject: body)

        var request = URLRequest(url: GCEndpoints.postLogURL(code: payload.code))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue(GCEndpoints.base.absoluteString, forHTTPHeaderField: "Origin")
        request.setValue(GCEndpoints.cacheURL(code: payload.code).absoluteString, forHTTPHeaderField: "Referer")
        request.httpBody = json

        let (_, response) = try await send(request)
        guard let http = response as? HTTPURLResponse else {
            throw GCAuthError.invalidResponse
        }
        guard (200..<300).contains(http.statusCode) else {
            throw GCAuthError.httpStatus(http.statusCode)
        }
    }

    private func groundspeakLogTypeID(_ type: LogType) -> Int {
        switch type {
        case .found: 2
        case .didNotFind: 3
        case .note: 4
        case .needsArchived: 7
        case .willAttend: 9
        case .attended: 10
        case .needsMaintenance: 45
        case .ownerMaintenance: 46
        }
    }

    private static let isoDateFormatter: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    func fetchCache(code: String) async throws -> GCParsedCache {
        var request = URLRequest(url: GCEndpoints.cacheURL(code: code))
        request.httpMethod = "GET"
        request.setValue("text/html", forHTTPHeaderField: "Accept")

        let (data, response) = try await send(request)
        guard let http = response as? HTTPURLResponse else {
            throw GCAuthError.invalidResponse
        }
        guard (200..<300).contains(http.statusCode) else {
            throw GCAuthError.httpStatus(http.statusCode)
        }
        guard let html = String(data: data, encoding: .utf8) else {
            throw GCAuthError.invalidResponse
        }
        return try GCParser.parseCachePage(html)
    }

    func clearCookies() {
        guard let cookies = cookieStorage.cookies(for: GCEndpoints.base) else { return }
        for cookie in cookies {
            cookieStorage.deleteCookie(cookie)
        }
    }

    private func fetchVerificationToken() async throws -> String {
        var request = URLRequest(url: GCEndpoints.signIn)
        request.httpMethod = "GET"
        let (data, response) = try await send(request)

        guard let http = response as? HTTPURLResponse, (200..<400).contains(http.statusCode) else {
            throw GCAuthError.invalidResponse
        }
        guard let html = String(data: data, encoding: .utf8) else {
            throw GCAuthError.invalidResponse
        }
        let doc = try SwiftSoup.parse(html)
        guard let input = try doc.select("input[name=__RequestVerificationToken]").first(),
              let value = try? input.attr("value"),
              !value.isEmpty else {
            throw GCAuthError.missingVerificationToken
        }
        return value
    }

    private func send(_ request: URLRequest) async throws -> (Data, URLResponse) {
        do {
            return try await session.data(for: request)
        } catch {
            throw GCAuthError.transport(error)
        }
    }

    private static func formEncode(_ fields: [String: String]) -> String {
        var components = URLComponents()
        components.queryItems = fields.map { URLQueryItem(name: $0.key, value: $0.value) }
        return components.percentEncodedQuery ?? ""
    }
}
