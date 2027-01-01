import { logUsage } from "./log.js";

/** Minimal OpenRouter chat client. Server-side only: the key is read from Parameter Store by the Lambda. */
export interface ChatMessage { role: "system" | "user"; content: string }

export interface Llm {
  /** Returns the parsed JSON object produced by the model. Throws LlmError on any failure. */
  json(messages: ChatMessage[], timeoutMs?: number): Promise<unknown>;
}

export class LlmError extends Error {
  /** `resetsAt`: only for "budget", when OpenRouter says when it answers again. */
  constructor(readonly code: string, readonly resetsAt?: string) { super(code); }
}

export interface OpenRouterOptions {
  apiKey: () => Promise<string>;
  model: string;
  /** Lets the model think before it answers. Off when missing. */
  effort?: "low" | "medium" | "high";
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  endpoint?: string;
}

interface Usage { prompt_tokens?: number; completion_tokens?: number }

export class OpenRouterClient implements Llm {
  constructor(private readonly o: OpenRouterOptions) {
    if (!o.model) throw new Error("OPENROUTER_MODEL is not set");
  }

  /** Logs how long the call took, answered or not, and the tokens it used when OpenRouter reports them. */
  async json(messages: ChatMessage[], timeoutMs = this.o.timeoutMs ?? 20_000): Promise<unknown> {
    const started = performance.now();
    const usage: Usage = {};
    try {
      return await this.call(messages, usage, timeoutMs);
    } finally {
      logUsage("ai_call", { ms: Math.round(performance.now() - started), tokensIn: usage.prompt_tokens, tokensOut: usage.completion_tokens });
    }
  }

  private async call(messages: ChatMessage[], usage: Usage, timeoutMs: number): Promise<unknown> {
    const f = this.o.fetchFn ?? fetch;
    let res: Response;
    try {
      res = await f(this.o.endpoint ?? "https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          authorization: `Bearer ${await this.o.apiKey()}`,
          "content-type": "application/json",
          "x-title": "Cogilla"
        },
        body: JSON.stringify({
          model: this.o.model,
          messages,
          // Models that think refuse a temperature of their own.
          ...(this.o.effort ? {} : { temperature: 0.7 }),
          // Thinking counts as output, so it needs room of its own.
          max_tokens: this.o.effort ? 6000 : 1800,
          response_format: { type: "json_object" },
          // Off by default: with it on and 1200 tokens in all, Claude Haiku 5.5 spent them all reasoning and returned no JSON (#3).
          reasoning: { effort: this.o.effort ?? "none" }
        }),
        signal: AbortSignal.timeout(timeoutMs)
      });
    } catch {
      throw new LlmError("network");
    }
    if (!res.ok) throw await refusal(res);
    let body: { choices?: { message?: { content?: string } }[]; usage?: Usage };
    try { body = await res.json() as typeof body; } catch { throw new LlmError("bad_body"); }
    Object.assign(usage, body.usage);
    const content = body.choices?.[0]?.message?.content;
    if (typeof content !== "string") throw new LlmError("no_content");
    return parseJsonObject(content);
  }
}

/** Tells money that has run out (a daily or weekly limit, or the credit) from any other refusal: it needs days or a person, not a new try. */
async function refusal(res: Response): Promise<LlmError> {
  const body = await res.json().catch(() => null) as { error?: { metadata?: { limit_source?: unknown; resets_at?: unknown } } } | null;
  const { limit_source: source, resets_at: resets } = body?.error?.metadata ?? {};
  // A 403 is also used for moderation, and this 402 only means too many calls at the same moment.
  const spent = res.status === 402 ? source !== "openrouter_in_flight_budget"
    : res.status === 403 && ["openrouter_workspace_budget", "openrouter_key_limit", "openrouter_guardrail_budget"].includes(source as string);
  return spent ? new LlmError("budget", typeof resets === "string" ? resets : undefined) : new LlmError(`http_${res.status}`);
}

/** Accepts a bare JSON object, optionally wrapped in a ```json fence. */
export function parseJsonObject(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try { return JSON.parse(trimmed); } catch { /* maybe only a bracket is missing */ }
  try { return JSON.parse(closeBrackets(trimmed)); } catch { throw new LlmError("not_json"); }
}

/** Adds the closing brackets that Claude Haiku 5.5 sometimes forgets, as in {"a":[{"b":1],"c":2} and {"a":[{"b":1},"c":2}. Touches nothing else. */
function closeBrackets(text: string): string {
  const open: string[] = [];
  let out = "", inString = false, comma = -1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (inString) {
      if (c === "\\") { out += c + (text[++i] ?? ""); continue; }
      if (c === "\"") inString = false;
    } else if (c === "\"") inString = true;
    else if (c === "{") open.push("}");
    else if (c === "[") open.push("]");
    else if (c === ",") comma = out.length;
    // A key inside a list: the list had to end at the last comma.
    else if (c === ":" && open.at(-1) === "]" && comma >= 0) { out = `${out.slice(0, comma)}]${out.slice(comma)}`; open.pop(); }
    else if (c === "}" || c === "]") {
      while (open.length && open.at(-1) !== c) out += open.pop();
      open.pop();
    }
    out += c;
  }
  // Text cut inside a string is a truncated answer, not a forgotten bracket.
  return inString ? text : out + open.reverse().join("");
}
