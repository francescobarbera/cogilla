import Foundation

/// Where the server is. The values come from Config.xcconfig through Info.plist and are all public.
struct AppConfig {
    let api: URL
    let cognito: URL
    let clientID: String
    let site: URL

    static let current: AppConfig = {
        #if DEBUG
        // The UI tests run against the local server in e2e/server.ts.
        if let raw = ProcessInfo.processInfo.environment["COGILLA_TEST_SERVER"], let server = URL(string: raw) {
            return AppConfig(api: server.appending(path: "api"), cognito: server.appending(path: "cognito"), clientID: "e2e-client", site: server)
        }
        #endif
        func value(_ key: String) -> String { Bundle.main.object(forInfoDictionaryKey: key) as? String ?? "" }
        func host(_ key: String) -> URL { URL(string: "https://\(value(key))") ?? URL(string: "https://invalid.invalid")! }
        return AppConfig(api: host("CogillaAPIHost"), cognito: host("CogillaCognitoHost"), clientID: value("CogillaClientID"), site: host("CogillaSiteHost"))
    }()

    /// The privacy text and the terms live on the site, so the app never shows an old copy.
    var privacy: URL { page("privacy") }
    var terms: URL { page("termini") }

    private func page(_ anchor: String) -> URL { URL(string: "\(site.absoluteString)/#\(anchor)") ?? site }

    static var isUITest: Bool {
        #if DEBUG
        ProcessInfo.processInfo.environment["COGILLA_TEST_SERVER"] != nil
        #else
        false
        #endif
    }
}
