import Foundation

/* What the server sends. Same shapes as frontend/src/api.ts. Plain values, so they belong to no actor. */

nonisolated struct Quota: Codable, Equatable { var left: Int; var max: Int; var resetAt: String }

/// The current week in short. Missing when the server could not read it.
nonisolated struct WeekSummary: Decodable, Equatable { var played: Int; var goal: Int; var won: Bool }

nonisolated struct Me: Decodable { var consented: Bool; var privacyUpdated: Bool?; var quota: Quota; var week: WeekSummary? }

nonisolated struct Generated: Decodable {
    enum Status: String, Decodable { case ok, rephrase, refused, selfHarm = "self_harm" }
    var status: Status
    var sentences: [String]?
    var token: String?
    var quota: Quota
}

nonisolated struct DefenceReply: Decodable, Equatable { var sentence: Int; var concede: Bool; var reply: String }
nonisolated struct ContestResult: Decodable { var replies: [DefenceReply]; var token: String }
nonisolated struct InsistResult: Decodable { var reply: DefenceReply; var token: String }

nonisolated enum Trick: String, Decodable, CaseIterable {
    case inventato, generalizzazione, cifra, causa, fonte
    @MainActor var name: String { t("trick.\(rawValue)") }
}

nonisolated struct ReviewItem: Decodable, Identifiable {
    enum Kind: String, Decodable { case found = "catch", falseAlarm, missed }
    var kind: Kind
    var sentence: Int
    var text: String
    var conceded: Bool?
    var reasonRight: Bool?
    var half: Bool?
    var truth: String?
    var how: String?
    var trick: Trick?
    var id: String { "\(kind.rawValue)-\(sentence)" }
}

nonisolated struct Review: Decodable {
    var items: [ReviewItem]
    var found: Double
    var total: Int
    var falseAlarms: Int
    var halves: Int
    var tip: String
    var question: String
    var week: WeekSummary?
}

nonisolated struct Totals: Decodable, Equatable { var found: Double; var total: Int; var falseAlarms: Int }
nonisolated struct TrickCount: Decodable, Equatable { var found: Double; var total: Int }
nonisolated struct DayRound: Decodable, Equatable { var found: Double; var total: Int; var falseAlarms: Int; var contested: Bool }
nonisolated struct ProgressDay: Decodable, Equatable, Identifiable {
    /// "YYYY-MM-DD" in the Italian calendar, decided by the server.
    var day: String
    var played: Bool
    var rounds: [DayRound]
    var id: String { day }
}
nonisolated struct ProgressWeek: Decodable, Equatable, Identifiable {
    /// Monday.
    var start: String
    var days: [ProgressDay]
    var daysPlayed: Int
    var won: Bool
    var tricks: [String: TrickCount]
    var found: Double
    var total: Int
    var falseAlarms: Int
    var id: String { start }
    var totals: Totals { Totals(found: found, total: total, falseAlarms: falseAlarms) }
}
/// Oldest week first; the last one is the current week. `before` holds the totals of the 4 weeks before each one.
nonisolated struct ProgressData: Decodable, Equatable {
    var today: String
    var goal: Int
    var streak: Int
    var weeks: [ProgressWeek]
    var before: [String: Totals]
    var tricks: [String: TrickCount]
}
