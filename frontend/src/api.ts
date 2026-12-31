import type { AppConfig } from "./config.js";

export interface Quota { left: number; max: number; resetAt: string }
export type Trick = "inventato" | "generalizzazione" | "cifra" | "causa" | "fonte";
export interface DefenceReply { sentence: number; concede: boolean; reply: string; attempt: number; closed: boolean }
export type ReviewItem =
  | { kind: "catch"; sentence: number; text: string; conceded: boolean; reasonRight: boolean; half: boolean; truth: string; how?: string; trick: Trick }
  | { kind: "falseAlarm"; sentence: number; text: string }
  | { kind: "missed"; sentence: number; text: string; truth: string; how?: string; trick: Trick };
/** The current week in short. Missing when the server could not read it. */
export interface WeekSummary { played: number; goal: number; won: boolean }
export interface Review { items: ReviewItem[]; found: number; total: number; falseAlarms: number; halves: number; tip: string; question: string; week?: WeekSummary }
export interface Totals { found: number; total: number; falseAlarms: number }
export interface DayRound extends Totals { contested: boolean }
export type TrickCounts = Partial<Record<Trick, { found: number; total: number }>>;
export interface ProgressWeek extends Totals {
  /** Monday, "YYYY-MM-DD". */
  start: string;
  days: { day: string; played: boolean; rounds: DayRound[] }[];
  daysPlayed: number; won: boolean; tricks: TrickCounts;
}
/** Oldest week first; the last one is the current week. `before` holds the totals of the 4 weeks before each one. */
export interface Progress { today: string; goal: number; streak: number; weeks: ProgressWeek[]; before: Record<string, Totals>; tricks: TrickCounts }
export type Generated =
  | { status: "ok"; sentences: string[]; token: string; quota: Quota }
  | { status: "rephrase" | "refused" | "self_harm"; quota: Quota };

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, readonly body: Record<string, unknown> = {}) { super(code); }
}

export interface Api {
  /** `privacyUpdated`: the terms were accepted before the current privacy text, and its notice has not been seen. */
  me(): Promise<{ consented: boolean; privacyUpdated?: boolean; quota: Quota; week?: WeekSummary }>;
  consent(): Promise<void>;
  privacySeen(): Promise<void>;
  generate(question: string): Promise<Generated>;
  contest(token: string, objections: { sentence: number; text: string }[]): Promise<{ replies: DefenceReply[]; token: string }>;
  insist(token: string, sentence: number, text: string): Promise<{ reply: DefenceReply; token: string }>;
  review(token: string): Promise<Review>;
  progress(): Promise<Progress>;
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
    privacySeen: () => call<unknown>("POST", "/consent", { seen: true }).then(() => undefined),
    generate: question => call("POST", "/exercise", { question }),
    contest: (token, objections) => call("POST", "/contest", { token, objections }),
    insist: (token, sentence, text) => call("POST", "/insist", { token, sentence, text }),
    review: token => call("POST", "/review", { token }),
    progress: () => call("GET", "/progress"),
    deleteAccount: () => call<unknown>("DELETE", "/account").then(() => undefined)
  };
}
