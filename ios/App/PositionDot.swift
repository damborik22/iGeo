import MapLibre

/// Where the phone is and where it points. MapLibre's own dot pulses without end,
/// so everything over the map would be drawn again and again while nothing changes.
final class PositionDot: MLNUserLocationAnnotationView {
    private static let size: CGFloat = 22
    private let ring = CALayer(), beam = CAShapeLayer(), dot = CALayer()

    override func update() {
        if dot.superlayer == nil { build() }
        guard let mapView, let position = userLocation, let place = position.location else { return }
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        defer { CATransaction.commit() }
        let diameter = 2 * place.horizontalAccuracy / mapView.metersPerPoint(atLatitude: place.coordinate.latitude)
        ring.isHidden = !(diameter > Self.size && diameter < 2000)
        if !ring.isHidden {
            ring.bounds.size = CGSize(width: diameter, height: diameter)
            ring.cornerRadius = diameter / 2
        }
        beam.isHidden = position.heading == nil
        if let heading = position.heading {
            let north = heading.trueHeading >= 0 ? heading.trueHeading : heading.magneticHeading
            beam.setAffineTransform(CGAffineTransform(rotationAngle: (north - mapView.direction) * .pi / 180))
        }
    }

    private func build() {
        let size = Self.size, middle = CGPoint(x: size / 2, y: size / 2)
        bounds = CGRect(x: 0, y: 0, width: size, height: size)
        ring.backgroundColor = UIColor.systemBlue.withAlphaComponent(0.15).cgColor
        let path = UIBezierPath()
        path.move(to: .zero)
        path.addArc(withCenter: .zero, radius: 38, startAngle: -.pi * 2 / 3, endAngle: -.pi / 3, clockwise: true)
        path.close()
        beam.path = path.cgPath
        beam.fillColor = UIColor.systemBlue.withAlphaComponent(0.35).cgColor
        dot.bounds = bounds
        dot.cornerRadius = size / 2
        dot.backgroundColor = UIColor.systemBlue.cgColor
        dot.borderColor = UIColor.white.cgColor
        dot.borderWidth = 3
        for part in [ring, beam, dot] { part.position = middle; layer.addSublayer(part) }
    }
}
