import { describe, expect, it } from "vitest";
import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyStructuredResultV2 } from "aws-lambda";
import { createHandler, userFromEvent } from "../src/handler.js";
import { makeService } from "./helpers.js";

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
    expect(userFromEvent(ev("GET /me", undefined, CLAIMS), "other-client")).toBeNull();
    expect(userFromEvent(ev("GET /me", undefined, CLAIMS), "client-1")).toEqual({ sub: "sub-123", username: "Google_123" });
  });
});

describe("handler", () => {
  const { deps } = makeService();
  const h = createHandler(() => deps, "client-1");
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
