import { describe, expect, it, vi } from "vitest";
import { OpenRouterClient } from "../src/openrouter.js";

const ok = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });

describe("OpenRouter client (mocked fetch)", () => {
  it("sends the model from config and the key only as a bearer header", async () => {
    const fetchFn = vi.fn(async () => ok("{\"status\":\"rephrase\"}"));
    const c = new OpenRouterClient({ model: "vendor/model-x", apiKey: async () => "sk-test", fetchFn: fetchFn as unknown as typeof fetch });
    expect(await c.json([{ role: "user", content: "hi" }])).toEqual({ status: "rephrase" });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer sk-test");
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe("vendor/model-x");
    expect(JSON.stringify(body)).not.toContain("sk-test");
  });
  it("turns reasoning off with reasoning.effort none, keeping max_tokens and JSON mode (#3)", async () => {
    const fetchFn = vi.fn(async () => ok("{\"status\":\"rephrase\"}"));
    const c = new OpenRouterClient({ model: "anthropic/claude-haiku-5.5", apiKey: async () => "k", fetchFn: fetchFn as unknown as typeof fetch });
    await c.json([{ role: "user", content: "hi" }]);
    const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(body.reasoning).toEqual({ effort: "none" });
    expect(body.max_tokens).toBe(1800);
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.model).toBe("anthropic/claude-haiku-5.5");
  });
  it("maps HTTP, network and format failures to LlmError codes", async () => {
    const mk = (f: () => Promise<Response>) => new OpenRouterClient({ model: "m", apiKey: async () => "k", fetchFn: f as unknown as typeof fetch });
    await expect(mk(async () => new Response("", { status: 503 })).json([])).rejects.toMatchObject({ code: "http_503" });
    await expect(mk(async () => { throw new TypeError("net"); }).json([])).rejects.toMatchObject({ code: "network" });
    await expect(mk(async () => ok("nope")).json([])).rejects.toMatchObject({ code: "not_json" });
    await expect(mk(async () => new Response("{}", { status: 200 })).json([])).rejects.toMatchObject({ code: "no_content" });
  });
  it("tells spent money from other refusals", async () => {
    const refuse = (status: number, error?: unknown) => new OpenRouterClient({ model: "m", apiKey: async () => "k", fetchFn: (async () => new Response(JSON.stringify({ error }), { status })) as unknown as typeof fetch }).json([]);
    const from = (limit_source: string, more = {}) => ({ code: 403, message: "$5.04 of $5.00 used", metadata: { limit_source, ...more } });
    await expect(refuse(403, from("openrouter_workspace_budget", { resets_at: "2027-01-04T00:00:00.000Z" }))).rejects.toMatchObject({ code: "budget", resetsAt: "2027-01-04T00:00:00.000Z" });
    await expect(refuse(403, from("openrouter_key_limit", { resets_at: null }))).rejects.toMatchObject({ code: "budget", resetsAt: undefined });
    await expect(refuse(402)).rejects.toMatchObject({ code: "budget" });
    await expect(refuse(402, from("openrouter_in_flight_budget"))).rejects.toMatchObject({ code: "http_402" });
    await expect(refuse(403, { code: 403, message: "moderation" })).rejects.toMatchObject({ code: "http_403" });
  });
  it("requires a model id", () => {
    expect(() => new OpenRouterClient({ model: "", apiKey: async () => "k" })).toThrow();
  });
});
