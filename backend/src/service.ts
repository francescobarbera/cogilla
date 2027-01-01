import { randomInt, randomUUID } from "node:crypto";
import { CHOICE_SIZE, GENERATE_BUDGET_MS, LAST_PLACE, MAX_ATTEMPTS, MAX_OBJECTION_CHARS, MAX_QUESTION_CHARS, MODEL_TIMEOUT_MS, RETRY_MIN_MS, ROUND_ATTEMPTS, TOKEN_TTL_SECONDS } from "./config.js";
import { nextRomeMidnight, romeDay } from "./day.js";
import { type Exercise, isLocked, score, type ReviewResult } from "./exercise.js";
import type { Identity } from "./identity.js";
import { logEvent, logUsage } from "./log.js";
import { type ChatMessage, type Llm, LlmError } from "./openrouter.js";
import { checkMessages, chooseMessages, type DefenceItem, type DefenceReply, defenceMessages, type Generated, generateMessages, parseCheck, parseChoice, parseDefence, parseGenerated, parseTip, parseVerify, tipMessages, verifyMessages } from "./prompts.js";
import { buildProgress, type Progress, roundResult, type WeekSummary, weekStart, weekSummary } from "./progress.js";
import type { UserStore } from "./store.js";
import { seal, unseal } from "./token.js";

/** `owner` is the pseudonymous key of the stable Google identity: the daily caps hang off it, not off the Cognito sub. */
export interface User { sub: string; username: string; owner: string }

export interface Deps {
  store: UserStore;
  llm: Llm;
  /** The models that write and check a round, when they are not the one that does everything else. */
  writer?: Llm;
  checker?: Llm;
  tokenKey: () => Promise<Buffer>;
  dailyLimit: number;
  /** Max model calls per Google identity per Europe/Rome day (MODEL_DAILY_LIMIT). */
  modelDailyLimit: number;
  /** How many rounds are written at the same time, to keep the best one. 1 when missing. */
  drafts?: number;
  /** A stronger model that picks the best of every CHOICE_SIZE drafts, or none; it replaces the check of each draft. */
  chooser?: Llm;
  /** Answers the objections; the main model when missing. */
  defender?: Llm;
  /** Ways of writing a round, each with its own kinds of error. Every draft takes another one, so rounds are not all alike. */
  recipes?: string[];
  identity: Identity;
  now?: () => Date;
}

/** An expected, user-facing failure with an HTTP status and a stable code for the frontend. */
export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, readonly body: Record<string, unknown> = {}) { super(code); }
}

export interface Quota { left: number; max: number; resetAt: string }

const PURPOSE = "exercise";
/** Model failures where no usable response came back: the model unit is given back. */
const isTransportFailure = (e: unknown) => e instanceof LlmError && (e.code === "network" || e.code === "budget" || e.code.startsWith("http_") || e.code === "bad_body" || e.code === "no_content");
const isModelLimit = (e: unknown) => e instanceof ApiError && e.code === "model_limit";
const isBudget = (e: unknown): e is LlmError => e instanceof LlmError && e.code === "budget";
/** Of several failed calls, the one the player can be told something useful about. */
const mostTelling = (errors: unknown[]) => errors.find(isModelLimit) ?? errors.find(isBudget) ?? errors[0];
/** The Italian day the AI answers again, when it is known and still to come. */
const resumes = (e: LlmError, now: Date) => {
  const at = new Date(e.resetsAt ?? NaN);
  return at > now ? { resumes: romeDay(at) } : {};
};
/** The model answered, but with something that cannot be used: null, so that the round is written again. */
const orNull = (e: unknown) => {
  if (!(e instanceof LlmError && (e.code.startsWith("invalid") || e.code === "not_json" || e.code === "no_content"))) throw e;
  logEvent("llm_invalid_output", e.code);
  return null;
};

/** A round that passed its check. rank: 0 untouched, 1 without some sentences, 2 without its opening. */
interface Draft { round: Generated; rank: number }

function shuffled<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) { const j = randomInt(i + 1); [out[i], out[j]] = [out[j]!, out[i]!]; }
  return out;
}

export class Service {
  constructor(private readonly d: Deps) {}
  private now() { return this.d.now ? this.d.now() : new Date(); }

  private quotaFrom(used: number, at: Date): Quota {
    return { left: Math.max(0, this.d.dailyLimit - used), max: this.d.dailyLimit, resetAt: nextRomeMidnight(at).toISOString() };
  }

  async me(u: User): Promise<{ consented: boolean; privacyUpdated: boolean; quota: Quota; week: WeekSummary }> {
    const at = this.now();
    const [consented, privacyUpdated, used, week] = await Promise.all([this.d.store.hasConsent(u.sub), this.d.store.privacyUnseen(u.sub), this.d.store.used(u.owner, romeDay(at)), this.week(u, romeDay(at))]);
    return { consented, privacyUpdated, quota: this.quotaFrom(used, at), week };
  }

  private async week(u: User, today: string): Promise<WeekSummary> {
    return weekSummary(await this.d.store.results(u.sub, weekStart(today)), today);
  }

  async consent(u: User, body: unknown): Promise<{ consented: true }> {
    // Seeing the notice of a new privacy text is not a new acceptance: it needs an existing one.
    if ((body as { seen?: unknown })?.seen === true) {
      await this.requireConsent(u);
      await this.d.store.savePrivacySeen(u.sub);
      return { consented: true };
    }
    if ((body as { accepted?: unknown })?.accepted !== true) throw new ApiError(400, "consent_required");
    await this.d.store.saveConsent(u.sub, this.now());
    return { consented: true };
  }

  private async requireConsent(u: User) {
    if (!(await this.d.store.hasConsent(u.sub))) throw new ApiError(403, "consent_required");
  }

  /**
   * Every model call goes through here: one unit of the per-identity daily model cap is taken first
   * (also for answers that end up refused or rephrase, since the model was called), and given back only
   * if no usable response came back.
   */
  private async callModel(u: User, messages: ChatMessage[], timeoutMs?: number, llm = this.d.llm): Promise<unknown> {
    const day = romeDay(this.now());
    if ((await this.d.store.reserve(u.owner, day, this.d.modelDailyLimit, "MODEL")) === null) throw new ApiError(429, "model_limit");
    try {
      return await llm.json(messages, timeoutMs);
    } catch (e) {
      if (isTransportFailure(e)) await this.d.store.refund(u.owner, day, "MODEL").catch(err => logEvent("quota_error", (err as { name?: string }).name));
      throw e;
    }
  }

  private async refundDomanda(u: User, day: string): Promise<boolean> {
    try {
      await this.d.store.refund(u.owner, day);
      return true;
    } catch (e) {
      logEvent("quota_error", (e as { name?: string }).name);
      return false;
    }
  }

  /** One writing of the round, or null when the model answered with something unusable: worth a new try, unlike a failed call. */
  private async write(u: User, question: string, timeoutMs: number, recipe?: string): Promise<Generated | null> {
    return this.callModel(u, generateMessages(question, recipe, randomInt(1, LAST_PLACE + 1)), timeoutMs, this.d.writer).then(parseGenerated).catch(orNull);
  }

  /**
   * One draft: written, then its facts confirmed by a second model call. Every planted error must be really wrong, well
   * explained and findable by thinking, and no other sentence may be wrong. Sentences that fail are dropped.
   */
  private async draft(u: User, written: Generated | null, attempt: number, timeout: () => number): Promise<Draft | null> {
    if (written?.status !== "ok") return null;
    const { sentences, errors } = written;
    const checked = await this.callModel(u, verifyMessages(sentences, errors), timeout(), this.d.checker).then(raw => parseVerify(raw, sentences, errors)).catch(orNull);
    if (!checked) return null;
    const { round, lostOpening, ...faults } = checked, trimmed = faults.falseErrors + faults.triviaErrors + faults.hiddenErrors > 0;
    if (trimmed) logUsage(round ? "round_trimmed" : "round_rejected", { attempt, ...faults });
    // An opening names the subject: without it the rest may read badly.
    return round && { round: { ...written, ...round }, rank: lostOpening ? 2 : trimmed ? 1 : 0 };
  }

  /** Splits the drafts in groups and lets the chooser pick one from each, at the same time. */
  private chosen(u: User, question: string, written: (Generated | null)[], timeout: () => number): Promise<Draft | null>[] {
    const usable = written.flatMap(w => (w?.status === "ok" ? [w] : []));
    return Array.from({ length: Math.ceil(usable.length / CHOICE_SIZE) }, async (_, g) => {
      const group = usable.slice(g * CHOICE_SIZE, (g + 1) * CHOICE_SIZE);
      const pick = await this.callModel(u, chooseMessages(question, group), timeout(), this.d.chooser).then(raw => parseChoice(raw, group)).catch(orNull);
      if (!pick) { logUsage("round_rejected", { drafts: group.length }); return null; }
      const { index, sentences, errors } = pick;
      return { round: { ...group[index]!, sentences, errors }, rank: sentences.length < group[index]!.sentences.length ? 1 : 0 };
    });
  }

  /**
   * Writes some drafts at the same time and keeps the best one that passed its check; the content check of the question
   * runs beside the first ones, so it adds no wait. If none is good enough they are written again (ROUND_ATTEMPTS in all,
   * while there is time). If none ever is, or every call fails, generation fails and the domanda is refunded.
   */
  private async verifiedRound(u: User, question: string): Promise<Generated> {
    const deadline = performance.now() + GENERATE_BUDGET_MS;
    const left = () => deadline - performance.now();
    const timeout = () => Math.max(1, Math.min(MODEL_TIMEOUT_MS, Math.floor(left())));
    const check = this.callModel(u, checkMessages(question)).then(parseCheck);
    check.catch(() => {}); // read below, once the first drafts are written
    const recipes = shuffled(this.d.recipes ?? []), many = this.d.drafts ?? 1;
    let spare = null as Draft | null;
    for (let attempt = 1; ; attempt++) {
      const writings = await Promise.allSettled(Array.from({ length: many }, (_, i) => this.write(u, question, timeout(), recipes[((attempt - 1) * many + i) % recipes.length])));
      const written = writings.flatMap(w => (w.status === "fulfilled" ? [w.value] : []));
      const verdict = attempt === 1 ? await check.then(v => ({ v }), (e: unknown) => ({ e })) : { v: "ok" as const };
      // The check can stop the question alone, even if every writing failed; so can one writing for self-harm, or most of them.
      const said = ["v" in verdict ? verdict.v : null, ...written.map(w => w?.status)];
      if (said.includes("self_harm")) return { status: "self_harm" };
      const most = (status: string) => written.filter(w => w?.status === status).length * 2 > written.length;
      if (said[0] === "refused" || (most("refused") && !spare)) return { status: "refused" };
      const failed = [...("e" in verdict ? [verdict.e] : []), ...writings.flatMap(w => (w.status === "rejected" ? [w.reason as unknown] : []))];
      if ("e" in verdict || failed.length === writings.length) {
        if (spare && !("e" in verdict)) return spare.round;
        throw mostTelling(failed);
      }
      if (most("rephrase") && !spare) return { status: "rephrase" };

      const checks = await Promise.allSettled(this.d.chooser ? this.chosen(u, question, written, timeout) : written.map(w => this.draft(u, w, attempt, timeout)));
      const drafts = checks.flatMap(c => (c.status === "fulfilled" && c.value ? [c.value] : []));
      for (const d of drafts) if (!spare || d.rank < spare.rank) spare = d;
      if (spare && spare.rank < 2) return spare.round;
      const broken = checks.flatMap(c => (c.status === "rejected" ? [c.reason as unknown] : []));
      if (attempt >= ROUND_ATTEMPTS || left() < RETRY_MIN_MS || (checks.length && broken.length === checks.length)) {
        if (spare) return spare.round;
        throw mostTelling(broken) ?? new LlmError("invalid_round");
      }
    }
  }

  /** Generate: reserve 1 domanda atomically, call the model, refund on refuse/rephrase/failure. */
  async generate(u: User, body: unknown) {
    const question = typeof (body as { question?: unknown })?.question === "string" ? ((body as { question: string }).question).trim() : "";
    if (!question || question.length > MAX_QUESTION_CHARS) throw new ApiError(400, "invalid_question");
    await this.requireConsent(u);
    const at = this.now(), day = romeDay(at);
    const used = await this.d.store.reserve(u.owner, day, this.d.dailyLimit);
    if (used === null) throw new ApiError(429, "quota_exhausted", { quota: this.quotaFrom(this.d.dailyLimit, at) });

    // Everything after the reservation runs inside one refund guard.
    let key: Buffer;
    let result;
    try {
      key = await this.d.tokenKey();
      result = await this.verifiedRound(u, question);
    } catch (e) {
      if (isModelLimit(e)) throw await this.refunded(u, day, at, used, 429, "model_limit");
      const fromModel = e instanceof LlmError;
      logEvent(fromModel ? (e.code.startsWith("invalid") ? "llm_invalid_output" : "llm_failed") : "generate_failed", fromModel ? e.code : (e as { name?: string }).name);
      if (isBudget(e)) throw await this.refunded(u, day, at, used, 503, "ai_budget", resumes(e, at));
      throw await this.refunded(u, day, at, used, fromModel ? 502 : 500);
    }
    if (result.status !== "ok") {
      // Refused / self_harm / rephrase: the domanda goes back through the same refund guard (the model calls still count).
      if (!(await this.refundDomanda(u, day))) throw new ApiError(500, "generation_failed_unrefunded");
      return { status: result.status, quota: this.quotaFrom(used - 1, at) };
    }
    const ex: Exercise = { id: randomUUID(), jti: "", question, sentences: result.sentences, errors: result.errors, tip: result.tip, contested: {} };
    let token: string;
    try {
      token = this.sealWith(key, u, ex);
    } catch (e) {
      logEvent("generate_failed", (e as { name?: string }).name);
      throw await this.refunded(u, day, at, used, 500);
    }
    // Refused questions are given back, so only the first round a player really starts in a day finds the count at 1.
    logUsage("round_started", { firstToday: used === 1 ? 1 : 0 });
    return { status: "ok" as const, sentences: ex.sentences, token, quota: this.quotaFrom(used, at) };
  }

  /**
   * Refunds a reserved domanda and returns the error to throw.
   * The quota is included only when the refund succeeded, so the UI never claims "non scalata" when that is not true.
   */
  private async refunded(u: User, day: string, at: Date, used: number, status: number, code = "generation_failed", more: Record<string, unknown> = {}): Promise<ApiError> {
    if (!(await this.refundDomanda(u, day))) return new ApiError(500, "generation_failed_unrefunded");
    return new ApiError(status, code, { quota: this.quotaFrom(used - 1, at), ...more });
  }

  private sealWith(key: Buffer, u: User, ex: Exercise): string {
    ex.jti = randomUUID();
    return seal(key, PURPOSE, u.sub, ex, TOKEN_TTL_SECONDS, this.now().getTime());
  }

  private async reseal(u: User, ex: Exercise) {
    return this.sealWith(await this.d.tokenKey(), u, ex);
  }

  private async open(u: User, token: unknown): Promise<Exercise> {
    let ex: Exercise;
    try {
      ex = unseal<Exercise>(await this.d.tokenKey(), PURPOSE, u.sub, token, this.now().getTime());
    } catch (e) {
      const reason = (e as { reason?: string }).reason ?? "invalid";
      logEvent("token_rejected", reason);
      throw new ApiError(400, "invalid_token");
    }
    if (typeof ex.jti !== "string" || !ex.jti) throw new ApiError(400, "invalid_token");
    return ex;
  }

  /** Each sealed state can be used once: replaying an older (e.g. pre-Contesta) token is rejected. */
  private async consume(ex: Exercise) {
    const ok = await this.d.store.consumeToken(ex.jti, Math.floor(this.now().getTime() / 1000) + TOKEN_TTL_SECONDS + 60);
    if (!ok) {
      logEvent("token_rejected", "replayed");
      throw new ApiError(409, "token_used");
    }
  }

  /** One model call per objection, so a prompt only ever carries the truth of the sentence it is about. */
  private async defendOne(u: User, ex: Exercise, item: DefenceItem): Promise<DefenceReply> {
    const [r] = parseDefence(await this.callModel(u, defenceMessages(ex, [item]), undefined, this.d.defender), ex, [item]);
    if (!r) throw new LlmError("invalid_defence_item");
    return r;
  }

  /** After a consumed token, a failure hands back a fresh token for the unchanged state so the user can retry. */
  private async defenceFailure(u: User, ex: Exercise, e: unknown): Promise<ApiError> {
    const token = await this.reseal(u, ex);
    if (isModelLimit(e)) return new ApiError(429, "model_limit", { token });
    logEvent("llm_failed", e instanceof LlmError ? e.code : "unknown");
    if (isBudget(e)) return new ApiError(503, "ai_budget", { token, ...resumes(e, this.now()) });
    return new ApiError(502, "defence_failed", { token });
  }

  /** First "Contesta": every written objection, then the answer locks. Free (but counted in the model cap). */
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
    await this.consume(ex);
    const settled = await Promise.allSettled(items.map(it => this.defendOne(u, ex, it)));
    const errors = settled.flatMap(r => (r.status === "rejected" ? [r.reason as unknown] : []));
    if (errors.length) throw await this.defenceFailure(u, ex, mostTelling(errors));
    const replies = settled.map(r => (r as PromiseFulfilledResult<DefenceReply>).value);
    for (const r of replies) ex.contested[String(r.sentence)] = { attempts: 1, conceded: r.concede };
    return { replies: replies.map(r => ({ ...r, attempt: 1, closed: r.concede })), token: await this.reseal(u, ex) };
  }

  /** Second and last attempt on a defended sentence. Free (but counted in the model cap). */
  async insist(u: User, body: unknown) {
    const b = body as { token?: unknown; sentence?: unknown; text?: unknown };
    const ex = await this.open(u, b?.token);
    const i = b?.sentence;
    const c = typeof i === "number" ? ex.contested[String(i)] : undefined;
    if (typeof i !== "number" || !c) throw new ApiError(400, "not_contested");
    if (c.conceded || c.attempts >= MAX_ATTEMPTS) throw new ApiError(409, "closed");
    if (typeof b.text !== "string" || !b.text.trim() || b.text.length > MAX_OBJECTION_CHARS) throw new ApiError(400, "invalid_objection");
    await this.consume(ex);
    let r: DefenceReply;
    try {
      r = await this.defendOne(u, ex, { sentence: i, objection: b.text.trim(), attempt: c.attempts + 1 });
    } catch (e) {
      throw await this.defenceFailure(u, ex, e);
    }
    ex.contested[String(i)] = { attempts: c.attempts + 1, conceded: r.concede };
    return { reply: { ...r, attempt: c.attempts + 1, closed: true }, token: await this.reseal(u, ex) };
  }

  /** Review: consumes the token (final step), scored server-side; one model call for the tip, falling back to the sealed one. */
  async review(u: User, body: unknown): Promise<ReviewResult & { tip: string; question: string; week?: WeekSummary }> {
    const ex = await this.open(u, (body as { token?: unknown })?.token);
    await this.consume(ex);
    const result = score(ex);
    logUsage("round_finished");
    // The token is spent, so a failed save must not cost the user the review too.
    const today = romeDay(this.now());
    const week = await this.d.store.saveRound(u.sub, today, ex.id, roundResult(result)).then(() => this.week(u, today))
      .catch((e: unknown) => { logEvent("progress_save_failed", (e as { name?: string }).name); return undefined; });
    const missed = result.items.flatMap(it => (it.kind === "missed" ? [it.sentence] : []));
    let tip = ex.tip;
    try {
      tip = parseTip(await this.callModel(u, tipMessages(ex, missed)));
    } catch (e) {
      logEvent("llm_failed", isModelLimit(e) ? "model_limit" : e instanceof LlmError ? e.code : "unknown");
    }
    return { ...result, tip, question: ex.question, week };
  }

  /** Days, weeks and tricks from the saved round results. The day is the one the round was finished on. */
  async progress(u: User): Promise<Progress> {
    return buildProgress(await this.d.store.results(u.sub), romeDay(this.now()));
  }

  /**
   * Revokes the user's sessions, removes the profile from DynamoDB, then deletes the Cognito user.
   * The day counters keyed by the Google identity stay until their TTL, so the same Google account
   * does not get a fresh cap the same day.
   */
  async deleteAccount(u: User): Promise<{ deleted: true }> {
    try {
      await this.d.identity.signOut(u.username);
      await this.d.store.deleteAll(u.sub);
      await this.d.identity.remove(u.username);
    } catch (e) {
      logEvent("delete_failed", (e as { name?: string }).name);
      throw new ApiError(500, "delete_failed");
    }
    return { deleted: true };
  }
}
