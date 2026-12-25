import Foundation

/// Width, height and thickness of a card, in real centimetres.
struct CardSize: Equatable {
    enum Side: String, CaseIterable, Identifiable {
        case width, height, thickness

        var id: String { rawValue }
        var name: String { rawValue.capitalized }
        var range: ClosedRange<Double> { self == .thickness ? 0.1...30 : 3...200 }
        var step: Double { self == .thickness ? 0.1 : 0.5 }
    }

    private(set) var width: Double
    private(set) var height: Double
    private(set) var thickness: Double
    /// Exact width / height. Locked resizing works from this, so rounding never adds up.
    private(set) var ratio: Double

    /// The artwork is 2480 x 3307 px, which is 21 x 28 cm at 300 dpi.
    static let standard = CardSize(width: 21, height: 28, thickness: 0.5)

    init(width: Double, height: Double, thickness: Double) {
        self.width = Self.clamp(width, to: .width)
        self.height = Self.clamp(height, to: .height)
        self.thickness = Self.clamp(thickness, to: .thickness)
        ratio = self.width / self.height
    }

    subscript(side: Side) -> Double {
        switch side {
        case .width: return width
        case .height: return height
        case .thickness: return thickness
        }
    }

    /// Changes one side. With `keepingShape`, width and height change together; thickness is always on its own.
    mutating func set(_ side: Side, to value: Double, keepingShape: Bool) {
        guard value.isFinite else { return }
        switch side {
        case .thickness:
            thickness = Self.clamp(value, to: .thickness)
        case .width where keepingShape:
            setFace(width: value)
        case .height where keepingShape:
            setFace(width: value * ratio)
        case .width:
            width = Self.clamp(value, to: .width)
            ratio = width / height
        case .height:
            height = Self.clamp(value, to: .height)
            ratio = width / height
        }
    }

    /// The same card with width and height multiplied by `factor`.
    func scaled(by factor: Double) -> CardSize {
        var copy = self
        copy.set(.width, to: width * factor, keepingShape: true)
        return copy
    }

    /// Both sides stay inside their limits, and the shape stays exact to the millimetre.
    private mutating func setFace(width wanted: Double) {
        let widths = Side.width.range, heights = Side.height.range
        let low = max(widths.lowerBound, heights.lowerBound * ratio)
        let high = min(widths.upperBound, heights.upperBound * ratio)
        let exact = min(high, max(low, wanted))
        width = Self.clamp(exact, to: .width)
        height = Self.clamp(exact / ratio, to: .height)
    }

    private static func clamp(_ value: Double, to side: Side) -> Double {
        (min(side.range.upperBound, max(side.range.lowerBound, value)) * 10).rounded() / 10
    }

    /// Width, thickness (up) and height (towards the reader) in metres.
    var metres: SIMD3<Float> {
        SIMD3(Float(width / 100), Float(thickness / 100), Float(height / 100))
    }

    var text: String {
        "\(Centimetres.number(width)) × \(Centimetres.number(height)) × \(Centimetres.number(thickness)) cm"
    }
}

enum Centimetres {
    /// 21 -> "21", 21.5 -> "21.5".
    static func number(_ value: Double) -> String {
        let tenths = (value * 10).rounded() / 10
        return tenths == tenths.rounded() ? String(Int(tenths)) : String(format: "%.1f", locale: Locale(identifier: "en_US_POSIX"), tenths)
    }

    static func label(_ value: Double) -> String { "\(number(value)) cm" }

    /// A distance measured in metres, in whole centimetres: the sensor is not finer than that.
    static func distance(metres: Float) -> String { "\(Int((metres * 100).rounded())) cm" }

    /// Reads what was typed. The French number pad has a comma.
    static func parse(_ text: String) -> Double? {
        let cleaned = text.lowercased()
            .replacingOccurrences(of: "cm", with: "")
            .replacingOccurrences(of: ",", with: ".")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard let value = Double(cleaned), value.isFinite, value > 0 else { return nil }
        return value
    }
}
