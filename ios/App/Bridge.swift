import CoreLocation
import UIKit
import WebKit

/// Answers `call(name, args)` from ios/web/native.js.
@MainActor
final class Bridge: NSObject, WKScriptMessageHandlerWithReply, CLLocationManagerDelegate {
    weak var webView: WKWebView?
    private weak var presenter: UIViewController?
    private let location = CLLocationManager()
    private var wantsLocation = false

    /// The only hosts the web code may reach through native HTTP.
    private static let hosts: Set<String> = ["www.geocaching.com", "api.mapy.com"]
    private let session: URLSession = {
        let config = URLSessionConfiguration.default
        config.httpCookieStorage = .shared
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.timeoutIntervalForRequest = 30
        return URLSession(configuration: config)
    }()

    init(presenter: UIViewController) {
        self.presenter = presenter
        super.init()
        location.delegate = self
        location.desiredAccuracy = kCLLocationAccuracyBest
        location.headingFilter = 1
        location.headingOrientation = .portrait
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.protocol == LocalFiles.scheme,
              let body = message.body as? [String: Any], let name = body["name"] as? String else {
            return replyHandler(nil, "refused")
        }
        let args = body["args"] as? [String: Any] ?? [:]
        Task {
            do { replyHandler(try await handle(name, args), nil) } catch { replyHandler(nil, error.localizedDescription) }
        }
    }

    private func handle(_ name: String, _ args: [String: Any]) async throws -> Any? {
        switch name {
        case "http": return try await http(args)
        case "isSignedIn": return Account.isSignedIn
        case "signIn":
            guard let presenter else { return false }
            return await LoginViewController.signIn(from: presenter)
        case "signOut": await Account.signOut()
        case "locationStart": startLocation()
        case "locationStop": stopLocation()
        case "keepAwake": UIApplication.shared.isIdleTimerDisabled = args["on"] as? Bool ?? false
        case "copy": UIPasteboard.general.string = args["text"] as? String
        case "share": try share(name: args["name"] as? String ?? "caches.gpx", text: args["text"] as? String ?? "")
        case "clearTiles": await TileStore.shared.clear()
        case "offlineStatus": return await OfflineMap.shared.status()
        case "offlineLatest": return try await OfflineMap.shared.latest().details
        case "offlineDownload": await OfflineMap.shared.start()
        case "offlinePause": await OfflineMap.shared.pause()
        case "offlineDelete": await OfflineMap.shared.delete()
        case "appInfo":
            let info = Bundle.main.infoDictionary ?? [:]
            return ["version": info["CFBundleShortVersionString"] as? String ?? "?", "build": info["CFBundleVersion"] as? String ?? "?"]
        default: throw BridgeError.unknown(name)
        }
        return true
    }

    // MARK: HTTP

    private func http(_ args: [String: Any]) async throws -> [String: Any] {
        guard let text = args["url"] as? String, let url = URL(string: text), url.scheme == "https",
              Self.hosts.contains(url.host ?? "") else { throw BridgeError.host }
        var request = URLRequest(url: url)
        request.httpMethod = args["method"] as? String ?? "GET"
        (args["headers"] as? [String: String] ?? [:]).forEach { request.setValue($1, forHTTPHeaderField: $0) }
        if let body = args["body"] as? String { request.httpBody = Data(body.utf8) }
        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw BridgeError.host }
        var headers: [String: String] = [:]
        if let reset = http.value(forHTTPHeaderField: "x-rate-limit-reset") { headers["x-rate-limit-reset"] = reset }
        return ["status": http.statusCode, "url": http.url?.absoluteString ?? text,
                "headers": headers, "body": String(decoding: data, as: UTF8.self)]
    }

    // MARK: Location

    private func startLocation() {
        wantsLocation = true
        switch location.authorizationStatus {
        case .notDetermined: location.requestWhenInUseAuthorization()
        case .denied, .restricted: push("GCNative.onLocationError(\(Self.quoted(Self.deniedText)))")
        default:
            location.startUpdatingLocation()
            location.startUpdatingHeading()
        }
    }

    private func stopLocation() {
        wantsLocation = false
        location.stopUpdatingLocation()
        location.stopUpdatingHeading()
    }

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        Task { @MainActor in if self.wantsLocation, self.location.authorizationStatus != .notDetermined { self.startLocation() } }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let l = locations.last, l.horizontalAccuracy >= 0 else { return }
        let js = "GCNative.onLocation({lat:\(l.coordinate.latitude),lon:\(l.coordinate.longitude),"
            + "acc:\(l.horizontalAccuracy),alt:\(l.altitude),t:\(l.timestamp.timeIntervalSince1970 * 1000)})"
        Task { @MainActor in self.push(js) }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateHeading heading: CLHeading) {
        guard heading.headingAccuracy >= 0 else { return }
        let degrees = heading.trueHeading >= 0 ? heading.trueHeading : heading.magneticHeading
        Task { @MainActor in self.push("GCNative.onHeading(\(degrees))") }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}

    nonisolated func locationManagerShouldDisplayHeadingCalibration(_ manager: CLLocationManager) -> Bool { true }

    private func push(_ js: String) { webView?.evaluateJavaScript(js, completionHandler: nil) }

    private static func quoted(_ text: String) -> String {
        String(decoding: (try? JSONEncoder().encode(text)) ?? Data("\"\"".utf8), as: UTF8.self)
    }

    private static var deniedText: String {
        Bundle.main.preferredLocalizations.first == "cs"
            ? "Poloha je vypnutá. Povol ji v Nastavení iPhonu › iGeo."
            : "Location is off. Allow it in iPhone Settings › iGeo."
    }

    // MARK: Sharing

    private func share(name: String, text: String) throws {
        let file = FileManager.default.temporaryDirectory.appendingPathComponent((name as NSString).lastPathComponent)
        try Data(text.utf8).write(to: file)
        presenter?.present(UIActivityViewController(activityItems: [file], applicationActivities: nil), animated: true)
    }
}

enum BridgeError: LocalizedError {
    case host, unknown(String)
    var errorDescription: String? {
        switch self {
        case .host: "address not allowed"
        case .unknown(let name): "unknown call \(name)"
        }
    }
}
