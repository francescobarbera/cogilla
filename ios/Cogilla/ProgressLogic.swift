import Foundation

/* The words of the progress page. Same rules as frontend/src/progress.ts: practice is rewarded, the score is only shown. */
enum ProgressLogic {
    /// Below this many planted errors + false alarms, a comparison would mostly be noise.
    static let minToCompare = 10
    /// A trick needs this many planted errors before we say anything about it.
    static let minToJudge = 3

    /// Points found over planted errors plus false alarms: marking every sentence does not pay. Nil with nothing to score.
    static func fiuto(_ x: Totals) -> Double? {
        let all = x.total + x.falseAlarms
        return all == 0 ? nil : x.found / Double(all)
    }

    struct Ranked: Identifiable, Equatable {
        var trick: Trick; var found: Double; var total: Int
        var rate: Double { found / Double(total) }
        var id: Trick { trick }
    }
    static func rank(_ tricks: [String: TrickCount], min: Int = 1) -> [Ranked] {
        Trick.allCases.compactMap { k in tricks[k.rawValue].flatMap { $0.total >= min ? Ranked(trick: k, found: $0.found, total: $0.total) : nil } }
            .sorted { ($0.rate, $0.total) > ($1.rate, $1.total) }
    }

    /// What can still happen this week, in one sentence.
    static func status(_ p: ProgressData) -> String {
        guard let w = p.weeks.last else { return t("progress.status.empty") }
        if w.won { return t("progress.status.won") }
        if p.weeks.count == 1, w.daysPlayed == 0 { return t("progress.status.empty") }
        let missing = p.goal - w.daysPlayed
        let open = w.days.filter { $0.day >= p.today && !$0.played }.count
        return missing > open ? t("progress.status.late", ["goal": p.goal]) : plural("progress.status.missing", Double(missing))
    }

    static func compare(_ p: ProgressData, _ w: ProgressWeek) -> String {
        guard let now = fiuto(w.totals) else { return t("progress.fiuto.none") }
        guard let before = p.before[w.start], let then = fiuto(before),
              before.total + before.falseAlarms >= minToCompare, w.total + w.falseAlarms >= minToCompare else { return t("progress.fiuto.few") }
        let diff = (now * 100).rounded() - (then * 100).rounded()
        return diff == 0 ? t("progress.fiuto.same") : plural(diff > 0 ? "progress.fiuto.up" : "progress.fiuto.down", abs(diff))
    }

    static func tricksLine(_ p: ProgressData) -> String {
        let judged = rank(p.tricks, min: minToJudge)
        guard let best = judged.first, let worst = judged.last, best.rate > worst.rate else { return t("progress.tricks.few") }
        return t("progress.tricks.both", ["best": best.trick.name, "worst": worst.trick.name])
    }

    /// The day whose rounds are listed: the one picked, else today, else the last one played that week.
    static func openDay(_ p: ProgressData, _ w: ProgressWeek, picked: String?) -> String {
        if let picked, w.days.contains(where: { $0.day == picked }) { return picked }
        if w.days.contains(where: { $0.day == p.today }) { return p.today }
        return w.days.last { !$0.rounds.isEmpty }?.day ?? w.start
    }

    static func roundLine(_ r: DayRound) -> String {
        guard r.contested else { return t("progress.round.uncontested") }
        let found = t("progress.round.found", ["found": number(r.found), "total": r.total])
        return r.falseAlarms == 0 ? found : "\(found) · \(plural("review.falseAlarms", Double(r.falseAlarms)))"
    }

    // Days are "YYYY-MM-DD" in the Italian calendar, already decided by the server: read and write them in UTC so they never move.
    private static let utc = TimeZone(identifier: "UTC")!
    static func date(_ day: String) -> Date {
        let p = day.split(separator: "-").compactMap { Int($0) }
        var c = Calendar(identifier: .gregorian); c.timeZone = utc
        return p.count == 3 ? c.date(from: DateComponents(year: p[0], month: p[1], day: p[2])) ?? .distantPast : .distantPast
    }
    /// `pattern` is a DateFormatter pattern: "EEEE d MMMM".
    static func format(_ day: String, _ pattern: String) -> String {
        let f = DateFormatter()
        f.locale = Catalogue.locale; f.timeZone = utc; f.dateFormat = pattern
        return f.string(from: date(day))
    }
    static func range(_ w: ProgressWeek) -> String {
        let end = w.days.last?.day ?? w.start
        let sameMonth = w.start.prefix(7) == end.prefix(7)
        return "\(format(w.start, sameMonth ? "d" : "d MMMM"))\(sameMonth ? "–" : " – ")\(format(end, "d MMMM"))"
    }
}
