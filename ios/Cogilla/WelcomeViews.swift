import AuthenticationServices
import SafariServices
import SwiftUI

struct LandingView: View {
    @Environment(GameModel.self) private var model
    @State private var showsAbout = false

    var body: some View {
        Page {
            VStack(alignment: .leading, spacing: 20) {
                Text(t("app.name")).font(.ui(26, .bold)).tracking(-0.8)
                VStack(alignment: .leading, spacing: 10) {
                    Text(t("landing.headline.1")).title(40)
                    Text(t("landing.headline.2")).title(40)
                        .padding(.horizontal, 14).padding(.top, 2).padding(.bottom, 6)
                        .background(Color.orangeMark, in: .rect(cornerRadius: 14)).padding(.leading, -14)
                }
                .accessibilityElement(children: .combine).accessibilityAddTraits(.isHeader)
                HStack(alignment: .bottom) {
                    Text(t("landing.lead")).font(.ui(18)).whole()
                    Spacer(minLength: 8)
                    Cogilla(size: 104).padding(.bottom, -20)
                }
            }
            .block(.sea, radius: 24)

            VStack(alignment: .leading, spacing: 16) {
                Text(highlighted(t("landing.demo.sentence"), t("landing.demo.wrong"))).font(.ui(19, .medium)).lineSpacing(6).whole()
                DashedLine()
                Kick(t("landing.demo.label")).foregroundStyle(Color.orangeMark)
                Text(t("landing.demo.objection")).font(.ui(16)).foregroundStyle(Color.sea).whole()
            }
            .foregroundStyle(Color.sand)
            .block(.ink, radius: 24)
            .accessibilityHidden(true)

            SignInButton()
            Button(t("about.title")) { showsAbout = true }.buttonStyle(.pill(.ghost))
        }
        .sheet(isPresented: $showsAbout) { NavigationStack { AboutView(closes: true) } }
    }
}

struct SignInButton: View {
    @Environment(GameModel.self) private var model
    @Environment(\.webAuthenticationSession) private var browser

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Button { Task { await model.signIn(with: browser) } } label: {
                HStack(spacing: 10) {
                    Text(t("landing.google"))
                    if model.signingIn { ProgressView().tint(.ink) } else { Image(systemName: "arrow.right") }
                }
            }
            .buttonStyle(.pill(.accent, wide: true))
            .disabled(model.signingIn)
            .accessibilityIdentifier("google")
            if model.signInFailed { ErrorLine(t("app.signin.error")) }
        }
    }
}

struct ConsentView: View {
    @Environment(GameModel.self) private var model
    @State private var accepted = false
    @State private var missing = false
    @State private var page: WebPage?

    var body: some View {
        Page {
            VStack(alignment: .leading, spacing: 16) {
                Cogilla(size: 72)
                Text(t("consent.title")).title(34).accessibilityAddTraits(.isHeader)
                Text(t("consent.lead", ["name": model.user?.givenName ?? ""])).whole()
                HStack(alignment: .top, spacing: 12) {
                    Button { accepted.toggle(); missing = false } label: {
                        Image(systemName: accepted ? "checkmark.square.fill" : "square").font(.system(size: 26)).frame(width: 44, height: 44)
                    }
                    .accessibilityLabel(plainTerms).accessibilityAddTraits(accepted ? .isSelected : []).accessibilityIdentifier("consent")
                    Text(terms).whole().padding(.top, 8)
                        .environment(\.openURL, OpenURLAction { page = WebPage(url: $0); return .handled })
                }
                .padding(12).frame(maxWidth: .infinity, alignment: .leading)
                .background(.white, in: .rect(cornerRadius: 14))
                .overlay { RoundedRectangle(cornerRadius: 14).strokeBorder(missing ? Color.orangeMark : .ink, lineWidth: missing ? 3 : 1.5) }
                if missing { ErrorLine(t("consent.error")) }
                if model.consentFailed { ErrorLine(t("consent.saveError")) }
                Button(t("consent.submit")) {
                    guard accepted else { missing = true; return }
                    Task { await model.acceptTerms() }
                }
                .buttonStyle(.pill(wide: true)).disabled(model.consentBusy).accessibilityIdentifier("start")
                Button(t("consent.other")) { model.signOut() }.buttonStyle(.pill(.ghost, small: true))
            }
            .block(.paper, radius: 24)
        }
        .sheet(item: $page) { SafariView(url: $0.url).ignoresSafeArea() }
    }

    private var plainTerms: String { t("consent.checkbox", ["terms": t("consent.terms"), "privacy": t("consent.privacy")]) }
    private var terms: AttributedString {
        let c = AppConfig.current
        let md = t("consent.checkbox", ["terms": "[\(t("consent.terms"))](\(c.terms.absoluteString))", "privacy": "[\(t("consent.privacy"))](\(c.privacy.absoluteString))"])
        var s = (try? AttributedString(markdown: md)) ?? AttributedString(plainTerms)
        for run in s.runs where run.link != nil { s[run.range].underlineStyle = .single }
        return s
    }
}

/// Shown once to those who accepted the terms before the current privacy text.
struct NewsView: View {
    @Environment(GameModel.self) private var model
    @State private var page: WebPage?
    var body: some View {
        Page {
            VStack(alignment: .leading, spacing: 16) {
                Cogilla(size: 72)
                Text(t("news.title")).title(34).accessibilityAddTraits(.isHeader)
                Text(t("news.body")).whole()
                Hint(t("news.privacy", ["privacy": t("consent.privacy")]))
                Button(t("footer.privacy")) { page = WebPage(url: AppConfig.current.privacy) }.buttonStyle(.pill(.ghost, small: true))
                Button(t("news.ok")) { Task { await model.newsSeen() } }.buttonStyle(.pill(wide: true))
            }
            .block(.paper, radius: 24)
        }
        .sheet(item: $page) { SafariView(url: $0.url).ignoresSafeArea() }
    }
}

struct BlockedView: View {
    var reason: GameModel.Block
    @Environment(GameModel.self) private var model
    var body: some View {
        Page {
            VStack(alignment: .leading, spacing: 16) {
                Cogilla(mood: .ceduto, size: 72)
                Text(t(reason == .session ? "session.error.title" : "identity.title")).title(34).accessibilityAddTraits(.isHeader)
                Text(t(reason == .session ? "session.error.body" : "identity.body")).whole()
                Button(t("blocked.logout")) { model.signOut() }.buttonStyle(.pill(wide: true))
            }
            .block(.paper, radius: 24)
        }
    }
}

struct WebPage: Identifiable { let url: URL; var id: URL { url } }

struct SafariView: UIViewControllerRepresentable {
    let url: URL
    func makeUIViewController(context: Context) -> SFSafariViewController { SFSafariViewController(url: url) }
    func updateUIViewController(_: SFSafariViewController, context: Context) {}
}
