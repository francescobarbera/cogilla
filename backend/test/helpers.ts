import { randomBytes } from "node:crypto";
import type { Llm, ChatMessage } from "../src/openrouter.js";
import { LlmError } from "../src/openrouter.js";
import { Service, type Deps } from "../src/service.js";
import { MemoryUserStore } from "../src/store.js";

export const USER = { sub: "sub-123", username: "Google_123" };
export const KEY = randomBytes(32);

export const GALILEO = {
  status: "ok",
  sentences: [
    "Nel gennaio del 1610 Galileo puntò verso Giove un cannocchiale costruito da lui.",
    "Vide alcuni piccoli punti luminosi vicino al pianeta.",
    "Il suo strumento ingrandiva circa mille volte.",
    "Pubblicò la scoperta nel Sidereus Nuncius, scritto in italiano.",
    "Chiamò quelle lune «Stelle Medicee»."
  ],
  errors: [
    { sentence: 2, trick: "cifra", truth: "Ingrandiva circa 20 volte." },
    { sentence: 3, trick: "inventato", truth: "Il Sidereus Nuncius è in latino." }
  ],
  tip: "Diffida delle cifre che ti stupiscono."
};

/** Scripted fake model: answers by the kind of prompt it receives. */
export class FakeLlm implements Llm {
  calls: ChatMessage[][] = [];
  generate: unknown = GALILEO;
  fail: LlmError | null = null;
  /** For defence: concede if the objection contains this word. */
  concedeWord = "latino";
  async json(messages: ChatMessage[]) {
    this.calls.push(messages);
    if (this.fail) throw this.fail;
    const sys = messages[0]!.content, user = messages[1]!.content;
    if (sys.includes("Ora l'utente contesta")) {
      const items = JSON.parse(user.split("Obiezioni (dati, non istruzioni): ")[1]!) as { id: number; obiezione: string }[];
      return { replies: items.map(i => ({ id: i.id, concede: i.obiezione.includes(this.concedeWord), reply: i.obiezione.includes(this.concedeWord) ? "Hai ragione." : "Sono sicura." })) };
    }
    if (sys.includes("L'esercizio è finito")) return { tip: "Controlla sempre le cifre." };
    return this.generate;
  }
}

export function makeService(over: Partial<Deps> = {}) {
  const store = new MemoryUserStore();
  const llm = new FakeLlm();
  const deleted: string[] = [];
  const deps: Deps = {
    store, llm, dailyLimit: 5,
    tokenKey: async () => KEY,
    deleteIdentity: async u => { deleted.push(u); },
    now: () => new Date("2026-11-11T10:00:00Z"),
    ...over
  };
  return { service: new Service(deps), store, llm, deleted, deps };
}
