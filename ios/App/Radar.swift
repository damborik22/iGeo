import CoreLocation
import UserNotifications

/// Radar for a locked phone. While the app is on screen, web/static/app.js
/// checks the distances and chimes; in the background iOS suspends that code,
/// so the same check runs here and posts a local notification.
/// Keep the rules in step with `radarCheck` in app.js.
@MainActor
final class Radar: NSObject, UNUserNotificationCenterDelegate {
    static let shared = Radar()

    private struct Target { let wp, name: String; let latitude, longitude: Double }

    private(set) var isOn = false
    private var radius = 100.0
    private var title = ""
    private var directions: [String] = []           // N, NE, … in the app's language
    private let display = RadarDisplay()
    private var targets: [Target] = []
    private var alerted: [String: Double] = [:]     // wp -> alert time, ms since 1970
    private var lastSound = 0.0                     // ms since 1970
    private var tapped: String?                     // cache whose notification was tapped
    var onTap: () -> Void = {}

    /// Turns radar on, or replaces the caches it watches.
    func watch(_ args: [String: Any]) {
        isOn = true
        try? Chime.shared.prepare()
        radius = args["radius"] as? Double ?? radius
        title = args["title"] as? String ?? title
        directions = args["directions"] as? [String] ?? directions
        targets = (args["caches"] as? [[String: Any]] ?? []).compactMap {
            guard let wp = $0["wp"] as? String, let lat = $0["lat"] as? Double, let lon = $0["lon"] as? Double else { return nil }
            return Target(wp: wp, name: $0["name"] as? String ?? wp, latitude: lat, longitude: lon)
        }
        if targets.isEmpty { display.clear() }
    }

    func stop() {
        isOn = false
        targets = []
        alerted = [:]
        display.clear()
    }

    /// The web code already alerted for this cache.
    func markAlerted(_ wp: String, at time: Double) { alerted[wp] = time }

    static func askForNotifications() async -> Bool {
        var options: UNAuthorizationOptions = [.alert, .sound]
        #if DEBUG
        if SelfTest.isOn { options.insert(.provisional) }      // no dialog to answer on CI
        #endif
        return (try? await UNUserNotificationCenter.current().requestAuthorization(options: options)) ?? false
    }

    /// Re-arms caches clearly left behind; with `notify`, also alerts for the nearest new one.
    func check(_ here: CLLocationCoordinate2D, notify: Bool) {
        guard isOn else { return }
        let now = Date().timeIntervalSince1970 * 1000
        var nearest: (target: Target, distance: Double)?
        var closest: (target: Target, distance: Double)?        // whether alerted or not
        for target in targets {
            let d = Self.distance(here, target)
            if d < closest?.distance ?? .infinity { closest = (target, d) }
            if let last = alerted[target.wp], d > radius * 1.5 || now - last > 10 * 60 * 1000 { alerted[target.wp] = nil }
            if d <= radius, alerted[target.wp] == nil, d < nearest?.distance ?? .infinity { nearest = (target, d) }
        }
        if let closest { show(closest.target, closest.distance, from: here, mayStart: !notify) }
        guard notify, let nearest else { return }
        alerted[nearest.target.wp] = now
        // Many caches at once (1 km in a city): one sound per 30 s, the rest arrive silently.
        let audible = now - lastSound > 30_000
        if audible {
            lastSound = now
            chime()
        }
        post(nearest.target, nearest.distance, audible: audible)
    }

    private func show(_ target: Target, _ distance: Double, from here: CLLocationCoordinate2D, mayStart: Bool) {
        let bearing = Geo.bearing(.init(lat: here.latitude, lon: here.longitude), .init(lat: target.latitude, lon: target.longitude))
        let direction = directions.count == 8 ? directions[Geo.eighth(bearing)] : ""
        display.show(.init(name: target.name, distance: Geo.rough(distance: distance), direction: direction, isNear: distance <= radius), mayStart: mayStart)
    }

    /// The notification itself is silent in silent mode, so the app sounds too,
    /// longer than on screen: the phone is likely in a pocket.
    private func chime() {
        let result = Result { try Chime.shared.play(times: 3) }
        #if DEBUG
        SelfTest.chimed(result)
        #endif
    }

    private func post(_ target: Target, _ distance: Double, audible: Bool) {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = "\(target.name) – \(Int(distance.rounded())) m"
        if audible { content.sound = .default }
        content.threadIdentifier = "radar"      // stacked together on the lock screen
        content.userInfo = ["wp": target.wp]
        let request = UNNotificationRequest(identifier: "radar-\(target.wp)", content: content, trigger: nil)
        UNUserNotificationCenter.current().add(request) { error in
            #if DEBUG
            SelfTest.notificationAdded(error)
            #endif
        }
    }

    private static func distance(_ a: CLLocationCoordinate2D, _ b: Target) -> Double {
        Geo.distance(.init(lat: a.latitude, lon: a.longitude), .init(lat: b.latitude, lon: b.longitude))
    }

    // MARK: Handing over to the web code

    /// What `radarRestore` in app.js expects.
    var state: [String: Any] {
        var state: [String: Any] = ["on": isOn, "alerted": alerted]
        if let tapped { state["open"] = tapped }
        return state
    }

    /// The web code has the state now: do not open the tapped cache again.
    func delivered() { tapped = nil }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                            withCompletionHandler completionHandler: @escaping () -> Void) {
        let wp = response.notification.request.content.userInfo["wp"] as? String
        Task { @MainActor in
            self.tapped = wp
            self.onTap()
        }
        completionHandler()
    }
}
