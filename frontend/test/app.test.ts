import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Api, Generated, Progress, Review, WeekSummary } from "../src/api.js";
import { ApiError } from "../src/api.js";
import type { Auth } from "../src/auth.js";
import { createApp } from "../src/app.js";
import type { Creator } from "../src/creators.js";
import { PROGRESS } from "./progress.fixture.js";
import it_ from "../../design/i18n/it.json";

const quota = (left: number, max = 5) => ({ left, max, resetAt: "2026-11-11T23:00:00.000Z" });
const SENTENCES = ["Galileo puntò un cannocchiale.", "Ingrandiva mille volte.", "Il libro era in italiano.", "Chiamò le lune Medicee."];

function setup(opts: { logged?: boolean; consented?: boolean; privacyUpdated?: boolean; left?: number; max?: number; flash?: "loggedOut" | "deleted" | null; week?: WeekSummary; creators?: Creator[] } = {}) {
  document.body.innerHTML = `<div id="app"></div><div id="live"></div>`;
  const auth: Auth = {
    session: () => opts.logged === false ? null : { idToken: "tok", sub: "s", name: "Francesco Barbera", givenName: "Francesco", email: "f@example.com", exp: 9e9 },
    login: vi.fn(async () => {}), completeLogin: vi.fn(async () => false), logout: vi.fn(), takeFlash: () => opts.flash ?? null
  };
  const api = {
    me: vi.fn(async () => ({ consented: opts.consented ?? true, privacyUpdated: opts.privacyUpdated ?? false, quota: quota(opts.left ?? opts.max ?? 5, opts.max ?? 5), week: opts.week })),
    consent: vi.fn(async () => {}),
    privacySeen: vi.fn(async () => {}),
    generate: vi.fn(async (): Promise<Generated> => ({ status: "ok", sentences: SENTENCES, token: "t1", quota: quota((opts.left ?? 5) - 1) })),
    contest: vi.fn(async (_t: string, objections: { sentence: number; text: string }[]) => ({
      token: "t2",
      replies: objections.map(o => ({ sentence: o.sentence, concede: o.text.includes("latino"), reply: o.text.includes("latino") ? "Hai ragione." : "Sono sicura, perché sì.", attempt: 1, closed: o.text.includes("latino") }))
    })),
    insist: vi.fn(async (_t: string, sentence: number) => ({ token: "t3", reply: { sentence, concede: false, reply: "Resto della mia idea.", attempt: 2, closed: true } })),
    review: vi.fn(async (): Promise<Review> => REVIEW),
    progress: vi.fn(async (): Promise<Progress> => PROGRESS),
    deleteAccount: vi.fn(async () => {})
  } satisfies Api;
  const mem = new Map<string, string>();
  const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
  const app = createApp({ root: document.getElementById("app")!, live: document.getElementById("live")!, api, auth, reduceMotion: true, storage, creators: opts.creators,
    config: { apiUrl: "", cognitoDomain: "", clientId: "", redirectUri: "", privacyModel: "vendor/model-x", contactEmail: "privacy@example.com", dailyLimit: opts.max ?? 5 } });
  return { app, api, auth, storage };
}

const REVIEW: Review = {
  question: "Come ha fatto Galileo?", found: 1.5, total: 3, falseAlarms: 1, halves: 1, tip: "Diffida delle cifre.",
  items: [
    { kind: "falseAlarm", sentence: 0, text: SENTENCES[0]! },
    { kind: "catch", sentence: 1, text: SENTENCES[1]!, conceded: false, reasonRight: false, half: true, truth: "Circa 20 volte.", trick: "cifra" },
    { kind: "catch", sentence: 2, text: SENTENCES[2]!, conceded: true, reasonRight: true, half: false, truth: "In latino.", trick: "inventato" },
    { kind: "missed", sentence: 3, text: SENTENCES[3]!, truth: "Fonte vera.", how: "Il <b>titolo</b> la smentisce.", trick: "fonte" }
  ]
};

const $ = (s: string) => document.querySelector<HTMLElement>(s);
const $$ = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
const flush = () => new Promise(r => setTimeout(r, 0));
const text = () => document.getElementById("app")!.textContent!.replace(/\s+/g, " ");
function type(sel: string, value: string) {
  const el = $(sel) as HTMLTextAreaElement; el.value = value; el.dispatchEvent(new Event("input", { bubbles: true }));
}
function submit(form: string) { $(`[data-form=${form}]`)!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); }

async function toAnswer(ctx = setup()) {
  await ctx.app.start();
  type("#q", "Come ha fatto Galileo?");
  submit("ask"); await flush();
  return ctx;
}

beforeEach(() => { history.replaceState(null, "", "/"); });

describe("landing and account", () => {
  it("logged out: name, tagline and Google as the only action, no email/password", async () => {
    const { app, auth } = setup({ logged: false });
    await app.start();
    // the tagline is the two-part H1 (second part highlighted), the name sits above it
    expect($("h1")!.textContent).toBe("L’AI che sbaglia apposta. Tu la smascheri.");
    expect($("h1 .r")!.textContent).toBe("Tu la smascheri.");
    expect($(".l-name")!.textContent).toBe("Cogilla");
    expect($$("button").map(b => b.textContent!.trim())).toEqual(["Continua con Google", "Continua con Google"]);
    expect($$("input")).toHaveLength(0);
    $("[data-act=google]")!.click();
    expect(auth.login).toHaveBeenCalled();
  });
  it("shows the logged-out and deleted toasts", async () => {
    let c = setup({ logged: false, flash: "loggedOut" }); await c.app.start();
    expect($(".toast")!.textContent).toContain("Hai chiuso la sessione. A presto.");
    c = setup({ logged: false, flash: "deleted" }); await c.app.start();
    expect($(".toast")!.textContent).toContain("Account eliminato.");
  });
  it("first sign-in requires the single consent checkbox; links go to #termini; no date of birth", async () => {
    const { app, api } = setup({ consented: false });
    await app.start();
    expect(text()).toContain("Ciao Francesco, sono Cogilla!");
    expect($$("input")).toHaveLength(1);
    expect($$("input[type=date]")).toHaveLength(0);
    expect($$(".check a").map(a => a.getAttribute("href"))).toEqual(["#termini", "#privacy"]);
    submit("consent"); await flush();
    expect($("#consent-err")!.textContent).toContain("Spunta la casella per continuare.");
    expect($("#consent")!.getAttribute("aria-invalid")).toBe("true");
    expect(api.consent).not.toHaveBeenCalled();
    ($("#consent") as HTMLInputElement).checked = true;
    submit("consent"); await flush();
    expect(api.consent).toHaveBeenCalled();
    expect($("#q")).not.toBeNull();
  });
  it("logout and delete account go through auth with the right landing state", async () => {
    const { app, api, auth } = setup();
    await app.start();
    $("[data-act=menu]")!.click();
    $("[data-act=logout]")!.click();
    expect(auth.logout).toHaveBeenCalledWith("loggedOut");
    $("[data-act=ask-delete]")!.click();
    expect($("#del-h")!.textContent).toBe("Eliminare l’account?");
    $("[data-act=confirm-delete]")!.click(); await flush();
    expect(api.deleteAccount).toHaveBeenCalled();
    expect(auth.logout).toHaveBeenCalledWith("deleted");
  });
});

describe("ask", () => {
  it("empty textarea with placeholder hint only; counter uses domande", async () => {
    const { app } = setup({ left: 4 });
    await app.start();
    const q = $("#q") as HTMLTextAreaElement;
    expect(q.value).toBe("");
    expect(q.placeholder).toMatch(/^Es\. /);
    expect($$(".chip, select, input[type=radio]")).toHaveLength(0);
    expect($(".counter")!.textContent).toContain("4 domande su 5 rimaste oggi");
    expect(document.body.innerHTML.toLowerCase()).not.toContain("credit");
    submit("ask"); await flush();
    expect($("#q-err")!.textContent).toContain("Scrivi prima la tua domanda.");
  });
  it("rephrase and refused are separate states and show that nothing was charged", async () => {
    const { app, api } = setup({ left: 3 });
    await app.start();
    api.generate.mockResolvedValueOnce({ status: "rephrase", quota: quota(3) } as never);
    type("#q", "Meglio mare o montagna?"); submit("ask"); await flush();
    expect(text()).toContain("Prova a riformularla");
    expect(text()).toContain("Nessuna domanda scalata: ne hai ancora 3 su 5 oggi.");
    api.generate.mockResolvedValueOnce({ status: "refused", quota: quota(3) } as never);
    submit("ask"); await flush();
    expect(text()).toContain("Di questo Cogilla non parla");
    expect(text()).not.toContain("Prova a riformularla");
    expect(text()).toContain("Nessuna domanda scalata");
  });
  it("a question about self-harm shows helplines, not a refusal", async () => {
    const { app, api } = setup({ left: 3 });
    await app.start();
    api.generate.mockResolvedValueOnce({ status: "self_harm", quota: quota(3) } as never);
    type("#q", "x"); submit("ask"); await flush();
    expect($$(".support a").map(a => a.getAttribute("href"))).toEqual(["tel:19696", "tel:0223272327", "tel:112"]);
    expect(text()).toContain("Se stai male, parlane con qualcuno");
    expect(text()).not.toContain("Di questo Cogilla non parla");
    expect(document.activeElement).toBe($("#q-notice"));
  });
  it("at 0 domande the textarea is disabled and the reset time is shown", async () => {
    const { app } = setup({ left: 0 });
    await app.start();
    expect(($("#q") as HTMLTextAreaElement).disabled).toBe(true);
    expect(($("#q") as HTMLTextAreaElement).placeholder).toBe("Torna dopo mezzanotte");
    expect(text()).toContain("Ne hai di nuovo 5 a mezzanotte (ora italiana).");
  });
  it("a 429 from the server switches to the 0-domande state; a 502 shows retry", async () => {
    const { app, api } = setup({ left: 2 });
    await app.start();
    api.generate.mockRejectedValueOnce(new ApiError(502, "generation_failed", { quota: quota(2) }));
    type("#q", "x"); submit("ask"); await flush();
    expect(text()).toContain("La domanda non ti è stata scalata.");
    api.generate.mockRejectedValueOnce(new ApiError(429, "quota_exhausted", { quota: quota(0) }));
    submit("ask"); await flush();
    expect(($("#q") as HTMLTextAreaElement).disabled).toBe(true);
  });
});

describe("answer, contest and lock", () => {
  it("renders sentences as toggle buttons with the 'errori voluti' badge and no error count", async () => {
    await toAnswer();
    expect(text()).toContain("Contiene errori voluti");
    expect($$(".s-btn")).toHaveLength(4);
    const b = $("[data-s='1']")!; b.click();
    expect($("[data-s='1']")!.getAttribute("aria-pressed")).toBe("true");
    expect(text()).toContain("Dubbio");
    $("[data-s='1']")!.click();
    expect($("[data-s='1']")!.getAttribute("aria-pressed")).toBe("false");
  });
  it("Contesta without marks shows a message; empty reason blocks sending", async () => {
    const { api } = await toAnswer();
    $("[data-act=contest]")!.click();
    expect(text()).toContain("Scegli almeno una frase prima di contestare.");
    $("[data-s='1']")!.click();
    $("[data-act=contest]")!.click(); await flush();
    expect($("#e-1")).not.toBeNull();
    expect(api.contest).not.toHaveBeenCalled();
  });
  it("after the first Contesta the answer locks: no sentence buttons, lock hint, only defence/review actions", async () => {
    const { api } = await toAnswer();
    $("[data-s='1']")!.click(); type("#t-1", "Troppo");
    $("[data-s='2']")!.click(); type("#t-2", "Era in latino");
    $("[data-act=contest]")!.click(); await flush();
    expect(api.contest).toHaveBeenCalledWith("t1", [{ sentence: 1, text: "Troppo" }, { sentence: 2, text: "Era in latino" }]);
    expect($$(".s-btn")).toHaveLength(0);
    expect($$(".s-static")).toHaveLength(4);
    expect(text()).toContain("Non puoi più scegliere altre frasi.");
    expect($("[data-act=contest]")).toBeNull();
    expect(text()).toContain("Ha ceduto");
    expect(text()).toContain("Si difende");
    expect(text()).toContain("Ti resta 1 tentativo");
  });
  it("insist once, then the sentence is closed", async () => {
    const { api } = await toAnswer();
    $("[data-s='1']")!.click(); type("#t-1", "Troppo");
    $("[data-act=contest]")!.click(); await flush();
    $("[data-act=insist][data-id='1']")!.click();
    $("[data-act=send-insist]")!.click(); await flush();
    expect($("#ie-1")).not.toBeNull();
    type("#i-1", "Galileo scrive 20 volte");
    $("[data-act=send-insist]")!.click(); await flush();
    expect(api.insist).toHaveBeenCalledWith("t2", 1, "Galileo scrive 20 volte");
    expect(text()).toContain("Discussione chiusa: tentativi finiti");
    expect($("[data-act=insist]")).toBeNull();
    expect(text()).toContain("Hai finito. Vediamo com’è andata.");
  });
  it("give up closes the sentence without a call", async () => {
    const { api } = await toAnswer();
    $("[data-s='1']")!.click(); type("#t-1", "Troppo");
    $("[data-act=contest]")!.click(); await flush();
    $("[data-act=giveup][data-id='1']")!.click();
    expect(text()).toContain("Discussione chiusa: hai lasciato stare");
    expect(api.insist).not.toHaveBeenCalled();
  });
  it("unsent reasons are never sent: going to review sends only the token", async () => {
    const { api } = await toAnswer();
    $("[data-s='1']")!.click(); type("#t-1", "Motivo mai inviato");
    $("[data-act=review]")!.click(); await flush();
    expect(api.contest).not.toHaveBeenCalled();
    expect(api.review).toHaveBeenCalledWith("t1");
  });
  it("a failed contest unlocks again and offers a retry", async () => {
    const { api } = await toAnswer();
    api.contest.mockRejectedValueOnce(new ApiError(502, "defence_failed"));
    $("[data-s='1']")!.click(); type("#t-1", "Troppo");
    $("[data-act=contest]")!.click(); await flush();
    expect($$(".s-btn")).toHaveLength(4);
    expect(text()).toContain("Invio non riuscito");
    expect(text()).toContain("Cogilla non ha ricevuto niente. Riprova tra poco.");
    expect(text()).not.toContain("La domanda non ti è stata scalata");
    $("[data-act=retry-action]")!.click(); await flush();
    expect(api.contest).toHaveBeenCalledTimes(2);
    expect($$(".s-btn")).toHaveLength(0);
  });
});

describe("review", () => {
  it("shows decimal score, half point badge and note, missed errors, tricks, tip and Nuova domanda", async () => {
    await toAnswer();
    $("[data-act=review]")!.click(); await flush();
    expect($(".score .good .big")!.textContent).toBe("1,5/3");
    expect(text()).toContain("½ Vale mezzo");
    expect(text()).toContain("Frase scelta bene, motivo sbagliato");
    expect(text()).toContain("½ Frase scelta bene ma motivo sbagliato: vale mezzo.");
    expect(text()).toContain("Errore sfuggito");
    expect(text()).toContain("Fonte vera.");
    // How it could have been noticed: escaped, and left out when the server did not send it.
    expect(text()).toContain("Come accorgerseneIl <b>titolo</b> la smentisce.");
    expect($$(".truth").map(b => b.textContent!.includes("Come accorgersene"))).toEqual([false, false, true]);
    expect(text()).toContain("Trucco: fonte falsa");
    expect(text()).toContain("Trucco: data o cifra sbagliata");
    expect(text()).toContain("1 falso allarme");
    expect($("#rem-h")!.textContent).toContain("Da ricordare");
    expect($$(".r-item")).toHaveLength(4);
    $("[data-act=new]")!.click();
    expect(($("#q") as HTMLTextAreaElement).value).toBe("");
  });
  it("review-uncontested: 0/n, all missed, no false alarms", async () => {
    const { api } = await toAnswer();
    api.review.mockResolvedValueOnce({ ...REVIEW, found: 0, falseAlarms: 0, halves: 0,
      items: REVIEW.items.filter(i => i.kind !== "falseAlarm").map(i => ({ kind: "missed", sentence: i.sentence, text: i.text, truth: "x", trick: "cifra" })) as Review["items"] });
    $("[data-act=review]")!.click(); await flush();
    expect($(".score .good .big")!.textContent).toBe("0/3");
    expect(text()).toContain("Nessun falso allarme");
    expect($$(".r-item.miss")).toHaveLength(3);
    expect(text()).not.toContain("Vale mezzo");
  });
});

describe("creators in the footer", () => {
  it("names both creators, on the landing and on the privacy page", async () => {
    await setup({ logged: false }).app.start();
    const line = () => $(".foot .makers")!.textContent!.replace(/\s+/g, " ");
    expect($$(".foot .maker").map(e => e.textContent)).toEqual(["Stefano Lupicano", "Francesco Barbera"]);
    expect(line()).toBe("Cogilla è stata cresciuta da Stefano Lupicano e Francesco Barbera");
    $("[data-act=privacy]")!.click();
    expect(line()).toBe("Cogilla è stata cresciuta da Stefano Lupicano e Francesco Barbera");
  });
  it("a name with an email opens a new message, a name without one is plain text", async () => {
    await setup({ logged: false, creators: [{ name: "Ada", email: "ada@example.com" }, { name: "Bea", email: "" }] }).app.start();
    expect($$(".foot .makers a").map(a => [a.textContent, a.getAttribute("href"), a.getAttribute("aria-label")]))
      .toEqual([["Ada", "mailto:ada@example.com", "Scrivi un’email a Ada"]]);
    expect($("span.maker")!.textContent).toBe("Bea");
  });
});

describe("what Cogilla is", () => {
  const body = () => $(".about")!.textContent!.replace(/\s+/g, " ").trim();
  it("the landing and the page opened from the footer carry the same explanation", async () => {
    await setup({ logged: false, max: 20 }).app.start();
    const onLanding = body();
    expect(onLanding).toContain("Hai 20 domande al giorno.");
    expect($$(".about h3")).toHaveLength(4);
    expect($(".about h3")!.textContent).toBe("Perché un’AI sbaglia");
    expect(onLanding).toContain("allucinazioni");
    expect(onLanding).toContain(it_["review.how"] + it_["about.review.how"]);
    document.documentElement.scrollTop = 5000;
    $(".foot [data-act=about]")!.click();
    expect(document.documentElement.scrollTop).toBe(0);
    expect($("h1")!.textContent).toBe("Cos’è Cogilla");
    expect(location.hash).toBe("#cos-e-cogilla");
    expect(body()).toBe(onLanding);
    expect($$(".about h2")).toHaveLength(4);
    expect($(".foot [aria-current=page]")!.textContent).toBe("Cos’è Cogilla");
    $("[data-act=back]")!.click();
    expect($(".hero")).not.toBeNull();
    expect(location.hash).toBe("");
  });
  it("every trick has an example with its wrong part marked", async () => {
    await setup({ logged: false }).app.start();
    expect($$(".about-tricks dt").map(e => e.textContent)).toEqual(["inventato", "generalizzazione", "cifra", "causa", "fonte"].map(k => (it_ as Record<string, string>)["trick." + k]));
    expect($$(".about-tricks mark")).toHaveLength(5);
  });
  it("its address opens it directly, signed out or signed in", async () => {
    history.replaceState(null, "", "/#cos-e-cogilla");
    await setup({ logged: false }).app.start();
    expect($("h1")!.textContent).toBe("Cos’è Cogilla");
    await setup().app.start();
    expect($("h1")!.textContent).toBe("Cos’è Cogilla");
    expect($("[data-act=google]")).toBeNull();
  });
  it("opened from the account menu during an answer, going back finds the answer, even through privacy", async () => {
    await toAnswer();
    $("[data-act=menu]")!.click(); $(".menu [data-act=about]")!.click();
    expect($(".about")).not.toBeNull();
    $(".about [data-act=privacy]")!.click(); $("[data-act=back]")!.click();
    expect($$(".sentences .s-btn")).toHaveLength(SENTENCES.length);
  });
});

describe("privacy and i18n", () => {
  it("privacy page names OpenRouter, fills {model} and {email}, and has #termini", async () => {
    const { app } = setup({ logged: false });
    await app.start();
    $("[data-anchor=termini]")!.click();
    expect(text()).toContain("OpenRouter");
    expect($("code")!.textContent).toBe("vendor/model-x");
    expect($("a[href='mailto:privacy@example.com']")).not.toBeNull();
    expect($("#termini")!.textContent).toBe("Termini");
    expect(document.activeElement?.id).toBe("termini");
    expect(text()).toContain("Il tuo account Google (nome, email, identificativo), quando hai accettato i termini, quante domande hai usato oggi e i risultati dei tuoi round");
    expect(text()).toContain("Sono solo numeri");
  });
  it("every catalogue key used by the screens exists in it.json", () => {
    const src = ["app", "about", "progress", "pagella"].map(f => readFileSync(join(process.cwd(), `src/${f}.ts`), "utf8")).join("\n");
    const keys = [...src.matchAll(/T\("([a-zA-Z.]+[a-zA-Z0-9])"/g)].map(m => m[1]!);
    const prefixes = [...src.matchAll(/T\("([a-z.]+\.)"\s*\+/g)].map(m => m[1]!);
    expect(keys.length).toBeGreaterThan(50);
    for (const k of keys) expect(it_, k).toHaveProperty([k]);
    for (const p of prefixes) expect(Object.keys(it_).some(k => k.startsWith(p)), p).toBe(true);
    expect(JSON.stringify(it_).toLowerCase()).not.toContain("credit");
  });
});

describe("functional review fixes", () => {
  it("if /me fails at start: error with retry, not 'Domande finite per oggi'", async () => {
    const { app, api } = setup({ left: 4 });
    api.me.mockRejectedValueOnce(new ApiError(0, "network"));
    await app.start();
    expect(text()).toContain("Account non caricato");
    expect(text()).not.toContain("Domande finite per oggi");
    expect(($("#q") as HTMLTextAreaElement).disabled).toBe(true);
    expect(($("#q") as HTMLTextAreaElement).placeholder).not.toBe("Torna dopo mezzanotte");
    $("[data-act=retry-load]")!.click(); await flush();
    expect(api.me).toHaveBeenCalledTimes(2);
    expect(($("#q") as HTMLTextAreaElement).disabled).toBe(false);
    expect($(".counter")!.textContent).toContain("4 domande su 5 rimaste oggi");
  });
  it("if saving consent fails: visible error, and the user can retry", async () => {
    const { app, api } = setup({ consented: false });
    await app.start();
    api.consent.mockRejectedValueOnce(new ApiError(500, "internal"));
    ($("#consent") as HTMLInputElement).checked = true;
    submit("consent"); await flush();
    expect($("#consent-save-err")!.textContent).toContain("Salvataggio non riuscito. Riprova.");
    expect($("#consent-save-err")!.getAttribute("role")).toBe("alert");
    expect(($("[data-form=consent] button[type=submit]") as HTMLButtonElement).disabled).toBe(false);
    submit("consent"); await flush();
    expect(api.consent).toHaveBeenCalledTimes(2);
    expect($("#q")).not.toBeNull();
  });
  it("interpolates the real daily limit ({max}) on landing, 0-domande and terms", async () => {
    let c = setup({ logged: false, max: 3 }); await c.app.start();
    expect(text()).toContain("Gratis. 3 domande al giorno.");
    $("[data-anchor=termini]")!.click();
    expect(text()).toContain("hai 3 domande al giorno.");
    history.replaceState(null, "", "/");
    c = setup({ left: 0, max: 4 }); await c.app.start();
    expect(text()).toContain("Ne hai di nuovo 4 a mezzanotte");
    expect(document.body.innerHTML).not.toContain("{max}");
  });
  it("shows one dot per domanda only while they fit in the header", async () => {
    let c = setup({ left: 4 }); await c.app.start();
    expect(document.querySelectorAll(".counter .dots i")).toHaveLength(5);
    c = setup({ left: 19, max: 20 }); await c.app.start();
    expect($(".counter .dots")).toBeNull();
    expect($(".counter")!.textContent).toContain("19/20 oggi");
  });
  it("privacy says we store when the terms were accepted", async () => {
    const { app } = setup({ logged: false }); await app.start();
    $("[data-act=privacy]")!.click();
    expect(text()).toContain("quando hai accettato i termini");
  });
  it("a generate failure says 'non scalata' only when the server returned the quota", async () => {
    const { app, api } = setup({ left: 2 });
    await app.start();
    api.generate.mockRejectedValueOnce(new ApiError(500, "generation_failed_unrefunded"));
    type("#q", "x"); submit("ask"); await flush(); await flush();
    expect(text()).not.toContain("La domanda non ti è stata scalata");
    expect(text()).toContain("controlla il contatore");
    expect(api.me).toHaveBeenCalledTimes(2); // counter refreshed from the server
    api.generate.mockRejectedValueOnce(new ApiError(500, "generation_failed", { quota: quota(2) }));
    submit("ask"); await flush();
    expect(text()).toContain("La domanda non ti è stata scalata");
  });
  it("review failure uses its own error copy and retries", async () => {
    const { api } = await toAnswer();
    api.review.mockRejectedValueOnce(new ApiError(502, "x"));
    $("[data-act=review]")!.click(); await flush();
    expect(text()).toContain("Qualcosa è andato storto");
    expect(text()).not.toContain("La domanda non ti è stata scalata");
    $("[data-act=retry-review]")!.click(); await flush();
    expect($(".score")).not.toBeNull();
  });
  it("delete failure keeps the dialog open with its own error and allows retry", async () => {
    const { app, api, auth } = setup();
    await app.start();
    api.deleteAccount.mockRejectedValueOnce(new ApiError(500, "delete_failed"));
    $("[data-act=menu]")!.click(); $("[data-act=ask-delete]")!.click();
    $("[data-act=confirm-delete]")!.click(); await flush();
    expect($("#del-err")!.textContent).toContain("Eliminazione non riuscita. Riprova tra poco.");
    expect(text()).not.toContain("La domanda non ti è stata scalata");
    expect(auth.logout).not.toHaveBeenCalled();
    $("[data-act=confirm-delete]")!.click(); await flush();
    expect(auth.logout).toHaveBeenCalledWith("deleted");
  });
});

describe("security review fixes (single-use tokens, model cap)", () => {
  it("generate at the model cap shows its own notice and that nothing was charged", async () => {
    const { app, api } = setup({ left: 3 });
    await app.start();
    api.generate.mockRejectedValueOnce(new ApiError(429, "model_limit", { quota: quota(3) }));
    type("#q", "x"); submit("ask"); await flush();
    expect(text()).toContain("Cogilla ha parlato abbastanza per oggi");
    expect($("#q-notice .nocharge")!.textContent!.trim()).toBe(it_["ask.notCharged.short"]);
    expect(text()).not.toContain("ne hai ancora");
    expect(text()).not.toContain("Domande finite per oggi");
  });
  it("after a failed Contesta the retry uses the fresh token the server handed back", async () => {
    const { api } = await toAnswer();
    api.contest.mockRejectedValueOnce(new ApiError(502, "defence_failed", { token: "t1-fresh" }));
    $("[data-s='1']")!.click(); type("#t-1", "Troppo");
    $("[data-act=contest]")!.click(); await flush();
    $("[data-act=retry-action]")!.click(); await flush();
    expect(api.contest.mock.calls[1]![0]).toBe("t1-fresh");
  });
  it("Contesta at the model cap shows the limit notice instead of a generic error", async () => {
    const { api } = await toAnswer();
    api.contest.mockRejectedValueOnce(new ApiError(429, "model_limit", { token: "t1-fresh" }));
    $("[data-s='1']")!.click(); type("#t-1", "Troppo");
    $("[data-act=contest]")!.click(); await flush();
    expect(text()).toContain("Cogilla ha parlato abbastanza per oggi");
    expect(text()).not.toContain("Invio non riuscito");
    $("[data-act=review]")!.click(); await flush();
    expect(api.review).toHaveBeenCalledWith("t1-fresh");
  });
  it("says when the AI budget ran out, that nothing was charged, and when it starts again if the server knows", async () => {
    const { app, api } = setup({ left: 3 });
    await app.start();
    api.generate.mockRejectedValueOnce(new ApiError(503, "ai_budget", { quota: quota(3), resumes: "2027-01-04" }));
    type("#q", "x"); submit("ask"); await flush();
    expect(text()).toContain("Cogilla è in pausa");
    expect(text()).toContain("Si riparte lunedì 4 gennaio.");
    expect($("#q-notice .nocharge")!.textContent!.trim()).toBe(it_["ask.notCharged.short"]);
    expect(text()).not.toContain("Qualcosa è andato storto");
    api.generate.mockRejectedValueOnce(new ApiError(503, "ai_budget", { quota: quota(3) }));
    submit("ask"); await flush();
    expect(text()).toContain("Riprova nei prossimi giorni.");
  });
  it("when the AI budget runs out during a round, the player can still go to the review", async () => {
    const { api } = await toAnswer();
    api.contest.mockRejectedValueOnce(new ApiError(503, "ai_budget", { token: "t1-fresh", resumes: "2027-01-04" }));
    $("[data-s='1']")!.click(); type("#t-1", "Troppo");
    $("[data-act=contest]")!.click(); await flush();
    expect(text()).toContain("Si riparte lunedì 4 gennaio. Intanto puoi vedere com’è andata.");
    $("[data-act=review]")!.click(); await flush();
    expect(api.review).toHaveBeenCalledWith("t1-fresh");
  });
  it("delete copy says the day counter stays, without name or email", async () => {
    const { app } = setup(); await app.start();
    $("[data-act=menu]")!.click(); $("[data-act=ask-delete]")!.click();
    expect($("#del-b")!.textContent).toContain("Resta solo il numero di domande usate oggi, senza nome né email");
  });
});

describe("R1: 403 identity_unavailable vs 401", () => {
  const forbidden = () => new ApiError(403, "identity_unavailable", { error: "identity_unavailable" });
  const blockedScreen = () => {
    expect($("h1")!.textContent).toBe(it_["identity.title"]);
    expect(text()).toContain(it_["identity.body"]);
    expect($$("#main button").map(b => b.textContent!.trim())).toEqual([it_["blocked.logout"]]);
  };
  it("403 identity_unavailable on /me: no login, error and a single sign-out way out", async () => {
    const { app, api, auth } = setup();
    api.me.mockRejectedValue(forbidden());
    await app.start(); await flush();
    expect(auth.login).not.toHaveBeenCalled();
    blockedScreen();
    expect($(".avatar")).toBeNull();
    $("[data-act=logout]")!.click();
    expect(auth.logout).toHaveBeenCalledWith("loggedOut");
    expect(auth.login).not.toHaveBeenCalled();
  });
  it("403 identity_unavailable on any later call (generate, contest, review, delete) never calls login", async () => {
    for (const act of ["generate", "contest", "review", "deleteAccount"] as const) {
      const ctx = setup();
      if (act === "generate") { await ctx.app.start(); ctx.api.generate.mockRejectedValueOnce(forbidden()); type("#q", "Domanda?"); submit("ask"); await flush(); }
      else if (act === "deleteAccount") { await ctx.app.start(); ctx.api.deleteAccount.mockRejectedValueOnce(forbidden()); $("[data-act=menu]")!.click(); $("[data-act=ask-delete]")!.click(); $("[data-act=confirm-delete]")!.click(); await flush(); }
      else {
        await toAnswer(ctx);
        if (act === "contest") ctx.api.contest.mockRejectedValueOnce(forbidden()); else ctx.api.review.mockRejectedValueOnce(forbidden());
        if (act === "contest") { $("[data-s='1']")!.click(); type("#t-1", "Troppo"); }
        $(`[data-act=${act}]`)!.click(); await flush();
      }
      expect(ctx.auth.login, act).not.toHaveBeenCalled();
      expect(ctx.auth.logout, act).not.toHaveBeenCalled();
      blockedScreen();
    }
  });
  it("401 redirects to sign-in once; a second 401 before /me succeeds shows an error instead of looping", async () => {
    const { app, api, auth, storage } = setup();
    api.me.mockRejectedValue(new ApiError(401, "unauthorized"));
    await app.start(); await flush();
    expect(auth.login).toHaveBeenCalledTimes(1);
    // back from Cognito, same session: still 401
    await app.start(); await flush();
    expect(auth.login).toHaveBeenCalledTimes(1);
    expect($("h1")!.textContent).toBe(it_["session.error.title"]);
    expect(text()).toContain(it_["session.error.body"]);
    expect($$("#main button").map(b => b.textContent!.trim())).toEqual([it_["blocked.logout"]]);
    $("[data-act=logout]")!.click();
    expect(auth.logout).toHaveBeenCalledWith("loggedOut");
    expect(storage.getItem("da.reauth")).toBeNull();
  });
  it("a successful /me resets the guard, so a later expiry (401) still redirects to sign-in", async () => {
    const { app, api, auth } = setup();
    api.me.mockRejectedValueOnce(new ApiError(401, "unauthorized"));
    await app.start(); await flush();
    await app.start(); await flush(); // sign-in worked: /me ok
    expect($("#q")).not.toBeNull();
    api.generate.mockRejectedValueOnce(new ApiError(401, "unauthorized"));
    type("#q", "Domanda?"); submit("ask"); await flush();
    expect(auth.login).toHaveBeenCalledTimes(2);
  });
  it("a plain 403 without identity_unavailable is not treated as an auth failure", async () => {
    const { app, api, auth } = setup();
    api.me.mockRejectedValueOnce(new ApiError(403, "forbidden"));
    await app.start(); await flush();
    expect(auth.login).not.toHaveBeenCalled();
    expect($("h1")!.textContent).not.toBe(it_["identity.title"]);
  });
});

describe("copy review 12/11/2026: singular keys, insist empty error, short no-charge note", () => {
  it("the catalogue has the four new keys with the designer's wording", () => {
    expect(it_).toMatchObject({
      "header.left.aria.one": "1 domanda su {max} rimasta oggi",
      "review.left.one": "Ti resta 1 domanda oggi.",
      "defence.insist.empty": "Scrivi il motivo, oppure annulla.",
      "ask.notCharged.short": "Nessuna domanda scalata.",
      "review.reasonOther": "Frase scelta bene, motivo sbagliato",
      "review.halfNote": "Frase scelta bene ma motivo sbagliato: vale mezzo."
    });
    // 162 approved keys, plus the progress page, the pagella, the privacy notice, the helplines, the creators and the explanation
    expect(Object.keys(it_)).toHaveLength(300);
  });
  it("header aria uses the singular at 1 domanda left and the plural otherwise", async () => {
    await setup({ left: 1 }).app.start();
    expect($(".counter .sr-only")!.textContent).toBe("1 domanda su 5 rimasta oggi");
    await setup({ left: 2 }).app.start();
    expect($(".counter .sr-only")!.textContent).toBe("2 domande su 5 rimaste oggi");
  });
  it("review hint uses review.left.one at 1 domanda left", async () => {
    const ctx = setup({ left: 2 });
    await toAnswer(ctx); // generate leaves 1
    $("[data-act=review]")!.click(); await flush();
    expect(text()).toContain("Ti resta 1 domanda oggi.");
    const ctx2 = setup({ left: 3 });
    await toAnswer(ctx2); // leaves 2
    $("[data-act=review]")!.click(); await flush();
    expect(text()).not.toContain("Ti resta 1 domanda oggi.");
    expect(text()).toContain(it_["review.left"].replace("{n}", "2"));
  });
  it("an empty insist shows defence.insist.empty, not the objection error", async () => {
    const { api } = await toAnswer();
    $("[data-s='1']")!.click(); type("#t-1", "Troppo");
    $("[data-act=contest]")!.click(); await flush();
    $("[data-act=insist][data-id='1']")!.click();
    $("[data-act=send-insist]")!.click(); await flush();
    expect($("#ie-1")!.textContent!.trim()).toBe(it_["defence.insist.empty"]);
    expect(text()).not.toContain(it_["answer.objection.empty"]);
    expect(api.insist).not.toHaveBeenCalled();
  });
});

describe("Cogilla visual identity", () => {
  it("the landing headline keys are the approved tagline split in two, with no new wording", () => {
    expect(it_["landing.headline.1"]).toBe("L’AI che sbaglia apposta.");
    expect(it_["landing.headline.2"]).toBe("Tu la smascheri.");
    expect(`${it_["landing.headline.1"]} ${it_["landing.headline.2"]}`).toBe(it_["app.tagline"]);
    expect(it_["app.tagline"]).toBe("L’AI che sbaglia apposta. Tu la smascheri.");
  });
  it("fonts are self-hosted (Radio Canada Big, Source Code Pro) with no CDN and no faces of the earlier identities", () => {
    const css = readFileSync(join(process.cwd(), "src/styles.css"), "utf8");
    const faces = [...css.matchAll(/@font-face\{font-family:"([^"]+)";src:url\(([^)]+)\)/g)].map(m => [m[1]!, m[2]!] as const);
    expect(new Set(faces.map(f => f[0]))).toEqual(new Set(["Radio Canada Big", "Source Code Pro"]));
    expect(faces).toHaveLength(6);
    for (const [, url] of faces) {
      expect(url).toMatch(/^fonts\/[a-z0-9-]+\.woff2$/);
      expect(() => readFileSync(join(process.cwd(), "src", url))).not.toThrow();
    }
    expect(css).not.toMatch(/https?:\/\//);
    expect(css).not.toMatch(/Bricolage|Literata|--marker|navy|Anton|Archivo|Source Serif/i);
  });
  it("marked sentences carry a label with text, not colour alone", async () => {
    await toAnswer();
    $("[data-s='2']")!.click();
    const btn = $("[data-s='2']")!;
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    expect(btn.querySelector(".s-txt")!.textContent).toBe(SENTENCES[2]);
    expect(btn.querySelector(".mark.margin-tag .mark-t")!.textContent).toBe(it_["answer.marked"]);
  });
  it("the review score shows found and total, still read as one value", async () => {
    await toAnswer();
    $("[data-act=review]")!.click(); await flush();
    expect($(".score .good .big")!.textContent).toBe("1,5/3");
    expect($(".score .good .big small")!.textContent).toBe("/3");
    expect($(".r-q")!.textContent).toBe("«Come ha fatto Galileo?»");
  });
  it("the old name is gone: the app is called Cogilla in the catalogue, the page title and the header", async () => {
    expect(it_["app.name"]).toBe("Cogilla");
    expect(JSON.stringify(it_)).not.toMatch(/Deficienza|D\.A\./);
    expect(readFileSync(join(process.cwd(), "index.html"), "utf8")).toContain("<title>Cogilla</title>");
    await setup().app.start();
    expect($(".brand-name")!.textContent).toBe("Cogilla");
    expect(document.title).toBe("Cogilla");
  });
  it("Cogilla's expression follows the defence: thinking while pending, defending, conceding", async () => {
    const { api } = await toAnswer();
    expect($(".ai-head .cogilla")!.dataset.mood).toBe("base");
    $("[data-s='1']")!.click(); type("#t-1", "Troppo");
    $("[data-s='2']")!.click(); type("#t-2", "Era in latino");
    let release!: () => void;
    const gate = new Promise<void>(r => (release = r));
    const reply = api.contest.getMockImplementation()!;
    api.contest.mockImplementationOnce(async (t, o) => { await gate; return reply(t, o); });
    $("[data-act=contest]")!.click();
    expect($$("#th-1 .cogilla").map(m => m.dataset.mood)).toEqual(["pensa"]);
    release(); await flush(); await flush();
    expect($$("#th-1 .cogilla").map(m => m.dataset.mood)).toEqual(["difende"]);
    expect($$("#th-2 .cogilla").map(m => m.dataset.mood)).toEqual(["ceduto"]);
    // decorative: the verdict is also written next to her
    expect($$(".cogilla").every(m => m.getAttribute("aria-hidden") === "true")).toBe(true);
    expect($("#th-1")!.textContent).toContain(it_["defence.defends"]);
    expect($("#th-2")!.textContent).toContain(it_["defence.conceded"]);
  });
  it("the Google sign-in is one of our own buttons, without Google's logo", async () => {
    const { app } = setup({ logged: false });
    await app.start();
    const btn = $("[data-act=google]")!;
    expect(btn.className).toBe("btn btn-accent");
    expect(btn.innerHTML).not.toMatch(/#4285F4|#EA4335/);
  });
  it("the landing example marks the wrong part of the sentence", async () => {
    const { app } = setup({ logged: false });
    await app.start();
    expect(it_["landing.demo.sentence"]).toContain(it_["landing.demo.wrong"]);
    expect($(".demo mark")!.textContent).toBe(it_["landing.demo.wrong"]);
    expect($(".demo .sentence")!.textContent).toBe(it_["landing.demo.sentence"]);
  });
});

describe("notice of a new privacy text", () => {
  it("comes before the question for users who accepted an earlier text, links to privacy, and goes away", async () => {
    const { app, api } = setup({ privacyUpdated: true });
    await app.start();
    expect($("h1")!.textContent).toBe(it_["news.title"]);
    expect(text()).toContain("Mai le tue domande");
    $("[data-act=privacy]")!.click();
    expect($("h1")!.textContent).toBe("Privacy");
    $("[data-act=back]")!.click();
    $("[data-act=news-seen]")!.click();
    expect(api.privacySeen).toHaveBeenCalledTimes(1);
    expect(api.consent).not.toHaveBeenCalled();
    expect($("#q")).not.toBeNull();
  });
  it("a failed save does not block the game; new users see the consent instead", async () => {
    const { app, api } = setup({ privacyUpdated: true });
    api.privacySeen.mockRejectedValueOnce(new ApiError(0, "network"));
    await app.start();
    $("[data-act=news-seen]")!.click(); await flush();
    expect($("#q")).not.toBeNull();
    await setup({ consented: false, privacyUpdated: true }).app.start();
    expect($("#consent")).not.toBeNull();
  });
});

describe("progress", () => {
  const open = async () => { $("[data-act=menu]")!.click(); $("[data-act=progress]")!.click(); await flush(); };
  it("opens from the menu, moves between weeks and days, and goes back", async () => {
    await setup().app.start();
    await open();
    expect($("h1")!.textContent).toBe("I tuoi progressi");
    expect($("#week-h")!.textContent).toBe("Questa settimana");
    $("[data-day='2026-12-21']")!.click();
    expect($(".day-detail h3")!.textContent).toBe("Lunedì 21 dicembre");
    $(".week-nav [data-id='1']")!.click();
    expect($("#week-h")!.textContent).toBe("14–20 dicembre");
    expect((document.activeElement as HTMLElement).dataset.id).toBe("0"); // still on the "previous" arrow
    $(".week-nav [data-id='0']")!.click();
    expect(document.activeElement!.id).toBe("week-h");
    $("[data-act=progress-back]")!.click();
    expect($("#q")).not.toBeNull();
  });
  it("the header shows the days played this week and opens the page", async () => {
    await setup({ week: { played: 2, goal: 5, won: false } }).app.start();
    const pill = () => $(".week-pill")!;
    expect(pill().textContent).toBe("2/5 giorni");
    expect(pill().getAttribute("aria-label")).toBe("Questa settimana: 2 giorni su 5. Vedi i tuoi progressi");
    pill().click(); await flush();
    expect($("h1")!.textContent).toBe("I tuoi progressi");
    expect(pill().getAttribute("aria-current")).toBe("page");
    await setup({ week: { played: 6, goal: 5, won: true } }).app.start();
    expect(pill().textContent).toBe("6 giorni"); // never "6/5"
    await setup().app.start(); // an older server sends no week
    expect($(".week-pill")).toBeNull();
  });
  it("the review updates the header and leads to the progress page", async () => {
    const { api } = await toAnswer(setup({ week: { played: 0, goal: 5, won: false } }));
    api.review.mockResolvedValueOnce({ ...REVIEW, week: { played: 1, goal: 5, won: false } });
    $("[data-act=review]")!.click(); await flush();
    expect($(".week-pill")!.textContent).toBe("1/5 giorni");
    expect($(".week-card")!.textContent).toContain("Questa settimana hai giocato 1 giorno su 5.");
    $(".week-card [data-act=progress]")!.click(); await flush();
    expect($("h1")!.textContent).toBe("I tuoi progressi");
  });
  it("opened during an answer, going back finds it as it was, even through the privacy page", async () => {
    await toAnswer();
    $("[data-s='1']")!.click(); type("#t-1", "Troppo");
    await open();
    expect($("[data-act=new]")).toBeNull(); // would throw the open answer away
    $("[data-act=menu]")!.click(); $("[data-act=privacy]")!.click();
    $("[data-act=back]")!.click();
    expect($("h1")!.textContent).toBe("I tuoi progressi");
    $("[data-act=progress-back]")!.click();
    expect(($("#t-1") as HTMLTextAreaElement).value).toBe("Troppo");
  });
  it("a failure shows its own error and can be retried", async () => {
    const { app, api } = setup();
    await app.start();
    api.progress.mockRejectedValueOnce(new ApiError(0, "network"));
    await open();
    expect(text()).toContain("Progressi non caricati");
    $(".notice [data-act=progress]")!.click(); await flush();
    expect($(".days")).not.toBeNull();
  });
});
