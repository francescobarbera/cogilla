import { describe, expect, it } from "vitest";
import { nextRomeMidnight, romeDay } from "../src/day.js";
import { dailyLimitFromEnv } from "../src/config.js";

describe("Europe/Rome day boundary", () => {
  it("uses the Rome calendar day, not UTC", () => {
    expect(romeDay(new Date("2026-11-11T22:59:59Z"))).toBe("2026-11-11"); // 23:59:59 in Rome (CET)
    expect(romeDay(new Date("2026-11-11T23:00:00Z"))).toBe("2026-11-12"); // 00:00 in Rome
    expect(romeDay(new Date("2026-07-01T21:59:59Z"))).toBe("2026-07-01"); // 23:59:59 CEST
    expect(romeDay(new Date("2026-07-01T22:00:00Z"))).toBe("2026-07-02");
  });
  it("computes the next Rome midnight in winter, summer and across DST changes", () => {
    expect(nextRomeMidnight(new Date("2026-11-11T10:00:00Z")).toISOString()).toBe("2026-11-11T23:00:00.000Z");
    expect(nextRomeMidnight(new Date("2026-07-01T10:00:00Z")).toISOString()).toBe("2026-07-01T22:00:00.000Z");
    // 29 March 2026: clocks go forward at 02:00, so that midnight is still CET but the next one is CEST
    expect(nextRomeMidnight(new Date("2026-03-28T12:00:00Z")).toISOString()).toBe("2026-03-28T23:00:00.000Z");
    expect(nextRomeMidnight(new Date("2026-03-29T12:00:00Z")).toISOString()).toBe("2026-03-29T22:00:00.000Z");
    // 25 October 2026: clocks go back
    expect(nextRomeMidnight(new Date("2026-10-25T12:00:00Z")).toISOString()).toBe("2026-10-25T23:00:00.000Z");
  });
});

describe("DAILY_LIMIT", () => {
  it("defaults to 5 and stays within 3–5", () => {
    expect(dailyLimitFromEnv(undefined)).toBe(5);
    expect(dailyLimitFromEnv("abc")).toBe(5);
    expect(dailyLimitFromEnv("4")).toBe(4);
    expect(dailyLimitFromEnv("1")).toBe(3);
    expect(dailyLimitFromEnv("50")).toBe(5);
  });
});
