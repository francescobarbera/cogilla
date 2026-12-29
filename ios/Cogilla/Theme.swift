import SwiftUI

/* The look of frontend/src/styles.css ("Verde acqua"). The colours have fixed roles: sea = what the user says;
   orange = doubts, errors and the sign-in button; cullet = good outcomes; ink = text, buttons, Cogilla. */
extension Color {
    init(hex: UInt32) {
        self.init(.sRGB, red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
    static let sea = Color(hex: 0x8FD3C9), seaTint = Color(hex: 0xD3EDE8)
    static let ink = Color(hex: 0x14202B)
    static let orangeMark = Color(hex: 0xFF6A2B)
    static let sand = Color(hex: 0xF4EFE4), paper = Color(hex: 0xFBF8F1)
    static let cullet = Color(hex: 0x3F7F7A), culletDark = Color(hex: 0x2F6661)
    static let soft = Color(hex: 0x47525C), muted = Color(hex: 0xD9D2C3)
}

extension Font {
    enum Weight4: String { case regular = "Regular", medium = "Medium", semibold = "SemiBold", bold = "Bold" }
    /// Grows with the text size chosen in the phone's settings.
    static func ui(_ size: CGFloat, _ weight: Weight4 = .regular) -> Font {
        .custom("RadioCanadaBig-\(weight.rawValue)", size: size, relativeTo: size >= 28 ? .largeTitle : size >= 20 ? .title3 : size >= 16 ? .body : .footnote)
    }
    static func mono(_ size: CGFloat, bold: Bool = true) -> Font {
        .custom("SourceCodeProExtraLight-\(bold ? "SemiBold" : "Regular")", size: size, relativeTo: .caption)
    }
}

extension View {
    func title(_ size: CGFloat) -> some View { font(.ui(size, .semibold)).tracking(-0.035 * size).lineSpacing(-2).fixedSize(horizontal: false, vertical: true) }
    /// A rounded block of colour.
    func block(_ color: Color, radius: CGFloat = 20, padding: CGFloat = 20) -> some View {
        self.padding(padding).frame(maxWidth: .infinity, alignment: .leading).background(color, in: .rect(cornerRadius: radius))
    }
    /// Text that must never be cut.
    func whole() -> some View { fixedSize(horizontal: false, vertical: true) }
}

/// A page: one column that scrolls, on sand.
struct Page<Content: View>: View {
    @ViewBuilder var content: Content
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) { content }
                .padding(.horizontal, 16).padding(.vertical, 12)
                .frame(maxWidth: 680).frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Color.sand)
        // Keeps the text that scrolls away from showing behind the clock.
        .overlay(alignment: .top) { Color.clear.frame(height: 0).background(Color.sand, ignoresSafeAreaEdges: .top) }
    }
}

struct Pill: ButtonStyle {
    enum Kind { case primary, accent, secondary, ghost }
    var kind = Kind.primary
    var small = false
    var wide = false
    @Environment(\.isEnabled) private var enabled
    @Environment(\.accessibilityReduceMotion) private var still

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .labelStyle(PillLabel())
            .font(.ui(small ? 15 : 16, .semibold))
            .underline(kind == .ghost)
            .multilineTextAlignment(.center)
            .padding(.horizontal, kind == .ghost ? 4 : small ? 20 : 28)
            .frame(maxWidth: wide ? .infinity : nil, minHeight: small ? 44 : 54)
            .foregroundStyle(foreground)
            .background(background, in: .capsule)
            .overlay { if kind == .secondary { Capsule().strokeBorder(enabled ? Color.ink : .muted, lineWidth: 1.5) } }
            .contentShape(.capsule)
            .scaleEffect(configuration.isPressed && !still ? 0.96 : 1)
            .opacity(configuration.isPressed ? 0.85 : 1)
            .animation(.easeOut(duration: 0.14), value: configuration.isPressed)
    }
    private var foreground: Color {
        guard enabled else { return .soft }
        return kind == .primary ? .sand : .ink
    }
    private var background: Color {
        switch kind {
        case .primary: enabled ? .ink : .muted
        case .accent: enabled ? .orangeMark : .muted
        case .secondary, .ghost: .clear
        }
    }
}
private struct PillLabel: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 10) { configuration.icon; configuration.title }
    }
}
extension ButtonStyle where Self == Pill {
    static func pill(_ kind: Pill.Kind = .primary, small: Bool = false, wide: Bool = false) -> Pill { Pill(kind: kind, small: small, wide: wide) }
}

struct Badge: View {
    enum Kind { case warn, ok, plain, miss, half }
    var kind: Kind
    var icon: String?
    var text: String
    var body: some View {
        HStack(spacing: 6) {
            if let icon { Image(systemName: icon).foregroundStyle(kind == .warn ? Color.orangeMark : foreground).accessibilityHidden(true) }
            Text(text)
        }
        .font(.ui(13, .semibold)).foregroundStyle(foreground)
        .padding(.horizontal, 10).frame(minHeight: 28)
        .background(background, in: .capsule)
        .overlay {
            if kind == .plain { Capsule().strokeBorder(Color.ink, lineWidth: 1.5) }
            if kind == .half { Capsule().strokeBorder(Color.ink, style: StrokeStyle(lineWidth: 1.5, dash: [4, 3])) }
        }
    }
    private var foreground: Color { kind == .warn ? .sand : kind == .ok ? .white : .ink }
    private var background: Color {
        switch kind {
        case .warn: .ink
        case .ok: .cullet
        case .miss: .orangeMark
        case .plain, .half: .clear
        }
    }
}

struct Kick: View {
    var text: String
    init(_ text: String) { self.text = text }
    var body: some View { Text(text).font(.mono(12)).tracking(1).textCase(.uppercase) }
}

struct Hint: View {
    var text: String
    init(_ text: String) { self.text = text }
    var body: some View { Text(text).font(.ui(15)).foregroundStyle(Color.soft).whole() }
}

struct ErrorLine: View {
    var text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Label { Text(text).font(.ui(15, .semibold)).whole() } icon: { WarningDot() }
    }
}
struct WarningDot: View {
    var body: some View {
        Image(systemName: "exclamationmark").font(.system(size: 12, weight: .bold)).foregroundStyle(Color.ink)
            .frame(width: 22, height: 22).background(Color.orangeMark, in: .circle).accessibilityHidden(true)
    }
}

/// A message in the page, with an optional extra line and button.
struct Notice<Extra: View>: View {
    var icon: String
    var warning = false
    var title: String
    var message: String
    @ViewBuilder var extra: Extra
    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            if warning { WarningDot() } else { Image(systemName: icon).frame(width: 22).accessibilityHidden(true) }
            VStack(alignment: .leading, spacing: 6) {
                Text(title).font(.ui(17, .semibold)).whole()
                Text(message).font(.ui(15)).whole()
                extra
            }
            Spacer(minLength: 0)
        }
        .padding(16)
        .background(.white, in: .rect(cornerRadius: 14))
        .overlay { RoundedRectangle(cornerRadius: 14).strokeBorder(Color.ink, lineWidth: 1.5) }
    }
}
extension Notice where Extra == EmptyView {
    init(icon: String, warning: Bool = false, title: String, message: String) {
        self.init(icon: icon, warning: warning, title: title, message: message) { EmptyView() }
    }
}

/// An error with its "try again" button. The texts are `prefix.title`, `.body` and `.retry`.
struct RetryNotice: View {
    var prefix: String
    var action: () async -> Void
    var body: some View {
        Notice(icon: "exclamationmark", warning: true, title: t("\(prefix).title"), message: t("\(prefix).body")) {
            Button { Task { await action() } } label: { Label(t("\(prefix).retry"), systemImage: "arrow.clockwise") }
                .buttonStyle(.pill(.secondary, small: true)).padding(.top, 4)
        }
    }
}

struct Waiting: View {
    var text: String
    var body: some View {
        HStack(spacing: 12) {
            ProgressView().tint(.ink)
            Text(text).font(.ui(15, .semibold)).whole()
        }
        .accessibilityElement(children: .combine)
    }
}

struct DashedLine: View {
    var body: some View {
        Line().stroke(Color.soft, style: StrokeStyle(lineWidth: 1, dash: [4, 4])).frame(height: 1).accessibilityHidden(true)
    }
    private struct Line: Shape {
        nonisolated func path(in r: CGRect) -> Path { Path { $0.move(to: CGPoint(x: r.minX, y: r.midY)); $0.addLine(to: CGPoint(x: r.maxX, y: r.midY)) } }
    }
}

/// A multi-line text field with the site's look and the server's length limit.
struct WritingBox: View {
    var label: String
    var prompt = ""
    @Binding var text: String
    var limit: Int
    var lines = 2
    var invalid = false
    var id: String
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(label).font(.ui(15, .semibold)).accessibilityHidden(true)
            TextField(label, text: $text, prompt: Text(prompt).foregroundStyle(Color.soft), axis: .vertical)
                .lineLimit(lines...8)
                .padding(.horizontal, 14).padding(.vertical, 12)
                .background(.white, in: .rect(cornerRadius: 12))
                .overlay { RoundedRectangle(cornerRadius: 12).strokeBorder(invalid ? Color.orangeMark : .ink, lineWidth: invalid ? 3 : 1.5) }
                .accessibilityIdentifier(id)
                .onChange(of: text) { _, new in
                    let cut = new.limited(to: limit)
                    if cut != new { text = cut }
                }
        }
    }
}

/// The orange highlight of a doubt, behind the words only.
func highlighted(_ text: String, _ part: String? = nil, on: Bool = true) -> AttributedString {
    var s = AttributedString(text)
    guard on else { return s }
    if let part {
        if let r = s.range(of: part) { s[r].backgroundColor = .orangeMark; s[r].foregroundColor = .ink }
    } else { s.backgroundColor = .orangeMark }
    return s
}
