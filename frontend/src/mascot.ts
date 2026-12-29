/*
 * Cogilla, the polka-dot donkey: the app's mascot and logo.
 * Drawn in a 200×200 box as a small puppet: ears, eyelids, pupils and mouth are separate parts, and a mood is a
 * pose of those parts. In the page the pose is a set of CSS variables, so styles.css can move her from one mood to
 * the next. The same pose is also written as SVG attributes, for drawings used without the stylesheet (the pagella).
 * `small` is the drawing for sizes under about 48 px (logo, avatar next to a reply): four large dots instead of ten
 * and thicker strokes. The drawing is decorative unless a label is given, so the text next to it carries the meaning.
 *
 * The mood shows how she feels, never who is right: she defends a true sentence and a false one in the same way.
 */
export type Mood = "base" | "ascolta" | "pensa" | "difende" | "ceduto" | "furba";

const INK = "#14202B", ORANGE = "#FF6A2B", SAND = "#F4EFE4", EYE = "#FBF8F1", DOT = "#FFFFFF";

interface Pose {
  /** Ear angles (left, right). */
  ears: [number, number];
  /** Where the pupils look: x of the left one, x of the right one, y; and their size. */
  look: [number, number, number]; pupil?: number;
  /** Share of each eye covered by the lid (0 = wide open), and how much the lids slant. */
  lids: [number, number]; tilt?: number;
  mouth: string;
}

const POSES: Record<Mood, Pose> = {
  /** Sure of herself. */
  base: { ears: [-12, 12], look: [3, 3, 3], lids: [0.42, 0.42], mouth: "M 88 163 Q 102 171 114 160" },
  /** The player is writing. */
  ascolta: { ears: [3, -3], look: [0, 0, 6], lids: [0, 0], mouth: "M 95 165 Q 100 160 105 165 Q 100 171 95 165 Z" },
  pensa: { ears: [-12, 46], look: [-4, -4, -5], lids: [0, 0], mouth: "M 92 165 L 108 165" },
  difende: { ears: [-38, 38], look: [2, -2, 3], lids: [0.4, 0.4], tilt: 16, mouth: "M 88 168 Q 100 160 112 168" },
  ceduto: { ears: [-150, 150], look: [-3, -3, 5], pupil: 0.82, lids: [0, 0], mouth: "M 87 165 Q 93.5 160 100 165 T 113 165" },
  /** She got away with it. */
  furba: { ears: [-24, 4], look: [6, 6, 2], lids: [0.3, 0.58], tilt: -7, mouth: "M 84 161 Q 104 177 119 156" }
};
const MOODS = Object.keys(POSES) as Mood[];
const EYE_Y = 105, EYE_X = { l: 78, r: 122 }, EAR = { l: 72, r: 128 };

const dot = (x: number, y: number, r: number, fill: string) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const eyeRadius = (small: boolean) => (small ? 15 : 14);
/** How far down a lid comes, in drawing units. Open lids stay clear of the eye. */
const drop = (lid: number, small: boolean) => (lid ? Math.round(lid * 2 * eyeRadius(small) * 10) / 10 : -4);

/** The pose as CSS variables, read by the .cogilla rules in styles.css. */
function poseVars(mood: Mood, small: boolean): Record<string, string> {
  const p = POSES[mood], tilt = p.tilt ?? 0;
  return {
    "--ear-l": `${p.ears[0]}deg`, "--ear-r": `${p.ears[1]}deg`, "--look-l": `${p.look[0]}px`, "--look-r": `${p.look[1]}px`, "--look-y": `${p.look[2]}px`,
    "--pupil": String(p.pupil ?? 1), "--lid-l": `${drop(p.lids[0], small)}px`, "--lid-r": `${drop(p.lids[1], small)}px`, "--tilt-l": `${tilt}deg`, "--tilt-r": `${-tilt}deg`
  };
}

let drawn = 0;
/** The drawing without the <svg> wrapper. */
export function cogillaShapes(mood: Mood, small = false): string {
  const p = POSES[mood], r = eyeRadius(small), id = `cogilla-eye-${++drawn}`;
  const ear = (s: "l" | "r", x: number, dots: string) =>
    `<g class="c-ear c-ear-${s}" transform="rotate(${p.ears[s === "l" ? 0 : 1]} ${EAR[s]} 92)"><ellipse cx="${x}" cy="50" rx="${small ? 19 : 17}" ry="46" fill="${INK}"/>${dots}</g>`;
  const eye = (s: "l" | "r") => {
    const x = EYE_X[s], i = s === "l" ? 0 : 1, k = p.pupil ?? 1, tilt = (p.tilt ?? 0) * (i ? -1 : 1);
    return `<clipPath id="${id}${s}">${dot(x, EYE_Y, r + 1, INK)}</clipPath>${dot(x, EYE_Y, r, EYE)}<g clip-path="url(#${id}${s})">`
      + `<g class="c-pupil c-pupil-${s}" transform="translate(${x + p.look[i]!} ${EYE_Y + p.look[2]}) scale(${k}) translate(${-x} ${-EYE_Y})">${dot(x, EYE_Y, small ? 6.5 : 5.5, INK)}</g>`
      + `<g class="c-tilt c-tilt-${s}" transform="rotate(${tilt} ${x} ${EYE_Y})"><rect class="c-lid c-lid-${s}" transform="translate(0 ${drop(p.lids[i]!, small)})" x="${x - 24}" y="${EYE_Y - r - 40}" width="48" height="41.5" fill="${INK}"/></g></g>`;
  };
  const nostril = (x: number) => `<ellipse cx="${x}" cy="148" rx="${small ? 5 : 4.5}" ry="${small ? 6.5 : 6}" fill="${INK}"/>`;
  const mouths = MOODS.map(m => `<path class="c-mouth" data-for="${m}" opacity="${m === mood ? 1 : 0}" d="${POSES[m].mouth}" fill="none" stroke="${INK}" stroke-width="${small ? 5 : 3.5}" stroke-linecap="round" stroke-linejoin="round"/>`).join("");
  const dots = small
    ? dot(93, 61, 13, ORANGE) + dot(107, 59, 13, ORANGE) + dot(134, 82, 8.5, DOT) + dot(60, 130, 7, DOT)
    : dot(92, 60, 11, ORANGE) + dot(106, 56, 12, ORANGE) + dot(100, 68, 10, ORANGE)
      + dot(57, 110, 6, DOT) + dot(144, 104, 7, DOT) + dot(100, 86, 5.5, DOT) + dot(60, 136, 4.5, DOT) + dot(141, 132, 5.5, DOT) + dot(124, 78, 4, DOT);
  return ear("l", 68, small ? dot(68, 30, 9, DOT) : dot(65, 30, 5, DOT) + dot(72, 56, 4, DOT))
    + ear("r", 132, small ? dot(132, 44, 9, DOT) : dot(129, 30, 5, DOT) + dot(136, 56, 4, DOT))
    + `<rect x="44" y="60" width="112" height="126" rx="52" fill="${INK}"/>${dots}`
    + `<ellipse cx="100" cy="154" rx="40" ry="24" fill="${SAND}"/>${nostril(87)}${nostril(113)}${eye("l")}${eye("r")}<g class="c-mouths">${mouths}</g>`;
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
  const style = Object.entries(poseVars(mood, small)).map(([k, v]) => `${k}:${v}`).join(";");
  return `<svg class="cogilla ${cls}" data-mood="${mood}" ${small ? "data-small" : ""} style="${style}" viewBox="0 0 200 200" ${a11y}>${cogillaShapes(mood, small)}</svg>`;
}

export const moodOf = (svg: SVGElement) => svg.dataset.mood as Mood;
/** Changes the mood of a drawing already in the page; styles.css moves the parts. */
export function setMood(svg: SVGElement, mood: Mood): void {
  svg.dataset.mood = mood;
  for (const [k, v] of Object.entries(poseVars(mood, "small" in svg.dataset))) svg.style.setProperty(k, v);
  svg.querySelectorAll<SVGElement>(".c-mouth").forEach(m => m.setAttribute("opacity", m.dataset.for === mood ? "1" : "0"));
}
