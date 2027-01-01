import type { DayRound, Progress, ProgressWeek, Totals, Trick, TrickCounts } from "./api.js";
import { fmtNumber, locale, t as T } from "./i18n.js";
import { cogilla } from "./mascot.js";

/*
 * The progress page. Practice (days played, weeks won) is what gets rewarded; the score, "fiuto", is only shown.
 * A lost week is never pointed out: the page says what is still possible, not what was broken.
 */
export const DAYS = 7;
/** Below this many planted errors + false alarms, a comparison would mostly be noise. */
const MIN_TO_COMPARE = 10;
/** A trick needs this many planted errors before we say anything about it. */
const MIN_TO_JUDGE = 3;

/** Points found over planted errors plus false alarms: marking every sentence does not pay. Null with nothing to score. */
export function fiuto(x: Totals): number | null {
  const all = x.total + x.falseAlarms;
  return all ? x.found / all : null;
}
export const pct = (v: number) => `${Math.round(v * 100)}%`;

/* Dates are "YYYY-MM-DD" days of the Italian calendar, already decided by the server: format them in UTC so they never move. */
const date = (day: string) => new Date(`${day}T00:00:00Z`);
export const fmt = (day: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: "UTC", ...o }).format(date(day));
const longDay = (day: string) => fmt(day, { weekday: "long", day: "numeric", month: "long" });
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export function weekRange(w: ProgressWeek): string {
  return new Intl.DateTimeFormat(locale, { timeZone: "UTC", day: "numeric", month: "long" }).formatRange(date(w.start), date(w.days[DAYS - 1]!.day));
}
const plural = (key: string, n: number, vars: Record<string, string | number> = {}) => T(n === 1 ? `${key}.one` : `${key}.many`, { n: fmtNumber(n), ...vars });

export function rankTricks(tricks: TrickCounts, min = 1): { trick: Trick; found: number; total: number; rate: number }[] {
  return (Object.entries(tricks) as [Trick, { found: number; total: number }][])
    .filter(([, c]) => c.total >= min)
    .map(([trick, c]) => ({ trick, ...c, rate: c.found / c.total }))
    .sort((a, b) => b.rate - a.rate || b.total - a.total);
}

/** What can still happen this week, in one sentence. */
export function weekStatus(p: Progress): string {
  const w = p.weeks.at(-1)!;
  if (w.won) return T("progress.status.won");
  if (p.weeks.length === 1 && !w.daysPlayed) return T("progress.status.empty");
  const missing = p.goal - w.daysPlayed;
  const open = w.days.filter(d => d.day >= p.today && !d.played).length;
  return missing > open ? T("progress.status.late", { goal: p.goal }) : plural("progress.status.missing", missing);
}

function compare(p: Progress, w: ProgressWeek): string {
  const before = p.before[w.start], now = fiuto(w), then = before && fiuto(before);
  if (now === null) return T("progress.fiuto.none");
  if (!before || then === null || then === undefined || before.total + before.falseAlarms < MIN_TO_COMPARE || w.total + w.falseAlarms < MIN_TO_COMPARE) return T("progress.fiuto.few");
  const diff = Math.round(now * 100) - Math.round(then * 100);
  return diff === 0 ? T("progress.fiuto.same") : plural(diff > 0 ? "progress.fiuto.up" : "progress.fiuto.down", Math.abs(diff));
}

const roundLine = (r: DayRound, i: number) => `<li><span class="kick">${T("progress.round", { n: i + 1 })}</span><span>${
  r.contested ? `${T("progress.round.found", { found: fmtNumber(r.found), total: r.total })}${r.falseAlarms ? ` · ${plural("review.falseAlarms", r.falseAlarms)}` : ""}` : T("progress.round.uncontested")}</span></li>`;

/** The day whose rounds are listed: the one picked, else today, else the last one played that week. */
export function openDay(p: Progress, w: ProgressWeek, picked: string | null): string {
  if (picked && w.days.some(d => d.day === picked)) return picked;
  if (w.days.some(d => d.day === p.today)) return p.today;
  return w.days.filter(d => d.rounds.length).at(-1)?.day ?? w.start;
}

export interface ProgressView { data: Progress; week: number; day: string | null; canShare: boolean; newQuestion: boolean }

export function progressPage({ data: p, week, day, canShare, newQuestion }: ProgressView, ic: (n: string) => string): string {
  const last = p.weeks.length - 1, w = p.weeks[week]!, current = week === last;
  const picked = openDay(p, w, day), rounds = w.days.find(d => d.day === picked)!.rounds;
  const score = fiuto(w), tricks = rankTricks(p.tricks), judged = rankTricks(p.tricks, MIN_TO_JUDGE);
  const best = judged[0], worst = judged.at(-1);

  const days = w.days.map(d => {
    const future = d.day > p.today;
    const n = d.rounds.length;
    return `<li><button type="button" class="day ${d.played ? "is-played" : ""} ${d.day === p.today ? "is-today" : ""}" data-act="day" data-day="${d.day}" aria-pressed="${d.day === picked}" ${future ? "disabled" : ""}
      aria-label="${longDay(d.day)}: ${n ? plural("progress.rounds", n) : T("progress.rounds.none")}${d.played ? `, ${T("progress.day.played")}` : ""}">
      <span class="dow">${fmt(d.day, { weekday: "short" })}</span><span class="num">${d.played ? ic("check") : Number(d.day.slice(8))}</span></button></li>`;
  }).join("");

  const nav = (to: number, icon: string, label: string) => `<button type="button" class="round-btn" data-act="week" data-id="${to}" aria-label="${T(label)}" ${to < 0 || to > last ? "disabled" : ""}>${ic(icon)}</button>`;

  return `
  <section class="block block--sea rev-hero"><div><h1>${T("progress.title")}</h1><p class="r-q">${weekStatus(p)}</p></div>${cogilla(p.weeks[last]!.won ? "ceduto" : "base", { cls: "cogilla--review" })}</section>

  <section class="paper week" aria-labelledby="week-h">
    <div class="week-head">
      <div><h2 id="week-h" tabindex="-1">${current ? T("progress.week.current") : capital(weekRange(w))}</h2>
        <p class="hint">${w.won ? plural("progress.week.won", w.daysPlayed) : plural("progress.week.days", w.daysPlayed, { goal: p.goal })}</p></div>
      ${last ? `<div class="week-nav">${nav(week - 1, "back", "progress.week.prev")}${nav(week + 1, "arrow", "progress.week.next")}</div>` : ""}
    </div>
    <ol class="days">${days}</ol>
    <div class="day-detail" aria-live="polite"><h3>${capital(longDay(picked))}</h3>
      ${rounds.length ? `<ol class="rounds">${rounds.map(roundLine).join("")}</ol>` : `<p class="hint">${T("progress.day.none")}</p>`}</div>
  </section>

  ${p.weeks.some(x => x.total) ? `<div class="score">
    <div class="good"><p class="big">${score === null ? "–" : pct(score)}</p><p class="lbl">${T("progress.fiuto")}</p><p class="cmp">${compare(p, w)}</p></div>
    <div class="fa"><p class="big">${p.streak}</p><p class="lbl">${T(p.streak === 1 ? "progress.streak.one" : "progress.streak.many")}</p></div>
  </div>
  <p class="hint half-note">${T("progress.fiuto.how")}</p>` : ""}

  ${last ? `<section class="paper" aria-labelledby="weeks-h"><h2 id="weeks-h">${T("progress.weeks")}</h2><p class="hint">${T("progress.weeks.how", { goal: p.goal })}</p>
    <ol class="bars">${p.weeks.map((x, i) => {
      const f = fiuto(x);
      return `<li><button type="button" data-act="week" data-id="${i}" aria-pressed="${i === week}" aria-label="${weekRange(x)}: ${f === null ? T("progress.fiuto.none") : `${T("progress.fiuto")} ${pct(f)}`}${x.won ? `, ${T("progress.week.wonShort")}` : ""}">
        <span class="val">${f === null ? "–" : pct(f)}</span><span class="track"><i style="height:${f === null ? 0 : Math.max(2, Math.round(f * 100))}%"></i></span>
        <span class="when">${fmt(x.start, { day: "numeric", month: "numeric" })}</span><span class="won">${x.won ? ic("check") : ""}</span></button></li>`;
    }).join("")}</ol></section>` : ""}

  ${tricks.length ? `<section class="paper" aria-labelledby="tricks-h"><h2 id="tricks-h">${T("progress.tricks")}</h2>
    <p class="hint">${best && worst && best.rate > worst.rate ? T("progress.tricks.both", { best: T("trick." + best.trick), worst: T("trick." + worst.trick) }) : T("progress.tricks.few")}</p>
    <ul class="tricks">${tricks.map(x => `<li><span class="name">${capital(T("trick." + x.trick))}</span><span class="of">${T("progress.tricks.of", { found: fmtNumber(x.found), total: x.total })}</span><span class="track" aria-hidden="true"><i style="width:${Math.round(x.rate * 100)}%"></i></span></li>`).join("")}</ul></section>` : ""}

  ${w.won ? `<section class="prize" aria-labelledby="prize-h"><canvas id="pagella" role="img" aria-label="${T("pagella.alt", { range: weekRange(w) })}"></canvas>
    <div><h2 id="prize-h">${T("pagella.title")}</h2><p>${T("pagella.body")}</p>
      <div class="row"><button class="btn btn-primary" type="button" data-act="pagella-save">${T("pagella.save")}</button>${canShare ? `<button class="btn btn-secondary" type="button" data-act="pagella-share">${T("pagella.share")}</button>` : ""}</div></div></section>`
    : current ? `<section class="prize prize--locked" aria-labelledby="prize-h">${ic("lock")}<div><h2 id="prize-h">${T("pagella.title")}</h2><p>${T("pagella.locked", { goal: p.goal })}</p></div></section>` : ""}

  ${newQuestion ? `<div class="next"><button class="btn btn-primary" type="button" data-act="new">${ic("plus")}${T("review.new")}</button></div>` : ""}`;
}
