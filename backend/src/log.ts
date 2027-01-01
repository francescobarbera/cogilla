/**
 * The only logger the backend uses. It accepts a fixed event name, a short error code and numbers,
 * never free text, so questions, objections, model output, tokens and secrets cannot reach the logs,
 * and never who the player is.
 *
 * Objects, not strings: with the Lambda's JSON log format each one lands under "message", where the
 * metric filters in tofu/monitoring.tf read it. Renaming an event or a field means changing them too.
 */
export type LogEvent = "llm_failed" | "llm_invalid_output" | "token_rejected" | "quota_error" | "unhandled" | "delete_failed" | "generate_failed" | "progress_save_failed" | "count_failed";
export type UsageEvent = "ai_call" | "round_started" | "round_finished" | "round_trimmed" | "round_rejected" | "registered_users";

export function logEvent(event: LogEvent, code?: string): void {
  const safeCode = code && /^[A-Za-z0-9_.:-]{1,64}$/.test(code) ? code : undefined;
  console.error({ event, code: safeCode });
}

/** Something that happened, not a failure. Anything that is not a finite number is dropped. */
export function logUsage(event: UsageEvent, numbers: Record<string, unknown> = {}): void {
  // eslint-disable-next-line no-console -- not a failure, so it must not be logged as WARN or ERROR
  console.log({ event, ...Object.fromEntries(Object.entries(numbers).filter(([, v]) => Number.isFinite(v))) });
}
