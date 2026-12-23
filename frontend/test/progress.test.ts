import { describe, expect, it } from "vitest";
import type { Progress } from "../src/api.js";
import { pagellaText } from "../src/pagella.js";
import { fiuto, progressPage, rankTricks, weekStatus } from "../src/progress.js";
import { PROGRESS, week } from "./progress.fixture.js";

function render(data: Progress, view: { week?: number; day?: string; canShare?: boolean } = {}) {
  document.body.innerHTML = progressPage({ data, week: view.week ?? data.weeks.length - 1, day: view.day ?? null, canShare: view.canShare ?? false, newQuestion: true }, n => `<i data-ic="${n}"></i>`);
  return document.body.textContent!.replace(/\s+/g, " ");
}
const $$ = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
const only = (w = week("2026-12-21", []), today = "2026-12-23"): Progress => ({ today, goal: 5, streak: w.won ? 1 : 0, weeks: [w], before: {}, tricks: {} });

describe("fiuto", () => {
  it("false alarms lower it, so marking every sentence does not pay", () => {
    expect(fiuto({ found: 2, total: 2, falseAlarms: 0 })).toBe(1);
    expect(fiuto({ found: 2, total: 2, falseAlarms: 6 })).toBe(0.25);
    expect(fiuto({ found: 0, total: 0, falseAlarms: 0 })).toBeNull();
  });
});

describe("week status", () => {
  it("says what is missing, and nothing about what was lost", () => {
    expect(weekStatus(only())).toContain("la tua prima settimana comincia così");
    expect(weekStatus(PROGRESS)).toBe("Ti mancano 3 giorni per vincere la settimana.");
    expect(weekStatus(only(week("2026-12-21", [0, 1, 2, 3]), "2026-12-25"))).toBe("Ti manca 1 giorno per vincere la settimana.");
    expect(weekStatus(only(week("2026-12-21", [0, 1, 2, 3, 4]), "2026-12-25"))).toContain("Settimana vinta");
  });
  it("counts today as still open only if it was not played", () => {
    // Friday, 2 days played: Friday, Saturday and Sunday are enough. With Friday already among the 2, they are not.
    expect(weekStatus(only(week("2026-12-21", [0, 1]), "2026-12-25"))).toContain("Ti mancano 3 giorni");
    expect(weekStatus(only(week("2026-12-21", [0, 4]), "2026-12-25"))).toContain("si riparte lunedì");
  });
});

describe("page", () => {
  it("shows the 7 days, marks the played ones in words too, and disables the future", () => {
    render(PROGRESS);
    const days = $$(".day") as HTMLButtonElement[];
    expect(days).toHaveLength(7);
    expect(days.map(d => d.disabled)).toEqual([false, false, false, true, true, true, true]);
    expect(days[0]!.getAttribute("aria-label")).toBe("lunedì 21 dicembre: 1 round, giorno valido");
    expect(days[2]!.getAttribute("aria-label")).toBe("mercoledì 23 dicembre: nessun round");
    expect(days[2]!.getAttribute("aria-pressed")).toBe("true"); // today is open by default
  });
  it("lists the rounds of the picked day, and says when a round does not count", () => {
    expect(render(PROGRESS, { day: "2026-12-22" })).toContain("Martedì 22 dicembre Round 11 su 2 errori trovati");
    const w = week("2026-12-21", []);
    w.days[2]!.rounds = [{ found: 0, total: 2, falseAlarms: 0, contested: false }];
    expect(render(only(w))).toContain("Nessuna frase contestata: non vale per la settimana");
  });
  it("compares with the 4 weeks before only when both have enough rounds", () => {
    expect(render(PROGRESS, { week: 1 })).toContain("30 punti in più delle 4 settimane prima.");
    expect(render(PROGRESS)).toContain("Ancora pochi round per un confronto.");
  });
  it("the PNG is there only for a won week; the current one says how to unlock it; an old one says nothing", () => {
    render(PROGRESS, { week: 1 });
    expect(document.getElementById("pagella")).not.toBeNull();
    expect($$("[data-act=pagella-share]")).toHaveLength(0);
    render(PROGRESS, { week: 1, canShare: true });
    expect($$("[data-act=pagella-share]")).toHaveLength(1);
    expect(render(PROGRESS)).toContain("Si sblocca con 5 giorni su 7");
    render(PROGRESS, { week: 0 });
    expect($$(".prize")).toHaveLength(0);
  });
  it("names the best and the worst trick, ignoring those seen too few times", () => {
    expect(rankTricks(PROGRESS.tricks).map(t => t.trick)).toEqual(["cifra", "fonte", "causa"]);
    expect(render(PROGRESS)).toContain("Riconosci meglio: data o cifra sbagliata. Ti frega di più: fonte falsa.");
    expect(render({ ...PROGRESS, tricks: { cifra: { found: 1, total: 1 } } })).toContain("Ancora pochi round per dire quale ti frega di più.");
  });
  it("a new user sees neither the chart nor the tricks, and no missing keys or placeholders", () => {
    const t = render(only());
    expect($$(".score, .bars, .tricks, .week-nav")).toHaveLength(0);
    for (const s of [t, render(PROGRESS), render(PROGRESS, { week: 1, canShare: true })]) expect(s).not.toMatch(/progress\.|pagella\.|\{\w+\}|undefined|NaN/);
  });
});

describe("pagella", () => {
  it("has the week, the days, the errors and the best trick, and no personal data", () => {
    expect(pagellaText(PROGRESS.weeks[1]!)).toEqual({
      range: "14–20 dicembre", comment: "Mi hai smascherata quasi sempre. Non dirlo in giro.", days: "5 su 7", found: "8 su 10", trick: "data o cifra sbagliata"
    });
  });
});
