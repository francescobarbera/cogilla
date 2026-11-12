import type { AppConfig } from "./config.js";

/**
 * Cognito Hosted UI, OAuth 2.0 authorization code + PKCE, Google only (identity_provider=Google).
 * No third-party auth script: just redirects and one token request to the Cognito domain.
 * The ID token lives in sessionStorage for this tab only.
 */
export interface Session { idToken: string; sub: string; name: string; givenName: string; email: string; exp: number }

export interface Auth {
  session(): Session | null;
  login(): Promise<void>;
  /** Handles ?code=…&state=… after the redirect. Returns true if a session was created. */
  completeLogin(): Promise<boolean>;
  logout(flash?: "loggedOut" | "deleted"): void;
  takeFlash(): "loggedOut" | "deleted" | null;
}

const K = { token: "da.idToken", verifier: "da.pkce", state: "da.state", flash: "da.flash" };

const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf instanceof Uint8Array ? buf : new Uint8Array(buf)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function random(n = 32) { return b64url(crypto.getRandomValues(new Uint8Array(n))); }

export function decodeJwt(token: string): Record<string, unknown> | null {
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    const json = decodeURIComponent(atob(part.replace(/-/g, "+").replace(/_/g, "/")).split("").map(c => "%" + c.charCodeAt(0).toString(16).padStart(2, "0")).join(""));
    return JSON.parse(json) as Record<string, unknown>;
  } catch { return null; }
}

export function sessionFromToken(idToken: string, now = Date.now()): Session | null {
  const c = decodeJwt(idToken);
  if (!c || typeof c.sub !== "string" || typeof c.exp !== "number" || c.exp * 1000 <= now + 30_000) return null;
  const name = typeof c.name === "string" ? c.name : "";
  const givenName = typeof c.given_name === "string" ? c.given_name : name.split(" ")[0] ?? "";
  return { idToken, sub: c.sub, name: name || givenName, givenName, email: typeof c.email === "string" ? c.email : "", exp: c.exp };
}

export function createAuth(cfg: AppConfig, store: Storage = sessionStorage, nav: (url: string) => void = u => location.assign(u)): Auth {
  return {
    session() {
      const tok = store.getItem(K.token);
      const s = tok ? sessionFromToken(tok) : null;
      if (tok && !s) store.removeItem(K.token);
      return s;
    },
    async login() {
      const verifier = random(48), state = random(16);
      store.setItem(K.verifier, verifier);
      store.setItem(K.state, state);
      const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
      const q = new URLSearchParams({
        identity_provider: "Google", response_type: "code", client_id: cfg.clientId, redirect_uri: cfg.redirectUri,
        scope: "openid email profile", state, code_challenge: challenge, code_challenge_method: "S256"
      });
      nav(`${cfg.cognitoDomain}/oauth2/authorize?${q}`);
    },
    async completeLogin() {
      const p = new URLSearchParams(location.search);
      const code = p.get("code"), state = p.get("state");
      if (!code && !p.get("error")) return false;
      history.replaceState(null, "", location.pathname + location.hash);
      const verifier = store.getItem(K.verifier), expected = store.getItem(K.state);
      store.removeItem(K.verifier); store.removeItem(K.state);
      if (!code || !verifier || !state || state !== expected) return false;
      const res = await fetch(`${cfg.cognitoDomain}/oauth2/token`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "authorization_code", client_id: cfg.clientId, code, redirect_uri: cfg.redirectUri, code_verifier: verifier })
      });
      if (!res.ok) return false;
      const body = await res.json() as { id_token?: string };
      if (!body.id_token || !sessionFromToken(body.id_token)) return false;
      store.setItem(K.token, body.id_token);
      return true;
    },
    logout(flash) {
      store.removeItem(K.token);
      if (flash) store.setItem(K.flash, flash);
      nav(`${cfg.cognitoDomain}/logout?${new URLSearchParams({ client_id: cfg.clientId, logout_uri: cfg.redirectUri })}`);
    },
    takeFlash() {
      const f = store.getItem(K.flash);
      store.removeItem(K.flash);
      return f === "loggedOut" || f === "deleted" ? f : null;
    }
  };
}
