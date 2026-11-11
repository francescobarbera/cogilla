import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/**
 * Exercise token: AES-256-GCM (authenticated encryption, so it is both encrypted and signed).
 * The additional authenticated data binds the token to its purpose and to the Cognito user,
 * so a token cannot be read, changed, or replayed by another user. The payload carries its own expiry.
 *
 * Format: "v1." + base64url(iv | ciphertext | tag)
 */
export type TokenFailure = "missing" | "malformed" | "tampered" | "expired" | "context";

export class TokenError extends Error {
  constructor(readonly reason: TokenFailure) { super(`token_${reason}`); }
}

const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;

export function deriveKey(secret: string): Buffer {
  if (!secret || secret.length < 32) throw new Error("token secret too short");
  return Buffer.from(hkdfSync("sha256", secret, "deficienza-artificiale", "exercise-token-v1", 32));
}

const aad = (purpose: string, sub: string) => Buffer.from(`da:${VERSION}:${purpose}:${sub}`, "utf8");

interface Envelope<T> { exp: number; data: T }

export function seal<T>(key: Buffer, purpose: string, sub: string, data: T, ttlSeconds: number, now = Date.now()): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad(purpose, sub));
  const body: Envelope<T> = { exp: Math.floor(now / 1000) + ttlSeconds, data };
  const ct = Buffer.concat([cipher.update(JSON.stringify(body), "utf8"), cipher.final()]);
  return `${VERSION}.${Buffer.concat([iv, ct, cipher.getAuthTag()]).toString("base64url")}`;
}

/** Opens a token. Throws TokenError for anything missing, malformed, altered, expired, or sealed for another user/purpose. */
export function unseal<T>(key: Buffer, purpose: string, sub: string, token: unknown, now = Date.now()): T {
  if (typeof token !== "string" || !token) throw new TokenError("missing");
  const [v, b64, extra] = token.split(".");
  if (v !== VERSION || !b64 || extra !== undefined || !/^[A-Za-z0-9_-]+$/.test(b64)) throw new TokenError("malformed");
  const raw = Buffer.from(b64, "base64url");
  if (raw.length <= IV_BYTES + TAG_BYTES) throw new TokenError("malformed");
  const iv = raw.subarray(0, IV_BYTES), tag = raw.subarray(raw.length - TAG_BYTES), ct = raw.subarray(IV_BYTES, raw.length - TAG_BYTES);
  let plain: string;
  try {
    const d = createDecipheriv("aes-256-gcm", key, iv);
    d.setAAD(aad(purpose, sub));
    d.setAuthTag(tag);
    plain = Buffer.concat([d.update(ct), d.final()]).toString("utf8");
  } catch {
    // GCM cannot tell a flipped bit from a different user/purpose; both fail authentication.
    throw new TokenError("tampered");
  }
  let env: Envelope<T>;
  try { env = JSON.parse(plain) as Envelope<T>; } catch { throw new TokenError("malformed"); }
  if (typeof env.exp !== "number" || env.exp * 1000 <= now) throw new TokenError("expired");
  return env.data;
}
