import { afterEach, describe, expect, it, vi } from "vitest";
import { logUsage } from "../src/log.js";
import { OpenRouterClient } from "../src/openrouter.js";

const spy = () => vi.spyOn(console, "log").mockImplementation(() => {});
afterEach(() => vi.restoreAllMocks());
const client = (f: () => Promise<Response>) => new OpenRouterClient({ model: "m", apiKey: async () => "k", fetchFn: f as unknown as typeof fetch });

describe("usage logs", () => {
  it("keeps only numbers", () => {
    const log = spy();
    logUsage("ai_call", { ms: 12, tokensIn: "SEGRETO", tokensOut: undefined });
    expect(log.mock.calls).toEqual([[{ event: "ai_call", ms: 12 }]]);
  });
  it("logs the time and tokens of an AI call, and nothing of what was said", async () => {
    const log = spy();
    await client(async () => new Response(JSON.stringify({ choices: [{ message: { content: '{"a":"SEGRETO"}' } }], usage: { prompt_tokens: 100, completion_tokens: 20, cost: 0.1 } }))).json([{ role: "user", content: "SEGRETO" }]);
    expect(log.mock.calls).toEqual([[{ event: "ai_call", ms: expect.any(Number), tokensIn: 100, tokensOut: 20 }]]);
  });
  it("logs a failed AI call too, once", async () => {
    const log = spy();
    await expect(client(async () => new Response("", { status: 503 })).json([])).rejects.toMatchObject({ code: "http_503" });
    expect(log.mock.calls).toEqual([[{ event: "ai_call", ms: expect.any(Number) }]]);
  });
});
