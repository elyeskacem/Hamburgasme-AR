import Foundation
import simd

/// Where the size lines and their labels go around a card, like on a plan.
/// Card space, in metres: x to the right, y up from the table, z towards the reader, 0 in the middle.
struct EdgeLayout {
    struct Bar: Equatable {
        var centre: SIMD3<Float>
        var size: SIMD3<Float>
    }

    struct Label: Equatable {
        var centre: SIMD3<Float>
        /// Length and height of the red label.
        var size: SIMD2<Float>
        /// Turn around the vertical axis so that the text follows its edge.
        var turn: Float
    }

    var bars: [Bar] = []
    var labels: [CardSize.Side: Label] = [:]

    static func textHeight(for size: CardSize) -> Float {
        min(0.11, max(0.009, max(size.metres.x, size.metres.z) * 0.085))
    }

    /// `aspect` is length / height of each label's picture.
    init(size: CardSize, aspect: [CardSize.Side: Float]) {
        let w = size.metres.x, t = size.metres.y, h = size.metres.z
        let text = Self.textHeight(for: size)
        let gap = text * 0.35, line = text * 0.1, tick = text * 0.7
        func length(_ side: CardSize.Side) -> Float { text * (aspect[side] ?? 3) }

        // Width: under the bottom edge.
        let z = h / 2 + gap + text / 2
        bars += [
            Bar(centre: [0, t, z], size: [w, line, line]),
            Bar(centre: [-w / 2 + line / 2, t, z], size: [line, line, tick]),
            Bar(centre: [w / 2 - line / 2, t, z], size: [line, line, tick]),
        ]
        // On a small card the label would hide its line, so it moves outward.
        let below = length(.width) > w * 0.8 ? text * 1.1 : 0
        labels[.width] = Label(centre: [0, t + line, z + below], size: [length(.width), text], turn: 0)

        // Height: beside the right edge.
        let x = w / 2 + gap + text / 2
        bars += [
            Bar(centre: [x, t, 0], size: [line, line, h]),
            Bar(centre: [x, t, h / 2 - line / 2], size: [tick, line, line]),
            Bar(centre: [x, t, -h / 2 + line / 2], size: [tick, line, line]),
        ]
        let beside = length(.height) > h * 0.8 ? text * 1.1 : 0
        labels[.height] = Label(centre: [x + beside, t + line, 0], size: [length(.height), text], turn: .pi / 2)

        // Thickness: a post at the bottom left corner, as tall as the card is thick.
        bars += [
            Bar(centre: [-x, t / 2, h / 2], size: [line, t, line]),
            Bar(centre: [-x, line / 2, h / 2], size: [tick, line, line]),
            Bar(centre: [-x, t, h / 2], size: [tick, line, line]),
        ]
        labels[.thickness] = Label(
            centre: [-x - tick / 2 - gap - length(.thickness) / 2, t + line, h / 2],
            size: [length(.thickness), text], turn: 0)
    }

    /// Whether a label has to be turned round so that the person holding the phone doesn't read it upside down.
    /// `viewer` is the phone in card space. Near the middle it stays as it is, so it doesn't flicker.
    static func isFlipped(_ side: CardSize.Side, viewer: SIMD3<Float>, now flipped: Bool) -> Bool {
        let (ahead, across) = side == .height ? (viewer.x, viewer.z) : (viewer.z, viewer.x)
        return flipped ? ahead < abs(across) * 0.2 : ahead < -abs(across) * 0.5
    }
}
