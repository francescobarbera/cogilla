import { randomUUID } from "node:crypto";
import { MAX_ATTEMPTS, MAX_OBJECTION_CHARS, MAX_QUESTION_CHARS, TOKEN_TTL_SECONDS } from "./config.js";
import { nextRomeMidnight, romeDay } from "./day.js";
import { type Exercise, isLocked, score, type ReviewResult } from "./exercise.js";
import { logEvent } from "./log.js";
import { type Llm, LlmError } from "./openrouter.js";
import { type DefenceItem, defenceMessages, generateMessages, parseDefence, parseGenerated, parseTip, tipMessages } from "./prompts.js";
import type { UserStore } from "./store.js";
import { seal, unseal } from "./token.js";

export interface User { sub: string; username: string }

export interface Deps {
  store: UserStore;
  llm: Llm;
  tokenKey: () => Promise<Buffer>;
  dailyLimit: number;
  deleteIdentity: (username: string) => Promise<void>;
  now?: () => Date;
}

/** An expected, user-facing failure with an HTTP status and a stable code for the frontend. */
export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, readonly body: Record<string, unknown> = {}) { super(code); }
}

export interface Quota { left: number; max: number; resetAt: string }

const PURPOSE = "exercise";

export class Service {
  constructor(private readonly d: Deps) {}
  private now() { return this.d.now ? this.d.now() : new Date(); }

  private quotaFrom(used: number, at: Date): Quota {
    return { left: Math.max(0, this.d.dailyLimit - used), max: this.d.dailyLimit, resetAt: nextRomeMidnight(at).toISOString() };
  }

  async me(u: User): Promise<{ consented: boolean; quota: Quota }> {
    const at = this.now();
    const [consented, used] = await Promise.all([this.d.store.hasConsent(u.sub), this.d.store.used(u.sub, romeDay(at))]);
    return { consented, quota: this.quotaFrom(used, at) };
  }

  async consent(u: User, body: unknown): Promise<{ consented: true }> {
    if ((body as { accepted?: unknown })?.accepted !== true) throw new ApiError(400, "consent_required");
    await this.d.store.saveConsent(u.sub, this.now());
    return { consented: true };
  }

  private async requireConsent(u: User) {
    if (!(await this.d.store.hasConsent(u.sub))) throw new ApiError(403, "consent_required");
  }

  /** Generate: reserve 1 domanda atomically, call the model, refund on refuse/rephrase/failure. */
  async generate(u: User, body: unknown) {
    const question = typeof (body as { question?: unknown })?.question === "string" ? ((body as { question: string }).question).trim() : "";
    if (!question || question.length > MAX_QUESTION_CHARS) throw new ApiError(400, "invalid_question");
    await this.requireConsent(u);
    const at = this.now(), day = romeDay(at);
    const used = await this.d.store.reserve(u.sub, day, this.d.dailyLimit);
    if (used === null) throw new ApiError(429, "quota_exhausted", { quota: this.quotaFrom(this.d.dailyLimit, at) });

    // Everything after the reservation runs inside one refund guard: a model failure, an invalid
    // answer, a refused/non-factual question, or any other failure (e.g. loading the token key)
    // gives the domanda back.
    let key: Buffer;
    let result;
    try {
      key = await this.d.tokenKey();
      result = parseGenerated(await this.d.llm.json(generateMessages(question)));
    } catch (e) {
      const fromModel = e instanceof LlmError;
      logEvent(fromModel ? (e.code.startsWith("invalid") ? "llm_invalid_output" : "llm_failed") : "generate_failed", fromModel ? e.code : (e as { name?: string }).name);
      throw await this.refunded(u, day, at, used, fromModel ? 502 : 500);
    }
    if (result.status !== "ok") {
      await this.d.store.refund(u.sub, day);
      return { status: result.status, quota: this.quotaFrom(used - 1, at) };
    }
    const ex: Exercise = { id: randomUUID(), question, sentences: result.sentences, errors: result.errors, tip: result.tip, contested: {} };
    let token: string;
    try {
      token = seal(key, PURPOSE, u.sub, ex, TOKEN_TTL_SECONDS, at.getTime());
    } catch (e) {
      logEvent("generate_failed", (e as { name?: string }).name);
      throw await this.refunded(u, day, at, used, 500);
    }
    return { status: "ok" as const, sentences: ex.sentences, token, quota: this.quotaFrom(used, at) };
  }

  /**
   * Refunds a reserved domanda and returns the error to throw. The quota is included only when
   * the refund succeeded, so the UI never claims "non scalata" when that is not true.
   */
  private async refunded(u: User, day: string, at: Date, used: number, status: number): Promise<ApiError> {
    try {
      await this.d.store.refund(u.sub, day);
    } catch (e) {
      logEvent("quota_error", (e as { name?: string }).name);
      return new ApiError(500, "generation_failed_unrefunded");
    }
    return new ApiError(status, "generation_failed", { quota: this.quotaFrom(used - 1, at) });
  }

  private async open(u: User, token: unknown): Promise<Exercise> {
    try {
      return unseal<Exercise>(await this.d.tokenKey(), PURPOSE, u.sub, token, this.now().getTime());
    } catch (e) {
      const reason = (e as { reason?: string }).reason ?? "invalid";
      logEvent("token_rejected", reason);
      throw new ApiError(400, "invalid_token");
    }
  }

  private async reseal(u: User, ex: Exercise) {
    return seal(await this.d.tokenKey(), PURPOSE, u.sub, ex, TOKEN_TTL_SECONDS, this.now().getTime());
  }

  private async defend(ex: Exercise, items: DefenceItem[]) {
    try {
      return parseDefence(await this.d.llm.json(defenceMessages(ex, items)), ex, items);
    } catch (e) {
      logEvent("llm_failed", e instanceof LlmError ? e.code : "unknown");
      throw new ApiError(502, "defence_failed");
    }
  }

  /** First "Contesta": sends every written objection at once, then locks the answer. Free. */
  async contest(u: User, body: unknown) {
    const b = body as { token?: unknown; objections?: unknown };
    const ex = await this.open(u, b?.token);
    if (isLocked(ex)) throw new ApiError(409, "already_contested");
    const objections = Array.isArray(b?.objections) ? b.objections : [];
    if (!objections.length || objections.length > ex.sentences.length) throw new ApiError(400, "invalid_objections");
    const seen = new Set<number>();
    const items: DefenceItem[] = objections.map(o => {
      const { sentence, text } = (o ?? {}) as { sentence?: unknown; text?: unknown };
      if (typeof sentence !== "number" || !Number.isInteger(sentence) || sentence < 0 || sentence >= ex.sentences.length || seen.has(sentence)) throw new ApiError(400, "invalid_objections");
      if (typeof text !== "string" || !text.trim() || text.length > MAX_OBJECTION_CHARS) throw new ApiError(400, "invalid_objections");
      seen.add(sentence);
      return { sentence, objection: text.trim(), attempt: 1 };
    });
    const replies = await this.defend(ex, items);
    for (const r of replies) ex.contested[String(r.sentence)] = { attempts: 1, conceded: r.concede };
    return { replies: replies.map(r => ({ ...r, attempt: 1, closed: r.concede })), token: await this.reseal(u, ex) };
  }

  /** Second and last attempt on a defended sentence. Free. */
  async insist(u: User, body: unknown) {
    const b = body as { token?: unknown; sentence?: unknown; text?: unknown };
    const ex = await this.open(u, b?.token);
    const i = b?.sentence;
    const c = typeof i === "number" ? ex.contested[String(i)] : undefined;
    if (typeof i !== "number" || !c) throw new ApiError(400, "not_contested");
    if (c.conceded || c.attempts >= MAX_ATTEMPTS) throw new ApiError(409, "closed");
    if (typeof b.text !== "string" || !b.text.trim() || b.text.length > MAX_OBJECTION_CHARS) throw new ApiError(400, "invalid_objection");
    const [r] = await this.defend(ex, [{ sentence: i, objection: b.text.trim(), attempt: c.attempts + 1 }]);
    if (!r) throw new ApiError(502, "defence_failed");
    ex.contested[String(i)] = { attempts: c.attempts + 1, conceded: r.concede };
    return { reply: { ...r, attempt: c.attempts + 1, closed: true }, token: await this.reseal(u, ex) };
  }

  /** Review: scored server-side from the sealed token; one model call for the "Da ricordare" tip. Free. */
  async review(u: User, body: unknown): Promise<ReviewResult & { tip: string; question: string }> {
    const ex = await this.open(u, (body as { token?: unknown })?.token);
    const result = score(ex);
    const missed = result.items.flatMap(it => (it.kind === "missed" ? [it.trick] : []));
    const caught = result.items.flatMap(it => (it.kind === "catch" ? [it.trick] : []));
    let tip = ex.tip;
    try {
      tip = parseTip(await this.d.llm.json(tipMessages(ex, missed, caught)));
    } catch (e) {
      logEvent("llm_failed", e instanceof LlmError ? e.code : "unknown"); // fall back to the tip sealed at generation
    }
    return { ...result, tip, question: ex.question };
  }

  /** Removes all DynamoDB data for the user, then the Cognito user itself. */
  async deleteAccount(u: User): Promise<{ deleted: true }> {
    try {
      await this.d.store.deleteAll(u.sub);
      await this.d.deleteIdentity(u.username);
    } catch (e) {
      logEvent("delete_failed", (e as { name?: string }).name);
      throw new ApiError(500, "delete_failed");
    }
    return { deleted: true };
  }
}
