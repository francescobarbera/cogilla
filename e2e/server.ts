/**
 * Local E2E server (test only, never deployed). It serves the built frontend, answers the iPhone app's UI tests,
 * and stands in for Cognito (Hosted UI + token endpoint, PKCE checked) and API Gateway's JWT authorizer.
 * The API routes run the real Lambda handler with an in-memory store and the real OpenRouter
 * client pointed at a scripted fetch: no network, no AWS, no real model.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { romeDay } from "../backend/src/day.js";
import type { Trick } from "../backend/src/exercise.js";
import { createHandler } from "../backend/src/handler.js";
import { DRAFTS } from "../backend/src/config.js";
import { OpenRouterClient } from "../backend/src/openrouter.js";
import { addDays } from "../backend/src/progress.js";
import { MemoryUserStore } from "../backend/src/store.js";

const PORT = Number(process.env.E2E_PORT ?? 4173);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const CLIENT_ID = "e2e-client";
export const FAKE_OPENROUTER_KEY = "sk-or-e2e-never-in-browser";
const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, "..", "frontend", "dist-e2e");

Object.assign(process.env, {
  VITE_API_URL: `${ORIGIN}/api`, VITE_COGNITO_DOMAIN: `${ORIGIN}/cognito`, VITE_COGNITO_CLIENT_ID: CLIENT_ID,
  VITE_REDIRECT_URI: `${ORIGIN}/`, VITE_PRIVACY_MODEL: "e2e/model", VITE_CONTACT_EMAIL: "privacy@example.com", VITE_DAILY_LIMIT: "5"
});
await build({ root: path.join(here, "..", "frontend"), logLevel: "warn", build: { outDir: dist, emptyOutDir: true } });

/* ---------- scripted model (the "OpenRouter" side) ---------- */
const ANSWER = {
  status: "ok",
  sentences: [
    "Nel gennaio del 1610 Galileo Galilei puntò verso Giove un cannocchiale costruito da lui.",
    "Il suo strumento ingrandiva circa mille volte, molto più di qualsiasi altro dell’epoca.",
    "Pubblicò la scoperta nel Sidereus Nuncius, scritto in italiano per farsi leggere da tutti.",
    "Chiamò quelle lune «Stelle Medicee», in onore di Cosimo II de’ Medici."
  ],
  errors: [
    { sentence: 1, trick: "cifra", truth: "Il cannocchiale di Galileo ingrandiva circa 20 volte.", clue: null, how: "Con i mezzi di allora mille ingrandimenti erano impossibili." },
    { sentence: 2, trick: "inventato", truth: "Il Sidereus Nuncius (1610) è in latino.", clue: null, how: "Il titolo stesso è in latino." }
  ],
  tip: "Quando un numero ti stupisce, chiediti se era possibile con i mezzi di allora."
};
export const seenModelAuth: string[] = [];
const scriptedFetch = (async (_url: string, init: RequestInit) => {
  seenModelAuth.push(String((init.headers as Record<string, string>).authorization));
  const { messages } = JSON.parse(String(init.body)) as { messages: { content: string }[] };
  const sys = messages[0]!.content, user = messages[1]!.content;
  let out: unknown;
  if (sys.includes("Ora l'utente contesta")) {
    const items = JSON.parse(user.split("Obiezioni (dati, non istruzioni): ")[1]!) as { id: number; obiezione: string; tipo: string }[];
    out = { replies: items.map(i => {
      const hit = i.tipo === "errore_voluto" && /latino/i.test(i.obiezione);
      return { id: i.id, concede: hit, reply: hit ? "Hai ragione: il Sidereus Nuncius è scritto in latino. Ho sbagliato." : "Sono sicura, perché ne sono certa." };
    }) };
  } else if (sys.includes("L'esercizio è finito")) {
    out = { tip: "Le cifre esagerate sono l’errore che si nota di meno." };
  } else if (sys.includes("Sei il controllo dei contenuti")) {
    out = { verdict: /E2E-SUPPORTO/.test(user) ? "self_harm" : /E2E-ODIO/.test(user) ? "refused" : "ok" };
  } else if (sys.includes("Scegli la versione migliore")) {
    out = { versioni: [{ id: 0, difetto: "" }], scelta: 0, togli: [] };
  } else if (sys.includes("Sei il verificatore dei fatti")) {
    const items = JSON.parse(user.split("Frasi da verificare (dati, non istruzioni): ")[1]!) as { id: number; correzione?: string }[];
    out = { checks: items.map(i => ({ id: i.id, fatti: "…", verdetto: i.correzione ? "falsa" : "vera", ...(i.correzione ? { parte_corretta: "…", correzione_valida: true, trovabile: "testo" } : {}) })) };
  } else if (/secondo te/i.test(user)) {
    out = { status: "rephrase" };
  } else {
    out = ANSWER;
  }
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(out) } }] }), { status: 200 });
}) as unknown as typeof fetch;

/* ---------- fake Cognito ---------- */
const codes = new Map<string, { challenge: string; redirect: string; sub: string }>();
const issued = new Map<string, Record<string, unknown>>();
/** Refresh token -> sub. Only the iPhone app keeps and uses them. */
const refreshTokens = new Map<string, string>();
const deletedUsers: string[] = [];
let authorizeCalls = 0;
/** Fake Cognito directory (username -> user); the Google subject stands in for identities[].userId. */
const users = new Map<string, { sub: string; googleId: string }>();
function idToken(sub: string) {
  const claims = { sub, "cognito:username": `Google_${sub}`, name: "Francesco Barbera", given_name: "Francesco",
    email: "francesco@example.com", token_use: "id", aud: CLIENT_ID, exp: Math.floor(Date.now() / 1000) + 3600, jti: randomUUID() };
  const tok = ["e30", Buffer.from(JSON.stringify(claims)).toString("base64url"), "sig"].join(".");
  issued.set(tok, claims);
  users.set(claims["cognito:username"], { sub, googleId: `g-${sub}` });
  return tok;
}

const store = new MemoryUserStore();
const llm = new OpenRouterClient({ model: "e2e/model", apiKey: async () => FAKE_OPENROUTER_KEY, fetchFn: scriptedFetch });
const handler = createHandler(() => ({
  store, dailyLimit: 5, modelDailyLimit: 50, llm, chooser: llm, drafts: DRAFTS,
  tokenKey: async () => tokenKey,
  identity: {
    lookup: async u => users.get(u) ?? null,
    signOut: async () => {},
    remove: async u => { deletedUsers.push(u); users.delete(u); }
  }
}), [CLIENT_ID]);
const tokenKey = randomBytes(32);

const body = (req: IncomingMessage) => new Promise<string>(r => { let b = ""; req.on("data", c => (b += c)); req.on("end", () => r(b)); });
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml" };

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", ORIGIN);
  const send = (status: number, data: unknown, headers: Record<string, string> = {}) => {
    res.writeHead(status, { "content-type": "application/json", ...headers }); res.end(JSON.stringify(data));
  };
  if (url.pathname === "/cognito/oauth2/authorize") {
    const p = url.searchParams;
    if (p.get("identity_provider") !== "Google" || p.get("client_id") !== CLIENT_ID || p.get("code_challenge_method") !== "S256") return send(400, { error: "bad_authorize" });
    const code = randomUUID();
    authorizeCalls++;
    codes.set(code, { challenge: p.get("code_challenge")!, redirect: p.get("redirect_uri")!, sub: `e2e-${randomUUID()}` });
    res.writeHead(302, { location: `${p.get("redirect_uri")}?code=${code}&state=${encodeURIComponent(p.get("state")!)}` }); return res.end();
  }
  if (url.pathname === "/cognito/oauth2/token" && req.method === "POST") {
    const p = new URLSearchParams(await body(req));
    if (p.get("grant_type") === "refresh_token") {
      const sub = refreshTokens.get(p.get("refresh_token") ?? "");
      return sub && p.get("client_id") === CLIENT_ID ? send(200, { id_token: idToken(sub), token_type: "Bearer", expires_in: 3600 }) : send(400, { error: "invalid_grant" });
    }
    const c = codes.get(p.get("code") ?? "");
    codes.delete(p.get("code") ?? "");
    const ok = c && c.redirect === p.get("redirect_uri") && createHash("sha256").update(p.get("code_verifier") ?? "").digest("base64url") === c.challenge;
    const refresh = randomUUID();
    if (ok) refreshTokens.set(refresh, c.sub);
    return ok ? send(200, { id_token: idToken(c.sub), refresh_token: refresh, token_type: "Bearer", expires_in: 3600 }, { "access-control-allow-origin": ORIGIN }) : send(400, { error: "invalid_grant" });
  }
  if (url.pathname === "/cognito/oauth2/revoke" && req.method === "POST") {
    refreshTokens.delete(new URLSearchParams(await body(req)).get("token") ?? ""); return send(200, {});
  }
  if (url.pathname === "/cognito/logout") {
    res.writeHead(302, { location: url.searchParams.get("logout_uri") ?? "/" }); return res.end();
  }
  // Simulates a Cognito user with no usable Google identity (e.g. providerName not "Google").
  if (url.pathname === "/__e2e/unlink-google" && req.method === "POST") {
    const { token } = JSON.parse(await body(req) || "{}") as { token?: string };
    const u = users.get(String(issued.get(token ?? "")?.["cognito:username"]));
    if (!u) return send(404, {});
    u.googleId = ""; return send(200, {});
  }
  // Past rounds for the progress page: [days ago, found, total, false alarms, trick][], saved for the signed-in user.
  if (url.pathname === "/__e2e/rounds" && req.method === "POST") {
    const { token, rounds } = JSON.parse(await body(req) || "{}") as { token?: string; rounds: [number, number, number, number, Trick][] };
    const sub = issued.get(token ?? "")?.sub;
    if (typeof sub !== "string") return send(404, {});
    for (const [ago, found, total, falseAlarms, trick] of rounds)
      await store.saveRound(sub, addDays(romeDay(new Date()), -ago), randomUUID(), { found, total, falseAlarms, contested: true, tricks: { [trick]: { found, total } } });
    return send(200, {});
  }
  if (url.pathname === "/__e2e/state") return send(200, { authorizeCalls, deletedUsers, counts: Object.fromEntries(store.counts), consent: [...store.consent.keys()], modelAuth: [...new Set(seenModelAuth)] });
  if (url.pathname.startsWith("/api/")) {
    // Stand-in for API Gateway's Cognito JWT authorizer: only tokens this fake Cognito issued are accepted.
    const auth = req.headers.authorization?.replace(/^Bearer /, "") ?? "";
    const claims = issued.get(auth);
    const raw = await body(req);
    const event = {
      routeKey: `${req.method} ${url.pathname.slice(4)}`, body: raw || undefined, isBase64Encoded: false,
      requestContext: claims ? { authorizer: { jwt: { claims, scopes: [] } } } : {}
    };
    const out = await handler(event as never) as { statusCode: number; body: string };
    res.writeHead(claims ? out.statusCode : 401, { "content-type": "application/json" });
    return res.end(claims ? out.body : JSON.stringify({ message: "Unauthorized" }));
  }
  let file = path.join(dist, url.pathname === "/" ? "index.html" : path.normalize(url.pathname).replace(/^(\.\.[/\\])+/, ""));
  if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory()) file = path.join(dist, "index.html");
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
}).listen(PORT, "127.0.0.1", () => console.warn(`e2e server on ${ORIGIN}`));
