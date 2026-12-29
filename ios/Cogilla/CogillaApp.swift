import SwiftUI

@main
struct CogillaApp: App {
    @State private var model: GameModel
    @Environment(\.scenePhase) private var scenePhase

    init() {
        let auth = AuthStore(config: .current)
        _model = State(initialValue: GameModel(auth: auth, api: HTTPAPI(base: AppConfig.current.api, auth: auth)))
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(model)
                .task { await model.start() }
                .onChange(of: scenePhase) { _, phase in
                    // The daily questions come back at midnight: a phone app can stay open for days.
                    if phase == .active { Task { await model.refreshIfIdle() } }
                }
        }
    }
}

struct RootView: View {
    @Environment(GameModel.self) private var model

    var body: some View {
        ZStack {
            Color.sand.ignoresSafeArea()
            switch model.phase {
            case .starting: StartingView()
            case .landing: LandingView()
            case .consent: ConsentView()
            case .news: NewsView()
            case .blocked(let reason): BlockedView(reason: reason)
            case .signedIn: MainTabs()
            }
        }
        .foregroundStyle(Color.ink)
        .font(.ui(17))
        .tint(.ink)
        .animation(.easeOut(duration: 0.24), value: model.phase)
    }
}

struct MainTabs: View {
    @Environment(GameModel.self) private var model

    var body: some View {
        @Bindable var model = model
        TabView(selection: $model.tab) {
            PlayView()
                .tabItem { Label(t("app.tab.play"), systemImage: "questionmark.bubble") }
                .tag(GameModel.Tab.play)
            ProgressScreen()
                .tabItem { Label(t("app.tab.progress"), systemImage: "chart.bar") }
                .tag(GameModel.Tab.progress)
            AccountView()
                .tabItem { Label(t("app.tab.account"), systemImage: "person.crop.circle") }
                .tag(GameModel.Tab.account)
        }
    }
}

struct StartingView: View {
    var body: some View {
        VStack(spacing: 20) {
            Cogilla(mood: .pensa, size: 112)
            Text(t("app.loading")).font(.ui(15, .semibold))
        }
        .accessibilityElement(children: .combine)
    }
}
