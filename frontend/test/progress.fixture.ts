import type { Progress, ProgressWeek, TrickCounts } from "../src/api.js";

const add = (day: string, n: number) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** One round per played day, each with 1 error found out of 2 and no false alarm unless changed. */
export function week(start: string, played: number[], over: Partial<ProgressWeek> = {}): ProgressWeek {
  const days = Array.from({ length: 7 }, (_, i) => ({ day: add(start, i), played: played.includes(i), rounds: played.includes(i) ? [{ found: 1, total: 2, falseAlarms: 0, contested: true }] : [] }));
  return { start, days, daysPlayed: played.length, won: played.length >= 5, found: played.length, total: played.length * 2, falseAlarms: 0, tricks: {}, ...over };
}
const tricks: TrickCounts = { fonte: { found: 1, total: 4 }, cifra: { found: 5.5, total: 6 }, causa: { found: 0, total: 1 } };

/** Wednesday 23 December 2026: two days played this week, last week won. */
export const PROGRESS: Progress = {
  today: "2026-12-23", goal: 5, streak: 1,
  weeks: [week("2026-12-07", [0, 2]), week("2026-12-14", [0, 1, 2, 4, 6], { found: 8, tricks }), week("2026-12-21", [0, 1])],
  before: { "2026-12-07": { found: 0, total: 0, falseAlarms: 0 }, "2026-12-14": { found: 10, total: 18, falseAlarms: 2 }, "2026-12-21": { found: 10, total: 14, falseAlarms: 0 } },
  tricks
};
