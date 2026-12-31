import { describe, expect, it } from "vitest";
import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyStructuredResultV2 } from "aws-lambda";
import { createHandler, userFromEvent } from "../src/handler.js";
import { GOOGLE_ID, makeService } from "./helpers.js";

const ev = (routeKey: string, body?: unknown, claims?: Record<string, unknown>): APIGatewayProxyEventV2WithJWTAuthorizer => ({
  routeKey,
  body: body === undefined ? undefined : JSON.stringify(body),
  isBase64Encoded: false,
  requestContext: claims ? { authorizer: { jwt: { claims, scopes: [] } } } : {}
} as unknown as APIGatewayProxyEventV2WithJWTAuthorizer);
const CLAIMS = { sub: "sub-123", "cognito:username": "Google_123", token_use: "id", aud: "client-1" };

describe("auth claims", () => {
  it("requires verified Cognito claims with sub and username", () => {
    expect(userFromEvent(ev("GET /me"))).toBeNull();
    expect(userFromEvent(ev("GET /me", undefined, { sub: "x" }))).toBeNull();
    expect(userFromEvent(ev("GET /me", undefined, { ...CLAIMS, token_use: "access" }))).toBeNull();
    expect(userFromEvent(ev("GET /me", undefined, CLAIMS), ["other-client"])).toBeNull();
    // A missing setting must close the API, not open it.
    expect(userFromEvent(ev("GET /me", undefined, CLAIMS), [])).toBeNull();
    expect(userFromEvent(ev("GET /me", undefined, CLAIMS), ["client-1"])).toEqual({ sub: "sub-123", username: "Google_123" });
    // the site and the iPhone app have different app clients
    expect(userFromEvent(ev("GET /me", undefined, { ...CLAIMS, aud: "client-ios" }), ["client-1", "client-ios"])).toEqual({ sub: "sub-123", username: "Google_123" });
  });
});

describe("handler", () => {
  const { deps } = makeService();
  const h = createHandler(() => deps, ["client-1"]);
  const call = async (e: APIGatewayProxyEventV2WithJWTAuthorizer) => {
    const r = (await h(e)) as APIGatewayProxyStructuredResultV2;
    return { status: r.statusCode, body: JSON.parse(r.body as string) };
  };
  it("rejects every route without a JWT", async () => {
    for (const r of ["GET /me", "POST /consent", "POST /exercise", "POST /contest", "POST /insist", "POST /review", "DELETE /account"])
      expect((await call(ev(r, {}))).status).toBe(401);
  });
  it("routes authenticated requests and maps errors", async () => {
    expect(await call(ev("GET /me", undefined, CLAIMS))).toMatchObject({ status: 200, body: { consented: false, quota: { left: 5 } } });
    expect(await call(ev("POST /exercise", { question: "x" }, CLAIMS))).toMatchObject({ status: 403, body: { error: "consent_required" } });
    expect(await call(ev("POST /consent", { accepted: true }, CLAIMS))).toMatchObject({ status: 200 });
    expect(await call(ev("POST /exercise", { question: "Chi era Galileo?" }, CLAIMS))).toMatchObject({ status: 200, body: { status: "ok" } });
    expect(await call(ev("GET /nope", undefined, CLAIMS))).toMatchObject({ status: 404 });
    const bad = ev("POST /consent", undefined, CLAIMS); bad.body = "{";
    expect(await call(bad)).toMatchObject({ status: 400, body: { error: "invalid_json" } });
  });
});

describe("H2: deleted users and re-sign-up", () => {
  const setup = () => {
    const ctx = makeService();
    const h = createHandler(() => ctx.deps, ["client-1"]);
    const call = async (e: APIGatewayProxyEventV2WithJWTAuthorizer) => {
      const r = (await h(e)) as APIGatewayProxyStructuredResultV2;
      return { status: r.statusCode, body: JSON.parse(r.body as string) };
    };
    return { ...ctx, call };
  };
  const Q = { question: "Chi era Galileo?" };

  it("the same (still signature-valid) JWT is rejected on every route after delete, with 403 identity_unavailable", async () => {
    const { call } = setup();
    await call(ev("POST /consent", { accepted: true }, CLAIMS));
    for (let i = 0; i < 5; i++) expect((await call(ev("POST /exercise", Q, CLAIMS))).status).toBe(200);
    expect((await call(ev("POST /exercise", Q, CLAIMS))).status).toBe(429);
    expect(await call(ev("DELETE /account", undefined, CLAIMS))).toMatchObject({ status: 200 });
    for (const r of ["GET /me", "POST /consent", "POST /exercise", "POST /contest", "POST /insist", "POST /review", "DELETE /account"])
      expect(await call(ev(r, r === "POST /consent" ? { accepted: true } : Q, CLAIMS))).toMatchObject({ status: 403, body: { error: "identity_unavailable" } });
  });
  it("the same Google identity does not get a fresh cap the same Rome day (new Cognito sub)", async () => {
    const { call, identity } = setup();
    await call(ev("POST /consent", { accepted: true }, CLAIMS));
    for (let i = 0; i < 5; i++) await call(ev("POST /exercise", Q, CLAIMS));
    await call(ev("DELETE /account", undefined, CLAIMS));
    // Google sign-in again: Cognito creates a new user (new sub) with the same Google subject
    identity.users.set("Google_123", { sub: "sub-NEW", googleId: GOOGLE_ID });
    const NEW = { ...CLAIMS, sub: "sub-NEW" };
    expect((await call(ev("GET /me", undefined, NEW))).body).toMatchObject({ consented: false, quota: { left: 0 } });
    await call(ev("POST /consent", { accepted: true }, NEW));
    expect(await call(ev("POST /exercise", Q, NEW))).toMatchObject({ status: 429, body: { error: "quota_exhausted" } });
    // and the old JWT does not work against the new user either
    expect(await call(ev("GET /me", undefined, CLAIMS))).toMatchObject({ status: 403, body: { error: "identity_unavailable" } });
  });
  it("fails closed when the Google subject cannot be determined", async () => {
    const { call, identity } = setup();
    identity.users.set("Google_123", { sub: "sub-123", googleId: "" });
    expect(await call(ev("GET /me", undefined, CLAIMS))).toMatchObject({ status: 403, body: { error: "identity_unavailable" } });
  });
});

describe("Cognito identity adapter", () => {
  it("reads sub and the Google userId from AdminGetUser; missing user -> null", async () => {
    const { mockClient } = await import("aws-sdk-client-mock");
    const { CognitoIdentityProviderClient, AdminGetUserCommand, AdminUserGlobalSignOutCommand, AdminDeleteUserCommand, UserNotFoundException } = await import("@aws-sdk/client-cognito-identity-provider");
    const { cognitoIdentity } = await import("../src/handler.js");
    const m = mockClient(CognitoIdentityProviderClient);
    m.on(AdminGetUserCommand, { Username: "Google_1" }).resolves({ Enabled: true, UserAttributes: [
      { Name: "sub", Value: "s1" }, { Name: "identities", Value: JSON.stringify([{ userId: "g-42", providerName: "Google", providerType: "Google" }]) }] });
    m.on(AdminGetUserCommand, { Username: "gone" }).rejects(new UserNotFoundException({ message: "x", $metadata: {} }));
    m.on(AdminGetUserCommand, { Username: "nogoogle" }).resolves({ Enabled: true, UserAttributes: [{ Name: "sub", Value: "s2" }] });
    m.on(AdminUserGlobalSignOutCommand).resolves({});
    m.on(AdminDeleteUserCommand).resolves({});
    const id = cognitoIdentity(new CognitoIdentityProviderClient({ region: "eu-west-1" }), "pool");
    expect(await id.lookup("Google_1")).toEqual({ sub: "s1", googleId: "g-42" });
    expect(await id.lookup("gone")).toBeNull();
    expect(await id.lookup("nogoogle")).toEqual({ sub: "s2", googleId: "" });
    await id.signOut("Google_1"); await id.remove("Google_1");
    expect(m.commandCalls(AdminUserGlobalSignOutCommand)[0]!.args[0].input).toEqual({ UserPoolId: "pool", Username: "Google_1" });
    expect(m.commandCalls(AdminDeleteUserCommand)).toHaveLength(1);
    m.restore();
  });
});

describe("R1: 401 only for a missing/invalid token, 403 identity_unavailable for a valid JWT without a usable identity", () => {
  const run = async (lookup: () => Promise<unknown>, claims: Record<string, unknown> | null = CLAIMS) => {
    const ctx = makeService();
    ctx.identity.lookup = lookup as typeof ctx.identity.lookup;
    const r = (await createHandler(() => ctx.deps, ["client-1"])(ev("GET /me", undefined, claims ?? undefined))) as APIGatewayProxyStructuredResultV2;
    return { status: r.statusCode, body: JSON.parse(r.body as string) };
  };
  const ok = async () => ({ sub: "sub-123", googleId: GOOGLE_ID });
  it("401 without a JWT or with unusable claims (and Cognito is not even asked)", async () => {
    let asked = 0;
    const lookup = async () => { asked++; return ok(); };
    expect(await run(lookup, null)).toMatchObject({ status: 401, body: { error: "unauthorized" } });
    expect(await run(lookup, { ...CLAIMS, token_use: "access" })).toMatchObject({ status: 401 });
    expect(await run(lookup, { ...CLAIMS, aud: "someone-else" })).toMatchObject({ status: 401 });
    expect(await run(lookup, { sub: "sub-123" })).toMatchObject({ status: 401 });
    expect(asked).toBe(0);
  });
  it("403 identity_unavailable: user missing or disabled (lookup null), sub mismatch, no Google id", async () => {
    for (const lookup of [async () => null, async () => ({ sub: "other-sub", googleId: GOOGLE_ID }), async () => ({ sub: "sub-123", googleId: "" })])
      expect(await run(lookup)).toEqual({ status: 403, body: { error: "identity_unavailable" } });
  });
  it("a Cognito error still fails closed, as a 500 (transient), not 401", async () => {
    expect(await run(async () => { throw new Error("TooManyRequestsException"); })).toEqual({ status: 500, body: { error: "internal" } });
  });
  it("200 for a valid JWT with a usable Google identity", async () => {
    expect((await run(ok)).status).toBe(200);
  });
  it("disabled and non-Google Cognito users map to 403 through the real adapter", async () => {
    const { mockClient } = await import("aws-sdk-client-mock");
    const { CognitoIdentityProviderClient, AdminGetUserCommand } = await import("@aws-sdk/client-cognito-identity-provider");
    const { cognitoIdentity } = await import("../src/handler.js");
    const m = mockClient(CognitoIdentityProviderClient);
    const id = cognitoIdentity(new CognitoIdentityProviderClient({ region: "eu-west-1" }), "pool");
    m.on(AdminGetUserCommand).resolves({ Enabled: false, UserAttributes: [{ Name: "sub", Value: "sub-123" }] });
    expect(await run(() => id.lookup("Google_123"))).toMatchObject({ status: 403, body: { error: "identity_unavailable" } });
    m.on(AdminGetUserCommand).resolves({ Enabled: true, UserAttributes: [{ Name: "sub", Value: "sub-123" },
      { Name: "identities", Value: JSON.stringify([{ userId: "x", providerName: "SignInWithApple" }]) }] });
    expect(await run(() => id.lookup("Google_123"))).toMatchObject({ status: 403, body: { error: "identity_unavailable" } });
    m.restore();
  });
});
