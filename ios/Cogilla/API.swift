import Foundation

nonisolated struct APIError: Error, Equatable {
    /// 0 when the server was not reached.
    var status: Int
    var code: String
    /// Sent back only when the server knows the count, for example after giving a question back.
    var quota: Quota?
    /// Exercise tokens work once: after a failed defence this is the new one for the same round.
    var token: String?
    /// The Italian day the AI answers again after its budget ran out, when the server knows it.
    var resumes: String?

    static let network = APIError(status: 0, code: "network")
}

protocol CogillaAPI {
    func me() async throws -> Me
    func consent() async throws
    func privacySeen() async throws
    func generate(_ question: String) async throws -> Generated
    func contest(token: String, objections: [Objection]) async throws -> ContestResult
    func insist(token: String, sentence: Int, text: String) async throws -> InsistResult
    func review(token: String) async throws -> Review
    func progress() async throws -> ProgressData
    func deleteAccount() async throws
}

nonisolated struct Objection: Encodable, Equatable { var sentence: Int; var text: String }

final class HTTPAPI: CogillaAPI {
    private let base: URL
    private let auth: AuthStore
    private let session: URLSession

    init(base: URL, auth: AuthStore) {
        self.base = base
        self.auth = auth
        let c = URLSessionConfiguration.ephemeral
        c.timeoutIntervalForRequest = 40 // the server itself gives up after 29 seconds
        c.urlCache = nil
        session = URLSession(configuration: c)
    }

    private struct Ignored: Decodable {}
    private struct Failure: Decodable { var error: String?; var quota: Quota?; var token: String?; var resumes: String? }

    private func call<T: Decodable>(_ method: String, _ path: String, _ body: (any Encodable)? = nil) async throws -> T {
        do {
            return try await send(method, path, body, token: auth.validToken())
        } catch let e as APIError where e.status == 401 {
            // The token was refused before reaching the game: one new token, one more try.
            return try await send(method, path, body, token: auth.validToken(forceRefresh: true))
        }
    }

    private func send<T: Decodable>(_ method: String, _ path: String, _ body: (any Encodable)?, token: String) async throws -> T {
        var request = URLRequest(url: base.appending(path: path))
        request.httpMethod = method
        request.setValue("Bearer \(token)", forHTTPHeaderField: "authorization")
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "content-type")
            request.httpBody = try JSONEncoder().encode(body)
        }
        let data: Data, response: URLResponse
        do { (data, response) = try await session.data(for: request) } catch { throw APIError.network }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            let f = try? JSONDecoder().decode(Failure.self, from: data)
            throw APIError(status: status, code: f?.error ?? "http_\(status)", quota: f?.quota, token: f?.token, resumes: f?.resumes)
        }
        do { return try JSONDecoder().decode(T.self, from: data) } catch { throw APIError(status: status, code: "bad_body") }
    }

    func me() async throws -> Me { try await call("GET", "me") }
    func consent() async throws { let _: Ignored = try await call("POST", "consent", ["accepted": true]) }
    func privacySeen() async throws { let _: Ignored = try await call("POST", "consent", ["seen": true]) }
    func generate(_ question: String) async throws -> Generated { try await call("POST", "exercise", ["question": question]) }
    func contest(token: String, objections: [Objection]) async throws -> ContestResult {
        struct Body: Encodable { var token: String; var objections: [Objection] }
        return try await call("POST", "contest", Body(token: token, objections: objections))
    }
    func insist(token: String, sentence: Int, text: String) async throws -> InsistResult {
        struct Body: Encodable { var token: String; var sentence: Int; var text: String }
        return try await call("POST", "insist", Body(token: token, sentence: sentence, text: text))
    }
    func review(token: String) async throws -> Review { try await call("POST", "review", ["token": token]) }
    func progress() async throws -> ProgressData { try await call("GET", "progress") }
    func deleteAccount() async throws { let _: Ignored = try await call("DELETE", "account") }
}
