import Combine
import CoreLocation
import UIKit

/// Position and heading for the compass screen, only while it is on screen.
@MainActor
final class CompassModel: NSObject, ObservableObject, CLLocationManagerDelegate {
    struct Target {
        var wp: String?         // nil: a waypoint, nothing to log
        var name: String
        var point: Geo.Point
    }

    let target: Target
    @Published private(set) var here: CLLocation?
    @Published private(set) var heading: Double?        // keeps counting past 360
    @Published private(set) var arrow = 0.0
    @Published private(set) var headingIsPoor = false
    @Published private(set) var isDenied = false
    private let manager = CLLocationManager()

    init(target: Target) {
        self.target = target
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyBest
        manager.activityType = .fitness
        manager.headingFilter = 1
        manager.headingOrientation = .portrait
        here = manager.location         // until the first new one, with its age shown
        aim()
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(stop), name: UIApplication.didEnterBackgroundNotification, object: nil)
        center.addObserver(self, selector: #selector(start), name: UIApplication.willEnterForegroundNotification, object: nil)
    }

    var distance: Double? { here.map { Geo.distance(Self.point($0), target.point) } }
    var bearing: Double? { here.map { Geo.bearing(Self.point($0), target.point) } }

    @objc func start() {
        switch manager.authorizationStatus {
        case .notDetermined: manager.requestWhenInUseAuthorization()
        case .denied, .restricted: isDenied = true
        default:
            isDenied = false
            manager.startUpdatingLocation()
            manager.startUpdatingHeading()
        }
    }

    @objc func stop() {
        manager.stopUpdatingLocation()
        manager.stopUpdatingHeading()
    }

    private static func point(_ location: CLLocation) -> Geo.Point {
        Geo.Point(lat: location.coordinate.latitude, lon: location.coordinate.longitude)
    }

    private func aim() { arrow = Geo.turn(arrow, to: (bearing ?? 0) - (heading ?? 0)) }

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        Task { @MainActor in if UIApplication.shared.applicationState != .background, self.manager.authorizationStatus != .notDetermined { self.start() } }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let location = locations.last, location.horizontalAccuracy >= 0 else { return }
        Task { @MainActor in
            self.here = location
            self.aim()
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateHeading new: CLHeading) {
        let accuracy = new.headingAccuracy
        let degrees = new.trueHeading >= 0 ? new.trueHeading : new.magneticHeading
        Task { @MainActor in
            self.headingIsPoor = accuracy < 0 || accuracy > 35
            guard accuracy >= 0 else { return }
            self.heading = Geo.turn(self.heading ?? 0, to: degrees)
            self.aim()
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}

    nonisolated func locationManagerShouldDisplayHeadingCalibration(_ manager: CLLocationManager) -> Bool { true }
}
