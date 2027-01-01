import SwiftUI

struct PlayView: View {
    @Environment(GameModel.self) private var model
    var body: some View {
        VStack(spacing: 0) {
            Header()
            switch model.step {
            case .ask: AskView()
            case .answer: AnswerView()
            case .review: ReviewView()
            }
        }
        .background(Color.sand)
        .animation(.easeOut(duration: 0.24), value: model.step)
        // For every text box of the round: the return key starts a new line, so closing the keyboard needs its own button.
        .toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button(t("app.keyboard.done")) { UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil) }
            }
        }
    }
}

/// The name, the days played this week and the questions left today.
struct Header: View {
    @Environment(GameModel.self) private var model
    var body: some View {
        HStack(spacing: 8) {
            Cogilla(size: 40)
            Spacer()
            if let w = model.week {
                let days = t(w.played == 1 ? "progress.week.days.one" : "progress.week.days.many", ["n": w.played, "goal": w.goal])
                Button { model.tab = .progress } label: {
                    HStack(spacing: 8) {
                        Image(systemName: w.won ? "checkmark" : "chart.bar.fill").accessibilityHidden(true)
                        Text(w.won ? t("header.week.won", ["n": w.played]) : t("header.week", ["n": w.played, "goal": w.goal]))
                    }
                    .padding(.horizontal, 14).frame(minHeight: 44)
                    .foregroundStyle(w.won ? .white : Color.ink)
                    .background(w.won ? Color.culletDark : .sea, in: .capsule)
                }
                .accessibilityLabel(t(w.won ? "header.week.aria.won" : "header.week.aria", ["days": days]))
            }
            if let q = model.quota {
                Text(t("header.left", ["n": q.left, "max": q.max]))
                    .padding(.horizontal, 14).frame(minHeight: 36)
                    .background(q.left == 0 ? Color.orangeMark : .paper, in: .capsule)
                    .accessibilityLabel(t(q.left == 1 ? "header.left.aria.one" : "header.left.aria", ["n": q.left, "max": q.max]))
            }
        }
        .font(.mono(13)).lineLimit(1).buttonStyle(.plain)
        .padding(.horizontal, 16).padding(.vertical, 8)
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
    }
}

struct Steps: View {
    var current: Int
    private let names = ["steps.ask", "steps.doubt", "steps.review"]
    var body: some View {
        HStack(spacing: 8) {
            ForEach(names.indices, id: \.self) { i in
                HStack(spacing: 6) {
                    Text(i < current ? "✓" : "\(i + 1)").font(.mono(14)).foregroundStyle(i == current ? Color.orangeMark : i < current ? .white : .soft)
                    Text(t(names[i])).font(.ui(14, .semibold)).foregroundStyle(i == current ? Color.sand : i < current ? .white : .soft)
                }
                .padding(.horizontal, 12).frame(minHeight: 36)
                .background(i == current ? Color.ink : i < current ? .cullet : .clear, in: .capsule)
                .overlay { if i > current { Capsule().strokeBorder(Color.soft, lineWidth: 1.5) } }
            }
        }
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(t("steps.aria")): \(t(names[current])), \(current + 1)/\(names.count)")
    }
}

// MARK: Ask

struct AskView: View {
    @Environment(GameModel.self) private var model
    @State private var example = 1
    @FocusState private var writing: Bool

    var body: some View {
        @Bindable var model = model
        let busy = model.askStatus == .loading, closed = model.outOfQuestions || model.loadFailed
        Page {
            Steps(current: 0)
            HStack(spacing: 16) {
                Cogilla(mood: busy ? .pensa : writing ? .ascolta : .base, size: 84)
                VStack(alignment: .leading, spacing: 8) {
                    Text(t("ask.title")).title(30).accessibilityAddTraits(.isHeader)
                    Text(t("ask.lead")).font(.ui(16, .medium)).whole()
                }
            }
            .block(.sea, radius: 24)

            VStack(alignment: .leading, spacing: 10) {
                WritingBox(label: t("ask.label"), prompt: t(model.outOfQuestions ? "ask.none.placeholder" : "ask.placeholder.\(example)"), text: $model.askText,
                           limit: GameModel.maxQuestion, lines: 4, invalid: model.askStatus == .empty, id: "question")
                    .focused($writing).disabled(busy || closed).opacity(closed ? 0.6 : 1)
                if model.askStatus == .empty { ErrorLine(t("ask.empty")) }
                Hint(t("ask.hint"))
            }
            .block(.paper)

            notice
            if busy { Waiting(text: t("ask.loading")) }
            if !closed, let q = model.quota {
                Label("\(t("ask.cost")) · \(t("header.left", ["n": q.left, "max": q.max]))", systemImage: "ticket").font(.mono(13)).foregroundStyle(Color.soft)
            }
            if !model.loadFailed {
                let again = model.askStatus == .error || model.askStatus == .errorUnknown
                Button { writing = false; Task { await model.ask() } } label: {
                    HStack(spacing: 10) { Text(t(again ? "ask.error.retry" : "ask.submit")); Image(systemName: again ? "arrow.clockwise" : "arrow.right") }
                }
                .buttonStyle(.pill(wide: true)).disabled(busy || closed).accessibilityIdentifier("ask")
            }
        }
        .task {
            // A new example now and then, while the box is empty.
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(3.5))
                if model.askText.isEmpty { example = example % 5 + 1 }
            }
        }
    }

    @ViewBuilder private var notice: some View {
        let left = model.quota.map { t("ask.notCharged", ["n": $0.left, "max": $0.max]) } ?? t("ask.notCharged.short")
        if model.loadFailed {
            RetryNotice(prefix: "load.error") { await model.loadMe() }
        } else if model.outOfQuestions {
            Notice(icon: "clock", title: t("ask.none.title"), message: t("ask.none.body", ["max": model.quota?.max ?? 0]))
        } else {
            switch model.askStatus {
            case .rephrase: Notice(icon: "info.circle", title: t("ask.rephrase.title"), message: t("ask.rephrase.body")) { NotCharged(text: left) }
            case .refused: Notice(icon: "", warning: true, title: t("ask.refused.title"), message: t("ask.refused.body")) { NotCharged(text: left) }
            case .limit: Notice(icon: "clock", title: t("model.limit.title"), message: t("model.limit.body")) { NotCharged(text: t("ask.notCharged.short")) }
            case .budget: Notice(icon: "clock", title: t("budget.title"), message: model.budgetMessage) { NotCharged(text: t("ask.notCharged.short")) }
            case .error: Notice(icon: "", warning: true, title: t("ask.error.title"), message: t("ask.error.body"))
            case .errorUnknown: Notice(icon: "", warning: true, title: t("ask.error.title"), message: t("ask.error.unknown.body"))
            case .selfHarm: Helplines()
            case .idle, .empty, .loading: EmptyView()
            }
        }
    }
}

private struct NotCharged: View {
    var text: String
    var body: some View { Label(text, systemImage: "checkmark").font(.ui(15, .semibold)).foregroundStyle(Color.culletDark) }
}

/// Shown instead of a refusal when the question suggests self-harm. The numbers are Italian (see frontend/src/app.ts).
private struct Helplines: View {
    private let lines = [("azzurro", "19696"), ("amico", "02 2327 2327"), ("emergency", "112")]
    var body: some View {
        Notice(icon: "info.circle", title: t("ask.support.title"), message: t("ask.support.body")) {
            ForEach(lines, id: \.0) { key, number in
                VStack(alignment: .leading, spacing: 2) {
                    if let url = URL(string: "tel:\(number.filter { $0 != " " })") {
                        Link(number, destination: url).font(.ui(17, .semibold)).underline().frame(minHeight: 44)
                    }
                    Text(t("ask.support.\(key)")).font(.ui(15)).whole()
                }
            }
        }
    }
}

// MARK: Doubt

struct AnswerView: View {
    @Environment(GameModel.self) private var model

    var body: some View {
        Page {
            Steps(current: 1)
            VStack(alignment: .leading, spacing: 8) {
                Kick(t("answer.you"))
                Text(model.question).title(24)
            }
            .block(.sea)
            .accessibilityElement(children: .combine)

            VStack(alignment: .leading, spacing: 14) {
                HStack(spacing: 10) {
                    Cogilla(size: 44)
                    Text(t("defence.ai")).font(.ui(17, .bold))
                    Badge(kind: .warn, icon: "exclamationmark.triangle", text: t("answer.badge"))
                }
                if model.isLocked { Label(t("answer.locked"), systemImage: "lock").font(.ui(15)).foregroundStyle(Color.soft) } else {
                    Hint("\(t("answer.instructions")) \(t("answer.unmark"))")
                }
                DashedLine()
                ForEach(model.sentences.indices, id: \.self) { SentenceRow(id: $0) }
            }
            .block(.paper)
            .animation(.easeOut(duration: 0.24), value: model.marks)

            if model.failure == .limit { Notice(icon: "clock", title: t("model.limit.title"), message: t("model.limit.body")) }
            if model.failure == .budget { Notice(icon: "clock", title: t("budget.title"), message: "\(model.budgetMessage) \(t("budget.review"))") }
            if model.failure == .error { RetryNotice(prefix: "answer.error") { await model.retryAction() } }
            if model.allOver { Notice(icon: "checkmark", title: t("defence.done"), message: t("defence.allClosed")) }
        }
        .safeAreaInset(edge: .bottom) { actions }
        .sensoryFeedback(.selection, trigger: model.marks.count)
        .sensoryFeedback(.success, trigger: model.marks.values.filter { $0.state == .conceded }.count) { $1 > $0 }
    }

    private var actions: some View {
        VStack(alignment: .leading, spacing: 8) {
            if model.needsMark { ErrorLine(t("answer.contest.none")) }
            let n = model.drafts.count
            if n > 0 || !model.isLocked {
                HStack {
                    Button { Task { await model.contest() } } label: {
                        Label(n > 0 ? t("answer.contest.count", ["n": n]) : t("answer.contest"), systemImage: "flag")
                    }
                    .buttonStyle(.pill()).accessibilityIdentifier("contest")
                    Spacer()
                    Button(t("answer.toReview")) { Task { await model.openReview() } }.buttonStyle(.pill(.ghost, small: true)).accessibilityIdentifier("review")
                }
            } else {
                Button { Task { await model.openReview() } } label: { HStack(spacing: 10) { Text(t("answer.toReview")); Image(systemName: "arrow.right") } }
                    .buttonStyle(.pill(wide: true)).accessibilityIdentifier("review")
            }
        }
        .disabled(model.thinking)
        .padding(.horizontal, 16).padding(.vertical, 10)
        .background(Color.sand)
    }
}

private struct SentenceRow: View {
    var id: Int
    @Environment(GameModel.self) private var model

    var body: some View {
        let mark = model.marks[id]
        VStack(alignment: .leading, spacing: 10) {
            if model.isLocked { sentence(mark != nil) } else {
                Button { model.toggle(id) } label: { sentence(mark != nil) }
                    .buttonStyle(.plain).accessibilityAddTraits(mark != nil ? .isSelected : []).accessibilityIdentifier("sentence-\(id)")
            }
            if let mark {
                if mark.state == .draft { draft(mark) } else { Discussion(id: id, mark: mark) }
            }
        }
    }

    private func sentence(_ marked: Bool) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(highlighted(model.sentences[id], on: marked)).font(.ui(19, marked ? .medium : .regular)).lineSpacing(6).whole()
            if marked {
                Kick(t("answer.marked")).font(.mono(11)).foregroundStyle(Color.sand).padding(.horizontal, 9).padding(.vertical, 4).background(Color.ink, in: .capsule)
            }
        }
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(.rect)
        .accessibilityElement(children: .combine)
    }

    private func draft(_ mark: GameModel.Mark) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            WritingBox(label: t("answer.objection.label"), prompt: t("answer.objection.placeholder"),
                       text: Binding { model.marks[id]?.text ?? "" } set: { model.marks[id]?.text = $0 },
                       limit: GameModel.maxObjection, invalid: mark.missing, id: "objection-\(id)")
            if mark.missing { ErrorLine(t("answer.objection.empty")) }
        }
    }
}

/// What was said about one sentence, and what can still be done.
private struct Discussion: View {
    var id: Int
    var mark: GameModel.Mark
    @Environment(GameModel.self) private var model

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(mark.rounds.indices, id: \.self) { i in
                let r = mark.rounds[i]
                Said(attempt: i + 1, text: r.user)
                HStack(alignment: .top, spacing: 10) {
                    Cogilla(mood: mood(i), size: 44)
                    VStack(alignment: .leading, spacing: 6) {
                        HStack(spacing: 10) {
                            Text(t("defence.ai")).font(.ui(14, .bold))
                            Badge(kind: r.conceded ? .ok : .warn, icon: r.conceded ? "checkmark" : "shield", text: t(r.conceded ? "defence.conceded" : "defence.defends"))
                        }
                        Text(r.ai).font(.ui(16)).whole()
                    }
                    .modifier(ReplyBox())
                }
                .accessibilityElement(children: .combine)
            }
            switch mark.state {
            case .pending:
                Said(attempt: mark.rounds.count + 1, text: mark.rounds.isEmpty ? mark.text : mark.insistText)
                HStack(alignment: .top, spacing: 10) {
                    Cogilla(mood: .pensa, size: 44)
                    Waiting(text: t("answer.thinking")).modifier(ReplyBox())
                }
            case .defended:
                HStack(spacing: 16) {
                    Button { model.marks[id]?.state = .insisting } label: { Label(t("defence.insist"), systemImage: "pencil") }
                        .buttonStyle(.pill(.secondary, small: true)).accessibilityIdentifier("insist-\(id)")
                    Button(t("defence.giveUp")) { model.marks[id]?.state = .gaveUp }.buttonStyle(.pill(.ghost, small: true))
                }
                Hint(t("defence.left"))
            case .insisting:
                WritingBox(label: "\(t("defence.insist.label")) · \(t("defence.attempt", ["n": 2]))",
                           text: Binding { model.marks[id]?.insistText ?? "" } set: { model.marks[id]?.insistText = $0 },
                           limit: GameModel.maxObjection, invalid: mark.missing, id: "insist-text-\(id)")
                if mark.missing { ErrorLine(t("defence.insist.empty")) }
                HStack(spacing: 16) {
                    Button(t("defence.insist.send")) { Task { await model.insist(id) } }.buttonStyle(.pill(small: true)).disabled(model.thinking)
                    Button(t("defence.insist.cancel")) { model.marks[id]?.state = .defended; model.marks[id]?.missing = false }.buttonStyle(.pill(.ghost, small: true))
                }
            case .closed: over("defence.closed")
            case .gaveUp: over("defence.gaveUp")
            case .conceded: over("defence.done")
            case .draft: EmptyView()
            }
        }
        .padding(.bottom, 8)
    }

    private func over(_ key: String) -> some View { Label(t(key), systemImage: "lock").font(.ui(14, .semibold)).foregroundStyle(Color.soft) }

    /// Smug once the discussion ends her way, whether or not the sentence is true: the mood must not give it away.
    private func mood(_ i: Int) -> Mood {
        if mark.rounds[i].conceded { return .ceduto }
        guard i == mark.rounds.count - 1 else { return .difende }
        return mark.state == .insisting ? .ascolta : mark.state == .closed || mark.state == .gaveUp ? .furba : .difende
    }
}

private struct Said: View {
    var attempt: Int
    var text: String
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 10) {
                Text(t("defence.you")).font(.ui(14, .semibold))
                Text(t("defence.attempt", ["n": attempt])).font(.mono(12, bold: false)).foregroundStyle(Color.soft)
            }
            Text(text).font(.ui(16)).whole()
        }
        .block(.sea, radius: 14, padding: 14)
        .accessibilityElement(children: .combine)
    }
}
private struct ReplyBox: ViewModifier {
    func body(content: Content) -> some View {
        content.block(.white, radius: 14, padding: 14).overlay { RoundedRectangle(cornerRadius: 14).strokeBorder(Color.ink, lineWidth: 1.5) }
    }
}

// MARK: Review

struct ReviewView: View {
    @Environment(GameModel.self) private var model

    var body: some View {
        Page {
            Steps(current: 2)
            HStack(alignment: .top, spacing: 16) {
                VStack(alignment: .leading, spacing: 10) {
                    Text(t("review.title")).title(30).accessibilityAddTraits(.isHeader)
                    Text("«\(model.question)»").font(.ui(16, .medium)).whole()
                }
                Spacer(minLength: 0)
                Cogilla(mood: mood, size: 80)
            }
            .block(.sea, radius: 24)

            if model.reviewLoad == .error { RetryNotice(prefix: "review.error") { await model.openReview() } }
            else if let r = model.review { result(r) }
            else { Waiting(text: t("answer.thinking")) }
        }
        .sensoryFeedback(.success, trigger: model.review?.found ?? 0) { $1 > 0 }
    }

    /// Caught out when at least one error was found, smug when none was.
    private var mood: Mood {
        if model.reviewLoad == .error { return .ceduto }
        return model.review.map { $0.found > 0 ? .ceduto : .furba } ?? .pensa
    }

    @ViewBuilder private func result(_ r: Review) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .firstTextBaseline, spacing: 0) {
                    Text(number(r.found)).font(.ui(64, .semibold)).foregroundStyle(Color.sea)
                    Text("/\(r.total)").font(.ui(36, .semibold))
                }
                .accessibilityElement(children: .combine).accessibilityIdentifier("score")
                Text(t("review.found")).font(.ui(16, .medium))
            }
            .foregroundStyle(Color.sand).frame(maxHeight: .infinity, alignment: .bottom).block(.ink)
            Text(r.falseAlarms == 0 ? t("review.falseAlarms.zero") : plural("review.falseAlarms", Double(r.falseAlarms)))
                .font(.ui(20, .semibold)).whole().frame(maxHeight: .infinity, alignment: .bottom).block(.paper)
        }
        .fixedSize(horizontal: false, vertical: true)
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
        if r.halves > 0 { Hint("½ \(t("review.halfNote"))") }

        VStack(alignment: .leading, spacing: 12) {
            if let w = model.week {
                Text(w.won ? t("review.week.won") : t(w.played == 1 ? "review.week.one" : "review.week.many", ["n": w.played, "goal": w.goal])).font(.ui(17, .semibold)).whole()
            }
            Button { model.tab = .progress } label: { Label(t("review.progress"), systemImage: "chart.bar") }.buttonStyle(.pill(.secondary, small: true))
        }
        .block(.paper)

        ForEach(r.items) { ReviewCard(item: $0) }

        VStack(alignment: .leading, spacing: 12) {
            Label(t("review.remember"), systemImage: "lightbulb").font(.ui(16, .semibold)).foregroundStyle(Color.sea)
            Text(r.tip).font(.ui(20, .medium)).whole()
        }
        .foregroundStyle(Color.sand).block(.ink)

        Button { model.newQuestion() } label: { Label(t("review.new"), systemImage: "plus") }
            .buttonStyle(.pill(wide: true)).disabled(model.outOfQuestions).accessibilityIdentifier("new")
        if let q = model.quota {
            Hint(q.left == 0 ? t("ask.none.body", ["max": q.max]) : q.left == 1 ? t("review.left.one") : t("review.left", ["n": q.left]))
        }
    }
}

struct ReviewCard: View {
    var item: ReviewItem
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            switch item.kind {
            case .found:
                HStack(spacing: 8) {
                    Badge(kind: .ok, icon: "checkmark", text: t("review.catch"))
                    if item.half == true { Badge(kind: .half, text: "½ \(t("review.half"))") }
                }
                quote(false)
                fact(item.conceded == true ? "checkmark.circle.fill" : "shield", item.conceded == true ? .cullet : .ink, item.conceded == true ? "review.aiConceded" : "review.aiHeld")
                fact(item.reasonRight == true ? "checkmark.circle.fill" : "xmark.circle.fill", item.reasonRight == true ? .cullet : .orangeMark, item.reasonRight == true ? "review.reasonRight" : "review.reasonOther")
                truth
            case .falseAlarm:
                Badge(kind: .plain, icon: "shield", text: t("review.falseAlarm"))
                quote(false)
                fact("shield", .ink, "review.aiHeldRight")
                fact("info.circle", .ink, "review.sentenceTrue")
            case .missed:
                Badge(kind: .miss, icon: "eye", text: t("review.missed"))
                quote(true)
                truth
            }
        }
        .block(.paper)
        .accessibilityElement(children: .combine)
    }
    private func quote(_ marked: Bool) -> some View { Text(highlighted("«\(item.text)»", on: marked)).font(.ui(19, .medium)).lineSpacing(marked ? 6 : 2).whole() }
    private func fact(_ icon: String, _ color: Color, _ key: String) -> some View {
        Label { Text(t(key)).font(.ui(15, .medium)).whole() } icon: { Image(systemName: icon).foregroundStyle(color) }
    }
    @ViewBuilder private var truth: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(t("review.truth")).font(.ui(14, .semibold))
            Text(item.truth ?? "").font(.ui(16)).whole()
            if let how = item.how, !how.isEmpty {
                Text(t("review.how")).font(.ui(14, .semibold)).padding(.top, 8)
                Text(how).font(.ui(16)).whole()
            }
        }
        .block(.sand, radius: 14, padding: 14)
        if let trick = item.trick {
            Label("\(t("review.trick")): \(trick.name)", systemImage: "tag").font(.mono(12)).foregroundStyle(Color.soft)
        }
    }
}
