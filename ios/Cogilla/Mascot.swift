import SwiftUI

/// Cogilla, the polka-dot donkey. The same drawing as frontend/src/mascot.ts: separate parts in a 200×200 box, and a
/// mood is a pose of those parts. The mood shows how she feels, never who is right. She is decorative: the text next
/// to her carries the meaning.
enum Mood: CaseIterable {
    case base, ascolta, pensa, difende, ceduto, furba

    struct Pose {
        var ears: (Double, Double)
        /// Where the pupils look: x of the left one, x of the right one, y.
        var look: (CGFloat, CGFloat, CGFloat)
        var pupil: CGFloat = 1
        /// Share of each eye covered by the lid, and how much the lids slant.
        var lids: (CGFloat, CGFloat)
        var tilt: Double = 0
    }

    var pose: Pose {
        switch self {
        case .base: Pose(ears: (-12, 12), look: (3, 3, 3), lids: (0.42, 0.42))
        case .ascolta: Pose(ears: (3, -3), look: (0, 0, 6), lids: (0, 0))
        case .pensa: Pose(ears: (-12, 46), look: (-4, -4, -5), lids: (0, 0))
        case .difende: Pose(ears: (-38, 38), look: (2, -2, 3), lids: (0.4, 0.4), tilt: 16)
        case .ceduto: Pose(ears: (-150, 150), look: (-3, -3, 5), pupil: 0.82, lids: (0, 0))
        case .furba: Pose(ears: (-24, 4), look: (6, 6, 2), lids: (0.3, 0.58), tilt: -7)
        }
    }

    var mouth: Path {
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x, y: y) }
        return Path { m in
            switch self {
            case .base: m.move(to: p(88, 163)); m.addQuadCurve(to: p(114, 160), control: p(102, 171))
            case .ascolta:
                m.move(to: p(95, 165)); m.addQuadCurve(to: p(105, 165), control: p(100, 160))
                m.addQuadCurve(to: p(95, 165), control: p(100, 171)); m.closeSubpath()
            case .pensa: m.move(to: p(92, 165)); m.addLine(to: p(108, 165))
            case .difende: m.move(to: p(88, 168)); m.addQuadCurve(to: p(112, 168), control: p(100, 160))
            case .ceduto:
                m.move(to: p(87, 165)); m.addQuadCurve(to: p(100, 165), control: p(93.5, 160))
                m.addQuadCurve(to: p(113, 165), control: p(106.5, 170))
            case .furba: m.move(to: p(84, 161)); m.addQuadCurve(to: p(119, 156), control: p(104, 177))
            }
        }
    }
}

struct Cogilla: View {
    var mood = Mood.base
    var size: CGFloat = 44
    /// Under about 48 points: four large dots instead of ten, and thicker strokes.
    private var small: Bool { size < 48 }
    @Environment(\.accessibilityReduceMotion) private var still

    var body: some View {
        let p = mood.pose
        ZStack {
            ear(left: true, angle: p.ears.0)
            ear(left: false, angle: p.ears.1)
            RoundedRectangle(cornerRadius: 52, style: .circular).fill(Color.ink).frame(width: 112, height: 126).position(x: 100, y: 123)
            dots
            Oval(100, 154, 40, 24).fill(Color.sand)
            Oval(87, 148, small ? 5 : 4.5, small ? 6.5 : 6).fill(Color.ink)
            Oval(113, 148, small ? 5 : 4.5, small ? 6.5 : 6).fill(Color.ink)
            eye(78, look: p.look.0, y: p.look.2, pupil: p.pupil, lid: p.lids.0, tilt: p.tilt)
            eye(122, look: p.look.1, y: p.look.2, pupil: p.pupil, lid: p.lids.1, tilt: -p.tilt)
            ForEach(Mood.allCases, id: \.self) { m in
                m.mouth.stroke(Color.ink, style: StrokeStyle(lineWidth: small ? 5 : 3.5, lineCap: .round, lineJoin: .round)).opacity(m == mood ? 1 : 0)
            }
        }
        .frame(width: 200, height: 200)
        .scaleEffect(size / 200)
        .frame(width: size, height: size)
        .animation(still ? nil : .spring(duration: 0.48, bounce: 0.35), value: mood)
        .accessibilityHidden(true)
    }

    private func ear(left: Bool, angle: Double) -> some View {
        let x: CGFloat = left ? 68 : 132
        return ZStack {
            Oval(x, 50, small ? 19 : 17, 46).fill(Color.ink)
            if small { Oval(x, left ? 30 : 44, 9).fill(.white) } else {
                Oval(x - 3, 30, 5).fill(.white)
                Oval(x + 4, 56, 4).fill(.white)
            }
        }
        .rotationEffect(.degrees(angle), anchor: UnitPoint(x: (left ? 72 : 128) / 200, y: 92 / 200))
    }

    @ViewBuilder private var dots: some View {
        if small {
            Oval(93, 61, 13).fill(Color.orangeMark); Oval(107, 59, 13).fill(Color.orangeMark)
            Oval(134, 82, 8.5).fill(.white); Oval(60, 130, 7).fill(.white)
        } else {
            Group { Oval(92, 60, 11).fill(Color.orangeMark); Oval(106, 56, 12).fill(Color.orangeMark); Oval(100, 68, 10).fill(Color.orangeMark) }
            Group {
                Oval(57, 110, 6).fill(.white); Oval(144, 104, 7).fill(.white); Oval(100, 86, 5.5).fill(.white)
                Oval(60, 136, 4.5).fill(.white); Oval(141, 132, 5.5).fill(.white); Oval(124, 78, 4).fill(.white)
            }
        }
    }

    private func eye(_ x: CGFloat, look: CGFloat, y: CGFloat, pupil: CGFloat, lid: CGFloat, tilt: Double) -> some View {
        let r: CGFloat = small ? 15 : 14, anchor = UnitPoint(x: x / 200, y: 105 / 200)
        return ZStack {
            Oval(x, 105, r).fill(Color.paper)
            Oval(x, 105, small ? 6.5 : 5.5).fill(Color.ink).scaleEffect(pupil, anchor: anchor).offset(x: look, y: y)
            Rectangle().fill(Color.ink).frame(width: 48, height: 41.5).position(x: x, y: 105 - r - 40 + 20.75)
                .offset(y: lid == 0 ? -4 : lid * 2 * r).rotationEffect(.degrees(tilt), anchor: anchor)
        }
        .frame(width: 200, height: 200)
        .clipShape(Oval(x, 105, r + 1))
    }
}

/// A circle or an ellipse placed by its centre in the 200×200 drawing.
private struct Oval: Shape {
    let x: CGFloat, y: CGFloat, rx: CGFloat, ry: CGFloat
    init(_ x: CGFloat, _ y: CGFloat, _ rx: CGFloat, _ ry: CGFloat? = nil) { self.x = x; self.y = y; self.rx = rx; self.ry = ry ?? rx }
    nonisolated func path(in rect: CGRect) -> Path { Path(ellipseIn: CGRect(x: x - rx, y: y - ry, width: 2 * rx, height: 2 * ry)) }
}
