import XCTest
@testable import HamburgasmeCards

final class CardSizeTests: XCTestCase {
    func testCentimetresBecomeMetres() {
        let m = CardSize.standard.metres
        XCTAssertEqual(m.x, 0.21, accuracy: 1e-6)
        XCTAssertEqual(m.y, 0.005, accuracy: 1e-6)
        XCTAssertEqual(m.z, 0.28, accuracy: 1e-6)
    }

    func testLockedShapeStaysThreeToFour() {
        var size = CardSize.standard
        size.set(.width, to: 10.5, keepingShape: true)
        XCTAssertEqual(size.height, 14)
        size.set(.height, to: 40, keepingShape: true)
        XCTAssertEqual(size.width, 30)
        XCTAssertEqual(size.thickness, 0.5)
    }

    func testManySmallStepsDontBendTheShape() {
        var size = CardSize.standard
        for _ in 0..<40 { size.set(.width, to: size.width + 0.5, keepingShape: true) }
        for _ in 0..<40 { size.set(.height, to: size.height - 0.5, keepingShape: true) }
        XCTAssertEqual(size.ratio, 0.75, accuracy: 1e-9)
        XCTAssertEqual(size.width / size.height, 0.75, accuracy: 0.003)
    }

    func testFreeShapeAndThicknessChangeAlone() {
        var size = CardSize.standard
        size.set(.width, to: 30, keepingShape: false)
        XCTAssertEqual(size.height, 28)
        size.set(.thickness, to: 6, keepingShape: true)
        XCTAssertEqual([size.width, size.height, size.thickness], [30, 28, 6])
    }

    func testLimits() {
        var size = CardSize.standard
        size.set(.width, to: 5000, keepingShape: true)
        XCTAssertEqual([size.width, size.height], [150, 200])
        size.set(.width, to: 0, keepingShape: true)
        XCTAssertEqual([size.width, size.height], [3, 4])
        size.set(.thickness, to: 0, keepingShape: true)
        XCTAssertEqual(size.thickness, 0.1)
        size.set(.width, to: .nan, keepingShape: true)
        XCTAssertEqual(size.width, 3)
    }

    func testText() {
        XCTAssertEqual(CardSize.standard.text, "21 × 28 × 0.5 cm")
        XCTAssertEqual(Centimetres.distance(metres: 0.6249), "62 cm")
        XCTAssertEqual(Centimetres.distance(metres: 1.236), "124 cm")
    }

    func testTypedValues() {
        XCTAssertEqual(Centimetres.parse("21,5"), 21.5)
        XCTAssertEqual(Centimetres.parse(" 21.5 cm "), 21.5)
        XCTAssertNil(Centimetres.parse(""))
        XCTAssertNil(Centimetres.parse("-4"))
        XCTAssertNil(Centimetres.parse("abc"))
    }
}
