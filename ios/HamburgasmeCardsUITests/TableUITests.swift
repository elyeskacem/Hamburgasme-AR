import XCTest

/// Uses the app like a person does, on the pretend table of the simulator, and keeps a picture of each step.
final class TableUITests: XCTestCase {
    private struct CardState: Equatable {
        let id, kind: String
        let width, height, thickness, x, z, yaw: Double
    }

    private let app = XCUIApplication()

    override func setUp() {
        continueAfterFailure = false
        app.launch()
        XCTAssertTrue(app.buttons["place"].waitForExistence(timeout: 30))
        sleep(2)
    }

    private var cards: [CardState] {
        let text = app.staticTexts["state"].exists ? app.staticTexts["state"].label : ""
        return text.split(separator: ";").map { one in
            let part = one.split(separator: ",").map(String.init)
            let number = part.dropFirst(2).compactMap(Double.init)
            return CardState(id: part[0], kind: part[1], width: number[0], height: number[1], thickness: number[2],
                             x: number[3], z: number[4], yaw: number[5])
        }
    }

    private func keep(_ name: String) {
        let picture = XCTAttachment(screenshot: app.screenshot())
        picture.name = name
        picture.lifetime = .keepAlways
        add(picture)
    }

    private func tap(_ button: String) {
        let found = app.buttons[button]
        XCTAssertTrue(found.waitForExistence(timeout: 5), "No button \(button)")
        found.tap()
    }

    private func screen(_ x: Double, _ y: Double) -> XCUICoordinate {
        app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y))
    }

    func testManyCardsEachOnItsOwn() {
        keep("1 start")
        tap("place")
        tap("choose-game")
        tap("place")
        sleep(1)
        keep("2 two cards")
        XCTAssertEqual(cards.map(\.kind), ["menu", "game"])

        // The first card is in the middle. Dragging it leaves the other one alone.
        let before = cards
        screen(0.5, 0.5).press(forDuration: 0.05, thenDragTo: screen(0.35, 0.33))
        sleep(1)
        keep("3 one dragged")
        let menu = cards.first { $0.id == before[0].id }!, game = cards.first { $0.id == before[1].id }!
        XCTAssertGreaterThan(hypot(menu.x - before[0].x, menu.z - before[0].z), 0.03)
        XCTAssertEqual(game, before[1])

        for _ in 0..<6 { tap("place") }
        sleep(1)
        keep("4 eight cards")
        XCTAssertEqual(cards.count, 8)
        XCTAssertEqual(Set(cards.map(\.id)).count, 8)
    }

    func testChangeOneCard() {
        tap("place")
        tap("place")
        let before = cards
        screen(0.5, 0.5).tap()
        XCTAssertTrue(app.buttons["value-width"].waitForExistence(timeout: 5))
        sleep(1)
        keep("5 card chosen")

        tap("plus-width")
        XCTAssertEqual(cards[0].width, 21.5)
        XCTAssertEqual(cards[0].height, 28.7)
        tap("plus-thickness")
        XCTAssertEqual(cards[0].thickness, 0.6)
        XCTAssertEqual(cards[1], before[1])

        tap("value-thickness")
        let field = app.alerts.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        field.typeText("6")
        keep("6 typing")
        app.alerts.buttons["Set"].tap()
        sleep(1)
        XCTAssertEqual(cards[0].thickness, 6)
        keep("7 thick card")

        tap("turn")
        XCTAssertEqual(abs(cards[0].yaw - before[0].yaw), .pi / 2, accuracy: 0.01)
        tap("copy")
        XCTAssertEqual(cards.count, 3)
        XCTAssertEqual(cards[2].thickness, 6)
        keep("8 copied")
        tap("delete")
        XCTAssertEqual(cards.count, 2)
        XCTAssertTrue(app.buttons["place"].waitForExistence(timeout: 5))
    }

    func testTwoFingers() {
        tap("place")
        screen(0.5, 0.5).tap()
        XCTAssertTrue(app.buttons["done"].waitForExistence(timeout: 5))
        let before = cards[0]
        // The fingers start close together, on the table and not on the buttons.
        app.pinch(withScale: 1.5, velocity: 1)
        sleep(1)
        let bigger = cards[0]
        XCTAssertGreaterThan(bigger.width, before.width)
        XCTAssertEqual(bigger.width / bigger.height, 0.75, accuracy: 0.01)
        XCTAssertEqual(bigger.thickness, before.thickness)
        keep("9 pinched")
        let yaw = bigger.yaw
        // Clockwise on the screen is clockwise on the table, seen from above.
        app.rotate(0.6, withVelocity: 1)
        sleep(1)
        XCTAssertLessThan(cards[0].yaw, yaw - 0.1)
        tap("done")
        keep("10 turned")
    }

    func testNextSizeAndPhoto() {
        tap("nextSize")
        tap("value-width")
        let field = app.alerts.textFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 5))
        field.typeText("10.5")
        app.alerts.buttons["Set"].tap()
        sleep(1)
        keep("11 next size")
        tap("place")
        XCTAssertEqual(cards[0].width, 10.5)
        XCTAssertEqual(cards[0].height, 14)
        tap("sizeDone")

        tap("photo")
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let allow = springboard.buttons["Allow"].firstMatch
        if allow.waitForExistence(timeout: 5) { allow.tap() }
        XCTAssertTrue(app.staticTexts["Photo saved"].waitForExistence(timeout: 10))
        keep("12 photo saved")
    }
}
