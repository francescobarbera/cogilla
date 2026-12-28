/**
 * The only logger the backend uses. It accepts a fixed event name and a short error code,
 * never free text, so questions, objections, model output, tokens and secrets cannot reach the logs.
 */
export type LogEvent = "llm_failed" | "llm_invalid_output" | "token_rejected" | "quota_error" | "unhandled" | "delete_failed" | "generate_failed" | "progress_save_failed";

export function logEvent(event: LogEvent, code?: string): void {
  const safeCode = code && /^[A-Za-z0-9_.:-]{1,64}$/.test(code) ? code : undefined;
  console.error(JSON.stringify({ event, code: safeCode }));
}
