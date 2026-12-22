import CoreLocation
import XCTest

/// A whole trip against `ios/TestServer/server.py`, which has to be running on port 8080.
final class TripTests: XCTestCase {
    private var app: XCUIApplication!

    override func setUp() {
        continueAfterFailure = false
        XCUIDevice.shared.location = XCUILocation(location: CLLocation(latitude: 43.6453, longitude: -79.3806))
        app = XCUIApplication()
        app.resetAuthorizationStatus(for: .location)
    }

    /// Slow enough that the car is still at the closure when a slow machine looks.
    func testSearchRouteAndDrive() {
        launch(language: "en", region: "CA", simulationSpeed: 0.5)
        screenshot("1 Welcome")
        chooseRoute(takingScreenshots: true)
        app.buttons["simulate"].tap()
        XCTAssertTrue(app.buttons["next-turn"].waitForExistence(timeout: 60))
        XCTAssertTrue(app.buttons["closure-alert"].exists, "the lane closure on Bay Street")
        XCTAssertTrue(app.descendants(matching: .any)["speed-limit"].exists)
        screenshot("4 Driving")
        app.buttons["end"].tap()
        XCTAssertTrue(app.buttons["search"].waitForExistence(timeout: 60))
    }

    func testArrival() {
        launch(language: "en", region: "CA", simulationSpeed: 2)
        chooseRoute(takingScreenshots: false)
        app.buttons["simulate"].tap()
        let lastStreet = app.buttons.matching(identifier: "next-turn")
            .matching(NSPredicate(format: "label CONTAINS 'arrived'")).firstMatch
        XCTAssertTrue(lastStreet.waitForExistence(timeout: 180), "the turn")
        sleep(3)
        screenshot("5 After the turn")
        XCTAssertTrue(app.buttons["done"].waitForExistence(timeout: 180), "arrival")
        sleep(3)
        screenshot("6 Arrived")
        app.buttons["done"].tap()
        XCTAssertTrue(app.buttons["search"].waitForExistence(timeout: 60))
    }

    /// The test server's map style names a foreign host. The map library must not reach it.
    /// CI runs this one with the simulator in dark mode.
    func testForeignHostIsRefused() {
        launch(language: "fr", region: "CA")
        app.buttons["continue"].tap()
        allowLocation()
        sleep(3)
        screenshot("7 Map in French")
        tap(app.buttons["Réglages"])
        screenshot("8 Settings in French")
        tap(app.buttons["Ce qui quitte ce téléphone"])
        let refused = app.staticTexts["tiles.example.com"]
        for _ in 0 ..< 8 where !refused.exists { app.swipeUp() }
        XCTAssertTrue(refused.exists)
        screenshot("9 Privacy in French")
    }

    // MARK: -

    /// From the welcome screen to the choice of routes to City Hall.
    private func chooseRoute(takingScreenshots: Bool) {
        app.buttons["continue"].tap()
        allowLocation()
        if takingScreenshots { screenshot("2 Map") }
        tap(app.buttons["search"])
        let field = app.textFields["search-field"]
        XCTAssertTrue(field.waitForExistence(timeout: 30))
        field.tap()
        field.typeText("city")
        XCTAssertTrue(app.buttons["result"].firstMatch.waitForExistence(timeout: 30))
        if takingScreenshots { screenshot("2 Search") }
        app.buttons["result"].firstMatch.tap()
        tap(app.buttons["directions"])
        XCTAssertTrue(app.buttons["start"].waitForExistence(timeout: 30))
        XCTAssertTrue(app.buttons["route-1"].exists, "an alternative route")
        sleep(2)
        if takingScreenshots { screenshot("3 Routes") }
    }

    private func launch(language: String, region: String, simulationSpeed: Double = 1) {
        app.launchArguments = [
            "-hasReadNotice", "NO", "-simulationSpeed", "\(simulationSpeed)", "-mapFrameRate", "4",
            "-AppleLanguages", "(\(language))", "-AppleLocale", "\(language)_\(region)",
        ]
        app.launch()
        XCTAssertTrue(app.buttons["continue"].waitForExistence(timeout: 30))
    }

    private func allowLocation() {
        let alert = XCUIApplication(bundleIdentifier: "com.apple.springboard").alerts.firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 10), "the location question")
        // Allow Once, Allow While Using App, Don't Allow
        alert.buttons.element(boundBy: 1).tap()
        XCTAssertTrue(app.buttons["search"].waitForExistence(timeout: 10))
        sleep(2)
    }

    private func tap(_ element: XCUIElement, line: UInt = #line) {
        XCTAssertTrue(element.waitForExistence(timeout: 30), "\(element) is missing", line: line)
        element.tap()
    }

    private func screenshot(_ name: String) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
