import simd
import XCTest
@testable import HamburgasmeCards

final class EdgeLayoutTests: XCTestCase {
    private let aspect: [CardSize.Side: Float] = [.width: 2.4, .height: 2.4, .thickness: 5]
    private let sizes = [
        CardSize.standard, CardSize(width: 10.5, height: 14, thickness: 0.1), CardSize(width: 3, height: 4, thickness: 0.3),
        CardSize(width: 150, height: 200, thickness: 30), CardSize(width: 60, height: 10, thickness: 2),
    ]

    func testLinesAreAsLongAsTheSides() {
        for size in sizes {
            let layout = EdgeLayout(size: size, aspect: aspect)
            XCTAssertEqual(layout.bars.count, 9)
            XCTAssertEqual(layout.bars[0].size.x, Float(size.width / 100), accuracy: 1e-6)
            XCTAssertEqual(layout.bars[3].size.z, Float(size.height / 100), accuracy: 1e-6)
            XCTAssertEqual(layout.bars[6].size.y, Float(size.thickness / 100), accuracy: 1e-6)
        }
    }

    func testNothingCoversTheCard() {
        for size in sizes {
            let layout = EdgeLayout(size: size, aspect: aspect)
            let half = SIMD2(size.metres.x, size.metres.z) / 2
            var boxes = layout.bars.map { (SIMD2($0.centre.x, $0.centre.z), SIMD2($0.size.x, $0.size.z) / 2) }
            for label in layout.labels.values {
                let turned = abs(label.turn) > 1
                let reach = turned ? SIMD2(label.size.y, label.size.x) : label.size
                boxes.append((SIMD2(label.centre.x, label.centre.z), reach / 2))
            }
            for (centre, reach) in boxes {
                let apart = abs(centre) - reach - half
                XCTAssertTrue(apart.x > 0 || apart.y > 0, "\(size.text): something at \(centre) covers the card")
            }
        }
    }

    func testLabelsAreReadableFromBothSides() {
        XCTAssertFalse(EdgeLayout.isFlipped(.width, viewer: [0, 0.5, 0.5], now: false))
        XCTAssertTrue(EdgeLayout.isFlipped(.width, viewer: [0, 0.5, -0.5], now: false))
        XCTAssertFalse(EdgeLayout.isFlipped(.width, viewer: [0, 0.5, 0.5], now: true))
        // Right in front of the card, the label on its side must not flicker.
        for x in [-0.02, 0, 0.02] as [Float] {
            XCTAssertFalse(EdgeLayout.isFlipped(.height, viewer: [x, 0.5, 0.5], now: false))
        }
        XCTAssertTrue(EdgeLayout.isFlipped(.height, viewer: [-0.5, 0.5, 0.1], now: false))
    }
}
