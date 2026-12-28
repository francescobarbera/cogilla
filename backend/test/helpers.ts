import { randomBytes } from "node:crypto";
import type { Llm, ChatMessage } from "../src/openrouter.js";
import { LlmError } from "../src/openrouter.js";
import { Service, type Deps } from "../src/service.js";
import { MemoryUserStore } from "../src/store.js";
import { type Identity, type IdentityRecord, ownerKey } from "../src/identity.js";

export const GOOGLE_ID = "109876543210987654321";
export const USER = { sub: "sub-123", username: "Google_123", owner: ownerKey(GOOGLE_ID) };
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
  check: unknown = { verdict: "ok" };
  /** Fails only the content check. */
  failCheck: LlmError | null = null;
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
    if (sys.includes("Sei il controllo dei contenuti")) {
      if (this.failCheck) throw this.failCheck;
      return this.check;
    }
    return this.generate;
  }
}

/** Fake Cognito user directory: username -> current user. */
export class FakeIdentity implements Identity {
  users = new Map<string, IdentityRecord>([[USER.username, { sub: USER.sub, googleId: GOOGLE_ID }]]);
  log: string[] = [];
  async lookup(username: string) { return this.users.get(username) ?? null; }
  async signOut(username: string) { this.log.push(`signOut:${username}`); }
  async remove(username: string) { this.log.push(`remove:${username}`); this.users.delete(username); }
}

export function makeService(over: Partial<Deps> = {}) {
  const store = new MemoryUserStore();
  const llm = new FakeLlm();
  const identity = new FakeIdentity();
  const deps: Deps = {
    store, llm, dailyLimit: 5, modelDailyLimit: 50, identity,
    tokenKey: async () => KEY,
    now: () => new Date("2026-11-11T10:00:00Z"),
    ...over
  };
  return { service: new Service(deps), store, llm, identity, deleted: identity.log, deps };
}
