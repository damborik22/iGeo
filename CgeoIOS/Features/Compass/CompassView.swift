import SwiftUI
import CoreLocation

struct CompassView: View {
    let targetName: String
    let targetCoordinate: CLLocationCoordinate2D

    @State private var locationManager = LocationManager()

    var body: some View {
        VStack(spacing: 24) {
            Text(targetName)
                .font(.headline)

            ZStack {
                Circle()
                    .stroke(.secondary.opacity(0.3), lineWidth: 2)
                Circle()
                    .stroke(.secondary.opacity(0.15), lineWidth: 1)
                    .padding(16)

                ZStack {
                    ForEach([0, 90, 180, 270], id: \.self) { deg in
                        Text(directionLabel(deg))
                            .font(.caption.bold())
                            .foregroundStyle(deg == 0 ? .red : .secondary)
                            .offset(y: -120)
                            .rotationEffect(.degrees(Double(deg)))
                    }
                }
                .rotationEffect(.degrees(-deviceHeading))

                Image(systemName: "location.north.fill")
                    .font(.system(size: 72))
                    .foregroundStyle(.tint)
                    .rotationEffect(.degrees(arrowRotation))
            }
            .frame(width: 280, height: 280)
            .padding()

            VStack(spacing: 4) {
                Text(distanceText)
                    .font(.system(size: 42, weight: .semibold, design: .rounded).monospacedDigit())
                Text("Bearing \(Int(bearing.rounded()))°")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }

            if locationManager.lastLocation == nil {
                Label("Waiting for GPS…", systemImage: "location.slash")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }

            Spacer()
        }
        .padding()
        .navigationTitle("Navigate")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            if locationManager.authorizationStatus == .notDetermined {
                locationManager.requestWhenInUse()
            }
            locationManager.start()
        }
        .onDisappear { locationManager.stop() }
    }

    private var deviceHeading: Double {
        guard let h = locationManager.heading else { return 0 }
        return h.trueHeading >= 0 ? h.trueHeading : h.magneticHeading
    }

    private var bearing: Double {
        guard let from = locationManager.lastLocation?.coordinate else { return 0 }
        return Self.bearing(from: from, to: targetCoordinate)
    }

    private var arrowRotation: Double {
        bearing - deviceHeading
    }

    private var distanceText: String {
        guard let here = locationManager.lastLocation else { return "— m" }
        let target = CLLocation(latitude: targetCoordinate.latitude, longitude: targetCoordinate.longitude)
        let meters = here.distance(from: target)
        if meters >= 1000 {
            return String(format: "%.2f km", meters / 1000)
        }
        return String(format: "%.0f m", meters)
    }

    private func directionLabel(_ degrees: Int) -> String {
        switch degrees {
        case 0: "N"
        case 90: "E"
        case 180: "S"
        case 270: "W"
        default: ""
        }
    }

    static func bearing(from: CLLocationCoordinate2D, to: CLLocationCoordinate2D) -> Double {
        let φ1 = from.latitude * .pi / 180
        let φ2 = to.latitude * .pi / 180
        let Δλ = (to.longitude - from.longitude) * .pi / 180
        let y = sin(Δλ) * cos(φ2)
        let x = cos(φ1) * sin(φ2) - sin(φ1) * cos(φ2) * cos(Δλ)
        let θ = atan2(y, x) * 180 / .pi
        return (θ + 360).truncatingRemainder(dividingBy: 360)
    }
}
