/**
 * Production wiring of the handler with the AWS SDK mocked (no AWS, no network):
 * a Parameter Store failure on the token key after the domanda is reserved must not consume it,
 * must not be cached for the Lambda lifetime, and must report a truthful quota.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockClient } from "aws-sdk-client-mock";
import { GetParameterCommand, SSMClient } from "@aws-sdk/client-ssm";
import { DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { AdminGetUserCommand, CognitoIdentityProviderClient, DescribeUserPoolCommand } from "@aws-sdk/client-cognito-identity-provider";
import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyStructuredResultV2 } from "aws-lambda";
import { GALILEO } from "./helpers.js";

const ssm = mockClient(SSMClient);
const ddb = mockClient(DynamoDBDocumentClient);
const cognito = mockClient(CognitoIdentityProviderClient);
let used = 0;
const counters = new Map<string, number>();
let tokenKeyFails = 0;
let tokenKeyCalls = 0;

const ev = (routeKey: string, body?: unknown) => ({
  routeKey, body: body === undefined ? undefined : JSON.stringify(body), isBase64Encoded: false,
  requestContext: { authorizer: { jwt: { claims: { sub: "u1", "cognito:username": "Google_1", token_use: "id", aud: "client-1" }, scopes: [] } } }
}) as unknown as APIGatewayProxyEventV2WithJWTAuthorizer;

let handler: (e: APIGatewayProxyEventV2WithJWTAuthorizer | { task: "count_users" }) => Promise<unknown>;
const call = async (e: APIGatewayProxyEventV2WithJWTAuthorizer) => {
  const r = (await handler(e)) as APIGatewayProxyStructuredResultV2;
  return { status: r.statusCode, body: JSON.parse(r.body as string) };
};

beforeAll(async () => {
  Object.assign(process.env, {
    TABLE_NAME: "t", DAILY_LIMIT: "5", OPENROUTER_MODEL: "m", OPENROUTER_KEY_PARAMETER: "/openrouter:1",
    TOKEN_KEY_PARAMETER: "/token-key:1", USER_POOL_ID: "pool", USER_POOL_CLIENT_IDS: "client-1,client-ios"
  });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ ...GALILEO, verdict: "ok", scelta: 0, togli: [] }) } }] }), { status: 200 })));
  handler = (await import("../src/handler.js")).handler as typeof handler;
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  used = 0; tokenKeyCalls = 0;
  ssm.reset(); ddb.reset(); cognito.reset(); counters.clear();
  cognito.on(AdminGetUserCommand).resolves({ Enabled: true, UserAttributes: [{ Name: "sub", Value: "u1" }, { Name: "identities", Value: JSON.stringify([{ userId: "g1", providerName: "Google" }]) }] });
  ddb.on(PutCommand).resolves({});
  ssm.on(GetParameterCommand).callsFake(async ({ Name, WithDecryption }: { Name: string; WithDecryption: boolean }) => {
    if (!WithDecryption) return { Parameter: { Value: "encrypted" } };
    if (Name === "/openrouter:1") return { Parameter: { Value: "sk-test" } };
    tokenKeyCalls++;
    if (tokenKeyFails > 0) { tokenKeyFails--; throw new Error("ThrottlingException"); }
    return { Parameter: { Value: "k".repeat(48) } };
  });
  ddb.on(GetCommand).callsFake(async ({ Key }: { Key: { sk: string } }) =>
    Key.sk === "PROFILE" ? { Item: { consentAt: "2026-11-11T00:00:00Z" } } : { Item: { used: counters.get(Key.sk) ?? 0 } });
  ddb.on(UpdateCommand).callsFake(async ({ Key, ExpressionAttributeValues: v }: { Key: { sk: string }; ExpressionAttributeValues: Record<string, number> }) => {
    let n = counters.get(Key.sk) ?? 0;
    if (v[":one"]) { if (n >= v[":max"]!) throw Object.assign(new Error("ccf"), { name: "ConditionalCheckFailedException" }); n++; }
    else if (v[":minus"] && n > 0) n--;
    counters.set(Key.sk, n);
    if (Key.sk.startsWith("DAY#")) used = n;
    return { Attributes: { used: n } };
  });
});

describe("generate when the token key cannot be loaded (5xx after increment, not from the model)", () => {
  it("refunds the domanda, reports the real quota, and retries the key on the next request", async () => {
    tokenKeyFails = 3;
    for (let i = 0; i < 3; i++) {
      const r = await call(ev("POST /exercise", { question: "Chi era Galileo?" }));
      expect(r.status).toBeGreaterThanOrEqual(500);
      expect(r.body).toMatchObject({ error: "generation_failed", quota: { left: 5, max: 5 } });
    }
    expect(used).toBe(0);
    expect(tokenKeyCalls).toBe(3); // a failed fetch is not cached
    const ok = await call(ev("POST /exercise", { question: "Chi era Galileo?" }));
    expect(ok).toMatchObject({ status: 200, body: { status: "ok", quota: { left: 4 } } });
    expect(used).toBe(1);
    expect(tokenKeyCalls).toBe(4);
    await call(ev("POST /exercise", { question: "Chi era Galileo?" }));
    expect(tokenKeyCalls).toBe(4); // a successful key is cached
  });
});

describe("hourly count of the registered users", () => {
  it("logs only the total", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    cognito.on(DescribeUserPoolCommand, { UserPoolId: "pool" }).resolves({ UserPool: { Name: "SEGRETO", EstimatedNumberOfUsers: 7 } });
    await handler({ task: "count_users" });
    expect(log.mock.calls).toEqual([[{ event: "registered_users", count: 7 }]]);
    log.mockRestore();
  });
  it("logs a failure by name, without crashing", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    cognito.on(DescribeUserPoolCommand).rejects(Object.assign(new Error("SEGRETO"), { name: "AccessDeniedException" }));
    await handler({ task: "count_users" });
    expect(error.mock.calls).toEqual([[{ event: "count_failed", code: "AccessDeniedException" }]]);
    error.mockRestore();
  });
});
