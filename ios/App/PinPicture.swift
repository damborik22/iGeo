import UIKit

/// Draws what a pin or a group of pins is called in the map style:
/// "pin|T|#3d9948|faded" or "cluster|12".
enum PinPicture {
    static func image(named name: String) -> UIImage? {
        let parts = name.components(separatedBy: "|")
        if parts.count == 4, parts[0] == "pin" { return pin(glyph: parts[1], color: parts[2], isFaded: !parts[3].isEmpty) }
        if parts.count == 2, parts[0] == "cluster", let count = Int(parts[1]) { return cluster(count) }
        return nil
    }

    private static func color(_ hex: String) -> UIColor {
        let (red, green, blue) = rgb(hex)
        return UIColor(red: red, green: green, blue: blue, alpha: 1)
    }

    /// The tip is at the bottom, in the middle.
    private static func pin(glyph: String, color hex: String, isFaded: Bool) -> UIImage {
        UIGraphicsImageRenderer(size: CGSize(width: 32, height: 42)).image { context in
            let shape = UIBezierPath()
            shape.move(to: CGPoint(x: 16, y: 3))
            shape.addCurve(to: CGPoint(x: 3.5, y: 15.5), controlPoint1: CGPoint(x: 9, y: 3), controlPoint2: CGPoint(x: 3.5, y: 8.6))
            shape.addCurve(to: CGPoint(x: 16, y: 41), controlPoint1: CGPoint(x: 3.5, y: 25), controlPoint2: CGPoint(x: 16, y: 41))
            shape.addCurve(to: CGPoint(x: 28.5, y: 15.5), controlPoint1: CGPoint(x: 16, y: 41), controlPoint2: CGPoint(x: 28.5, y: 25))
            shape.addCurve(to: CGPoint(x: 16, y: 3), controlPoint1: CGPoint(x: 28.5, y: 8.6), controlPoint2: CGPoint(x: 23, y: 3))
            shape.close()
            if isFaded { context.cgContext.setAlpha(0.55) }
            context.cgContext.beginTransparencyLayer(auxiliaryInfo: nil)
            context.cgContext.saveGState()
            context.cgContext.setShadow(offset: CGSize(width: 0, height: 1), blur: 2, color: UIColor.black.withAlphaComponent(0.4).cgColor)
            color(hex).setFill()
            shape.fill()
            context.cgContext.restoreGState()
            UIColor.white.setStroke()
            shape.lineWidth = 1.6
            shape.stroke()
            UIColor.white.withAlphaComponent(0.22).setFill()
            UIBezierPath(arcCenter: CGPoint(x: 16, y: 15.5), radius: 8.6, startAngle: 0, endAngle: 2 * .pi, clockwise: true).fill()
            // The found one is yellow, so its smile is dark.
            draw(glyph, size: glyph == "☺" || glyph == "☹" ? 16 : 13, color: glyph == "☺" ? color("#5d4037") : .white, center: CGPoint(x: 16, y: 15.5))
            context.cgContext.endTransparencyLayer()
        }
    }

    private static func cluster(_ count: Int) -> UIImage {
        let size: CGFloat = count < 10 ? 34 : count < 50 ? 40 : 46
        return UIGraphicsImageRenderer(size: CGSize(width: size, height: size)).image { _ in
            let circle = UIBezierPath(ovalIn: CGRect(x: 1.5, y: 1.5, width: size - 3, height: size - 3))
            color("#2e7d32").setFill()
            circle.fill()
            UIColor.white.setStroke()
            circle.lineWidth = 2
            circle.stroke()
            draw("\(count)", size: count < 1000 ? 14 : 12, color: .white, center: CGPoint(x: size / 2, y: size / 2))
        }
    }

    private static func draw(_ text: String, size: CGFloat, color: UIColor, center: CGPoint) {
        // U+FE0E: as text, not as an emoji
        let string = NSAttributedString(string: text.count == 1 && !text.first!.isNumber && !text.first!.isLetter ? text + "\u{FE0E}" : text,
                                        attributes: [.font: UIFont.systemFont(ofSize: size, weight: .bold), .foregroundColor: color])
        let box = string.size()
        string.draw(at: CGPoint(x: center.x - box.width / 2, y: center.y - box.height / 2))
    }
}
