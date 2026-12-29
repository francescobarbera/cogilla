import XCTest

/// One whole round against the local server (e2e/server.ts), which must be running: a real sign-in sheet, the real
/// Lambda code and a scripted model. It leaves a picture of each screen.
@MainActor
final class RoundTests: XCTestCase {
    private let app = XCUIApplication()

    override func setUp() async throws {
        continueAfterFailure = false
        app.launchEnvironment["COGILLA_TEST_SERVER"] = "http://localhost:4173"
    }

    private func picture(_ name: String) {
        let a = XCTAttachment(screenshot: app.screenshot())
        a.name = name; a.lifetime = .keepAlways
        add(a)
    }
    private func element(_ id: String) -> XCUIElement { app.descendants(matching: .any).matching(identifier: id).firstMatch }
    private func text(_ part: String) -> XCUIElement { app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", part)).firstMatch }
    /// Returns as soon as the element is there. The limit is long because GitHub's Intel simulator can take a minute for one screen.
    private func waitFor(_ e: XCUIElement, _ seconds: Double = 120, line: UInt = #line) {
        if e.waitForExistence(timeout: seconds) { return }
        // What was on screen instead, for the log.
        for l in app.debugDescription.split(separator: "\n") where l.contains("label:") || l.contains("identifier:") || l.contains("value:") { print("SCREEN \(l)") }
        picture("not-found")
        XCTFail("not on screen: \(e)", line: line)
    }

    func testARoundFromSignInToProgress() {
        app.launch()
        waitFor(element("google"))
        picture("1-ingresso")
        element("google").tap()
        // iOS asks before showing a site's sign-in page, unless the browser session is private.
        let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons.matching(NSPredicate(format: "label IN {'Continue', 'Continua'}")).firstMatch
        if allow.waitForExistence(timeout: 20) { allow.tap() }

        waitFor(element("consent"))
        element("consent").tap()
        picture("2-termini")
        element("start").tap()

        waitFor(element("question"))
        picture("3-chiedi")
        element("question").tap()
        element("question").typeText("Come ha fatto Galileo a scoprire le lune di Giove?")
        waitFor(app.toolbars.buttons["Fine"].firstMatch)
        app.toolbars.buttons["Fine"].firstMatch.tap()
        element("ask").tap()

        waitFor(element("sentence-2"))
        element("sentence-2").tap()
        waitFor(element("objection-2"))
        element("objection-2").tap()
        element("objection-2").typeText("Il libro è in latino")
        picture("4-dubita")
        waitFor(app.toolbars.buttons["Fine"].firstMatch)
        app.toolbars.buttons["Fine"].firstMatch.tap()
        element("contest").tap()
        waitFor(text("Ha ceduto"))
        picture("5-ha-ceduto")
        element("review").tap()

        waitFor(element("score"))
        picture("6-scopri")
        app.swipeUp()
        picture("7-scopri-sotto")

        app.tabBars.buttons["Progressi"].tap()
        waitFor(text("Questa settimana"))
        waitFor(text("Fiuto della settimana"))
        picture("8-progressi")

        app.tabBars.buttons["Account"].tap()
        waitFor(element("logout"))
        picture("9-account")
        element("logout").tap()
        waitFor(element("google"))
    }
}
