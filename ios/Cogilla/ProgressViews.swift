import SwiftUI

struct ProgressScreen: View {
    @Environment(GameModel.self) private var model

    var body: some View {
        Page {
            if let p = model.progress, p.weeks.indices.contains(model.weekIndex) { content(p, p.weeks[model.weekIndex]) } else {
                Text(t("progress.title")).title(34).accessibilityAddTraits(.isHeader)
                if model.progressLoad == .error { RetryNotice(prefix: "progress.error") { await model.loadProgress() } } else { Waiting(text: t("progress.loading")) }
            }
        }
        // A tab is opened many times: read the numbers again each time, over the ones already there.
        .task { await model.loadProgress() }
        .refreshable { await model.loadProgress() }
    }

    @ViewBuilder private func content(_ p: ProgressData, _ w: ProgressWeek) -> some View {
        let current = model.weekIndex == p.weeks.count - 1
        HStack(alignment: .top, spacing: 16) {
            VStack(alignment: .leading, spacing: 10) {
                Text(t("progress.title")).title(30).accessibilityAddTraits(.isHeader)
                Text(ProgressLogic.status(p)).font(.ui(16, .medium)).whole()
            }
            Spacer(minLength: 0)
            Cogilla(mood: p.weeks.last?.won == true ? .ceduto : .base, size: 80)
        }
        .block(.sea, radius: 24)

        WeekCard(p: p, w: w, current: current)

        if p.weeks.contains(where: { $0.total > 0 }) {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 6) {
                    Text(ProgressLogic.fiuto(w.totals).map(percent) ?? "–").font(.ui(52, .semibold)).foregroundStyle(Color.sea)
                    Text(t("progress.fiuto")).font(.ui(16, .medium)).whole()
                    Text(ProgressLogic.compare(p, w)).font(.ui(14)).whole()
                }
                .foregroundStyle(Color.sand).frame(maxHeight: .infinity, alignment: .top).block(.ink)
                VStack(alignment: .leading, spacing: 6) {
                    Text("\(p.streak)").font(.ui(52, .semibold))
                    Text(t(p.streak == 1 ? "progress.streak.one" : "progress.streak.many")).font(.ui(18, .semibold)).whole()
                }
                .frame(maxHeight: .infinity, alignment: .top).block(.paper)
            }
            .fixedSize(horizontal: false, vertical: true)
            .dynamicTypeSize(...DynamicTypeSize.accessibility1)
            Hint(t("progress.fiuto.how"))
        }

        if w.won { Prize(week: w) } else if current {
            HStack(alignment: .top, spacing: 16) {
                Image(systemName: "lock").font(.system(size: 22)).accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 6) {
                    Text(t("pagella.title")).font(.ui(20, .semibold))
                    Text(t("pagella.locked", ["goal": p.goal])).font(.ui(15)).whole()
                }
            }
            .padding(20).frame(maxWidth: .infinity, alignment: .leading)
            .overlay { RoundedRectangle(cornerRadius: 24).strokeBorder(Color.soft, style: StrokeStyle(lineWidth: 1.5, dash: [5, 4])) }
        }

        if p.weeks.count > 1 { Bars(p: p) }

        let tricks = ProgressLogic.rank(p.tricks)
        if !tricks.isEmpty {
            VStack(alignment: .leading, spacing: 14) {
                Text(t("progress.tricks")).font(.ui(22, .semibold)).accessibilityAddTraits(.isHeader)
                Hint(ProgressLogic.tricksLine(p))
                ForEach(tricks) { x in
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Text(x.trick.name.capitalizedFirst).font(.ui(17, .medium)).whole()
                            Spacer()
                            Text(t("progress.tricks.of", ["found": number(x.found), "total": x.total])).font(.mono(13))
                        }
                        GeometryReader { g in
                            RoundedRectangle(cornerRadius: 4).fill(Color.seaTint)
                                .overlay(alignment: .leading) { RoundedRectangle(cornerRadius: 4).fill(Color.cullet).frame(width: g.size.width * x.rate) }
                        }
                        .frame(height: 10).accessibilityHidden(true)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
            .block(.paper)
        }
    }
}

private struct WeekCard: View {
    var p: ProgressData
    var w: ProgressWeek
    var current: Bool
    @Environment(GameModel.self) private var model

    var body: some View {
        let open = ProgressLogic.openDay(p, w, picked: model.day)
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(current ? t("progress.week.current") : ProgressLogic.range(w).capitalizedFirst).font(.ui(22, .semibold)).whole().accessibilityAddTraits(.isHeader)
                    Hint(w.won ? plural("progress.week.won", Double(w.daysPlayed)) : plural("progress.week.days", Double(w.daysPlayed), ["goal": p.goal]))
                }
                Spacer()
                if p.weeks.count > 1 {
                    arrow("chevron.left", "progress.week.prev", to: model.weekIndex - 1)
                    arrow("chevron.right", "progress.week.next", to: model.weekIndex + 1)
                }
            }
            HStack(spacing: 2) { ForEach(w.days) { day($0, open: $0.day == open) } }
            DashedLine()
            VStack(alignment: .leading, spacing: 8) {
                Text(ProgressLogic.format(open, "EEEE d MMMM").capitalizedFirst).font(.ui(16, .semibold))
                let rounds = w.days.first { $0.day == open }?.rounds ?? []
                if rounds.isEmpty { Hint(t("progress.day.none")) }
                ForEach(rounds.indices, id: \.self) { i in
                    VStack(alignment: .leading, spacing: 2) {
                        Kick(t("progress.round", ["n": i + 1])).foregroundStyle(Color.soft)
                        Text(ProgressLogic.roundLine(rounds[i])).font(.ui(15)).whole()
                    }
                    .accessibilityElement(children: .combine)
                }
            }
        }
        .block(.paper)
    }

    private func arrow(_ icon: String, _ label: String, to index: Int) -> some View {
        let on = p.weeks.indices.contains(index)
        return Button { model.weekIndex = index; model.day = nil } label: {
            Image(systemName: icon).frame(width: 44, height: 44).foregroundStyle(on ? Color.ink : .muted)
                .overlay { Circle().strokeBorder(on ? Color.ink : .muted, lineWidth: 1.5) }
        }
        .buttonStyle(.plain).disabled(!on).accessibilityLabel(t(label))
    }

    private func day(_ d: ProgressDay, open: Bool) -> some View {
        let future = d.day > p.today, today = d.day == p.today
        let rounds = d.rounds.isEmpty ? t("progress.rounds.none") : plural("progress.rounds", Double(d.rounds.count))
        return Button { model.day = d.day } label: {
            VStack(spacing: 8) {
                Text(ProgressLogic.format(d.day, "EEE")).font(.mono(12)).foregroundStyle(today ? Color.ink : .soft).underline(today)
                ZStack {
                    Circle().fill(d.played ? Color.cullet : .clear)
                    if !d.played { Circle().strokeBorder(Color.soft, style: StrokeStyle(lineWidth: 1.5, dash: future ? [3, 3] : [])) }
                    if d.played { Image(systemName: "checkmark").font(.system(size: 14, weight: .bold)).foregroundStyle(.white) } else {
                        Text(ProgressLogic.format(d.day, "d")).font(.ui(15, .semibold)).foregroundStyle(future ? Color.soft : .ink)
                    }
                }
                .frame(width: 38, height: 38)
            }
            .padding(.vertical, 8).frame(maxWidth: .infinity)
            .background(open ? Color.seaTint : .clear, in: .rect(cornerRadius: 14)).contentShape(.rect)
        }
        .buttonStyle(.plain).disabled(future)
        .dynamicTypeSize(...DynamicTypeSize.xLarge)
        .accessibilityLabel("\(ProgressLogic.format(d.day, "EEEE d MMMM")): \(rounds)\(d.played ? ", \(t("progress.day.played"))" : "")")
        .accessibilityAddTraits(open ? .isSelected : [])
    }
}

private struct Bars: View {
    var p: ProgressData
    @Environment(GameModel.self) private var model
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(t("progress.weeks")).font(.ui(22, .semibold)).whole().accessibilityAddTraits(.isHeader)
            Hint(t("progress.weeks.how", ["goal": p.goal]))
            HStack(alignment: .bottom, spacing: 2) {
                ForEach(p.weeks.indices, id: \.self) { i in
                    let w = p.weeks[i], f = ProgressLogic.fiuto(w.totals)
                    Button { model.weekIndex = i; model.day = nil } label: {
                        VStack(spacing: 6) {
                            Text(f.map(percent) ?? "–")
                            UnevenRoundedRectangle(topLeadingRadius: 4, topTrailingRadius: 4).fill(Color.cullet).frame(width: 20, height: f.map { max(2, 120 * $0) } ?? 0)
                                .frame(height: 120, alignment: .bottom)
                                .overlay(alignment: .bottom) { Rectangle().fill(Color.soft).frame(height: 1.5) }
                            Text(ProgressLogic.format(w.start, "d/M")).foregroundStyle(Color.soft)
                            Image(systemName: "checkmark").font(.system(size: 11, weight: .bold)).foregroundStyle(Color.culletDark).opacity(w.won ? 1 : 0)
                        }
                        .font(.mono(11)).lineLimit(1).minimumScaleFactor(0.7)
                        .padding(.vertical, 8).frame(maxWidth: .infinity)
                        .background(i == model.weekIndex ? Color.seaTint : .clear, in: .rect(cornerRadius: 12)).contentShape(.rect)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("\(ProgressLogic.range(w)): \(f.map { "\(t("progress.fiuto")) \(percent($0))" } ?? t("progress.fiuto.none"))\(w.won ? ", \(t("progress.week.wonShort"))" : "")")
                    .accessibilityAddTraits(i == model.weekIndex ? .isSelected : [])
                }
            }
            .dynamicTypeSize(...DynamicTypeSize.xLarge)
        }
        .block(.paper)
    }
}

/// The weekly "pagella": the prize for a won week, an image to keep or share.
private struct Prize: View {
    var week: ProgressWeek
    @State private var image: UIImage?

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            if let image {
                Image(uiImage: image).resizable().scaledToFit().clipShape(.rect(cornerRadius: 14))
                    .accessibilityLabel(t("pagella.alt", ["range": ProgressLogic.range(week)]))
            }
            Text(t("pagella.title")).font(.ui(22, .semibold)).accessibilityAddTraits(.isHeader)
            Text(t("pagella.body")).whole()
            if let image {
                let picture = Image(uiImage: image)
                ShareLink(item: picture, preview: SharePreview(t("pagella.title"), image: picture)) { Label(t("pagella.share"), systemImage: "square.and.arrow.up") }
                    .buttonStyle(.pill())
            }
        }
        .block(.seaTint, radius: 24)
        .task(id: week) {
            let r = ImageRenderer(content: Pagella(week: week).environment(\.dynamicTypeSize, .large))
            r.scale = 1
            image = r.uiImage
        }
    }
}

/// 1080×1350. It carries no name, no question and no link to the account, so it is safe to post anywhere.
struct Pagella: View {
    var week: ProgressWeek

    var body: some View {
        let f = ProgressLogic.fiuto(week.totals) ?? 0
        let best = ProgressLogic.rank(week.tricks, min: 2).first.flatMap { $0.found > 0 ? $0 : nil }
        VStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .firstTextBaseline) {
                    Text(t("app.name")).font(font("Bold", 60))
                    Spacer()
                    Text(ProgressLogic.range(week)).font(font("Medium", 38))
                }
                Text(t(f >= 0.75 ? "pagella.comment.high" : f >= 0.45 ? "pagella.comment.mid" : "pagella.comment.low"))
                    .font(font("SemiBold", 88)).tracking(-2).minimumScaleFactor(0.7).padding(.top, 50)
                Spacer(minLength: 0)
                HStack {
                    ForEach(week.days) { d in
                        ZStack {
                            if d.played {
                                Circle().fill(Color.cullet)
                                Image(systemName: "checkmark").font(.system(size: 40, weight: .bold)).foregroundStyle(Color.paper)
                            } else { Circle().strokeBorder(Color.ink, lineWidth: 4) }
                        }
                        .frame(width: 96, height: 96)
                        if d.id != week.days.last?.id { Spacer(minLength: 0) }
                    }
                }
            }
            .padding(.horizontal, 80).padding(.top, 80).padding(.bottom, 70)
            .frame(width: 1080, height: 760)

            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 34) {
                    stat(t("pagella.days", ["n": week.daysPlayed]), t("pagella.days.label"))
                    stat(t("pagella.found", ["found": number(week.found), "total": week.total]), t("pagella.found.label"))
                    if let best {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(t("pagella.trick.label")).font(font("Medium", 34))
                            Text(best.trick.name).font(font("SemiBold", 46)).foregroundStyle(Color.sea)
                        }
                    }
                    Spacer(minLength: 0)
                    Text(t("app.tagline")).font(font("Medium", 32))
                }
                Spacer(minLength: 0)
                Cogilla(mood: .ceduto, size: 320).frame(width: 370, height: 370).background(Color.sand, in: .circle)
            }
            .padding(.horizontal, 80).padding(.top, 56).padding(.bottom, 50)
            .frame(width: 1080, height: 590)
            .background(Color.ink, in: UnevenRoundedRectangle(topLeadingRadius: 60, topTrailingRadius: 60))
            .foregroundStyle(Color.sand)
        }
        .foregroundStyle(Color.ink)
        .background(Color.sea)
    }

    private func font(_ weight: String, _ size: CGFloat) -> Font { .custom("RadioCanadaBig-\(weight)", fixedSize: size) }
    private func stat(_ big: String, _ label: String) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(big).font(font("SemiBold", 84)).foregroundStyle(Color.sea)
            Text(label).font(font("Medium", 34))
        }
    }
}
