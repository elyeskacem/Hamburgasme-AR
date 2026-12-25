import Foundation

/// The two cards that can be put on the table.
enum CardKind: String, CaseIterable, Identifiable {
    case menu, game

    var id: String { rawValue }
    var name: String { self == .menu ? "Menu" : "Game" }
    var imageName: String { rawValue }
    var thumbnailName: String { rawValue + "-thumb" }
}

/// One card on the table. Positions are metres in the AR world, y is up.
struct Card: Identifiable, Equatable {
    let id: UUID
    let kind: CardKind
    var size: CardSize
    /// Middle of the card, at the height of the table under it.
    var position: SIMD3<Float>
    /// Turn around the vertical axis, in radians. At 0 the card is read from +z.
    var yaw: Float

    var footprint: Footprint {
        Footprint(centre: SIMD2(position.x, position.z), yaw: yaw, size: size)
    }
}
