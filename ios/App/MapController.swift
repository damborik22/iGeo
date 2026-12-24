import MapLibre
import SwiftUI

/// The map. ios/web/map.js says what is on it and hears where it was moved.
@MainActor
final class MapController: NSObject, ObservableObject, MLNMapViewDelegate, UIGestureRecognizerDelegate {
    struct Credit: Equatable { let title: String; let url: URL }

    @Published private(set) var isOn = false                // the web side has a map to show
    @Published private(set) var loads = 0                   // of the web side
    @Published private(set) var screen: MapScreen?
    @Published private(set) var credits: [Credit] = []
    /// Calls the web side.
    var send: (_ code: String, _ arguments: [String: Any]) -> Void = { _, _ in }

    private(set) lazy var view = makeView()
    private var base: MapStyle.Base?
    private var isStyleReady = false
    private var styleCalls = 0
    private var shapes: [String: MLNShape] = [:]            // by source, to fill in after every change of style
    private var selected = ""
    private var reported = ""
    #if DEBUG
    private var lastProbe = ""
    private var frames = 0
    private var notes: [String] = []                        // for SelfTest: what went wrong, and the pictures asked for
    #endif

    private static var assets: URL { Bundle.main.bundleURL.appendingPathComponent("map", isDirectory: true) }

    /// The part of the map not covered by the search field and the tabs.
    private static let covered = UIEdgeInsets(top: 64, left: 0, bottom: TabStrip.height, right: 0)

    private func makeView() -> MLNMapView {
        TileProtocol.install()
        #if DEBUG
        if SelfTest.isOn {
            MLNLoggingConfiguration.shared.loggingLevel = .warning
            MLNLoggingConfiguration.shared.handler = { _, _, _, message in
                Task { @MainActor [weak self] in self?.note(message) }
            }
        }
        #endif
        // Tiles are kept by TileStore already.
        MLNOfflineStorage.shared.setMaximumAmbientCacheSize(0) { _ in }
        let map = MLNMapView(frame: UIScreen.main.bounds, styleJSON: #"{"version":8,"sources":{},"layers":[]}"#)      // or it loads a demo map
        map.delegate = self
        map.shouldRequestAuthorizationToUseLocationServices = false     // Bridge asks
        map.automaticallyAdjustsContentInset = false
        map.maximumZoomLevel = 18
        map.prefetchesTiles = false
        map.isPitchEnabled = false
        map.showsUserHeadingIndicator = true
        map.logoView.isHidden = true
        map.attributionButton.isHidden = true           // MapOverlay shows the credits
        map.compassViewPosition = .topLeft
        map.compassViewMargins = CGPoint(x: 12, y: 130)
        let tap = UITapGestureRecognizer(target: self, action: #selector(tapped))
        for other in map.gestureRecognizers ?? [] {
            if let other = other as? UITapGestureRecognizer, other.numberOfTapsRequired > 1 { tap.require(toFail: other) }
        }
        tap.delegate = self
        map.addGestureRecognizer(tap)
        return map
    }

    // MARK: From the web side

    /// nil: not a call for the map.
    func answer(_ name: String, _ args: [String: Any]) async throws -> Any? {
        switch name {
        case "mapOpen":         // also after the web side was loaded again
            isOn = true
            loads += 1
            screen = nil
            shapes = [MapStyle.pins: MLNShapeCollection(shapes: []), MapStyle.marks: MLNShapeCollection(shapes: [])]
            shapes.keys.forEach(fill)
            select("")
            reported = ""
            view.userTrackingMode = .none
            return "native"
        case "mapScreen":
            screen = try MapScreen(json: args["json"] as? String ?? "")
            select(screen?.card?.id ?? "")
        case "mapStyle": try await setStyle(args)
        case "mapPins": try setShape(MapStyle.pins, args)
        case "mapMarks": try setShape(MapStyle.marks, args)
        case "mapMove": move(args)
        case "mapPosition": view.showsUserLocation = true
        case "mapFollow":
            let mode: MLNUserTrackingMode = args["on"] as? Bool == true ? .follow : .none
            if view.userTrackingMode != mode { view.userTrackingMode = mode }
        case "mapLicenses": return try String(contentsOf: Self.assets.appendingPathComponent("licenses.txt"), encoding: .utf8)
        #if DEBUG
        case "mapProbe": return probe(tapsCenter: args["tap"] as? Bool ?? false, more: args["more"] as? Bool ?? false)
        #endif
        default: return nil
        }
        return true
    }

    private func setStyle(_ args: [String: Any]) async throws {
        styleCalls += 1
        let call = styleCalls
        let newCredits: [Credit] = (args["credits"] as? [[String: String]] ?? []).compactMap { credit in
            guard let title = credit["title"], let url = URL(string: credit["url"] ?? "") else { return nil }
            return Credit(title: title, url: url)
        }
        let new: MapStyle.Base
        if let tiles = args["tiles"] as? String {
            new = .tiles(tiles)
        } else if let file = await OfflineMap.shared.installedFile {
            new = .offline(file: file, lang: args["lang"] as? String == "cs" ? "cs" : "en")
        } else { throw BridgeError.unavailable }
        guard call == styleCalls else { return }        // another one was chosen meanwhile
        credits = newCredits
        guard new != base else { return }
        let json = try MapStyle.json(new, assets: Self.assets)
        base = new
        isStyleReady = false
        view.styleJSON = json
    }

    private func setShape(_ source: String, _ args: [String: Any]) throws {
        do {
            shapes[source] = try MLNShape(data: Data((args["json"] as? String ?? "").utf8), encoding: String.Encoding.utf8.rawValue)
        } catch {
            #if DEBUG
            note("\(source): \(error)")
            #endif
            throw error
        }
        fill(source)
    }

    private func fill(_ source: String) {
        guard isStyleReady, let style = view.style, let shape = shapes[source] else { return }
        // Pictures given beforehand are drawn at once; asked for by MapLibre, they come only after the icons of the map.
        let features = (shape as? MLNShapeCollectionFeature)?.shapes ?? []
        for name in Set(features.compactMap { $0.attribute(forKey: "icon") as? String }) where style.image(forName: name) == nil {
            if let image = PinPicture.image(named: name) { style.setImage(image, forName: name) }
        }
        (style.source(withIdentifier: source) as? MLNShapeSource)?.shape = shape
    }

    private func select(_ wp: String) {
        guard wp != selected else { return }
        selected = wp
        showSelected()
    }

    private func showSelected() {
        guard isStyleReady, let layer = view.style?.layer(withIdentifier: "selected") as? MLNSymbolStyleLayer else { return }
        layer.predicate = NSPredicate(format: "wp == %@", selected)
    }

    private func move(_ args: [String: Any]) {
        func point(_ value: [String: Any]) -> Geo.Point? {
            guard let lat = value["lat"] as? Double, let lon = value["lon"] as? Double, abs(lat) <= 85, abs(lon) <= 180 else { return nil }
            return .init(lat: lat, lon: lon)
        }
        let animated = args["jump"] as? Bool != true && view.window != nil
        if let fit = args["fit"] as? [[String: Any]] {
            let room = visibleRect.insetBy(dx: 60, dy: 70)
            guard let target = MapStyle.fit(fit.compactMap(point), width: room.width, height: room.height, maxZoom: args["maxZoom"] as? Double ?? 16) else { return }
            view.setCenter(.init(latitude: target.center.lat, longitude: target.center.lon), zoomLevel: target.zoom, animated: animated)
        } else if let target = point(args) {
            view.setCenter(.init(latitude: target.lat, longitude: target.lon), zoomLevel: args["zoom"] as? Double ?? view.zoomLevel, animated: animated)
        }
    }

    // MARK: To the web side

    private var visibleRect: CGRect {
        view.bounds.inset(by: view.safeAreaInsets).inset(by: Self.covered)
    }

    private func report() {
        guard isOn, visibleRect.width > 0, visibleRect.height > 0 else { return }
        let bounds = view.convert(visibleRect, toCoordinateBoundsFrom: view)
        let center = view.centerCoordinate
        let place = ["lat": center.latitude, "lon": center.longitude, "zoom": view.zoomLevel,
                     "n": bounds.ne.latitude, "e": bounds.ne.longitude, "s": bounds.sw.latitude, "w": bounds.sw.longitude]
        let text = place.sorted { $0.key < $1.key }.map { String(format: "%.6f", $0.value) }.joined(separator: " ")
        guard text != reported else { return }
        reported = text
        send("GCNative.map.moved(place)", ["place": place])
    }

    func act(_ id: String, _ event: String = "tap", _ value: String = "") {
        send("GCNative.ui.act('map', id, event, value).catch(() => {})", ["id": id, "event": event, "value": value])
    }

    // MARK: MapLibre

    func mapView(_ mapView: MLNMapView, didFinishLoading style: MLNStyle) {
        isStyleReady = true
        shapes.keys.forEach(fill)
        showSelected()
    }

    func mapView(_ mapView: MLNMapView, viewFor annotation: MLNAnnotation) -> MLNAnnotationView? {
        annotation is MLNUserLocation ? PositionDot(reuseIdentifier: nil) : nil
    }

    func mapView(_ mapView: MLNMapView, didFailToLoadImage imageName: String) -> UIImage? {
        let image = PinPicture.image(named: imageName)
        #if DEBUG
        note("picture \(imageName) \(image?.size ?? .zero)")
        #endif
        return image
    }

    #if DEBUG
    func mapViewDidFinishRenderingFrame(_ mapView: MLNMapView, fullyRendered: Bool) { frames += 1 }
    #endif

    func mapView(_ mapView: MLNMapView, regionDidChangeAnimated animated: Bool) { report() }

    // The first place on screen, and a change of size, are not a "region change".
    func mapViewDidBecomeIdle(_ mapView: MLNMapView) { report() }

    func mapView(_ mapView: MLNMapView, didChange mode: MLNUserTrackingMode, animated: Bool) {
        if mode == .none { send("GCNative.map.dragged()", [:]) }
    }

    func gestureRecognizer(_ gesture: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }

    @objc private func tapped(_ gesture: UITapGestureRecognizer) { tap(gesture.location(in: view)) }

    private func tap(_ point: CGPoint) {
        let finger = CGRect(x: point.x - 10, y: point.y - 10, width: 20, height: 20)
        func features(_ layer: String) -> [MLNFeature] { view.visibleFeatures(in: finger, styleLayerIdentifiers: [layer]) }
        if !features("place").isEmpty { return send("GCNative.map.tapped({ place: true })", [:]) }
        for layer in ["selected", "pins"] {
            if let wp = features(layer).first?.attribute(forKey: "wp") as? String { return send("GCNative.map.tapped({ wp })", ["wp": wp]) }
        }
        if let cluster = features("clusters").first as? MLNPointFeatureCluster, let source = view.style?.source(withIdentifier: MapStyle.pins) as? MLNShapeSource {
            let zoom = source.zoomLevel(forExpanding: cluster)
            view.setCenter(cluster.coordinate, zoomLevel: zoom > 0 ? min(zoom, 18) : view.zoomLevel + 2, animated: true)
            return
        }
        send("GCNative.map.tapped({})", [:])
    }

    #if DEBUG
    /// For SelfTest: what is really drawn.
    private func probe(tapsCenter: Bool, more: Bool) -> [String: Any] {
        func count(_ layer: String) -> Int { view.visibleFeatures(in: view.bounds, styleLayerIdentifiers: [layer]).count }
        if tapsCenter {
            let tip = view.convert(view.centerCoordinate, toPointTo: view)
            tap(CGPoint(x: tip.x, y: tip.y - 20))
        }
        var found: [String: Any] = ["water": count("water"), "pins": count("pins"), "clusters": count("clusters"), "frames": frames,
                                    "card": screen?.card?.id ?? "", "credits": credits.map(\.title).joined(separator: " ")]
        if more {       // to read when something is missing
            let source = view.style?.source(withIdentifier: MapStyle.pins) as? MLNShapeSource
            found["all"] = view.visibleFeatures(in: view.bounds).count
            found["ready"] = isStyleReady
            found["shape"] = (shapes[MapStyle.pins] as? MLNShapeCollection)?.shapes.count ?? -1
            found["source"] = source?.features(matching: nil).count ?? -1
            found["at"] = "\(view.centerCoordinate.latitude) \(view.centerCoordinate.longitude) \(view.zoomLevel) \(view.bounds.size)"
            found["notes"] = notes
            found["moving"] = view.window.map { moving($0.layer) } ?? []
        }
        let line = "\(found["water"]!) \(found["pins"]!) \(found["clusters"]!) \(found["card"]!) notes: \(notes.count)"
        if line != lastProbe { lastProbe = line; print("MAPPROBE", Date().formatted(date: .omitted, time: .standard), line, notes.last ?? ""); fflush(stdout) }
        return found
    }

    /// Whose animations never end: they cost battery for as long as the map is shown.
    private func moving(_ layer: CALayer) -> [String] {
        guard !layer.isHidden, layer.opacity > 0 else { return [] }
        let endless = (layer.animationKeys() ?? []).contains { key in
            layer.animation(forKey: key).map { $0.repeatCount > 1000 || $0.repeatDuration > 1000 } ?? false
        }
        return (endless ? ["\(layer.delegate.map { "\(type(of: $0))" } ?? "?") \(layer.superlayer?.delegate.map { "\(type(of: $0))" } ?? "?")"] : []) + (layer.sublayers ?? []).flatMap(moving)
    }

    private func note(_ text: String) {
        if notes.count < 30, !notes.contains(text) { notes.append(text) }
    }
    #endif
}

struct MapView: UIViewRepresentable {
    let map: MapController
    func makeUIView(context: Context) -> MLNMapView { map.view }
    func updateUIView(_ view: MLNMapView, context: Context) {}
}

/// Gives MapLibre the tiles from TileStore, which keeps them for places without signal.
final class TileProtocol: URLProtocol, @unchecked Sendable {
    private static let hosts: Set<String> = ["api.mapy.com", "tile.openstreetmap.org"]
    private var work: Task<Void, Never>?

    static func install() {
        let config = URLSessionConfiguration.default
        config.protocolClasses = [TileProtocol.self] + (config.protocolClasses ?? [])
        config.urlCache = nil
        MLNNetworkConfiguration.sharedManager.sessionConfiguration = config
    }

    override class func canInit(with request: URLRequest) -> Bool { hosts.contains(request.url?.host ?? "") }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        guard let url = request.url else { return }
        work = Task {
            let (status, data) = await TileStore.shared.answer(url)
            guard !Task.isCancelled else { return }
            // No answer: MapLibre tries again when there is a signal. A refusal is passed on, and not asked for again.
            guard let status, let response = HTTPURLResponse(url: url, statusCode: status == 200 ? 200 : 404, httpVersion: "HTTP/1.1", headerFields: ["Cache-Control": "max-age=86400"]) else {
                client?.urlProtocol(self, didFailWithError: URLError(.notConnectedToInternet))
                return
            }
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: data)
            client?.urlProtocolDidFinishLoading(self)
        }
    }

    override func stopLoading() { work?.cancel() }
}
