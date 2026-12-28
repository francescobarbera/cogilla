/**
 * Progress: what each user did, day by day and week by week.
 * Two things are kept apart on purpose:
 * - practice (days played) is what the weekly goal rewards. A wrong answer never costs a day;
 * - skill (the score) is only shown, because a single round has 1 to 3 errors and swings too much.
 * Only numbers are stored: never the question, the answer or the user's reasons.
 */
import { type ReviewResult, type Trick, TRICKS } from "./exercise.js";

/** Days to play, out of the 7 from Monday to Sunday, to win a week. */
export const WEEK_GOAL = 5;
/** Weeks returned to the client, the current one included. */
export const WEEKS_SHOWN = 8;
/** Weeks before the current one that the score is compared with, and that the tricks add up with it. */
export const COMPARE_WEEKS = 4;

/** Points per trick: `found` counts halves, `total` is how many planted errors used that trick. */
export type TrickCounts = Partial<Record<Trick, { found: number; total: number }>>;

/** What is kept of one finished round. */
export interface RoundResult {
  found: number;
  total: number;
  falseAlarms: number;
  /** At least one objection was sent. Only these rounds make the day count. */
  contested: boolean;
  tricks: TrickCounts;
}

export interface DayResults { day: string; rounds: RoundResult[] }

export interface ProgressDay { day: string; played: boolean; rounds: Omit<RoundResult, "tricks">[] }
export interface Totals { found: number; total: number; falseAlarms: number }
export interface ProgressWeek extends Totals {
  /** Monday, "YYYY-MM-DD". */
  start: string;
  days: ProgressDay[];
  daysPlayed: number;
  won: boolean;
  tricks: TrickCounts;
}
export interface Progress {
  today: string;
  goal: number;
  /** Weeks won in a row. The current week adds to it once won and never breaks it while it is still open. */
  streak: number;
  /** Oldest first; the last one is the current week. Starts at the first week with a result. */
  weeks: ProgressWeek[];
  /** Totals of the COMPARE_WEEKS weeks before each week in `weeks`, by its start. */
  before: Record<string, Totals>;
  /** The last COMPARE_WEEKS weeks plus the current one. */
  tricks: TrickCounts;
}

export function roundResult(r: ReviewResult): RoundResult {
  const tricks: TrickCounts = {};
  for (const it of r.items) {
    if (it.kind === "falseAlarm") continue;
    const c = (tricks[it.trick] ??= { found: 0, total: 0 });
    c.total++;
    if (it.kind === "catch") c.found += it.half ? 0.5 : 1;
  }
  return { found: r.found, total: r.total, falseAlarms: r.falseAlarms, contested: r.items.some(it => it.kind !== "missed"), tricks };
}

/** Calendar arithmetic on "YYYY-MM-DD", in UTC so that daylight saving never moves a day. */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function weekStart(day: string): string {
  return addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
}

function addTricks(into: TrickCounts, from: TrickCounts) {
  for (const t of TRICKS) {
    const f = from[t];
    if (!f) continue;
    const c = (into[t] ??= { found: 0, total: 0 });
    c.found += f.found;
    c.total += f.total;
  }
}
const sum = (xs: Totals[]): Totals => xs.reduce((a, x) => ({ found: a.found + x.found, total: a.total + x.total, falseAlarms: a.falseAlarms + x.falseAlarms }), { found: 0, total: 0, falseAlarms: 0 });

/** The current week in short, for the header and the review. */
export interface WeekSummary { played: number; goal: number; won: boolean }
/** `results` may hold more than the current week. */
export function weekSummary(results: DayResults[], today: string): WeekSummary {
  const start = weekStart(today);
  const played = results.filter(r => r.day >= start && r.day <= today && r.rounds.some(x => x.contested)).length;
  return { played, goal: WEEK_GOAL, won: played >= WEEK_GOAL };
}

export function buildProgress(results: DayResults[], today: string): Progress {
  const byDay = new Map(results.map(r => [r.day, r.rounds]));
  const week = (start: string): ProgressWeek => {
    const tricks: TrickCounts = {};
    const all: RoundResult[] = [];
    const days = Array.from({ length: 7 }, (_, i): ProgressDay => {
      const day = addDays(start, i), rounds = byDay.get(day) ?? [];
      all.push(...rounds);
      return { day, played: rounds.some(r => r.contested), rounds: rounds.map(({ found, total, falseAlarms, contested }) => ({ found, total, falseAlarms, contested })) };
    });
    for (const r of all) addTricks(tricks, r.tricks);
    const daysPlayed = days.filter(d => d.played).length;
    return { start, days, daysPlayed, won: daysPlayed >= WEEK_GOAL, ...sum(all), tricks };
  };

  const current = weekStart(today);
  const first = results.reduce((min, r) => (r.day < min ? r.day : min), today);
  const starts: string[] = [];
  for (let s = weekStart(first); s <= current; s = addDays(s, 7)) starts.push(s);
  const all = starts.map(week);

  let streak = all.at(-1)!.won ? 1 : 0;
  for (let i = all.length - 2; i >= 0 && all[i]!.won; i--) streak++;

  const weeks = all.slice(-WEEKS_SHOWN);
  const before: Record<string, Totals> = {};
  weeks.forEach((w, i) => {
    const at = all.length - weeks.length + i;
    before[w.start] = sum(all.slice(Math.max(0, at - COMPARE_WEEKS), at));
  });
  const tricks: TrickCounts = {};
  for (const w of all.slice(-(COMPARE_WEEKS + 1))) addTricks(tricks, w.tricks);
  return { today, goal: WEEK_GOAL, streak, weeks, before, tricks };
}
