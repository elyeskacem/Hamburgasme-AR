import simd
import XCTest
@testable import HamburgasmeCards

final class TableMathTests: XCTestCase {
    private func card(_ x: Float, _ z: Float, y: Float = 0, yaw: Float = 0, thickness: Double = 0.5) -> Card {
        Card(id: UUID(), kind: .menu, size: CardSize(width: 21, height: 28, thickness: thickness), position: [x, y, z], yaw: yaw)
    }

    func testRayMeetsTable() throws {
        let hit = try XCTUnwrap(TableMath.hit(origin: [0, 1, 1], direction: normalize([0, -1, -1]), height: 0.5))
        XCTAssertEqual(simd_distance(hit, [0, 0.5, 0.5]), 0, accuracy: 1e-5)
        XCTAssertNil(TableMath.hit(origin: [0, 1, 0], direction: [0, 1, 0], height: 0))
        XCTAssertNil(TableMath.hit(origin: [0, 1, 0], direction: [1, 0, 0], height: 0))
    }

    func testCardFacesThePerson() {
        // The top of the card points where the person looks.
        for up: SIMD3<Float> in [[0, 0, -1], [1, 0, 0], [0.6, 0, 0.8], [-1, 0, 0]] {
            let yaw = TableMath.yaw(facing: up)
            let top = simd_quatf(angle: yaw, axis: [0, 1, 0]).act([0, 0, -1])
            XCTAssertEqual(simd_distance(top, up), 0, accuracy: 1e-5)
        }
    }

    func testFootprintTurnsLikeTheScene() {
        let print = Footprint(centre: [0.3, -0.2], yaw: 0.7, size: .standard)
        let turn = simd_quatf(angle: 0.7, axis: [0, 1, 0])
        let corner = turn.act([0.105, 0, 0.14])
        let local = print.local([0.3 + corner.x, -0.2 + corner.z])
        XCTAssertEqual(local.x, 0.105, accuracy: 1e-5)
        XCTAssertEqual(local.y, 0.14, accuracy: 1e-5)
    }

    func testOverlap() {
        let a = card(0, 0).footprint
        XCTAssertTrue(a.overlaps(card(0.2, 0).footprint))
        XCTAssertFalse(a.overlaps(card(0.21, 0).footprint), "Touching is not overlapping")
        XCTAssertFalse(a.overlaps(card(0.22, 0).footprint))
        XCTAssertTrue(a.overlaps(card(0.22, 0).footprint, gap: 0.02))
        XCTAssertTrue(a.overlaps(card(0.24, 0, yaw: .pi / 2).footprint))
        // The boxes around them overlap, the cards don't.
        XCTAssertFalse(a.overlaps(card(0.235, 0.27, yaw: .pi / 4).footprint))
    }

    func testCardsOnTopOfEachOther() {
        let cards = [card(0, 0, thickness: 2), card(0.1, 0, thickness: 1), card(0.15, 0), card(1, 0), card(0, 0, y: -0.7)]
        let lifts = TableMath.lifts(of: cards)
        for (lift, wanted) in zip(lifts, [0, 0.02, 0.03, 0, 0] as [Float]) { XCTAssertEqual(lift, wanted, accuracy: 1e-6) }
    }

    func testManyCardsPlacedOnTheSameSpotDontOverlap() {
        var prints: [Footprint] = []
        for i in 0..<20 {
            var next = Footprint(centre: [0, 0], yaw: Float(i) * 0.05, size: .standard)
            next.centre = TableMath.freeSpot(for: next, among: prints, gap: 0.05)
            XCTAssertFalse(prints.contains { $0.overlaps(next) }, "Card \(i)")
            prints.append(next)
        }
        XCTAssertEqual(prints[0].centre, [0, 0])
    }

    func testPicking() {
        let left = card(-0.2, 0), right = card(0.2, 0), onTop = card(0.25, 0)
        let cards = [left, right, onTop]
        func pick(_ x: Float, _ z: Float) -> UUID? {
            TableMath.pick(origin: [x, 1, z], direction: [0, -1, 0], cards: cards, margin: 0.02)
        }
        XCTAssertEqual(pick(-0.2, 0), left.id)
        XCTAssertEqual(pick(0.12, 0), right.id)
        XCTAssertEqual(pick(0.22, 0), onTop.id, "The upper card is touched first")
        XCTAssertEqual(pick(-0.32, 0), left.id, "Just beside a card still counts")
        XCTAssertNil(pick(-0.4, 0))
    }

    func testPlaneReach() {
        var transform = matrix_identity_float4x4
        transform.columns.3 = [1, 0.7, 2, 1]
        func reaches(_ x: Float, _ z: Float, turn: Float = 0) -> Bool {
            TableMath.plane(transform, centre: [0.1, 0, 0], extent: [1.2, 0.6], turn: turn, reaches: [x, 0.7, z], margin: 0)
        }
        XCTAssertTrue(reaches(1.65, 2.25))
        XCTAssertFalse(reaches(1.75, 2))
        XCTAssertFalse(reaches(1.1, 2.4))
        XCTAssertTrue(reaches(1.1, 2.55, turn: .pi / 2))
    }

    func testScannedTableTopDoesntHideCards() {
        // One triangle on the table, one on a cup that stands on it, one on the floor.
        let positions: [SIMD3<Float>] = [
            [0, 0.004, 0], [0.1, -0.006, 0], [0, 0.002, 0.1],
            [0, 0.05, 0], [0.1, 0.09, 0], [0, 0.12, 0.1],
            [0, -0.7, 0], [0.1, -0.7, 0], [0, -0.7, 0.1],
        ]
        var transform = matrix_identity_float4x4
        transform.columns.3.y = 0.75
        let kept = TableMath.hidingTriangles(positions: positions, indices: Array(0..<9), transform: transform,
                                             tableHeights: [0.75], margin: 0.025)
        XCTAssertEqual(kept, [3, 4, 5, 6, 7, 8])
    }

    func testMedianIgnoresAStrayPixel() {
        XCTAssertEqual(TableMath.median([0.61, 4.8, 0.6, 0.62, 0.6]), 0.61)
        XCTAssertNil(TableMath.median([]))
    }
}
