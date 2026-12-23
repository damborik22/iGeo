import CoreLocation
import SwiftUI
import UIKit
import WebKit

/// Answers `call(name, args)` from ios/web/native.js.
@MainActor
final class Bridge: NSObject, WKScriptMessageHandlerWithReply, CLLocationManagerDelegate {
    weak var webView: WKWebView?
    private weak var presenter: UIViewController?
    private let location = CLLocationManager()
    private var wantsLocation = false          // the web code is listening
    private var inBackground = false
    private var lastLocation: String?
    // Radar, a map download and a locked compass keep the screen on.
    private var webKeepsAwake = false { didSet { updateAwake() } }
    private var compassIsLocked = false { didSet { updateAwake() } }
    private let radar = Radar.shared
    private let hub: ScreenHub

    /// The only hosts the web code may reach through native HTTP.
    private static let hosts: Set<String> = ["www.geocaching.com", "api.mapy.com"]
    private let session: URLSession = {
        let config = URLSessionConfiguration.default
        config.httpCookieStorage = .shared
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.timeoutIntervalForRequest = 20       // without any data
        config.timeoutIntervalForResource = 60      // in all, on a trickling signal
        return URLSession(configuration: config)
    }()

    init(presenter: UIViewController, hub: ScreenHub) {
        self.presenter = presenter
        self.hub = hub
        super.init()
        location.delegate = self
        location.desiredAccuracy = kCLLocationAccuracyBest
        location.headingFilter = 1
        location.headingOrientation = .portrait
        radar.onTap = { [weak self] in self?.pushRadar() }
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(didEnterBackground), name: UIApplication.didEnterBackgroundNotification, object: nil)
        center.addObserver(self, selector: #selector(willEnterForeground), name: UIApplication.willEnterForegroundNotification, object: nil)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.protocol == LocalFiles.scheme,
              message.frameInfo.securityOrigin.host == "localhost",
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
        case "radarWatch":
            radar.watch(args)
            updateBackgroundLocation()
        case "radarStop":
            radar.stop()
            updateBackgroundLocation()
            if !wantsLocation { stopLocation() }
        case "radarAlerted": radar.markAlerted(args["wp"] as? String ?? "", at: args["time"] as? Double ?? 0)
        case "radarAskNotifications": return await Radar.askForNotifications()
        case "radarChime": return try Chime.shared.play()
        case "radarState":
            defer { radar.delivered() }
            return radar.state
        case "compass": return try await compass(args)
        case "keepAwake": webKeepsAwake = args["on"] as? Bool ?? false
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
        default:
            if let answer = try hub.answer(name, args) { return answer }
            if let answer = try await hub.map.answer(name, args) { return answer }
            guard let answer = try await LogQueue.shared.answer(name, args) else { throw BridgeError.unknown(name) }
            return answer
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
        if !radar.isOn { location.stopUpdatingLocation() }
        location.stopUpdatingHeading()
    }

    /// Location keeps running in the background only while radar is on.
    /// "While using the app" permission is enough: it was started on screen.
    private func updateBackgroundLocation() {
        location.allowsBackgroundLocationUpdates = radar.isOn
        location.showsBackgroundLocationIndicator = radar.isOn
        // iOS would not resume a paused location by itself in the background.
        location.pausesLocationUpdatesAutomatically = !radar.isOn
    }

    @objc private func didEnterBackground() {
        inBackground = true
        location.stopUpdatingHeading()
        location.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
        LogSender.enterBackground()
    }

    @objc private func willEnterForeground() {
        inBackground = false
        location.desiredAccuracy = kCLLocationAccuracyBest
        if wantsLocation { location.startUpdatingHeading() }
        // First what was alerted, then the position, or the web code alerts again.
        pushRadar()
        if radar.isOn, let lastLocation { push(lastLocation) }
        #if DEBUG
        SelfTest.returned(webView) { [weak self] in self?.location.allowsBackgroundLocationUpdates ?? false }
        #endif
    }

    private func pushRadar() {
        guard let data = try? JSONSerialization.data(withJSONObject: radar.state) else { return }
        // Not ready (still loading)? Then app.js asks for the state itself.
        webView?.evaluateJavaScript("GCNative.onRadar(\(String(decoding: data, as: UTF8.self)))") { [weak self] result, _ in
            if result as? Bool == true { self?.radar.delivered() }
        }
    }

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        Task { @MainActor in if self.wantsLocation, self.location.authorizationStatus != .notDetermined { self.startLocation() } }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let l = locations.last, l.horizontalAccuracy >= 0 else { return }
        let js = "GCNative.onLocation({lat:\(l.coordinate.latitude),lon:\(l.coordinate.longitude),"
            + "acc:\(l.horizontalAccuracy),alt:\(l.altitude),t:\(l.timestamp.timeIntervalSince1970 * 1000)})"
        Task { @MainActor in
            self.lastLocation = js
            self.radar.check(l.coordinate, notify: self.inBackground)
            if !self.inBackground { self.push(js) }
        }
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

    private func updateAwake() { UIApplication.shared.isIdleTimerDisabled = webKeepsAwake || compassIsLocked }

    // MARK: Compass

    /// Shows the compass and answers when it is closed.
    private func compass(_ args: [String: Any]) async throws -> [String: Any] {
        // The cache page it was opened from may still be closing.
        for _ in 0..<30 where presenter?.presentedViewController != nil { try await Task.sleep(for: .milliseconds(100)) }
        guard let presenter, presenter.presentedViewController == nil, let name = args["name"] as? String,
              let lat = args["lat"] as? Double, let lon = args["lon"] as? Double else { throw BridgeError.unavailable }
        let model = CompassModel(target: .init(wp: args["wp"] as? String, name: name, point: .init(lat: lat, lon: lon)))
        return await withCheckedContinuation { continuation in
            var isOpen = true
            let screen = CompassScreen(model: model, texts: args["texts"] as? [String: String] ?? [:],
                                       locked: { [weak self] in self?.compassIsLocked = $0 }) { [weak self] result, draft in
                guard isOpen else { return }        // a second tap while it closes
                isOpen = false
                self?.compassIsLocked = false
                presenter.dismiss(animated: true)
                continuation.resume(returning: ["result": result, "draft": draft])
            }
            let host = UIHostingController(rootView: screen)
            host.modalPresentationStyle = .fullScreen
            presenter.present(host, animated: true)
        }
    }

    // MARK: Sharing

    private func share(name: String, text: String) throws {
        let file = FileManager.default.temporaryDirectory.appendingPathComponent((name as NSString).lastPathComponent)
        try Data(text.utf8).write(to: file)
        presenter?.present(UIActivityViewController(activityItems: [file], applicationActivities: nil), animated: true)
    }
}

enum BridgeError: LocalizedError {
    case host, unavailable, unknown(String)
    var errorDescription: String? {
        switch self {
        case .host: "address not allowed"
        case .unavailable: "not possible now"
        case .unknown(let name): "unknown call \(name)"
        }
    }
}
