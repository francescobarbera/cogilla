import { describe, expect, it, vi } from "vitest";
import type { ReviewResult } from "../src/exercise.js";
import { addDays, buildProgress, type DayResults, roundResult, type RoundResult, weekStart, weekSummary } from "../src/progress.js";
import { makeService, USER } from "./helpers.js";

const round = (over: Partial<RoundResult> = {}): RoundResult => ({ found: 1, total: 2, falseAlarms: 0, contested: true, tricks: { cifra: { found: 1, total: 2 } }, ...over });
/** `n` days played from Monday `start`. */
const played = (start: string, n: number): DayResults[] => Array.from({ length: n }, (_, i) => ({ day: addDays(start, i), rounds: [round()] }));

describe("calendar", () => {
  it("weeks start on Monday, also across a year and a daylight saving change", () => {
    expect(weekStart("2026-12-23")).toBe("2026-12-21");
    expect(weekStart("2026-12-21")).toBe("2026-12-21");
    expect(weekStart("2026-12-27")).toBe("2026-12-21");
    expect(weekStart("2027-01-01")).toBe("2026-12-28");
    expect(addDays("2026-10-24", 2)).toBe("2026-10-26");
  });
});

describe("roundResult", () => {
  it("keeps only numbers, with halves per trick and false alarms apart", () => {
    const review: ReviewResult = {
      found: 1.5, total: 3, falseAlarms: 1, halves: 1, items: [
        { kind: "falseAlarm", sentence: 0, text: "SEGRETO" },
        { kind: "catch", sentence: 1, text: "SEGRETO", conceded: false, reasonRight: false, half: true, truth: "SEGRETO", how: "SEGRETO", trick: "cifra" },
        { kind: "catch", sentence: 2, text: "SEGRETO", conceded: true, reasonRight: true, half: false, truth: "SEGRETO", how: "SEGRETO", trick: "cifra" },
        { kind: "missed", sentence: 3, text: "SEGRETO", truth: "SEGRETO", how: "SEGRETO", trick: "fonte" }
      ]
    };
    const r = roundResult(review);
    expect(r).toEqual({ found: 1.5, total: 3, falseAlarms: 1, contested: true, tricks: { cifra: { found: 1.5, total: 2 }, fonte: { found: 0, total: 1 } } });
    expect(JSON.stringify(r)).not.toContain("SEGRETO");
  });
  it("a round where nothing was contested does not count as practice", () => {
    expect(roundResult({ found: 0, total: 1, falseAlarms: 0, halves: 0, items: [{ kind: "missed", sentence: 0, text: "", truth: "", how: "", trick: "causa" }] }).contested).toBe(false);
  });
});

describe("buildProgress", () => {
  const today = "2026-12-23"; // Wednesday
  it("with no results: the current week only, empty", () => {
    const p = buildProgress([], today);
    expect(p).toMatchObject({ today, goal: 5, streak: 0, tricks: {} });
    expect(p.weeks).toHaveLength(1);
    expect(p.weeks[0]).toMatchObject({ start: "2026-12-21", daysPlayed: 0, won: false, total: 0 });
    expect(p.weeks[0]!.days.map(d => d.day)).toEqual(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]);
  });
  it("a week is won with 5 days out of 7, in any order; 4 days are not enough", () => {
    const gaps = [0, 1, 3, 5, 6].map(i => ({ day: addDays("2026-12-14", i), rounds: [round()] }));
    expect(buildProgress(gaps, today).weeks[0]).toMatchObject({ daysPlayed: 5, won: true });
    expect(buildProgress(gaps.slice(1), today).weeks[0]).toMatchObject({ daysPlayed: 4, won: false });
  });
  it("a day counts even with a score of zero, but not if nothing was contested; several rounds are one day", () => {
    const p = buildProgress([
      { day: "2026-12-21", rounds: [round({ found: 0, falseAlarms: 3 }), round()] },
      { day: "2026-12-22", rounds: [round({ found: 0, contested: false })] }
    ], today);
    expect(p.weeks[0]!.days.slice(0, 3).map(d => d.played)).toEqual([true, false, false]);
    expect(p.weeks[0]).toMatchObject({ daysPlayed: 1, found: 1, total: 6, falseAlarms: 3 });
  });
  it("counts weeks won in a row; the open week adds once won and never breaks the row", () => {
    const past = [...played("2026-12-07", 5), ...played("2026-12-14", 6)];
    expect(buildProgress(past, today).streak).toBe(2);
    expect(buildProgress([...past, ...played("2026-12-21", 5)], "2026-12-25").streak).toBe(3);
    expect(buildProgress([...played("2026-11-30", 7), ...played("2026-12-07", 4), ...played("2026-12-14", 5)], today).streak).toBe(1);
    expect(buildProgress(played("2026-12-07", 5), today).streak).toBe(0); // the week of the 14th was skipped
  });
  it("returns the last 8 weeks but counts the whole row, and compares with the 4 weeks before", () => {
    const all = Array.from({ length: 12 }, (_, i) => played(addDays("2026-12-21", -7 * (i + 1)), 5)).flat();
    const p = buildProgress(all, today);
    expect(p.weeks).toHaveLength(8);
    expect(p.streak).toBe(12);
    expect(p.before["2026-12-21"]).toEqual({ found: 20, total: 40, falseAlarms: 0 });
    expect(p.before[p.weeks[0]!.start]).toEqual({ found: 20, total: 40, falseAlarms: 0 });
    expect(p.tricks).toEqual({ cifra: { found: 20, total: 40 } });
  });
});

describe("weekSummary", () => {
  it("counts only the valid days of the current week", () => {
    const skipped = { day: "2026-12-23", rounds: [round({ contested: false })] };
    expect(weekSummary([...played("2026-12-14", 7), ...played("2026-12-21", 2), skipped], "2026-12-23")).toEqual({ played: 2, goal: 5, won: false });
    expect(weekSummary(played("2026-12-21", 6), "2026-12-26")).toEqual({ played: 6, goal: 5, won: true });
  });
});

describe("service", () => {
  async function finish(ctx: ReturnType<typeof makeService>) {
    await ctx.service.consent(USER, { accepted: true });
    const g = await ctx.service.generate(USER, { question: "SEGRETO-DOMANDA" });
    if (g.status !== "ok") throw new Error("setup");
    const c = await ctx.service.contest(USER, { token: g.token, objections: [{ sentence: 3, text: "SEGRETO, è in latino" }, { sentence: 0, text: "boh" }] });
    await ctx.service.review(USER, { token: c.token });
    return c.token;
  }
  it("a review is saved once, as numbers only, and shows up in the progress", async () => {
    const ctx = makeService();
    const token = await finish(ctx);
    await expect(ctx.service.review(USER, { token })).rejects.toMatchObject({ code: "token_used" });
    expect((await ctx.service.me(USER)).week).toEqual({ played: 1, goal: 5, won: false });
    const p = await ctx.service.progress(USER);
    expect(p.today).toBe("2026-11-11");
    expect(p.weeks[0]!.days[2]).toEqual({ day: "2026-11-11", played: true, rounds: [{ found: 1, total: 2, falseAlarms: 1, contested: true }] });
    expect(p.tricks).toEqual({ cifra: { found: 0, total: 1 }, inventato: { found: 1, total: 1 } });
    expect(JSON.stringify(await ctx.store.results(USER.sub))).not.toMatch(/SEGRETO|Galileo|latino/);
  });
  it("the review returns the week with the round just finished in it", async () => {
    const ctx = makeService();
    await ctx.service.consent(USER, { accepted: true });
    const g = await ctx.service.generate(USER, { question: "x" });
    if (g.status !== "ok") throw new Error("setup");
    const c = await ctx.service.contest(USER, { token: g.token, objections: [{ sentence: 0, text: "boh" }] });
    expect((await ctx.service.review(USER, { token: c.token })).week).toEqual({ played: 1, goal: 5, won: false });
  });
  it("a failed save does not cost the user the review", async () => {
    const ctx = makeService();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    ctx.store.saveRound = async () => { throw new Error("SEGRETO"); };
    await expect(finish(ctx)).resolves.toBeTruthy();
    expect(JSON.stringify(log.mock.calls)).toContain("progress_save_failed");
    expect(JSON.stringify(log.mock.calls)).not.toContain("SEGRETO");
    log.mockRestore();
  });
  it("deleting the account removes the results", async () => {
    const ctx = makeService();
    await finish(ctx);
    await ctx.service.deleteAccount(USER);
    expect(await ctx.store.results(USER.sub)).toEqual([]);
  });
});
