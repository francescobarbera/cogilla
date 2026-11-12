import { createHash } from "node:crypto";

/**
 * The Cognito user behind a request, re-checked on every call (the JWT authorizer alone cannot tell
 * that a user was deleted). `googleId` is the stable Google subject from the user's `identities`.
 */
export interface IdentityRecord { sub: string; googleId: string }

export interface Identity {
  /** Current Cognito user for this username, or null if it no longer exists. */
  lookup(username: string): Promise<IdentityRecord | null>;
  /** Revokes the user's refresh/access tokens. */
  signOut(username: string): Promise<void>;
  remove(username: string): Promise<void>;
}

/** Google subject from Cognito's `identities` attribute (JSON array); null if there is no Google identity. */
export function googleIdFromIdentities(raw: unknown): string | null {
  let list: unknown = raw;
  if (typeof raw === "string") { try { list = JSON.parse(raw); } catch { return null; } }
  if (!Array.isArray(list)) return null;
  const g = list.find(i => (i as { providerName?: unknown })?.providerName === "Google") as { userId?: unknown } | undefined;
  return typeof g?.userId === "string" && g.userId ? g.userId : null;
}

/** Pseudonymous, stable key for the per-day counters: the raw Google id is never stored. */
export function ownerKey(googleId: string): string {
  return createHash("sha256").update(`deficienza-artificiale:google:${googleId}`).digest("hex");
}
