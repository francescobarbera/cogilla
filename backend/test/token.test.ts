import { describe, expect, it } from "vitest";
import { deriveKey, seal, TokenError, unseal } from "../src/token.js";

const key = deriveKey("a".repeat(48));
const other = deriveKey("b".repeat(48));
const data = { errors: [{ sentence: 2, truth: "segreto" }] };

const reason = (f: () => unknown) => { try { f(); } catch (e) { return (e as TokenError).reason; } return "ok"; };

describe("exercise token", () => {
  it("round-trips and hides the payload", () => {
    const t = seal(key, "exercise", "u1", data, 60);
    expect(t).not.toContain("segreto");
    expect(Buffer.from(t.slice(3), "base64url").toString("utf8")).not.toContain("segreto");
    expect(unseal(key, "exercise", "u1", t)).toEqual(data);
  });
  it("rejects missing and malformed tokens", () => {
    expect(reason(() => unseal(key, "exercise", "u1", undefined))).toBe("missing");
    expect(reason(() => unseal(key, "exercise", "u1", ""))).toBe("missing");
    expect(reason(() => unseal(key, "exercise", "u1", "v2.abc"))).toBe("malformed");
    expect(reason(() => unseal(key, "exercise", "u1", "v1.a.b"))).toBe("malformed");
    expect(reason(() => unseal(key, "exercise", "u1", "v1.AAAA"))).toBe("malformed");
  });
  it("rejects a tampered token", () => {
    const t = seal(key, "exercise", "u1", data, 60);
    const raw = Buffer.from(t.slice(3), "base64url");
    raw[20] = raw[20]! ^ 1;
    expect(reason(() => unseal(key, "exercise", "u1", "v1." + raw.toString("base64url")))).toBe("tampered");
    expect(reason(() => unseal(other, "exercise", "u1", t))).toBe("tampered");
  });
  it("rejects a token used by another user or for another purpose", () => {
    const t = seal(key, "exercise", "u1", data, 60);
    expect(reason(() => unseal(key, "exercise", "u2", t))).toBe("tampered");
    expect(reason(() => unseal(key, "other", "u1", t))).toBe("tampered");
  });
  it("rejects an expired token", () => {
    const t = seal(key, "exercise", "u1", data, 60, 1_000_000);
    expect(unseal(key, "exercise", "u1", t, 1_000_000 + 59_000)).toEqual(data);
    expect(reason(() => unseal(key, "exercise", "u1", t, 1_000_000 + 60_000))).toBe("expired");
  });
  it("refuses short secrets", () => {
    expect(() => deriveKey("short")).toThrow();
  });
});
