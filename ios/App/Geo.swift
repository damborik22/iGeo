import Foundation

/// The sums behind the compass, same as in app.js.
enum Geo {
    struct Point: Equatable { var lat, lon: Double }

    private static func radians(_ degrees: Double) -> Double { degrees * .pi / 180 }

    static func distance(_ a: Point, _ b: Point) -> Double {
        let dLat = radians(b.lat - a.lat), dLon = radians(b.lon - a.lon)
        let h = pow(sin(dLat / 2), 2) + cos(radians(a.lat)) * cos(radians(b.lat)) * pow(sin(dLon / 2), 2)
        return 2 * 6_371_000 * asin(min(1, sqrt(h)))
    }

    /// Degrees clockwise from north, 0..<360.
    static func bearing(_ a: Point, _ b: Point) -> Double {
        let dLon = radians(b.lon - a.lon), from = radians(a.lat), to = radians(b.lat)
        let angle = atan2(sin(dLon) * cos(to), cos(from) * sin(to) - sin(from) * cos(to) * cos(dLon)) * 180 / .pi
        return (angle + 360).truncatingRemainder(dividingBy: 360)
    }

    /// `target` (any turn of it) nearest to `angle`: passing north turns by 2 degrees, not by 358 back.
    static func turn(_ angle: Double, to target: Double) -> Double {
        angle + (target - angle).remainder(dividingBy: 360)
    }

    /// Which of the eight directions (north first, clockwise) a bearing is in.
    static func eighth(_ bearing: Double) -> Int { Int((bearing / 45).rounded()) % 8 }

    /// In steps that make sense for GPS, so the text does not flicker: 5 m, 10 m, 0.1 km.
    static func rough(distance: Double) -> String {
        let step = distance < 100 ? 5.0 : 10
        return text(distance: distance < 995 ? (distance / step).rounded() * step : distance)
    }

    static func text(distance: Double) -> String {
        distance < 1000 ? "\(Int(distance.rounded())) m" : String(format: distance >= 10_000 ? "%.0f km" : "%.1f km", distance / 1000)
    }

    /// N 50° 05.123' E 014° 25.456'
    static func text(_ point: Point) -> String {
        func part(_ value: Double, _ hemispheres: (String, String), _ digits: Int) -> String {
            // Rounded first, or 59.9996 minutes would show as 60.000.
            let thousandths = Int((abs(value) * 60_000).rounded())
            let degrees = String(format: "%0\(digits)d", thousandths / 60_000)
            return "\(value >= 0 ? hemispheres.0 : hemispheres.1) \(degrees)° " + String(format: "%06.3f'", Double(thousandths % 60_000) / 1000)
        }
        return part(point.lat, ("N", "S"), 2) + " " + part(point.lon, ("E", "W"), 3)
    }
}
