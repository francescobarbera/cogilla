/*
 * Cogilla, the polka-dot donkey: the app's mascot and logo.
 * Drawn in a 200×200 box. The mood follows what she is doing: sure of herself (base), thinking,
 * defending a sentence, or conceding. `small` is the drawing for sizes under about 48 px
 * (logo, avatar next to a reply): four large dots instead of ten and thicker strokes.
 * The drawing is decorative unless a label is given, so the text next to it carries the meaning.
 */
export type Mood = "base" | "pensa" | "difende" | "ceduto";

const INK = "#14202B", ORANGE = "#FF6A2B", SAND = "#F4EFE4", EYE = "#FBF8F1", DOT = "#FFFFFF";
const n = (v: number) => String(Math.round(v * 10) / 10);
const dot = (x: number, y: number, r: number, fill: string) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}"/>`;

interface Eye { lid?: number; px?: number; py?: number; pr: number; tilt?: number }

/** One eye: white, pupil, and an eyelid that covers the top `lid` share of it (0 = wide open). */
function eye(cx: number, cy: number, r: number, { lid = 0, px = 0, py = 0, pr, tilt = 0 }: Eye): string {
  let out = dot(cx, cy, r, EYE) + dot(cx + px, cy + py, pr, INK);
  if (lid > 0) {
    const y = cy - r + 2 * r * lid, R = r + 1.5;
    const half = Math.sqrt(Math.max(r * r - (y - cy) ** 2, 0)), halfOuter = Math.sqrt(Math.max(R * R - (y - cy) ** 2, 0));
    out += `<g transform="rotate(${tilt} ${cx} ${cy})"><path d="M ${n(cx - halfOuter)} ${n(y)} A ${R} ${R} 0 ${lid > 0.5 ? 1 : 0} 1 ${n(cx + halfOuter)} ${n(y)} Z" fill="${INK}"/>`
      + `<line x1="${n(cx - half)}" y1="${n(y)}" x2="${n(cx + half)}" y2="${n(y)}" stroke="${INK}" stroke-width="3" stroke-linecap="round"/></g>`;
  }
  return out;
}

function eyes(mood: Mood, r: number, pr: number): string {
  const y = 105, left = 78, right = 122;
  if (mood === "difende") return eye(left, y, r, { lid: 0.4, px: 2, py: 3, pr, tilt: 16 }) + eye(right, y, r, { lid: 0.4, px: -2, py: 3, pr, tilt: -16 });
  const look: Eye = mood === "base" ? { lid: 0.42, px: 3, py: 3, pr } : mood === "pensa" ? { px: -4, py: -5, pr } : { px: -3, py: 5, pr: pr - 1 };
  return eye(left, y, r, look) + eye(right, y, r, look);
}

/** Ear angles (left, right): up, one tilted while thinking, flattened when defending, hanging when conceding. */
const EARS: Record<Mood, [number, number]> = { base: [-12, 12], pensa: [-12, 46], difende: [-38, 38], ceduto: [-150, 150] };
const MOUTH: Record<Mood, string> = {
  base: "M 88 163 Q 102 171 114 160", pensa: "M 92 165 L 108 165", difende: "M 88 168 Q 100 160 112 168", ceduto: "M 87 165 Q 93.5 160 100 165 T 113 165"
};

/** The drawing without the <svg> wrapper (also used to build the favicon). */
export function cogillaShapes(mood: Mood, small = false): string {
  const [l, r] = EARS[mood];
  const ear = (rot: number, pivot: number, x: number, dots: string) =>
    `<g transform="rotate(${rot} ${pivot} 92)"><ellipse cx="${x}" cy="50" rx="${small ? 19 : 17}" ry="46" fill="${INK}"/>${dots}</g>`;
  const head = `<rect x="44" y="60" width="112" height="126" rx="52" fill="${INK}"/>`;
  const muzzle = `<ellipse cx="100" cy="154" rx="40" ry="24" fill="${SAND}"/>`;
  const nostril = (x: number) => `<ellipse cx="${x}" cy="148" rx="${small ? 5 : 4.5}" ry="${small ? 6.5 : 6}" fill="${INK}"/>`;
  const mouth = `<path d="${MOUTH[mood]}" fill="none" stroke="${INK}" stroke-width="${small ? 5 : 3.5}" stroke-linecap="round" stroke-linejoin="round"/>`;
  if (small) return ear(l, 72, 68, dot(68, 30, 9, DOT)) + ear(r, 128, 132, dot(132, 44, 9, DOT)) + head
    + dot(93, 61, 13, ORANGE) + dot(107, 59, 13, ORANGE)
    + dot(134, 82, 8.5, DOT) + dot(60, 130, 7, DOT)
    + muzzle + nostril(87) + nostril(113) + eyes(mood, 15, 6.5) + mouth;
  return ear(l, 72, 68, dot(65, 30, 5, DOT) + dot(72, 56, 4, DOT)) + ear(r, 128, 132, dot(129, 30, 5, DOT) + dot(136, 56, 4, DOT)) + head
    + dot(92, 60, 11, ORANGE) + dot(106, 56, 12, ORANGE) + dot(100, 68, 10, ORANGE)
    + dot(57, 110, 6, DOT) + dot(144, 104, 7, DOT) + dot(100, 86, 5.5, DOT) + dot(60, 136, 4.5, DOT) + dot(141, 132, 5.5, DOT) + dot(124, 78, 4, DOT)
    + muzzle + nostril(87) + nostril(113) + eyes(mood, 14, 5.5) + mouth;
}

export interface CogillaOptions {
  /** Extra class; the size comes from CSS (.cogilla--logo, .cogilla--avatar, …). */
  cls?: string;
  small?: boolean;
  /** Accessible name. Leave it out when the text next to the drawing already says the same thing. */
  label?: string;
}

export function cogilla(mood: Mood, { cls = "", small = false, label }: CogillaOptions = {}): string {
  const a11y = label ? `role="img" aria-label="${label.replace(/[&<>"]/g, "")}"` : 'aria-hidden="true"';
  return `<svg class="cogilla ${cls}" data-mood="${mood}" viewBox="0 0 200 200" ${a11y}>${cogillaShapes(mood, small)}</svg>`;
}
