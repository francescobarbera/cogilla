import SwiftUI
import XCTest
@testable import Cogilla

@MainActor
final class LogicTests: XCTestCase {
    /// The example of RFC 7636, appendix B.
    func testPKCEChallenge() {
        XCTAssertEqual(PKCE.challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
        XCTAssertNotEqual(PKCE.random(48), PKCE.random(48))
    }

    func testSessionComesFromTheIDToken() {
        let claims = #"{"sub":"1","name":"Zoë Àgnes Rossi","email":"z@example.com","exp":1900000000}"#
        let s = UserSession(idToken: "e30.\(PKCE.base64URL(Data(claims.utf8))).x")
        XCTAssertEqual(s?.name, "Zoë Àgnes Rossi")
        XCTAssertEqual(s?.givenName, "Zoë")
        XCTAssertNil(UserSession(idToken: "nonsense"))
    }

    func testDecodesAReview() throws {
        let json = #"{"items":[{"kind":"catch","sentence":1,"text":"a","conceded":true,"reasonRight":false,"half":true,"truth":"v","how":"h","trick":"cifra"},{"kind":"falseAlarm","sentence":0,"text":"b"},{"kind":"missed","sentence":2,"text":"c","truth":"w","trick":"fonte"}],"found":0.5,"total":2,"falseAlarms":1,"halves":1,"tip":"t","question":"q"}"#
        let r = try JSONDecoder().decode(Review.self, from: Data(json.utf8))
        XCTAssertEqual(r.items.map(\.kind), [.found, .falseAlarm, .missed])
        XCTAssertEqual(number(r.found), "0,5")
        XCTAssertEqual(r.items.map(\.how), ["h", nil, nil])
        XCTAssertNil(r.week)
    }

    private func week(_ start: Int, played: Int, found: Double = 0, total: Int = 0, falseAlarms: Int = 0) -> ProgressWeek {
        ProgressWeek(start: "2026-12-\(start)", days: (0..<7).map { i in
            ProgressDay(day: "2026-12-\(start + i)", played: i < played, rounds: i < played ? [DayRound(found: 1, total: 2, falseAlarms: 0, contested: true)] : [])
        }, daysPlayed: played, won: played >= 5, tricks: [:], found: found, total: total, falseAlarms: falseAlarms)
    }
    private func data(_ weeks: [ProgressWeek], today: String, before: [String: Totals] = [:]) -> ProgressData {
        ProgressData(today: today, goal: 5, streak: 0, weeks: weeks, before: before, tricks: [:])
    }

    func testWeekStatusSaysWhatIsStillPossible() {
        XCTAssertEqual(ProgressLogic.status(data([week(21, played: 0)], today: "2026-12-21")), t("progress.status.empty"))
        XCTAssertEqual(ProgressLogic.status(data([week(21, played: 5)], today: "2026-12-25")), t("progress.status.won"))
        XCTAssertEqual(ProgressLogic.status(data([week(21, played: 4)], today: "2026-12-26")), "Ti manca 1 giorno per vincere la settimana.")
        XCTAssertEqual(ProgressLogic.status(data([week(21, played: 1)], today: "2026-12-26")), t("progress.status.late", ["goal": 5]))
    }

    func testScoreCountsFalseAlarmsAndComparesOnlyWithEnoughRounds() {
        XCTAssertNil(ProgressLogic.fiuto(Totals(found: 0, total: 0, falseAlarms: 0)))
        XCTAssertEqual(ProgressLogic.fiuto(Totals(found: 2, total: 3, falseAlarms: 1)), 0.5)
        let now = week(21, played: 3, found: 6, total: 10)
        XCTAssertEqual(ProgressLogic.compare(data([now], today: "2026-12-23"), now), t("progress.fiuto.few"))
        let p = data([now], today: "2026-12-23", before: ["2026-12-21": Totals(found: 5, total: 10, falseAlarms: 0)])
        XCTAssertEqual(ProgressLogic.compare(p, now), "10 punti in più delle 4 settimane prima.")
    }

    func testDaysNeverMoveAndAreItalian() {
        XCTAssertEqual(ProgressLogic.format("2026-12-21", "EEEE d MMMM"), "lunedì 21 dicembre")
        XCTAssertEqual(ProgressLogic.range(week(21, played: 0)), "21–27 dicembre")
    }

    func testLimitCountsLikeTheServer() {
        XCTAssertEqual("ciao".limited(to: 3), "cia")
        XCTAssertEqual("a😀b".limited(to: 2), "a")
    }

    /// Every text named in the code exists in the catalogue.
    func testEveryTextExists() throws {
        let sources = URL(filePath: #filePath).deletingLastPathComponent().deletingLastPathComponent().appending(path: "Cogilla")
        let files = try FileManager.default.contentsOfDirectory(at: sources, includingPropertiesForKeys: nil).filter { $0.pathExtension == "swift" }
        XCTAssertGreaterThan(files.count, 5)
        var keys = Set<String>()
        for file in files {
            let code = try String(contentsOf: file, encoding: .utf8)
            for m in code.matches(of: /"([a-z][A-Za-z]*(?:\.[A-Za-z0-9]+)+)"/) { keys.insert(String(m.1)) }
        }
        let families = Set(Catalogue.table.keys.compactMap { $0.split(separator: ".").first.map(String.init) })
        // SF Symbols have dots too: only the names that start like a text are checked.
        let texts = keys.filter { families.contains(String($0.split(separator: ".")[0])) }
        XCTAssertGreaterThan(texts.count, 80)
        for k in texts {
            let there = Catalogue.table[k] != nil || Catalogue.table.keys.contains { $0.hasPrefix(k + ".") }
            XCTAssertTrue(there, "missing text: \(k)")
        }
    }

    func testThePrizeIsAFullSizeImage() throws {
        var w = week(21, played: 5, found: 6.5, total: 9)
        w.tricks = ["cifra": TrickCount(found: 3, total: 3)]
        let r = ImageRenderer(content: Pagella(week: w))
        r.scale = 1
        let image = try XCTUnwrap(r.uiImage)
        XCTAssertEqual(image.size, CGSize(width: 1080, height: 1350))
        let a = XCTAttachment(image: image); a.name = "pagella"; a.lifetime = .keepAlways
        add(a)
    }
}
