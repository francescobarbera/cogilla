import XCTest
@testable import Cogilla

/// A scripted server: each call answers with what the test put there.
@MainActor
final class FakeAPI: CogillaAPI {
    var meResult: Result<Me, any Error> = .success(Me(consented: true, privacyUpdated: false, quota: Quota(left: 5, max: 5, resetAt: ""), week: nil))
    var generated: Result<Generated, any Error> = .failure(APIError.network)
    var contested: Result<ContestResult, any Error> = .failure(APIError.network)
    var insisted: Result<InsistResult, any Error> = .failure(APIError.network)
    var tokens: [String] = []
    var objections: [Objection] = []

    func me() async throws -> Me { try meResult.get() }
    func consent() async throws {}
    func privacySeen() async throws {}
    func generate(_ question: String) async throws -> Generated { try generated.get() }
    func contest(token: String, objections: [Objection]) async throws -> ContestResult { tokens.append(token); self.objections = objections; return try contested.get() }
    func insist(token: String, sentence: Int, text: String) async throws -> InsistResult { tokens.append(token); return try insisted.get() }
    func review(token: String) async throws -> Review { tokens.append(token); throw APIError.network }
    func progress() async throws -> ProgressData { throw APIError.network }
    func deleteAccount() async throws {}
}

@MainActor
final class GameModelTests: XCTestCase {
    private func playing() async -> (GameModel, FakeAPI) {
        let api = FakeAPI(), model = GameModel(auth: nil, api: api)
        await model.loadMe()
        api.generated = .success(Generated(status: .ok, sentences: ["a", "b", "c"], token: "t1", quota: Quota(left: 4, max: 5, resetAt: "")))
        model.askText = " Chi era Galileo? "
        await model.ask()
        return (model, api)
    }

    func testAskingOpensTheAnswerAndUsesAQuestion() async {
        let (m, _) = await playing()
        XCTAssertEqual(m.step, .answer)
        XCTAssertEqual(m.question, "Chi era Galileo?")
        XCTAssertEqual(m.quota?.left, 4)
    }

    func testContestLocksTheAnswerAndInsistEndsTheDiscussion() async {
        let (m, api) = await playing()
        await m.contest()
        XCTAssertTrue(m.needsMark)
        m.toggle(1)
        await m.contest()
        XCTAssertEqual(m.marks[1]?.missing, true)
        XCTAssertTrue(api.tokens.isEmpty, "nothing is sent without a reason")

        m.marks[1]?.text = " perché no "
        api.contested = .success(ContestResult(replies: [DefenceReply(sentence: 1, concede: false, reply: "Sono sicura.")], token: "t2"))
        await m.contest()
        XCTAssertEqual(api.objections, [Objection(sentence: 1, text: "perché no")])
        XCTAssertEqual(m.marks[1]?.state, .defended)
        m.toggle(2)
        XCTAssertNil(m.marks[2], "no other sentence after the first objections")

        m.marks[1]?.state = .insisting
        m.marks[1]?.insistText = "davvero"
        api.insisted = .success(InsistResult(reply: DefenceReply(sentence: 1, concede: false, reply: "No."), token: "t3"))
        await m.insist(1)
        XCTAssertEqual(m.marks[1]?.state, .closed)
        XCTAssertTrue(m.allOver)
        XCTAssertEqual(api.tokens, ["t1", "t2"])
    }

    func testAFailedContestCanBeRetriedWithTheNewToken() async {
        let (m, api) = await playing()
        m.toggle(0)
        m.marks[0]?.text = "motivo"
        api.contested = .failure(APIError(status: 502, code: "defence_failed", token: "fresh"))
        await m.contest()
        XCTAssertEqual(m.failure, .error)
        XCTAssertEqual(m.marks[0]?.state, .draft)
        api.contested = .success(ContestResult(replies: [DefenceReply(sentence: 0, concede: true, reply: "E va bene.")], token: "t2"))
        await m.retryAction()
        XCTAssertNil(m.failure)
        XCTAssertEqual(m.marks[0]?.state, .conceded)
        XCTAssertEqual(api.tokens, ["t1", "fresh"])
    }

    func testNotChargedIsSaidOnlyWhenTheServerConfirmsIt() async {
        let (m, api) = await playing()
        m.newQuestion()
        m.askText = "?"
        api.generated = .failure(APIError(status: 502, code: "generation_failed", quota: Quota(left: 4, max: 5, resetAt: "")))
        await m.ask()
        XCTAssertEqual(m.askStatus, .error)
        api.generated = .failure(APIError.network)
        await m.ask()
        XCTAssertEqual(m.askStatus, .errorUnknown)
        api.generated = .failure(APIError(status: 429, code: "quota_exhausted", quota: Quota(left: 0, max: 5, resetAt: "")))
        await m.ask()
        XCTAssertTrue(m.outOfQuestions)
    }

    func testASpentAIBudgetSaysWhenItComesBack() async {
        let (m, api) = await playing()
        m.newQuestion()
        m.askText = "?"
        let left = Quota(left: 4, max: 5, resetAt: "")
        api.generated = .failure(APIError(status: 503, code: "ai_budget", quota: left, resumes: "2027-01-04"))
        await m.ask()
        XCTAssertEqual(m.askStatus, .budget)
        XCTAssertTrue(m.budgetMessage.contains("lunedì 4 gennaio"))
        api.generated = .failure(APIError(status: 503, code: "ai_budget", quota: left))
        await m.ask()
        XCTAssertEqual(m.budgetMessage, t("budget.body.unknown"))
    }

    func testSessionProblems() async {
        let api = FakeAPI(), m = GameModel(auth: nil, api: api)
        api.meResult = .failure(APIError(status: 403, code: "identity_unavailable"))
        await m.loadMe()
        XCTAssertEqual(m.phase, .blocked(.identity))
        api.meResult = .failure(AuthError.signedOut)
        await m.loadMe()
        XCTAssertEqual(m.phase, .landing)
        api.meResult = .failure(APIError.network)
        await m.loadMe()
        XCTAssertEqual(m.phase, .signedIn)
        XCTAssertTrue(m.loadFailed)
        api.meResult = .success(Me(consented: false, quota: Quota(left: 5, max: 5, resetAt: "")))
        await m.loadMe()
        XCTAssertEqual(m.phase, .consent)
    }
}
