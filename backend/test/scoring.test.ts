import { describe, expect, it } from "vitest";
import { type Exercise, score } from "../src/exercise.js";

const base = (): Exercise => ({
  id: "x", jti: "j", question: "q", tip: "t",
  sentences: ["s0", "s1", "s2", "s3", "s4"],
  errors: [
    { sentence: 1, trick: "cifra", truth: "t1", how: "h1", clue: null },
    { sentence: 3, trick: "inventato", truth: "t3", how: "h3", clue: null },
    { sentence: 4, trick: "causa", truth: "t4", how: "h4", clue: null }
  ],
  contested: {}
});

describe("review scoring", () => {
  it("nothing sent: 0/3, every error missed, no true sentence shown (review-uncontested)", () => {
    const r = score(base());
    expect(r).toMatchObject({ found: 0, total: 3, falseAlarms: 0, halves: 0 });
    expect(r.items.map(i => [i.kind, i.sentence])).toEqual([["missed", 1], ["missed", 3], ["missed", 4]]);
  });
  it("right reason = 1, wrong reason = ½, true sentence = false alarm", () => {
    const ex = base();
    ex.contested = { "3": { attempts: 1, conceded: true }, "4": { attempts: 2, conceded: false }, "0": { attempts: 2, conceded: false } };
    const r = score(ex);
    expect(r.found).toBe(1.5);
    expect(r.halves).toBe(1);
    expect(r.falseAlarms).toBe(1);
    expect(r.items).toEqual([
      { kind: "falseAlarm", sentence: 0, text: "s0" },
      { kind: "missed", sentence: 1, text: "s1", truth: "t1", how: "h1", trick: "cifra" },
      { kind: "catch", sentence: 3, text: "s3", conceded: true, reasonRight: true, half: false, truth: "t3", how: "h3", trick: "inventato" },
      { kind: "catch", sentence: 4, text: "s4", conceded: false, reasonRight: false, half: true, truth: "t4", how: "h4", trick: "causa" }
    ]);
  });
  it("only relevant sentences appear: uncontested true sentences are left out", () => {
    const ex = base();
    ex.contested = { "1": { attempts: 1, conceded: true } };
    expect(score(ex).items.map(i => i.sentence)).toEqual([1, 3, 4]);
  });
});
