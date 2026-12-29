import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Api, Review } from "../src/api.js";
import { createApp } from "../src/app.js";
import { cogilla, cogillaShapes, setMood } from "../src/mascot.js";

const quota = { left: 4, max: 5, resetAt: "" };
const SENTENCES = ["Prima frase.", "Seconda frase.", "Terza frase."];
const review = (found: number): Review => ({
  question: "Domanda?", found, total: 2, falseAlarms: 1, halves: 0, tip: "Occhio.",
  items: [
    { kind: "falseAlarm", sentence: 0, text: SENTENCES[0]! },
    { kind: "catch", sentence: 1, text: SENTENCES[1]!, conceded: true, reasonRight: true, half: false, truth: "V.", trick: "cifra" },
    { kind: "missed", sentence: 2, text: SENTENCES[2]!, truth: "V.", trick: "fonte" }
  ]
});

const $ = (s: string) => document.querySelector<HTMLElement>(s);
const flush = () => new Promise(r => setTimeout(r, 0));
const moodAt = (s: string) => $(`${s} .cogilla`)?.dataset.mood;
const click = async (s: string) => { $(s)!.click(); await flush(); };
function write(s: string, v: string) { const f = $(s) as HTMLTextAreaElement; f.value = v; f.dispatchEvent(new Event("input", { bubbles: true })); }

/** Every animation started, and the ones waiting to be seen. */
let moved: Element[] = [], observe = vi.fn();
const animate = Element.prototype.animate as unknown;
beforeEach(() => {
  moved = []; observe = vi.fn();
  Element.prototype.animate = function (this: Element) { moved.push(this); return { pause() {}, play() {} } as unknown as Animation; };
  vi.stubGlobal("IntersectionObserver", class { observe = observe; unobserve() {} disconnect() {} });
});
afterEach(() => { Element.prototype.animate = animate as typeof Element.prototype.animate; vi.unstubAllGlobals(); });

async function play({ reduceMotion = false, found = 1 } = {}) {
  document.body.innerHTML = `<div id="app"></div><div id="live"></div>`;
  const reply = (sentence: number, text: string, attempt: number) => ({ sentence, concede: text === "giusto", reply: "Ecco.", attempt, closed: attempt > 1 || text === "giusto" });
  const api = {
    me: async () => ({ consented: true, quota }), consent: async () => {}, privacySeen: async () => {}, deleteAccount: async () => {}, progress: () => new Promise<never>(() => {}),
    generate: async () => ({ status: "ok", sentences: SENTENCES, token: "t", quota }),
    contest: async (_t, os) => ({ token: "t", replies: os.map(o => reply(o.sentence, o.text, 1)) }),
    insist: async (_t, s, text) => ({ token: "t", reply: reply(s, text, 2) }),
    review: async () => review(found)
  } satisfies Api;
  const app = createApp({
    root: $("#app")!, live: $("#live")!, api, reduceMotion, creators: [],
    auth: { session: () => ({ idToken: "t", sub: "s", name: "A B", givenName: "A", email: "a@example.com", exp: 9e9 }), login: async () => {}, completeLogin: async () => false, logout: () => {}, takeFlash: () => null },
    storage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    config: { apiUrl: "", cognitoDomain: "", clientId: "", redirectUri: "", privacyModel: "", contactEmail: "", dailyLimit: 5 }
  });
  await app.start();
}
async function ask() {
  write("#q", "Domanda?");
  $("[data-form=ask]")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
}

describe("Cogilla's moods", () => {
  it("listens while the question is written, then thinks, then answers sure of herself", async () => {
    await play();
    expect(moodAt(".ask-hero")).toBe("base");
    write("#q", "Perché");
    expect(moodAt(".ask-hero")).toBe("ascolta");
    $("#q")!.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    expect(moodAt(".ask-hero")).toBe("base");
    void ask();
    expect(moodAt(".ask-hero")).toBe("pensa");
    expect($(".spinner")).toBeNull();
    await flush();
    expect(moodAt(".ai-head")).toBe("base");
  });

  it("defends, listens to the second reason, and is smug once the discussion ends her way", async () => {
    await play({ reduceMotion: true }); await ask(); await flush();
    for (const i of [0, 1, 2]) { await click(`[data-s="${i}"]`); write(`#t-${i}`, i === 1 ? "giusto" : "boh"); }
    await click("[data-act=contest]");
    expect([0, 1, 2].map(i => moodAt(`#th-${i}`))).toEqual(["difende", "ceduto", "difende"]);
    await click("[data-act=insist][data-id='0']");
    expect(moodAt("#th-0")).toBe("ascolta");
    write("#i-0", "ancora boh");
    await click("[data-act=send-insist][data-id='0']");
    expect([...document.querySelectorAll<HTMLElement>("#th-0 .cogilla")].map(c => c.dataset.mood)).toEqual(["difende", "furba"]);
    await click("[data-act=giveup][data-id='2']");
    expect(moodAt("#th-2")).toBe("furba");
  });

  it.each([[0, "furba"], [1, "ceduto"]])("in the review with %i found she looks %s", async (found, mood) => {
    await play({ reduceMotion: true, found }); await ask(); await flush();
    await click("[data-act=review]");
    expect(moodAt(".rev-hero")).toBe(mood);
    expect($(".miss .hl")!.textContent).toBe("«Terza frase.»");
  });

  it("carries the pose in the drawing itself, for images made without the stylesheet", () => {
    const shapes = cogillaShapes("ceduto");
    expect(shapes).toContain('transform="rotate(-150 72 92)"');
    expect(shapes.match(/opacity="1"/g)).toHaveLength(1);
    expect(shapes).toMatch(/data-for="ceduto" opacity="1"/);
  });

  it("setMood gives the same drawing as starting from that mood", () => {
    const make = (html: string) => { const d = document.createElement("div"); d.innerHTML = html; return d.firstElementChild as SVGElement; };
    const moved = make(cogilla("base", { small: true })), direct = make(cogilla("furba", { small: true }));
    setMood(moved, "furba");
    expect(moved.dataset.mood).toBe("furba");
    expect(moved.style.cssText).toBe(direct.style.cssText);
    const shown = (s: SVGElement) => [...s.querySelectorAll<SVGElement>(".c-mouth[opacity='1']")].map(m => m.dataset.for);
    expect(shown(moved)).toEqual(shown(direct));
  });
});

describe("movement", () => {
  it("moves only what is new when a sentence is chosen", async () => {
    await play(); await ask(); await flush();
    await click(`[data-s="0"]`);
    moved = [];
    await click(`[data-s="1"]`);
    expect(moved).toEqual([$(`[data-s="1"] .s-txt`), $(`[data-s="1"] .margin-tag`), $("#obj-1")]);
  });

  it("does not move the page again when the account menu opens", async () => {
    await play(); await ask(); await flush();
    moved = [];
    await click("[data-act=menu]");
    expect(moved).toEqual([]);
  });

  it("in the review, results wait until they are in view", async () => {
    await play(); await ask(); await flush();
    observe.mockClear();
    await click("[data-act=review]");
    const seen = observe.mock.calls.map(c => c[0]);
    expect(seen).toEqual([$(".fa .badge"), $(".catch .badge"), $(".miss .hl")]);
  });

  it("moves nothing with reduced motion", async () => {
    await play({ reduceMotion: true }); await ask(); await flush();
    await click(`[data-s="0"]`);
    await click("[data-act=review]");
    expect(moved).toEqual([]);
    expect(observe).not.toHaveBeenCalled();
  });
});
