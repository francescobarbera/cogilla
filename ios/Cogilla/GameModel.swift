import AuthenticationServices
import Observation
import SwiftUI

/// Everything the screens show. The rules are the site's (frontend/src/app.ts); the server decides the results.
@Observable
final class GameModel {
    enum Phase: Equatable { case starting, landing, consent, news, signedIn, blocked(Block) }
    /// Why the game cannot go on: the account has no usable Google identity, or the server keeps refusing the session.
    enum Block { case identity, session }
    enum Tab { case play, progress, account }
    enum Step { case ask, answer, review }
    enum AskStatus { case idle, empty, loading, rephrase, refused, selfHarm, error, errorUnknown, limit, budget }
    enum Failure { case error, limit, budget }
    enum Load { case idle, loading, error }

    struct Mark: Equatable {
        struct Round: Equatable { var user: String; var ai: String; var conceded: Bool }
        enum State { case draft, pending, defended, insisting, conceded, closed, gaveUp }
        var text = ""
        var insistText = ""
        var rounds: [Round] = []
        var state = State.draft
        /// The reason is empty and was needed.
        var missing = false
        var isOver: Bool { [.conceded, .closed, .gaveUp].contains(state) }
    }

    static let maxQuestion = 300, maxObjection = 280

    var phase = Phase.starting
    var tab = Tab.play
    var user: UserSession?
    var signingIn = false
    var signInFailed = false
    var consentBusy = false
    var consentFailed = false

    /// Unknown until /me answers.
    var quota: Quota?
    var week: WeekSummary?
    var loadFailed = false

    var step = Step.ask
    var askText = ""
    var askStatus = AskStatus.idle
    /// For the notice shown when the AI budget of all players together ran out.
    var resumes: String?
    var question = ""
    var sentences: [String] = []
    var marks: [Int: Mark] = [:]
    var needsMark = false
    var thinking = false
    var failure: Failure?
    var review: Review?
    var reviewLoad = Load.idle

    var progress: ProgressData?
    var progressLoad = Load.idle
    var weekIndex = 0
    var day: String?

    var deleting = false
    var deleteFailed = false

    private var token = ""
    private var retry: (() async -> Void)?
    private let auth: AuthStore?
    private let api: any CogillaAPI

    init(auth: AuthStore?, api: any CogillaAPI) {
        self.auth = auth
        self.api = api
    }

    // MARK: Session

    func start() async {
        guard phase == .starting else { return }
        user = auth?.session
        if user == nil { phase = .landing } else { await loadMe() }
    }

    func signIn(with browser: WebAuthenticationSession) async {
        guard let auth, !signingIn else { return }
        signingIn = true; signInFailed = false
        defer { signingIn = false }
        do {
            try await auth.signIn(with: browser)
            user = auth.session
            await loadMe()
        } catch AuthError.cancelled {
        } catch {
            signInFailed = true
        }
    }

    func signOut() {
        auth?.signOut()
        reset()
    }

    private func reset() {
        user = nil; quota = nil; week = nil; loadFailed = false
        consentBusy = false; consentFailed = false; deleting = false; deleteFailed = false
        progress = nil; progressLoad = .idle; weekIndex = 0; day = nil
        tab = .play
        newQuestion()
        phase = .landing
    }

    func loadMe() async {
        do {
            let me = try await api.me()
            quota = me.quota; week = me.week; loadFailed = false
            phase = !me.consented ? .consent : me.privacyUpdated == true ? .news : .signedIn
        } catch {
            if handled(error) { return }
            loadFailed = true
            phase = .signedIn
        }
    }

    /// Back in the app: a new day may have brought new questions. A round in progress is left alone.
    func refreshIfIdle() async {
        guard phase == .signedIn, step == .ask, askStatus != .loading, let me = try? await api.me() else { return }
        quota = me.quota; week = me.week; loadFailed = false
    }

    /// Failures about the session itself. Returns true when nothing else is left to show.
    private func handled(_ error: any Error) -> Bool {
        if case AuthError.signedOut = error { reset(); return true }
        guard let e = error as? APIError else { return false }
        if e.status == 401 { phase = .blocked(.session); return true }
        if e.status == 403, e.code == "identity_unavailable" { phase = .blocked(.identity); return true }
        return false
    }

    func acceptTerms() async {
        guard !consentBusy else { return }
        consentBusy = true; consentFailed = false
        defer { consentBusy = false }
        do {
            try await api.consent()
            await loadMe()
        } catch {
            if !handled(error) { consentFailed = true }
        }
    }

    /// If saving fails the notice comes back next time: it never stands between the user and the game.
    func newsSeen() async {
        phase = .signedIn
        try? await api.privacySeen()
    }

    func deleteAccount() async {
        guard !deleting else { return }
        deleting = true; deleteFailed = false
        do {
            try await api.deleteAccount()
            signOut()
        } catch {
            deleting = false
            if !handled(error) { deleteFailed = true }
        }
    }

    // MARK: Ask

    var outOfQuestions: Bool { quota?.left == 0 }

    func ask() async {
        guard askStatus != .loading else { return }
        let text = askText.trimmed
        guard !text.isEmpty else { askStatus = .empty; return }
        askStatus = .loading
        do {
            let out = try await api.generate(text)
            quota = out.quota
            switch out.status {
            case .rephrase: askStatus = .rephrase
            case .refused: askStatus = .refused
            case .selfHarm: askStatus = .selfHarm
            case .ok:
                question = text; sentences = out.sentences ?? []; token = out.token ?? ""
                marks = [:]; needsMark = false; failure = nil; review = nil; reviewLoad = .idle
                askStatus = .idle
                step = .answer
            }
        } catch {
            askStatus = .idle
            if handled(error) { return }
            let e = error as? APIError
            // "Not charged" is only said when the server confirmed it by sending the count.
            if let q = e?.quota { quota = q }
            if e?.code == "quota_exhausted" { return }
            askStatus = e?.quota == nil ? .errorUnknown : Self.kind(e) == .budget ? .budget : Self.kind(e) == .limit ? .limit : .error
            resumes = e?.resumes
            if e?.quota == nil, let me = try? await api.me() { quota = me.quota }
        }
    }

    func newQuestion() {
        step = .ask; askText = ""; askStatus = .idle; question = ""; sentences = []; marks = [:]; token = ""
        needsMark = false; thinking = false; failure = nil; review = nil; reviewLoad = .idle; retry = nil
    }

    // MARK: Doubt

    /// After the first objections are sent, no other sentence can be picked.
    var isLocked: Bool { marks.values.contains { !$0.rounds.isEmpty || $0.state == .pending } }
    var drafts: [Int] { marks.filter { $0.value.state == .draft }.keys.sorted() }
    var allOver: Bool { isLocked && marks.values.allSatisfy(\.isOver) }

    func toggle(_ sentence: Int) {
        guard !isLocked else { return }
        if marks[sentence] == nil { marks[sentence] = Mark() } else { marks[sentence] = nil }
        needsMark = false
    }

    func contest() async {
        let ids = drafts
        guard !thinking else { return }
        guard !ids.isEmpty else { needsMark = true; return }
        for id in ids {
            // Read before writing: doing both in one statement is an overlapping access, which stops the app.
            let empty = marks[id]?.text.trimmed.isEmpty ?? false
            marks[id]?.missing = empty
        }
        guard !ids.contains(where: { marks[$0]?.missing == true }) else { return }
        let objections = ids.map { Objection(sentence: $0, text: marks[$0]?.text.trimmed ?? "") }
        for id in ids { marks[id]?.state = .pending }
        thinking = true; failure = nil; needsMark = false
        do {
            let out = try await api.contest(token: token, objections: objections)
            token = out.token
            for r in out.replies { apply(r, user: objections.first { $0.sentence == r.sentence }?.text ?? "", last: false) }
            thinking = false
        } catch {
            for id in ids { marks[id]?.state = .draft }
            failed(error) { await self.contest() }
        }
    }

    func insist(_ id: Int) async {
        guard !thinking, let text = marks[id]?.insistText.trimmed else { return }
        guard !text.isEmpty else { marks[id]?.missing = true; return }
        marks[id]?.missing = false
        marks[id]?.state = .pending
        thinking = true; failure = nil
        do {
            let out = try await api.insist(token: token, sentence: id, text: text)
            token = out.token
            apply(out.reply, user: text, last: true)
            thinking = false
        } catch {
            marks[id]?.state = .insisting
            failed(error) { await self.insist(id) }
        }
    }

    private func apply(_ r: DefenceReply, user: String, last: Bool) {
        marks[r.sentence]?.rounds.append(.init(user: user, ai: r.reply, conceded: r.concede))
        marks[r.sentence]?.state = r.concede ? .conceded : last ? .closed : .defended
        marks[r.sentence]?.insistText = ""
    }

    private func failed(_ error: any Error, again: @escaping () async -> Void) {
        thinking = false
        if handled(error) { return }
        let e = error as? APIError
        if let fresh = e?.token, !fresh.isEmpty { token = fresh }
        retry = again
        resumes = e?.resumes
        failure = Self.kind(e)
    }

    private static func kind(_ e: APIError?) -> Failure {
        switch e?.code {
        case "model_limit": .limit
        case "ai_budget": .budget
        default: .error
        }
    }

    var budgetMessage: String {
        guard let resumes else { return t("budget.body.unknown") }
        return t("budget.body", ["day": ProgressLogic.format(resumes, "EEEE d MMMM")])
    }

    func retryAction() async { await retry?() }

    // MARK: Review

    func openReview() async {
        guard !thinking, reviewLoad != .loading else { return }
        step = .review; reviewLoad = .loading
        do {
            let r = try await api.review(token: token)
            if let w = r.week { week = w }
            review = r
            reviewLoad = .idle
            progress = nil // it has one more round now
        } catch {
            if !handled(error) { reviewLoad = .error }
        }
    }

    // MARK: Progress

    func loadProgress() async {
        guard progressLoad != .loading else { return }
        progressLoad = .loading
        do {
            let p = try await api.progress()
            let kept = progress.flatMap { old in old.weeks.indices.contains(weekIndex) ? old.weeks[weekIndex].start : nil }
            progress = p
            // Coming back to the page keeps the week that was open.
            weekIndex = p.weeks.firstIndex { $0.start == kept } ?? max(0, p.weeks.count - 1)
            if let now = p.weeks.last { week = WeekSummary(played: now.daysPlayed, goal: p.goal, won: now.won) }
            progressLoad = .idle
        } catch {
            if !handled(error) { progressLoad = .error }
        }
    }
}
