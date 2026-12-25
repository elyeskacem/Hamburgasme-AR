import Foundation
import simd

/// The part of the table that a card covers, seen from above. x is world x, y is world z.
struct Footprint {
    var centre: SIMD2<Float>
    var yaw: Float
    /// Half the width and half the height of the card, in metres.
    var half: SIMD2<Float>

    init(centre: SIMD2<Float>, yaw: Float, half: SIMD2<Float>) {
        self.centre = centre
        self.yaw = yaw
        self.half = half
    }

    init(centre: SIMD2<Float>, yaw: Float, size: CardSize) {
        self.init(centre: centre, yaw: yaw, half: SIMD2(size.metres.x, size.metres.z) / 2)
    }

    /// The card's own right, and its own "towards the reader", in the world.
    var axes: (right: SIMD2<Float>, down: SIMD2<Float>) {
        (SIMD2(cos(yaw), -sin(yaw)), SIMD2(sin(yaw), cos(yaw)))
    }

    /// Where a point of the world is on the card: x to the right, y towards the reader.
    func local(_ point: SIMD2<Float>) -> SIMD2<Float> {
        let (right, down) = axes
        let offset = point - centre
        return SIMD2(dot(offset, right), dot(offset, down))
    }

    func contains(_ point: SIMD2<Float>, margin: Float = 0) -> Bool {
        let p = abs(local(point))
        return p.x <= half.x + margin && p.y <= half.y + margin
    }

    /// Separating-axis test for two turned rectangles. Cards that only touch don't overlap.
    func overlaps(_ other: Footprint, gap: Float = 0) -> Bool {
        let between = other.centre - centre
        // Most cards are far apart, and that is quick to see.
        guard length(between) < length(half) + length(other.half) + gap * 1.5 else { return false }
        let mine = axes, theirs = other.axes
        for axis in [mine.right, mine.down, theirs.right, theirs.down] {
            let reach = Self.reach(self, along: axis) + Self.reach(other, along: axis) + gap
            if abs(dot(between, axis)) >= reach - 1e-5 { return false }
        }
        return true
    }

    private static func reach(_ f: Footprint, along axis: SIMD2<Float>) -> Float {
        let (right, down) = f.axes
        return f.half.x * abs(dot(right, axis)) + f.half.y * abs(dot(down, axis))
    }
}

enum TableMath {
    /// Where a ray meets the horizontal plane at `height`, in front of its origin.
    static func hit(origin: SIMD3<Float>, direction: SIMD3<Float>, height: Float) -> SIMD3<Float>? {
        guard abs(direction.y) > 1e-4 else { return nil }
        let t = (height - origin.y) / direction.y
        guard t > 0, t.isFinite else { return nil }
        return origin + direction * t
    }

    /// The turn that puts a card's top edge towards `up`, a direction on the table.
    static func yaw(facing up: SIMD3<Float>) -> Float { atan2(-up.x, -up.z) }

    /// How far each card is lifted because it lies on others. Cards come in the order they were put down.
    static func lifts(of cards: [Card]) -> [Float] {
        var lifts: [Float] = []
        for (i, card) in cards.enumerated() {
            var lift: Float = 0
            for j in 0..<i where abs(cards[j].position.y - card.position.y) < 0.03
                && cards[j].footprint.overlaps(card.footprint) {
                lift = max(lift, lifts[j] + cards[j].size.metres.y)
            }
            lifts.append(lift)
        }
        return lifts
    }

    /// The nearest free place for a new card: here, or beside, below or above, seen from the user.
    static func freeSpot(for wanted: Footprint, among others: [Footprint], gap: Float) -> SIMD2<Float> {
        guard others.contains(where: { $0.overlaps(wanted) }) else { return wanted.centre }
        let (right, down) = wanted.axes
        for step in 1...300 {
            let distance = Float(step) * 0.01
            for direction in [right, -right, down, -down] {
                var spot = wanted
                spot.centre += direction * distance
                if !others.contains(where: { $0.overlaps(spot, gap: gap) }) { return spot.centre }
            }
        }
        return wanted.centre
    }

    /// The card whose printed side the ray meets first. `margin` makes small cards easier to touch.
    static func pick(origin: SIMD3<Float>, direction: SIMD3<Float>, cards: [Card], margin: Float) -> UUID? {
        let lifts = Self.lifts(of: cards)
        var best: (id: UUID, distance: Float)?
        // First an exact touch, then a touch just beside a card.
        for allowed in [0, margin] {
            for (card, lift) in zip(cards, lifts) {
                let top = card.position.y + lift + card.size.metres.y
                guard let hit = Self.hit(origin: origin, direction: direction, height: top),
                      card.footprint.contains(SIMD2(hit.x, hit.z), margin: allowed) else { continue }
                let distance = simd_distance(origin, hit)
                if best == nil || distance < best!.distance { best = (card.id, distance) }
            }
            if let best { return best.id }
        }
        return nil
    }

    /// Whether a found plane reaches a point. `transform` is the plane's, `centre` and `extent` are inside it.
    static func plane(_ transform: simd_float4x4, centre: SIMD3<Float>, extent: SIMD2<Float>, turn: Float,
                      reaches point: SIMD3<Float>, margin: Float) -> Bool {
        let p = transform.inverse * SIMD4(point, 1)
        let d = SIMD2(p.x - centre.x, p.z - centre.z)
        let right = SIMD2(cos(turn), -sin(turn)), down = SIMD2(sin(turn), cos(turn))
        return abs(dot(d, right)) <= extent.x / 2 + margin && abs(dot(d, down)) <= extent.y / 2 + margin
    }

    /// Triangles of the scanned room that may hide cards. The scan of a table top is off by some
    /// millimetres and would swallow a flat card, so everything close to a card's table is left out.
    static func hidingTriangles(positions: [SIMD3<Float>], indices: [UInt32], transform: simd_float4x4,
                                tableHeights: [Float], margin: Float) -> [UInt32] {
        let near = positions.map { p -> Bool in
            let y = (transform * SIMD4(p, 1)).y
            return tableHeights.contains { abs($0 - y) < margin }
        }
        var kept: [UInt32] = []
        kept.reserveCapacity(indices.count)
        for i in stride(from: 0, to: indices.count - 2, by: 3) {
            let a = indices[i], b = indices[i + 1], c = indices[i + 2]
            if near[Int(a)] || near[Int(b)] || near[Int(c)] { continue }
            kept.append(contentsOf: [a, b, c])
        }
        return kept
    }

    /// The middle value of the readings, so that one stray pixel changes nothing.
    static func median(_ values: [Float]) -> Float? {
        guard !values.isEmpty else { return nil }
        return values.sorted()[values.count / 2]
    }
}
