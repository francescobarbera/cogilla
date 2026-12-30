import SwiftUI

struct AccountView: View {
    @Environment(GameModel.self) private var model
    @State private var page: WebPage?
    @State private var asksToDelete = false

    var body: some View {
        NavigationStack {
            Page {
                VStack(alignment: .leading, spacing: 4) {
                    Text(model.user?.name ?? "").title(28).accessibilityAddTraits(.isHeader)
                    Text(model.user?.email ?? "").font(.ui(15)).foregroundStyle(Color.soft).whole()
                }
                .block(.paper, radius: 24)

                VStack(spacing: 0) {
                    NavigationLink { AboutView() } label: { row("info.circle", t("about.title")) }
                    DashedLine()
                    Button { page = WebPage(url: AppConfig.current.privacy) } label: { row("shield", t("footer.privacy"), trailing: "arrow.up.right") }
                    DashedLine()
                    Button { page = WebPage(url: AppConfig.current.terms) } label: { row("doc.text", t("footer.terms"), trailing: "arrow.up.right") }
                }
                .buttonStyle(.plain).padding(.horizontal, 20).background(Color.paper, in: .rect(cornerRadius: 24))

                Button { model.signOut() } label: { Label(t("menu.logout"), systemImage: "rectangle.portrait.and.arrow.right") }
                    .buttonStyle(.pill(.secondary, wide: true)).accessibilityIdentifier("logout")
                Button { asksToDelete = true } label: { Label(t("menu.delete"), systemImage: "trash") }
                    .buttonStyle(.pill(.ghost)).disabled(model.deleting)
                if model.deleteFailed { ErrorLine(t("delete.error")) }

                Makers().padding(.top, 16)
            }
            .toolbar(.hidden, for: .navigationBar)
        }
        .sheet(item: $page) { SafariView(url: $0.url).ignoresSafeArea() }
        .alert(t("delete.title"), isPresented: $asksToDelete) {
            Button(t("delete.cancel"), role: .cancel) {}
            Button(t("delete.confirm"), role: .destructive) { Task { await model.deleteAccount() } }
        } message: { Text(t("delete.body")) }
    }

    private func row(_ icon: String, _ text: String, trailing: String = "chevron.right") -> some View {
        HStack(spacing: 12) {
            Image(systemName: icon).frame(width: 24)
            Text(text).font(.ui(17, .medium))
            Spacer()
            Image(systemName: trailing).font(.system(size: 13, weight: .semibold)).foregroundStyle(Color.soft).accessibilityHidden(true)
        }
        .frame(minHeight: 56).contentShape(.rect)
    }
}

/// Same names as frontend/src/creators.ts.
struct Makers: View {
    var body: some View {
        Text("\(t("footer.madeBy")) Stefano Lupicano \(t("footer.and")) Francesco Barbera").font(.ui(15, .medium)).foregroundStyle(Color.soft).whole()
    }
}

/// "Cos'è Cogilla". The texts are the site's; its rules are the ones the server applies.
struct AboutView: View {
    /// Shown as a sheet, with its own button to close it.
    var closes = false
    @Environment(GameModel.self) private var model
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        Page {
            HStack(spacing: 16) {
                Text(t("about.title")).title(34).accessibilityAddTraits(.isHeader)
                Spacer(minLength: 0)
                Cogilla(size: 84)
            }
            .block(.sea, radius: 24)
            Text(t("about.lead")).font(.ui(22, .semibold)).whole()

            heading("about.why.title")
            ForEach(["words", "gaps", "tone"], id: \.self) { Text(t("about.why.\($0)")).whole() }

            heading("about.round.title")
            Text(t("about.what")).whole()
            step(1, "steps.ask", ["about.ask.body"])
            step(2, "steps.doubt", ["about.doubt.body", "about.defence.body"])
            step(3, "steps.review", ["about.review.body"])

            heading("about.tricks.title")
            Text(t("about.tricks.body")).whole()
            VStack(alignment: .leading, spacing: 16) {
                ForEach(Trick.allCases, id: \.self) { k in
                    if k != Trick.allCases.first { DashedLine() }
                    VStack(alignment: .leading, spacing: 8) {
                        Text(k.name.capitalizedFirst).font(.ui(15, .semibold)).foregroundStyle(Color.soft)
                        Text(highlighted(t("about.trick.\(k.rawValue).sentence"), t("about.trick.\(k.rawValue).wrong"))).font(.ui(19, .medium)).lineSpacing(6).whole()
                        Text(t("about.trick.\(k.rawValue).truth")).font(.ui(16, .medium)).foregroundStyle(Color.culletDark).whole()
                    }
                    .accessibilityElement(children: .combine)
                }
            }
            .block(.paper)

            heading("about.know.title")
            ForEach(["source", "harmless", "data", "week"] + (model.quota == nil ? [] : ["free"]), id: \.self) { k in
                VStack(alignment: .leading, spacing: 4) {
                    Text(t("about.know.\(k).title")).font(.ui(17, .semibold)).whole()
                    Text(t("about.know.\(k).body", ["max": model.quota?.max ?? 0, "privacy": t("consent.privacy")])).whole()
                }
            }
            Makers().padding(.top, 16)
        }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if closes { ToolbarItem(placement: .confirmationAction) { Button(t("app.keyboard.done")) { dismiss() } } }
        }
    }

    private func heading(_ key: String) -> some View { Text(t(key)).title(26).padding(.top, 20).accessibilityAddTraits(.isHeader) }
    private func step(_ n: Int, _ name: String, _ body: [String]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 12) {
                Text("\(n)").font(.mono(17)).foregroundStyle(Color.orangeMark).frame(width: 40, height: 40).background(Color.ink, in: .circle)
                Text(t(name)).font(.ui(22, .semibold))
            }
            .accessibilityElement(children: .combine)
            ForEach(body, id: \.self) { Text(t($0)).whole() }
        }
    }
}
