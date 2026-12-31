/**
 * Plays the evals with the Claude plan signed in on this computer, through Claude Code, instead of paying OpenRouter.
 * Answers like OpenRouter's endpoint, so nothing else changes. Not the same as the live game: no temperature and no JSON
 * mode, and each call starts a program, so times mean nothing. Confirm a winner with OpenRouter.
 */
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const cwd = mkdtempSync(path.join(tmpdir(), "evals-"));
// Without these, Claude Code uses the signed-in plan and never a paid key.
const PAID = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL"];
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !PAID.includes(name)));
/** MAX_THINKING_TOKENS alone is not enough: Claude Code lets Haiku 5.5 think anyway, and the live game does not. */
const NO_THINKING = { MAX_THINKING_TOKENS: "0", CLAUDE_CODE_EXTRA_BODY: JSON.stringify({ thinking: { type: "disabled" } }) };
/** Set once the plan's limit is reached: every later call fails at once and the results are incomplete. */
export let planStopped = "";

interface Body { model: string; messages: { role: string; content: string }[]; reasoning?: { effort?: string } }
interface Out { result?: string; is_error?: boolean; total_cost_usd?: number }

function ask(args: string[], thinking: boolean, input: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(process.env.CLAUDE_BIN ?? "claude", args, { cwd, env: { ...env, ...(thinking ? {} : NO_THINKING) }, timeout: 180_000 });
    let out = "", err = "";
    p.stdout.on("data", d => { out += d; });
    p.stderr.on("data", d => { err += d; });
    p.on("error", reject);
    p.on("close", () => { if (out) resolve(out); else reject(new Error(err || "no output")); });
    p.stdin.on("error", () => {});
    p.stdin.end(input);
  });
}

export const claudeFetch = (async (_url: string, init: { body: string }) => {
  if (planStopped) throw new Error(planStopped);
  const b = JSON.parse(init.body) as Body;
  // Only a call that asks for no reasoning turns thinking off: the judge thinks. Medium is the default effort of these models.
  const off = b.reasoning?.effort === "none", text = (role: string) => b.messages.filter(m => m.role === role).map(m => m.content).join("\n\n");
  const raw = await ask([
    "-p", "--model", b.model.replace(/^anthropic\//, "").replace(/\./g, "-"), "--safe-mode", "--tools", "", "--strict-mcp-config", "--setting-sources", "",
    "--no-session-persistence", "--output-format", "json", "--system-prompt", text("system") || "Return only JSON.",
    "--effort", off || !b.reasoning?.effort ? "medium" : b.reasoning.effort
  ], !off, text("user"));
  const out = JSON.parse(raw) as Out;
  if (out.is_error || typeof out.result !== "string") {
    if (/hit your .*limit|usage limit/i.test(out.result ?? "")) planStopped = out.result!;
    return new Response("{}", { status: 502 });
  }
  return Response.json({ choices: [{ message: { content: out.result } }], usage: { cost: out.total_cost_usd ?? 0 } });
}) as unknown as typeof fetch;
