import { describe, expect, it, vi } from "vitest";
import { createAuth, sessionFromToken } from "../src/auth.js";

const cfg = { apiUrl: "", cognitoDomain: "https://d.auth.eu-west-1.amazoncognito.com", clientId: "cid", redirectUri: "https://app.example/", privacyModel: "", contactEmail: "", dailyLimit: 5 };
const jwt = (claims: object) => `h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.s`;

describe("auth (Cognito Hosted UI, Google only, PKCE)", () => {
  it("sends the user to Cognito with identity_provider=Google and an S256 challenge", async () => {
    const nav = vi.fn();
    await createAuth(cfg, sessionStorage, nav).login();
    const url = new URL(nav.mock.calls[0]![0] as string);
    expect(url.origin + url.pathname).toBe("https://d.auth.eu-west-1.amazoncognito.com/oauth2/authorize");
    expect(url.searchParams.get("identity_provider")).toBe("Google");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("state")).toBeTruthy();
  });
  it("rejects a callback whose state does not match", async () => {
    sessionStorage.setItem("da.state", "expected"); sessionStorage.setItem("da.pkce", "v");
    history.replaceState(null, "", "/?code=abc&state=forged");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    expect(await createAuth(cfg).completeLogin()).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(location.search).toBe("");
  });
  it("drops expired sessions and parses names", () => {
    expect(sessionFromToken(jwt({ sub: "s", exp: 1 }))).toBeNull();
    const s = sessionFromToken(jwt({ sub: "s", exp: 9e9, name: "Francesco Barbera", email: "f@x.it" }))!;
    expect(s).toMatchObject({ givenName: "Francesco", name: "Francesco Barbera" });
  });
  it("logout clears the token and goes to the Cognito logout endpoint", () => {
    const nav = vi.fn();
    sessionStorage.setItem("da.idToken", jwt({ sub: "s", exp: 9e9 }));
    const a = createAuth(cfg, sessionStorage, nav);
    a.logout("deleted");
    expect(sessionStorage.getItem("da.idToken")).toBeNull();
    expect(nav.mock.calls[0]![0]).toContain("/logout?client_id=cid");
    expect(a.takeFlash()).toBe("deleted");
    expect(a.takeFlash()).toBeNull();
  });
});
