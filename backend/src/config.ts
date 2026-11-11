export const DEFAULT_DAILY_LIMIT = 5;
export const MIN_DAILY_LIMIT = 3;
export const MAX_DAILY_LIMIT = 5;

/** Reads DAILY_LIMIT (3–5). Anything missing or invalid falls back to the default; out-of-range values are clamped. */
export function dailyLimitFromEnv(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? "", 10);
  if (!Number.isFinite(n)) return DEFAULT_DAILY_LIMIT;
  return Math.min(MAX_DAILY_LIMIT, Math.max(MIN_DAILY_LIMIT, n));
}

export const MAX_QUESTION_CHARS = 300;
export const MAX_OBJECTION_CHARS = 280;
export const MAX_ATTEMPTS = 2;
export const TOKEN_TTL_SECONDS = 2 * 60 * 60;
