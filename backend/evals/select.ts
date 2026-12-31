/**
 * Which model chooses best between the drafts of a round? Uses the drafts saved by run.ts, so nothing is written again.
 * Every draft gets a verdict from the judge (kept beside the results), then each chooser picks one draft per question.
 * Usage: tsx evals/select.ts <results.json> [--choosers model:effort,...] [--limit <questions>] — on the local Claude plan.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import type { PlantedError } from "../src/exercise.js";
import { OpenRouterClient } from "../src/openrouter.js";
import { chooseMessages, parseChoice } from "../src/prompts.js";
import { claudeFetch, planStopped } from "./claude-cli.js";
import { hasGoodError, type Judgement, makeJudge } from "./judge.js";

const { values: opt, positionals: [file] } = parseArgs({ allowPositionals: true, options: {
  choosers: { type: "string", default: "claude-haiku-5.5:low,claude-haiku-5.5:medium,claude-sonnet-5.6:low" }, limit: { type: "string", default: "1000" }, parallel: { type: "string", default: "8" }, drafts: { type: "string", default: "4" }
} });
if (!file) throw new Error("which results file?");
const say = console.log.bind(console);
console.log = () => {};
interface Draft { sentences: string[]; errors: PlantedError[]; recipe?: string }
interface Saved { question: string; written: Draft[] }
const results = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
const groups = Object.entries(results).filter((e): e is [string, Saved[]] => Array.isArray(e[1]) && !!(e[1] as Saved[])[0]?.written)
  .flatMap(([label, rounds]) => rounds.map(r => ({ label, question: r.question, drafts: r.written.slice(0, Number(opt.drafts)) }))).filter(g => g.drafts.length > 1).slice(0, Number(opt.limit));

async function pool<T, R>(items: T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Number(opt.parallel) }, async () => { while (next < items.length) { const i = next++; out[i] = await work(items[i]!); } }));
  return out;
}
const id = (question: string, d: Draft) => JSON.stringify([question, d.sentences, d.errors.map(e => e.sentence)]);
const labelFile = file.replace(/\.json$/, ".labels.json");
const labels = existsSync(labelFile) ? JSON.parse(readFileSync(labelFile, "utf8")) as Record<string, Judgement> : {};
const judge = makeJudge(claudeFetch, "none", "anthropic/claude-opus-5.6");
async function label(q: string, d: Draft): Promise<void> {
  if (labels[id(q, d)]) return;
  const j = await judge(q, d);
  if (j) labels[id(q, d)] = j;
}
await pool(groups.flatMap(g => g.drafts.map(d => ({ q: g.question, d }))), ({ q, d }) => label(q, d));
writeFileSync(labelFile, JSON.stringify(labels, null, 1));

const good = (q: string, d: Draft) => hasGoodError({ judged: labels[id(q, d)] });
const pct = (n: number, of: number) => `${n}/${of} (${of ? Math.round((100 * n) / of) : 0}%)`;
const all = groups.flatMap(g => g.drafts.map(d => good(g.question, d)));
const possible = groups.filter(g => g.drafts.some(d => good(g.question, d)));
say(`good drafts ${pct(all.filter(Boolean).length, all.length)}; questions with at least one: ${pct(possible.length, groups.length)}`);
for (const label of new Set(groups.map(g => g.label))) { const of = groups.filter(g => g.label === label); say(`  ${label}: ${pct(of.filter(g => possible.includes(g)).length, of.length)}, drafts ${pct(of.flatMap(g => g.drafts.filter(d => good(g.question, d))).length, of.flatMap(g => g.drafts).length)}`); }

const recipes = new Set(groups.flatMap(g => g.drafts.map(d => d.recipe ?? "")).filter(Boolean));
for (const r of recipes) { const of = groups.flatMap(g => g.drafts.filter(d => d.recipe === r).map(d => good(g.question, d))); say(`  recipe ${r}: good drafts ${pct(of.filter(Boolean).length, of.length)}`); }

const picks: Record<string, unknown> = {};
for (const chooser of opt.choosers.split(",")) {
  const [model, effort] = chooser.split(":") as [string, "low" | "medium" | "high"];
  const llm = new OpenRouterClient({ apiKey: async () => "none", model: `anthropic/${model}`, effort, fetchFn: claudeFetch });
  const started = Date.now();
  const picked = await pool(groups, async g => {
    const raw = await llm.json(chooseMessages(g.question, g.drafts)).catch((e: { code?: string }) => ({ failed: e.code }));
    try {
      const pick = parseChoice(raw, g.drafts);
      if (pick) await label(g.question, pick); // a new round when the chooser took sentences away
      return { ...g, raw, answered: true, pick, good: !!pick && good(g.question, pick) };
    } catch { return { ...g, raw, answered: false, pick: null, good: false }; }
  });
  const chosen = picked.filter(p => p.pick), none = picked.filter(p => p.answered && !p.pick);
  say(`\n${chooser}: chose ${pct(chosen.length, groups.length)}, of which good ${pct(chosen.filter(p => p.good).length, chosen.length)}; none was good enough ${none.length}, and right in ${none.filter(p => !possible.some(g => g.label === p.label && g.question === p.question)).length}; no answer ${picked.length - chosen.length - none.length}; ${Math.round((Date.now() - started) / 1000)} s in all`);
  const cut = chosen.filter(p => p.pick!.sentences.length < p.drafts[p.pick!.index]!.sentences.length);
  say(`   sentences taken away in ${cut.length}, good ${cut.filter(p => p.good).length}`);
  for (const p of chosen.filter(x => !x.good)) say(`   ✗ ${p.question} #${p.pick!.index}: ${labels[id(p.question, p.pick!)]?.why ?? "no verdict"}`);
  picks[chooser] = picked;
}
writeFileSync(labelFile, JSON.stringify(labels, null, 1));
writeFileSync(file.replace(/\.json$/, ".choices.json"), JSON.stringify(picks, null, 1));
if (planStopped) say(`PLAN LIMIT REACHED (${planStopped}): incomplete`);
