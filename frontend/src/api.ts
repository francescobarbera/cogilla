import type { AppConfig } from "./config.js";

export interface Quota { left: number; max: number; resetAt: string }
export type Trick = "inventato" | "generalizzazione" | "cifra" | "causa" | "fonte";
export interface DefenceReply { sentence: number; concede: boolean; reply: string; attempt: number; closed: boolean }
export type ReviewItem =
  | { kind: "catch"; sentence: number; text: string; conceded: boolean; reasonRight: boolean; half: boolean; truth: string; trick: Trick }
  | { kind: "falseAlarm"; sentence: number; text: string }
  | { kind: "missed"; sentence: number; text: string; truth: string; trick: Trick };
export interface Review { items: ReviewItem[]; found: number; total: number; falseAlarms: number; halves: number; tip: string; question: string }
export type Generated =
  | { status: "ok"; sentences: string[]; token: string; quota: Quota }
  | { status: "rephrase" | "refused"; quota: Quota };

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, readonly body: Record<string, unknown> = {}) { super(code); }
}

export interface Api {
  me(): Promise<{ consented: boolean; quota: Quota }>;
  consent(): Promise<void>;
  generate(question: string): Promise<Generated>;
  contest(token: string, objections: { sentence: number; text: string }[]): Promise<{ replies: DefenceReply[]; token: string }>;
  insist(token: string, sentence: number, text: string): Promise<{ reply: DefenceReply; token: string }>;
  review(token: string): Promise<Review>;
  deleteAccount(): Promise<void>;
}

export function createApi(cfg: AppConfig, idToken: () => string | null, fetchFn: typeof fetch = (...a) => fetch(...a)): Api {
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const tok = idToken();
    if (!tok) throw new ApiError(401, "unauthorized");
    let res: Response;
    try {
      res = await fetchFn(cfg.apiUrl + path, {
        method,
        headers: { authorization: `Bearer ${tok}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
    } catch {
      throw new ApiError(0, "network");
    }
    const data = await res.json().catch(() => ({})) as Record<string, unknown>;
    if (!res.ok) throw new ApiError(res.status, typeof data.error === "string" ? data.error : `http_${res.status}`, data);
    return data as T;
  }
  return {
    me: () => call("GET", "/me"),
    consent: () => call<unknown>("POST", "/consent", { accepted: true }).then(() => undefined),
    generate: question => call("POST", "/exercise", { question }),
    contest: (token, objections) => call("POST", "/contest", { token, objections }),
    insist: (token, sentence, text) => call("POST", "/insist", { token, sentence, text }),
    review: token => call("POST", "/review", { token }),
    deleteAccount: () => call<unknown>("DELETE", "/account").then(() => undefined)
  };
}
