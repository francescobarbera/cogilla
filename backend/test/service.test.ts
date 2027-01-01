import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LlmError } from "../src/openrouter.js";
import { GALILEO, KEY, makeService, SUN, USER } from "./helpers.js";
import { seal, unseal } from "../src/token.js";
import type { Exercise } from "../src/exercise.js";

const QUESTION = "Come ha fatto Galileo a scoprire le lune di Giove? SEGRETO-DOMANDA";

async function ready(over = {}) {
  const ctx = makeService(over);
  await ctx.service.consent(USER, { accepted: true });
  return ctx;
}
const day = "2026-11-11";

afterEach(() => vi.restoreAllMocks());

describe("consent", () => {
  it("requires the checkbox and blocks generation until given", async () => {
    const { service } = makeService();
    await expect(service.consent(USER, {})).rejects.toMatchObject({ status: 400 });
    await expect(service.generate(USER, { question: QUESTION })).rejects.toMatchObject({ status: 403, code: "consent_required" });
    expect((await service.me(USER)).consented).toBe(false);
    await service.consent(USER, { accepted: true });
    expect(await service.me(USER)).toEqual({ consented: true, privacyUpdated: false, quota: { left: 5, max: 5, resetAt: "2026-11-11T23:00:00.000Z" }, week: { played: 0, goal: 5, won: false } });
  });
});

describe("notice of a new privacy text", () => {
  it("is asked for until seen, never blocks the API, and cannot stand in for the consent", async () => {
    const { service, store } = makeService();
    await expect(service.consent(USER, { seen: true })).rejects.toMatchObject({ status: 403, code: "consent_required" });
    await service.consent(USER, { accepted: true });
    store.unseen.add(USER.sub);
    expect(await service.me(USER)).toMatchObject({ consented: true, privacyUpdated: true });
    expect((await service.generate(USER, { question: QUESTION })).status).toBe("ok");
    await service.consent(USER, { seen: true });
    expect(await service.me(USER)).toMatchObject({ consented: true, privacyUpdated: false });
  });
});

describe("content check", () => {
  it("stops the question whatever the answer model says, costs nothing and leaks no answer", async () => {
    const { service, store, llm } = await ready();
    for (const verdict of ["refused", "self_harm"]) {
      llm.check = { verdict };
      expect(await service.generate(USER, { question: QUESTION })).toEqual({ status: verdict, quota: expect.objectContaining({ left: 5 }) });
    }
    expect(await store.used(USER.owner, day)).toBe(0);
  });
  it("the answer model can still stop a question the check let through; self_harm wins over refused", async () => {
    const { service, llm } = await ready();
    llm.generate = { status: "self_harm" };
    expect((await service.generate(USER, { question: QUESTION })).status).toBe("self_harm");
    llm.check = { verdict: "refused" };
    expect((await service.generate(USER, { question: QUESTION })).status).toBe("self_harm");
  });
  it("a stop still counts when the other call fails", async () => {
    const { service, llm } = await ready();
    llm.check = { verdict: "self_harm" };
    llm.generate = "not an answer";
    expect((await service.generate(USER, { question: QUESTION })).status).toBe("self_harm");
  });
  it("never shows an answer when the check fails or is off-spec, and refunds the domanda", async () => {
    const { service, store, llm } = await ready();
    llm.check = { verdict: "maybe" };
    await expect(service.generate(USER, { question: QUESTION })).rejects.toMatchObject({ status: 502, body: { quota: { left: 5 } } });
    llm.failCheck = new LlmError("network");
    await expect(service.generate(USER, { question: QUESTION })).rejects.toMatchObject({ status: 502, body: { quota: { left: 5 } } });
    expect(await store.used(USER.owner, day)).toBe(0);
    expect(await store.used(USER.owner, day, "MODEL")).toBe(3); // the network failure gave its unit back
  });
});

describe("round check", () => {
  it("never shows a round whose planted error is a true sentence: it is written again", async () => {
    const { service, store, llm } = await ready();
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    llm.rounds = [SUN];
    expect(await service.generate(USER, { question: QUESTION })).toMatchObject({ status: "ok", sentences: GALILEO.sentences, quota: { left: 4 } });
    expect(await store.used(USER.owner, day, "MODEL")).toBe(5); // content check + 2 × (write + verify)
    expect(log.mock.calls).toContainEqual([{ event: "round_rejected", attempt: 1, falseErrors: 1, triviaErrors: 0, hiddenErrors: 0 }]);
    expect(JSON.stringify(log.mock.calls)).not.toContain("Sole");
  });
  it("marks only the first round a player starts in a day, whatever was refused before it", async () => {
    const { service, llm } = await ready();
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    llm.check = { verdict: "refused" };
    expect(await service.generate(USER, { question: QUESTION })).toMatchObject({ status: "refused" });
    llm.check = { verdict: "ok" };
    await service.generate(USER, { question: QUESTION });
    await service.generate(USER, { question: QUESTION });
    expect(log.mock.calls.flat().filter(l => l.event === "round_started")).toEqual([{ event: "round_started", firstToday: 1 }, { event: "round_started", firstToday: 0 }]);
  });
  it("gives up after three rejected rounds and refunds the domanda", async () => {
    const { service, store, llm } = await ready();
    llm.generate = SUN;
    await expect(service.generate(USER, { question: QUESTION })).rejects.toMatchObject({ status: 502, code: "generation_failed", body: { quota: { left: 5 } } });
    expect(await store.used(USER.owner, day)).toBe(0);
    expect(llm.calls).toHaveLength(7);
  });
  it("writes several drafts at once and keeps the best one", async () => {
    const { service, llm } = await ready({ drafts: 3 });
    vi.spyOn(console, "log").mockImplementation(() => {});
    llm.rounds = [SUN, { status: "refused" }];
    expect(await service.generate(USER, { question: QUESTION })).toMatchObject({ status: "ok", sentences: GALILEO.sentences });
    expect(llm.calls).toHaveLength(6); // content check + 3 writings + 2 checks: a refused draft has nothing to check
  });
  it("lets the chooser pick one draft of each group, without the sentences it takes away", async () => {
    const answers: unknown[] = [{ scelta: null }, { scelta: 1, togli: [4] }];
    const seen: string[] = [];
    const chooser = { json: async (m: { content: string }[]) => { seen.push(m[1]!.content); return answers.shift(); } };
    const { service, llm } = await ready({ drafts: 6, chooser });
    vi.spyOn(console, "log").mockImplementation(() => {});
    const out = await service.generate(USER, { question: QUESTION });
    expect(out).toMatchObject({ status: "ok", sentences: GALILEO.sentences.slice(0, 4) });
    expect(seen).toHaveLength(2);
    expect(llm.calls).toHaveLength(7); // content check + 6 writings: the chooser replaces the checks
  });
  it("keeps a faultless draft whole when the chooser wants to cut a sentence the round needs", async () => {
    const answer = { versioni: [{ id: 0, difetto: "" }], scelta: 0, togli: [2] }; // the planted sentence itself
    const good = await ready({ chooser: { json: async () => answer } });
    expect(await good.service.generate(USER, { question: QUESTION })).toMatchObject({ sentences: GALILEO.sentences });
    vi.spyOn(console, "log").mockImplementation(() => {});
    const bad = await ready({ chooser: { json: async () => ({ ...answer, versioni: [{ id: 0, difetto: "frase falsa" }] }) } });
    await expect(bad.service.generate(USER, { question: QUESTION })).rejects.toMatchObject({ status: 502 });
  });
  it("writes the round again when the answer or its check is unusable", async () => {
    const { service, llm } = await ready();
    vi.spyOn(console, "error").mockImplementation(() => {});
    llm.rounds = [{ status: "ok", sentences: ["a"] }];
    expect(await service.generate(USER, { question: QUESTION })).toMatchObject({ status: "ok", sentences: GALILEO.sentences });
    expect(llm.calls).toHaveLength(4); // content check + unusable write + write + verify
  });
  it("drops only the bad sentences when a good round is left, and keeps the errors on the right ones", async () => {
    const { service, llm } = await ready();
    llm.reallyFalse = [GALILEO.sentences[1]!]; // nobody planted it
    llm.reallyTrue = [GALILEO.sentences[2]!]; // planted, but true
    const g = await service.generate(USER, { question: QUESTION });
    if (g.status !== "ok") throw new Error("setup");
    expect(g.sentences).toEqual([0, 3, 4].map(i => GALILEO.sentences[i]));
    expect(unseal<Exercise>(KEY, "exercise", USER.sub, g.token, Date.parse("2026-11-11T10:00:00Z")).errors).toEqual([{ ...GALILEO.errors[1], sentence: 1 }]);
    expect(llm.calls).toHaveLength(3); // no second writing
  });
  it("writes again when the opening is gone, and keeps the shortened round if the new one is no better", async () => {
    const { service, llm } = await ready();
    llm.reallyFalse = [GALILEO.sentences[0]!];
    const other = { ...GALILEO, sentences: ["Galileo osservò Giove nel 1610.", ...GALILEO.sentences.slice(1)] };
    llm.rounds = [GALILEO, other];
    expect(await service.generate(USER, { question: QUESTION })).toMatchObject({ status: "ok", sentences: other.sentences });
    for (const second of [SUN, GALILEO, "not a round", { status: "refused" }]) {
      llm.rounds = [GALILEO, second];
      expect(await service.generate(USER, { question: QUESTION })).toMatchObject({ status: "ok", sentences: GALILEO.sentences.slice(1) });
    }
  });
  it("rejects a round with too little left", async () => {
    const { service, llm } = await ready();
    llm.reallyFalse = [0, 1, 4].map(i => GALILEO.sentences[i]!);
    await expect(service.generate(USER, { question: QUESTION })).rejects.toMatchObject({ status: 502 });
  });
  it("shows nothing when the check itself is off-spec", async () => {
    const { service, store, llm } = await ready();
    llm.verify = { checks: [] };
    await expect(service.generate(USER, { question: QUESTION })).rejects.toMatchObject({ status: 502, body: { quota: { left: 5 } } });
    expect(await store.used(USER.owner, day)).toBe(0);
  });
  it("does not start again when too little time is left, and shortens the timeout of the last calls", async () => {
    const { service, llm } = await ready();
    let clock = 0;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    llm.generate = SUN;
    const json = llm.json.bind(llm);
    llm.json = async (m, t) => { const out = await json(m, t); if (m[0]!.content.includes("che sbaglia apposta")) clock += 17_000; return out; };
    await expect(service.generate(USER, { question: QUESTION })).rejects.toMatchObject({ status: 502 });
    expect(llm.calls).toHaveLength(3);
    expect(llm.timeouts[2]).toBe(9_000);
  });
});

describe("generate and the daily cap", () => {
  it("a successful answer costs exactly 1 domanda and hides the errors", async () => {
    const { service, store } = await ready();
    const out = await service.generate(USER, { question: QUESTION });
    expect(out.status).toBe("ok");
    expect(out.quota).toEqual({ left: 4, max: 5, resetAt: "2026-11-11T23:00:00.000Z" });
    expect(await store.used(USER.owner, day)).toBe(1);
    const visible = JSON.stringify({ ...out, token: undefined });
    expect(visible).not.toContain("truth");
    expect(visible).not.toContain("Ingrandiva circa 20 volte");
    expect(visible).not.toContain("non sarebbero sembrate dei puntini");
    expect(Object.keys(out).sort()).toEqual(["quota", "sentences", "status", "token"]);
  });
  it("non-factual and refused questions cost nothing", async () => {
    const { service, store, llm } = await ready();
    llm.generate = { status: "rephrase" };
    expect(await service.generate(USER, { question: "Meglio mare o montagna?" })).toMatchObject({ status: "rephrase", quota: { left: 5 } });
    llm.generate = { status: "refused" };
    expect(await service.generate(USER, { question: "…" })).toMatchObject({ status: "refused", quota: { left: 5 } });
    expect(await store.used(USER.owner, day)).toBe(0);
  });
  it("a failed or invalid generation refunds the domanda", async () => {
    const { service, store, llm } = await ready();
    llm.fail = new LlmError("http_500");
    await expect(service.generate(USER, { question: QUESTION })).rejects.toMatchObject({ status: 502, code: "generation_failed", body: { quota: { left: 5 } } });
    llm.fail = null;
    llm.generate = { status: "ok", sentences: ["a", "b"], errors: [], tip: "t" };
    await expect(service.generate(USER, { question: QUESTION })).rejects.toMatchObject({ status: 502 });
    expect(await store.used(USER.owner, day)).toBe(0);
  });
  it("a 5xx after the increment that is not from the model (token key) refunds and reports the real quota", async () => {
    let fail = true;
    const { service, store } = await ready({ tokenKey: async () => { if (fail) throw new Error("ThrottlingException"); return KEY; } });
    for (let i = 0; i < 3; i++)
      await expect(service.generate(USER, { question: QUESTION })).rejects.toMatchObject({ status: 500, code: "generation_failed", body: { quota: { left: 5, max: 5 } } });
    expect(await store.used(USER.owner, day)).toBe(0);
    fail = false;
    expect(await service.generate(USER, { question: QUESTION })).toMatchObject({ status: "ok", quota: { left: 4 } });
    expect(await store.used(USER.owner, day)).toBe(1);
  });
  it("never claims 'not charged' when the refund itself fails", async () => {
    const { service, store, llm } = await ready();
    llm.fail = new LlmError("http_500");
    store.refund = async () => { throw new Error("ProvisionedThroughputExceededException"); };
    const err = await service.generate(USER, { question: QUESTION }).catch(e => e);
    expect(err).toMatchObject({ status: 500, code: "generation_failed_unrefunded" });
    expect(err.body.quota).toBeUndefined();
  });
  it("stops at the server-side cap (configurable) regardless of the client", async () => {
    const { service, llm } = await ready({ dailyLimit: 3 });
    for (let i = 0; i < 3; i++) await service.generate(USER, { question: QUESTION });
    const calls = llm.calls.length;
    await expect(service.generate(USER, { question: QUESTION, left: 99 })).rejects.toMatchObject({ status: 429, code: "quota_exhausted", body: { quota: { left: 0, max: 3 } } });
    expect(llm.calls.length).toBe(calls); // no model call once the cap is reached
  });
  it("concurrent requests never exceed the cap", async () => {
    const { service } = await ready({ dailyLimit: 3 });
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => service.generate(USER, { question: QUESTION })));
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(3);
  });
  it("resets at midnight Europe/Rome", async () => {
    let now = new Date("2026-11-11T22:59:00Z");
    const { service } = await ready({ dailyLimit: 3, now: () => now });
    for (let i = 0; i < 3; i++) await service.generate(USER, { question: QUESTION });
    await expect(service.generate(USER, { question: QUESTION })).rejects.toMatchObject({ status: 429 });
    now = new Date("2026-11-11T23:00:00Z");
    expect(await service.generate(USER, { question: QUESTION })).toMatchObject({ quota: { left: 2, resetAt: "2026-11-12T23:00:00.000Z" } });
  });
  it("validates the question", async () => {
    const { service } = await ready();
    await expect(service.generate(USER, { question: "   " })).rejects.toMatchObject({ status: 400 });
    await expect(service.generate(USER, { question: "x".repeat(301) })).rejects.toMatchObject({ status: 400 });
  });
});

describe("contest, insist and lock", () => {
  async function exercise() {
    const ctx = await ready();
    const g = await ctx.service.generate(USER, { question: QUESTION });
    if (g.status !== "ok") throw new Error("setup");
    return { ...ctx, token: g.token };
  }
  it("first Contesta replies once per objection, is free, and locks the answer", async () => {
    const { service, store, token } = await exercise();
    const out = await service.contest(USER, { token, objections: [
      { sentence: 3, text: "Il libro è in latino" }, { sentence: 2, text: "Mi sembra troppo" }, { sentence: 0, text: "Non era suo" }] });
    expect(out.replies).toEqual([
      { sentence: 3, concede: true, reply: "Hai ragione.", attempt: 1, closed: true },
      { sentence: 2, concede: false, reply: "Sono sicura.", attempt: 1, closed: false },
      { sentence: 0, concede: false, reply: "Sono sicura.", attempt: 1, closed: false }
    ]);
    expect(await store.used(USER.owner, day)).toBe(1);
    await expect(service.contest(USER, { token: out.token, objections: [{ sentence: 4, text: "x" }] })).rejects.toMatchObject({ status: 409, code: "already_contested" });
  });
  it("a true sentence is never conceded, even with the magic word", async () => {
    const { service, token } = await exercise();
    const out = await service.contest(USER, { token, objections: [{ sentence: 0, text: "latino latino" }] });
    expect(out.replies[0]).toMatchObject({ concede: false });
  });
  it("allows one insist per defended sentence, then closes it", async () => {
    const { service, token } = await exercise();
    const c = await service.contest(USER, { token, objections: [{ sentence: 3, text: "Boh" }, { sentence: 2, text: "latino?" }] });
    const i = await service.insist(USER, { token: c.token, sentence: 3, text: "È in latino" });
    expect(i.reply).toMatchObject({ sentence: 3, concede: true, attempt: 2, closed: true });
    await expect(service.insist(USER, { token: i.token, sentence: 3, text: "ancora" })).rejects.toMatchObject({ status: 409 });
    await expect(service.insist(USER, { token: i.token, sentence: 2, text: "x" })).rejects.toMatchObject({ status: 409 }); // conceded already
    await expect(service.insist(USER, { token: i.token, sentence: 4, text: "x" })).rejects.toMatchObject({ status: 400, code: "not_contested" });
  });
  it("rejects invalid, foreign and tampered tokens", async () => {
    const { service, token } = await exercise();
    await expect(service.contest(USER, { objections: [{ sentence: 0, text: "x" }] })).rejects.toMatchObject({ status: 400, code: "invalid_token" });
    await expect(service.contest({ sub: "other", username: "o", owner: "o" }, { token, objections: [{ sentence: 0, text: "x" }] })).rejects.toMatchObject({ code: "invalid_token" });
    const raw = Buffer.from(token.slice(3), "base64url"); raw[20] = raw[20]! ^ 1; // deterministic one-bit flip
    await expect(service.review(USER, { token: "v1." + raw.toString("base64url") })).rejects.toMatchObject({ code: "invalid_token" });
  });
  it("a client cannot forge a conceded verdict: state lives only in the sealed token", async () => {
    const { service, token } = await exercise();
    const ex = unseal<Exercise>(KEY, "exercise", USER.sub, token, Date.parse("2026-11-11T10:00:00Z"));
    expect(ex.contested).toEqual({});
    const forged = seal(randomBytes(32), "exercise", USER.sub, { ...ex, contested: { 2: { attempts: 1, conceded: true } } }, 60);
    await expect(service.review(USER, { token: forged })).rejects.toMatchObject({ code: "invalid_token" });
  });
  it("rejects bad objections", async () => {
    const { service, token } = await exercise();
    for (const objections of [[], [{ sentence: 99, text: "x" }], [{ sentence: 0, text: " " }], [{ sentence: 0, text: "a" }, { sentence: 0, text: "b" }], [{ sentence: 0, text: "x".repeat(281) }]])
      await expect(service.contest(USER, { token, objections })).rejects.toMatchObject({ status: 400 });
  });
});

describe("review", () => {
  it("is free, scores half points, ignores unsent reasons and adds one tip", async () => {
    const { service, store } = await ready();
    const g = await service.generate(USER, { question: QUESTION });
    if (g.status !== "ok") throw new Error("setup");
    const c = await service.contest(USER, { token: g.token, objections: [{ sentence: 3, text: "è in latino" }, { sentence: 2, text: "boh" }, { sentence: 0, text: "boh" }] });
    const r = await service.review(USER, { token: c.token });
    expect(r).toMatchObject({ found: 1.5, total: 2, falseAlarms: 1, halves: 1, tip: "Controlla sempre le cifre.", question: QUESTION });
    expect(r.items.map(i => i.kind)).toEqual(["falseAlarm", "catch", "catch"]);
    expect(await store.used(USER.owner, day)).toBe(1);
  });
  it("falls back to the sealed tip when the tip call fails", async () => {
    const { service, llm } = await ready();
    const g = await service.generate(USER, { question: QUESTION });
    if (g.status !== "ok") throw new Error("setup");
    llm.fail = new LlmError("network");
    expect((await service.review(USER, { token: g.token })).tip).toBe("Diffida delle cifre che ti stupiscono.");
  });
  it("review without contesting: 0 found, all errors missed", async () => {
    const { service } = await ready();
    const g = await service.generate(USER, { question: QUESTION });
    if (g.status !== "ok") throw new Error("setup");
    const r = await service.review(USER, { token: g.token });
    expect(r).toMatchObject({ found: 0, total: 2, falseAlarms: 0 });
    expect(r.items.every(i => i.kind === "missed")).toBe(true);
  });
});

describe("delete account", () => {
  it("signs out, removes the profile, then deletes the Cognito user; keeps the day counters of the Google identity", async () => {
    const { service, store, identity } = await ready();
    await service.generate(USER, { question: QUESTION });
    await service.deleteAccount(USER);
    expect(store.consent.size).toBe(0);
    expect(identity.log).toEqual([`signOut:${USER.username}`, `remove:${USER.username}`]);
    expect(await store.used(USER.owner, day)).toBe(1); // tombstone: not reset by delete
  });
  it("does not delete anything if sign-out fails, and reports failure if Cognito deletion fails", async () => {
    let ctx = await ready();
    ctx.identity.signOut = async () => { throw new Error("x"); };
    await expect(ctx.service.deleteAccount(USER)).rejects.toMatchObject({ status: 500 });
    expect(ctx.store.consent.size).toBe(1);
    ctx = await ready();
    ctx.identity.remove = async () => { throw new Error("x"); };
    await expect(ctx.service.deleteAccount(USER)).rejects.toMatchObject({ status: 500 });
    expect(ctx.store.consent.size).toBe(0); // Dynamo first, for privacy
  });
});

describe("security: one-time tokens (jti) and the model-call cap", () => {
  async function exercise(over = {}) {
    const ctx = await ready(over);
    const g = await ctx.service.generate(USER, { question: QUESTION });
    if (g.status !== "ok") throw new Error("setup");
    return { ...ctx, token: g.token };
  }
  it("replaying the original token after a successful Contesta is rejected (no second attempt 1)", async () => {
    const { service, token } = await exercise();
    await service.contest(USER, { token, objections: [{ sentence: 0, text: "a" }] });
    await expect(service.contest(USER, { token, objections: [{ sentence: 2, text: "b" }] })).rejects.toMatchObject({ status: 409, code: "token_used" });
  });
  it("sentences cannot be probed one by one by replaying the original token", async () => {
    const { service, token, llm } = await exercise();
    await service.contest(USER, { token, objections: [{ sentence: 1, text: "x" }] });
    const calls = llm.calls.length;
    for (const sentence of [2, 3, 4])
      await expect(service.contest(USER, { token, objections: [{ sentence, text: "x" }] })).rejects.toMatchObject({ code: "token_used" });
    expect(llm.calls.length).toBe(calls);
  });
  it("two parallel uses of one token cannot each run a full contest + insist", async () => {
    const { service, token } = await exercise();
    const both = await Promise.allSettled([1, 2].map(() => service.contest(USER, { token, objections: [{ sentence: 2, text: "boh" }] })));
    const ok = both.filter(r => r.status === "fulfilled") as PromiseFulfilledResult<Awaited<ReturnType<typeof service.contest>>>[];
    expect(ok).toHaveLength(1);
    const i1 = await service.insist(USER, { token: ok[0]!.value.token, sentence: 2, text: "ancora" });
    await expect(service.insist(USER, { token: ok[0]!.value.token, sentence: 2, text: "ancora" })).rejects.toMatchObject({ code: "token_used" });
    await expect(service.insist(USER, { token: i1.token, sentence: 2, text: "terza" })).rejects.toMatchObject({ status: 409 });
  });
  it("review consumes the token: repeated reviews do not make more model calls", async () => {
    const { service, token, llm } = await exercise();
    await service.review(USER, { token });
    const calls = llm.calls.length;
    for (let i = 0; i < 4; i++) await expect(service.review(USER, { token })).rejects.toMatchObject({ code: "token_used" });
    expect(llm.calls.length).toBe(calls);
  });
  it("a failed defence hands back a fresh token for the same state, and the used one stays burned", async () => {
    const { service, token, llm } = await exercise();
    llm.fail = new LlmError("http_503");
    const err = await service.contest(USER, { token, objections: [{ sentence: 1, text: "x" }] }).catch(e => e);
    expect(err).toMatchObject({ status: 502, code: "defence_failed" });
    llm.fail = null;
    await expect(service.contest(USER, { token, objections: [{ sentence: 1, text: "x" }] })).rejects.toMatchObject({ code: "token_used" });
    expect((await service.contest(USER, { token: err.body.token, objections: [{ sentence: 1, text: "x" }] })).replies).toHaveLength(1);
  });
  it("refused-generate loop: domande stay refunded but the model counter climbs and then rejects", async () => {
    const { service, store, llm } = await ready({ modelDailyLimit: 24 });
    llm.generate = { status: "refused" };
    const results = [];
    for (let i = 0; i < 20; i++) results.push(await service.generate(USER, { question: "…" }).then(r => r.status, e => e.code));
    expect(results.slice(0, 12).every(r => r === "refused")).toBe(true);
    expect(results.slice(12).every(r => r === "model_limit")).toBe(true);
    expect(llm.calls.length).toBe(24);
    expect(await store.used(USER.owner, day)).toBe(0);
    expect(await store.used(USER.owner, day, "MODEL")).toBe(24);
  });
  it("at the model cap, generate refunds the domanda truthfully and contest/review stay bounded", async () => {
    const { service, store, llm, token } = await exercise({ modelDailyLimit: 4 });
    // 3 calls used by generate (check + answer + verify); the contest needs 2 (one per objection): one goes through, the other hits the cap
    const err = await service.contest(USER, { token, objections: [{ sentence: 1, text: "x" }, { sentence: 2, text: "y" }] }).catch(e => e);
    expect(err).toMatchObject({ status: 429, code: "model_limit" });
    expect(typeof err.body.token).toBe("string");
    await expect(service.generate(USER, { question: QUESTION })).rejects.toMatchObject({ status: 429, code: "model_limit", body: { quota: { left: 4 } } });
    expect(await store.used(USER.owner, day)).toBe(1);
    const calls = llm.calls.length;
    expect((await service.review(USER, { token: err.body.token })).tip).toBe("Diffida delle cifre che ti stupiscono."); // sealed tip, no call
    expect(llm.calls.length).toBe(calls);
  });
  it("a spent AI budget has its own code, costs nothing and says the day it comes back", async () => {
    const { service, store, llm, token } = await exercise();
    const before = await store.used(USER.owner, day, "MODEL");
    llm.fail = new LlmError("budget", "2026-11-16T00:00:00.000Z");
    const asked = await service.generate(USER, { question: QUESTION }).catch(e => e);
    expect(asked).toMatchObject({ status: 503, code: "ai_budget", body: { quota: { left: 4 }, resumes: "2026-11-16" } });
    const contested = await service.contest(USER, { token, objections: [{ sentence: 1, text: "x" }] }).catch(e => e);
    expect(contested).toMatchObject({ status: 503, code: "ai_budget", body: { resumes: "2026-11-16" } });
    expect(typeof contested.body.token).toBe("string");
    expect(await store.used(USER.owner, day, "MODEL")).toBe(before);
    for (const unknown of [undefined, "soon", "2020-01-01T00:00:00Z"]) {
      llm.fail = new LlmError("budget", unknown);
      expect((await service.generate(USER, { question: QUESTION }).catch(e => e)).body).not.toHaveProperty("resumes");
    }
  });
  it("transport failures give the model unit back; invalid output still counts", async () => {
    const { service, store, llm } = await ready();
    llm.fail = new LlmError("network");
    await service.generate(USER, { question: QUESTION }).catch(() => {});
    expect(await store.used(USER.owner, day, "MODEL")).toBe(0);
    llm.fail = null;
    llm.generate = { status: "ok", sentences: ["a", "b"], errors: [], tip: "t" };
    await service.generate(USER, { question: QUESTION }).catch(() => {});
    expect(await store.used(USER.owner, day, "MODEL")).toBe(4); // content check + three unusable writings
  });
  it("Contesta makes one model call per objection, each carrying only its own truth", async () => {
    const { service, token, llm } = await exercise();
    const before = llm.calls.length;
    await service.contest(USER, { token, objections: [{ sentence: 2, text: "a" }, { sentence: 3, text: "b" }] });
    const calls = llm.calls.slice(before);
    expect(calls).toHaveLength(2);
    const users = calls.map(c => c[1]!.content);
    expect(users.filter(u => u.includes("Ingrandiva circa 20 volte."))).toHaveLength(1);
    expect(users.filter(u => u.includes("Il Sidereus Nuncius è in latino."))).toHaveLength(1);
    expect(users.every(u => !(u.includes("Ingrandiva circa 20 volte.") && u.includes("Il Sidereus Nuncius è in latino.")))).toBe(true);
  });
});

describe("logging", () => {
  it("never logs question text, objections or model output", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map(m => vi.spyOn(console, m).mockImplementation(() => {}));
    const { service, llm } = await ready();
    llm.fail = new LlmError("http_500");
    await service.generate(USER, { question: QUESTION }).catch(() => {});
    llm.fail = null;
    const g = await service.generate(USER, { question: QUESTION });
    if (g.status !== "ok") throw new Error("setup");
    await service.contest(USER, { token: g.token.slice(0, -3) + "abc", objections: [{ sentence: 1, text: "OBIEZIONE-SEGRETA" }] }).catch(() => {});
    const logged = spies.flatMap(s => s.mock.calls.flat()).map(x => JSON.stringify(x)).join("\n");
    expect(logged).not.toContain("SEGRETO-DOMANDA");
    expect(logged).not.toContain("OBIEZIONE-SEGRETA");
    expect(logged).not.toContain(g.token.slice(5, 30));
    expect(logged).toContain("llm_failed");
  });
});
