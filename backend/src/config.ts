export const DEFAULT_DAILY_LIMIT = 5;
export const MIN_DAILY_LIMIT = 3;
export const MAX_DAILY_LIMIT = 20;

/** Reads DAILY_LIMIT (3–20). Anything missing or invalid falls back to the default; out-of-range values are clamped. */
export function dailyLimitFromEnv(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? "", 10);
  if (!Number.isFinite(n)) return DEFAULT_DAILY_LIMIT;
  return Math.min(MAX_DAILY_LIMIT, Math.max(MIN_DAILY_LIMIT, n));
}

/**
 * Date of the privacy text in force. Raise it when what we store changes: users who accepted an
 * earlier text see the notice (news.* in the catalogue) once, before they play again.
 */
export const PRIVACY_VERSION = "2026-12-23";

export const MAX_QUESTION_CHARS = 300;
export const MAX_OBJECTION_CHARS = 280;
export const MAX_ATTEMPTS = 2;
export const TOKEN_TTL_SECONDS = 2 * 60 * 60;

/**
 * Daily model-call cap per Google identity (MODEL_DAILY_LIMIT, 1–1000). Default 100: a long answer
 * (7 sentences) fully contested and insisted uses 1 check + 1 generate + 1 verify + 7 contest + 7 insist + 1 review = 18
 * calls, plus 2 for each time the round is written again; 5 domande = about 100. Raise it with DAILY_LIMIT (20 per domanda).
 * Refused and rephrase answers count, because the model was called.
 */
export const DEFAULT_MODEL_DAILY_LIMIT = 100;

export function modelDailyLimitFromEnv(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(n) && n >= 1 && n <= 1000 ? n : DEFAULT_MODEL_DAILY_LIMIT;
}

/** The Lambda stops at 29 s: writing and verifying a round, retry included, must end before that. */
export const GENERATE_BUDGET_MS = 26_000;
export const MODEL_TIMEOUT_MS = 20_000;
/** A rejected or unusable round is written again only if at least this much time is left. */
export const RETRY_MIN_MS = 10_000;
export const ROUND_ATTEMPTS = 3;
/** Sentences a round must still have after the check has dropped the wrong ones. */
export const MIN_SENTENCES = 3;
/** How many drafts the chooser reads in one call. */
export const CHOICE_SIZE = 4;
/** The planted sentence is asked for at a random index from 1 to this one: the first sentence answers the question, and it is true. */
export const LAST_PLACE = 5;
/** How many rounds are written at once for a question, to show the best. */
export const DRAFTS = 2;
/** Writes the rounds, chooses the best and answers the objections. The model in OPENROUTER_MODEL does the rest. */
export const ROUND_MODEL = "anthropic/claude-sonnet-5.6";
