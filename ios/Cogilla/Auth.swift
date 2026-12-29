import AuthenticationServices
import CryptoKit
import Foundation
import Security
import SwiftUI // WebAuthenticationSession exists only with both imports

/// Who is signed in, read from the ID token.
struct UserSession: Equatable {
    var name: String
    var givenName: String
    var email: String
    var expires: Date

    init?(idToken: String) {
        guard let c = JWT.claims(idToken), c["sub"] is String, let exp = c["exp"] as? Double else { return nil }
        name = c["name"] as? String ?? ""
        givenName = c["given_name"] as? String ?? name.split(separator: " ").first.map(String.init) ?? ""
        email = c["email"] as? String ?? ""
        expires = Date(timeIntervalSince1970: exp)
        if name.isEmpty { name = givenName }
    }
}

enum JWT {
    /// Reads the claims without checking the signature: the server does that on every call.
    static func claims(_ token: String) -> [String: Any]? {
        let parts = token.split(separator: ".", omittingEmptySubsequences: false)
        guard parts.count == 3 else { return nil }
        var s = parts[1].replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        s += String(repeating: "=", count: (4 - s.count % 4) % 4)
        return Data(base64Encoded: s).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
    }
}

enum PKCE {
    static func random(_ bytes: Int) -> String {
        var generator = SystemRandomNumberGenerator()
        return base64URL(Data((0..<bytes).map { _ in UInt8.random(in: .min ... .max, using: &generator) }))
    }
    static func challenge(_ verifier: String) -> String { base64URL(Data(SHA256.hash(data: Data(verifier.utf8)))) }
    static func base64URL(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}

nonisolated enum AuthError: Error { case cancelled, signedOut, failed }

/// Google sign-in through Cognito's page in the system's browser sheet (Google refuses embedded web views),
/// with the authorization code + PKCE flow. The tokens stay in the Keychain of this device.
final class AuthStore {
    /// Same value as IOS_CALLBACK_URL in infra/lib/stack.ts.
    static let callback = "cogilla://signin"

    private struct Tokens: Codable { var id: String; var refresh: String }
    private let config: AppConfig
    private let keychain = Keychain(account: "session")
    private var tokens: Tokens?
    private var refreshing: Task<String, any Error>?

    init(config: AppConfig) {
        self.config = config
        // The Keychain outlives the app: after a new install nobody should find themselves signed in.
        let defaults = UserDefaults.standard
        if AppConfig.isUITest || !defaults.bool(forKey: "installed") {
            keychain.clear()
            defaults.set(true, forKey: "installed")
        }
        tokens = keychain.read().flatMap { try? JSONDecoder().decode(Tokens.self, from: $0) }
    }

    var session: UserSession? { tokens.flatMap { UserSession(idToken: $0.id) } }

    /// After signing out, the next sign-in starts from a clean browser, so another account can be picked.
    private var wantsCleanBrowser: Bool {
        get { UserDefaults.standard.bool(forKey: "cleanBrowser") }
        set { UserDefaults.standard.set(newValue, forKey: "cleanBrowser") }
    }

    func signIn(with browser: WebAuthenticationSession) async throws {
        let verifier = PKCE.random(48), state = PKCE.random(16)
        var url = URLComponents(url: config.cognito.appending(path: "oauth2/authorize"), resolvingAgainstBaseURL: false)!
        url.queryItems = [
            "identity_provider": "Google", "response_type": "code", "client_id": config.clientID, "redirect_uri": Self.callback,
            "scope": "openid email profile", "state": state, "code_challenge": PKCE.challenge(verifier), "code_challenge_method": "S256"
        ].map { URLQueryItem(name: $0.key, value: $0.value) }

        let back: URL
        do {
            back = try await browser.authenticate(using: url.url!, callbackURLScheme: "cogilla",
                                                  preferredBrowserSession: wantsCleanBrowser || AppConfig.isUITest ? .ephemeral : nil)
        } catch let e as ASWebAuthenticationSessionError where e.code == .canceledLogin {
            throw AuthError.cancelled
        }
        let answer = URLComponents(url: back, resolvingAgainstBaseURL: false)?.queryItems ?? []
        guard answer.first(where: { $0.name == "state" })?.value == state, let code = answer.first(where: { $0.name == "code" })?.value else { throw AuthError.failed }

        let r = try await token(["grant_type": "authorization_code", "code": code, "redirect_uri": Self.callback, "code_verifier": verifier])
        guard let refresh = r.refresh_token, UserSession(idToken: r.id_token) != nil else { throw AuthError.failed }
        save(Tokens(id: r.id_token, refresh: refresh))
        wantsCleanBrowser = false
    }

    /// A token good for at least another minute. Throws `signedOut` when the session is over and `APIError.network` when offline.
    func validToken(forceRefresh: Bool = false) async throws -> String {
        guard let tokens, let session else { throw AuthError.signedOut }
        if !forceRefresh, session.expires > Date(timeIntervalSinceNow: 60) { return tokens.id }
        if let refreshing { return try await refreshing.value }
        let task = Task { try await refresh(tokens) }
        refreshing = task
        defer { refreshing = nil }
        return try await task.value
    }

    private func refresh(_ old: Tokens) async throws -> String {
        do {
            let r = try await token(["grant_type": "refresh_token", "refresh_token": old.refresh])
            // Signed out while the request was on its way.
            guard tokens != nil else { throw AuthError.signedOut }
            save(Tokens(id: r.id_token, refresh: r.refresh_token ?? old.refresh))
            return r.id_token
        } catch AuthError.failed {
            clear()
            throw AuthError.signedOut
        }
    }

    func signOut() {
        if let refresh = tokens?.refresh {
            // Best effort: the session on this phone ends anyway.
            let request = form("oauth2/revoke", ["token": refresh])
            Task { _ = try? await URLSession.shared.data(for: request) }
        }
        clear()
        wantsCleanBrowser = true
    }

    private func save(_ t: Tokens) {
        tokens = t
        if let data = try? JSONEncoder().encode(t) { keychain.write(data) }
    }
    private func clear() {
        tokens = nil
        keychain.clear()
    }

    private struct TokenResponse: Decodable { var id_token: String; var refresh_token: String? }

    private func form(_ path: String, _ fields: [String: String]) -> URLRequest {
        var request = URLRequest(url: config.cognito.appending(path: path))
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "content-type")
        let safe = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
        request.httpBody = Data(fields.merging(["client_id": config.clientID]) { $1 }
            .map { "\($0.key)=\($0.value.addingPercentEncoding(withAllowedCharacters: safe) ?? "")" }.joined(separator: "&").utf8)
        return request
    }

    /// `failed` means that Cognito refused; anything temporary is `APIError.network`, so it never signs the user out.
    private func token(_ fields: [String: String]) async throws -> TokenResponse {
        let data: Data, response: URLResponse
        do { (data, response) = try await URLSession.shared.data(for: form("oauth2/token", fields)) } catch { throw APIError.network }
        switch (response as? HTTPURLResponse)?.statusCode ?? 0 {
        case 200:
            guard let r = try? JSONDecoder().decode(TokenResponse.self, from: data) else { throw APIError.network }
            return r
        case 400, 401: throw AuthError.failed
        default: throw APIError.network
        }
    }
}

struct Keychain {
    var account: String
    private var query: [CFString: Any] { [kSecClass: kSecClassGenericPassword, kSecAttrService: "fun.cogilla.app", kSecAttrAccount: account] }

    func read() -> Data? {
        var out: CFTypeRef?
        let q = query.merging([kSecReturnData: true, kSecMatchLimit: kSecMatchLimitOne]) { $1 }
        return SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess ? out as? Data : nil
    }
    func write(_ data: Data) {
        clear()
        let q = query.merging([kSecValueData: data, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]) { $1 }
        SecItemAdd(q as CFDictionary, nil)
    }
    func clear() { SecItemDelete(query as CFDictionary) }
}
