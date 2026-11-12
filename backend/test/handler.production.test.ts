/**
 * Production wiring of the handler with the AWS SDK mocked (no AWS, no network):
 * a Secrets Manager failure on the token key after the domanda is reserved must not consume it,
 * must not be cached for the Lambda lifetime, and must report a truthful quota.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockClient } from "aws-sdk-client-mock";
import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import { DynamoDBDocumentClient, GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyStructuredResultV2 } from "aws-lambda";
import { GALILEO } from "./helpers.js";

const sm = mockClient(SecretsManagerClient);
const ddb = mockClient(DynamoDBDocumentClient);
let used = 0;
let tokenSecretFails = 0;
let tokenSecretCalls = 0;

const ev = (routeKey: string, body?: unknown) => ({
  routeKey, body: body === undefined ? undefined : JSON.stringify(body), isBase64Encoded: false,
  requestContext: { authorizer: { jwt: { claims: { sub: "u1", "cognito:username": "Google_1", token_use: "id", aud: "client-1" }, scopes: [] } } }
}) as unknown as APIGatewayProxyEventV2WithJWTAuthorizer;

let handler: (e: APIGatewayProxyEventV2WithJWTAuthorizer) => Promise<unknown>;
const call = async (e: APIGatewayProxyEventV2WithJWTAuthorizer) => {
  const r = (await handler(e)) as APIGatewayProxyStructuredResultV2;
  return { status: r.statusCode, body: JSON.parse(r.body as string) };
};

beforeAll(async () => {
  Object.assign(process.env, {
    TABLE_NAME: "t", DAILY_LIMIT: "5", OPENROUTER_MODEL: "m", OPENROUTER_SECRET_ARN: "arn:openrouter",
    TOKEN_SECRET_ARN: "arn:token", USER_POOL_ID: "pool", USER_POOL_CLIENT_ID: "client-1"
  });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(GALILEO) } }] }), { status: 200 })));
  handler = (await import("../src/handler.js")).handler as typeof handler;
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  used = 0; tokenSecretCalls = 0;
  sm.reset(); ddb.reset();
  sm.on(GetSecretValueCommand).callsFake(async ({ SecretId }: { SecretId: string }) => {
    if (SecretId === "arn:openrouter") return { SecretString: "sk-test" };
    tokenSecretCalls++;
    if (tokenSecretFails > 0) { tokenSecretFails--; throw new Error("ThrottlingException"); }
    return { SecretString: "k".repeat(48) };
  });
  ddb.on(GetCommand).callsFake(async ({ Key }: { Key: { sk: string } }) =>
    Key.sk === "PROFILE" ? { Item: { consentAt: "2026-11-11T00:00:00Z" } } : { Item: { used } });
  ddb.on(UpdateCommand).callsFake(async ({ ExpressionAttributeValues: v }: { ExpressionAttributeValues: Record<string, number> }) => {
    if (v[":one"]) { if (used >= v[":max"]!) throw Object.assign(new Error("ccf"), { name: "ConditionalCheckFailedException" }); used++; }
    else if (v[":minus"] && used > 0) used--;
    return { Attributes: { used } };
  });
});

describe("generate when the token key cannot be loaded (5xx after increment, not from the model)", () => {
  it("refunds the domanda, reports the real quota, and retries the secret on the next request", async () => {
    tokenSecretFails = 3;
    for (let i = 0; i < 3; i++) {
      const r = await call(ev("POST /exercise", { question: "Chi era Galileo?" }));
      expect(r.status).toBeGreaterThanOrEqual(500);
      expect(r.body).toMatchObject({ error: "generation_failed", quota: { left: 5, max: 5 } });
    }
    expect(used).toBe(0);
    expect(tokenSecretCalls).toBe(3); // a failed fetch is not cached
    const ok = await call(ev("POST /exercise", { question: "Chi era Galileo?" }));
    expect(ok).toMatchObject({ status: 200, body: { status: "ok", quota: { left: 4 } } });
    expect(used).toBe(1);
    expect(tokenSecretCalls).toBe(4);
    await call(ev("POST /exercise", { question: "Chi era Galileo?" }));
    expect(tokenSecretCalls).toBe(4); // a successful key is cached
  });
});
