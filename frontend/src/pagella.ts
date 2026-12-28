import type { ProgressWeek } from "./api.js";
import { fmtNumber, t as T } from "./i18n.js";
import { cogillaShapes } from "./mascot.js";
import { DAYS, fiuto, rankTricks, weekRange } from "./progress.js";

/*
 * The weekly "pagella": the prize for a won week, drawn in the browser as a 1080×1350 PNG.
 * It carries no name, no question and no link to the account, so it is safe to post anywhere.
 */
export const WIDTH = 1080, HEIGHT = 1350;
const SEA = "#8FD3C9", INK = "#14202B", SAND = "#F4EFE4", CULLET = "#3F7F7A", PAPER = "#FBF8F1";
const UI = '"Radio Canada Big","Helvetica Neue",Arial,sans-serif';
const M = 80;

export interface PagellaText { range: string; comment: string; days: string; found: string; trick: string | null }

export function pagellaText(w: ProgressWeek): PagellaText {
  const f = fiuto(w) ?? 0, best = rankTricks(w.tricks, 2)[0];
  return {
    range: weekRange(w),
    comment: T(f >= 0.75 ? "pagella.comment.high" : f >= 0.45 ? "pagella.comment.mid" : "pagella.comment.low"),
    days: T("pagella.days", { n: w.daysPlayed }),
    found: T("pagella.found", { found: fmtNumber(w.found), total: w.total }),
    trick: best && best.found > 0 ? T("trick." + best.trick) : null
  };
}

function wrap(c: CanvasRenderingContext2D, text: string, max: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const line = lines.at(-1);
    if (line !== undefined && c.measureText(`${line} ${word}`).width <= max) lines[lines.length - 1] = `${line} ${word}`;
    else lines.push(word);
  }
  return lines;
}

function mascot(): Promise<HTMLImageElement> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 200 200">${cogillaShapes("ceduto")}</svg>`;
  return new Promise((ok, no) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => no(new Error("mascot"));
    img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  });
}

export async function drawPagella(canvas: HTMLCanvasElement, w: ProgressWeek): Promise<void> {
  const t = pagellaText(w);
  const [donkey] = await Promise.all([mascot(), ...[500, 600, 700].map(x => document.fonts.load(`${x} 40px "Radio Canada Big"`))]);
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const c = canvas.getContext("2d")!;
  const text = (s: string, x: number, y: number, font: string, fill: string, align: CanvasTextAlign = "left") => {
    c.font = `${font} ${UI}`; c.fillStyle = fill; c.textAlign = align; c.fillText(s, x, y);
  };
  c.fillStyle = SEA;
  c.fillRect(0, 0, WIDTH, HEIGHT);
  text(T("app.name"), M, 138, "700 60px", INK);
  text(t.range, WIDTH - M, 134, "500 38px", INK, "right");

  c.font = `600 92px ${UI}`;
  wrap(c, t.comment, WIDTH - 2 * M).forEach((line, i) => text(line, M, 290 + i * 98, "600 92px", INK));

  // Seven days: filled with a check when played, an outline when not.
  const r = 48, gap = (WIDTH - 2 * M - 2 * r) / (DAYS - 1), y = 640;
  w.days.forEach((d, i) => {
    const x = M + r + i * gap;
    c.beginPath(); c.arc(x, y, d.played ? r : r - 3, 0, 2 * Math.PI);
    c.lineCap = c.lineJoin = "round";
    if (d.played) {
      c.fillStyle = CULLET; c.fill();
      c.beginPath(); c.moveTo(x - 19, y + 1); c.lineTo(x - 5, y + 15); c.lineTo(x + 20, y - 14);
      c.strokeStyle = PAPER; c.lineWidth = 9; c.stroke();
    } else { c.strokeStyle = INK; c.lineWidth = 4; c.stroke(); }
  });

  c.fillStyle = INK;
  c.beginPath(); c.roundRect(0, 760, WIDTH, HEIGHT - 760 + 60, 60); c.fill();
  // The donkey is as dark as the panel, so she stands on a light disc.
  c.fillStyle = SAND;
  c.beginPath(); c.arc(815, 985, 185, 0, 2 * Math.PI); c.fill();
  c.drawImage(donkey, 655, 815, 320, 320);

  const stat = (big: string, label: string, top: number) => { text(big, M, top, "600 84px", SEA); text(label, M, top + 50, "500 34px", SAND); };
  stat(t.days, T("pagella.days.label"), 895);
  stat(t.found, T("pagella.found.label"), 1050);
  if (t.trick) { text(T("pagella.trick.label"), M, 1172, "500 34px", SAND); text(t.trick, M, 1222, "600 46px", SEA); }
  text(T("app.tagline"), M, 1300, "500 32px", SAND);
}

export const toPng = (canvas: HTMLCanvasElement) => new Promise<Blob>((ok, no) => canvas.toBlob(b => (b ? ok(b) : no(new Error("png"))), "image/png"));

export function savePng(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Only where the system share sheet takes files (phones, mostly). Elsewhere the PNG can still be downloaded. */
export function canSharePng(): boolean {
  try { return typeof navigator.canShare === "function" && navigator.canShare({ files: [new File([""], "x.png", { type: "image/png" })] }); } catch { return false; }
}
