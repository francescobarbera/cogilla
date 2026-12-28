import { beforeEach, describe, expect, it } from "vitest";
import { mockClient } from "aws-sdk-client-mock";
import { ConditionalCheckFailedException } from "@aws-sdk/client-dynamodb";
import { BatchWriteCommand, DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { PRIVACY_VERSION } from "../src/config.js";
import { DynamoUserStore, MemoryUserStore } from "../src/store.js";

const ddb = mockClient(DynamoDBDocumentClient);
beforeEach(() => ddb.reset());
const ccf = () => new ConditionalCheckFailedException({ message: "x", $metadata: {} });

describe("DynamoUserStore daily counter", () => {
  it("increments with an atomic conditional update keyed by user and Rome day", async () => {
    ddb.on(UpdateCommand).resolves({ Attributes: { used: 3 } });
    const s = new DynamoUserStore("t");
    expect(await s.reserve("u1", "2026-11-11", 5)).toBe(3);
    const input = ddb.commandCalls(UpdateCommand)[0]!.args[0].input;
    expect(input.Key).toEqual({ pk: "GID#u1", sk: "DAY#2026-11-11" });
    expect(input.UpdateExpression).toContain("ADD #used :one");
    expect(input.ConditionExpression).toBe("attribute_not_exists(#used) OR #used < :max");
    expect(input.ExpressionAttributeValues?.[":max"]).toBe(5);
  });
  it("keeps a separate model-call counter under the same identity", async () => {
    ddb.on(UpdateCommand).resolves({ Attributes: { used: 7 } });
    expect(await new DynamoUserStore("t").reserve("u1", "2026-11-11", 50, "MODEL")).toBe(7);
    const input = ddb.commandCalls(UpdateCommand)[0]!.args[0].input;
    expect(input.Key).toEqual({ pk: "GID#u1", sk: "MODEL#2026-11-11" });
    expect(input.ExpressionAttributeValues?.[":max"]).toBe(50);
  });
  it("consumes a token id once, with a conditional put and TTL", async () => {
    ddb.on(PutCommand).resolvesOnce({}).rejectsOnce(ccf());
    const s = new DynamoUserStore("t");
    expect(await s.consumeToken("j1", 123)).toBe(true);
    expect(await s.consumeToken("j1", 123)).toBe(false);
    const input = ddb.commandCalls(PutCommand)[0]!.args[0].input;
    expect(input.Item).toEqual({ pk: "JTI#j1", sk: "JTI", ttl: 123 });
    expect(input.ConditionExpression).toBe("attribute_not_exists(pk)");
  });
  it("returns null when the cap is reached", async () => {
    ddb.on(UpdateCommand).rejects(ccf());
    expect(await new DynamoUserStore("t").reserve("u1", "2026-11-11", 5)).toBeNull();
  });
  it("refunds with a conditional decrement that never goes below zero", async () => {
    ddb.on(UpdateCommand).rejects(ccf());
    await expect(new DynamoUserStore("t").refund("u1", "2026-11-11")).resolves.toBeUndefined();
    const input = ddb.commandCalls(UpdateCommand)[0]!.args[0].input;
    expect(input.UpdateExpression).toBe("ADD #used :minus");
    expect(input.ConditionExpression).toBe("#used > :zero");
  });
  it("propagates unexpected errors", async () => {
    ddb.on(UpdateCommand).rejects(new Error("boom"));
    await expect(new DynamoUserStore("t").reserve("u1", "d", 5)).rejects.toThrow("boom");
  });
  it("deletes every item under the Cognito user, across pages", async () => {
    ddb.on(QueryCommand)
      .resolvesOnce({ Items: [{ pk: "USER#u1", sk: "PROFILE" }], LastEvaluatedKey: { pk: "USER#u1", sk: "PROFILE" } })
      .resolvesOnce({ Items: [{ pk: "USER#u1", sk: "DAY#2026-11-11" }] });
    ddb.on(BatchWriteCommand).resolves({});
    await new DynamoUserStore("t").deleteAll("u1");
    const keys = ddb.commandCalls(BatchWriteCommand).flatMap(c => (c.args[0].input.RequestItems!.t as { DeleteRequest: { Key: unknown } }[]).map(r => r.DeleteRequest.Key));
    expect(keys).toEqual([{ pk: "USER#u1", sk: "PROFILE" }, { pk: "USER#u1", sk: "DAY#2026-11-11" }]);
  });
});

describe("DynamoUserStore privacy notice", () => {
  it("is unseen only for an earlier acceptance without the current version", async () => {
    const s = new DynamoUserStore("t"), consentAt = "2026-11-12T10:00:00.000Z";
    for (const [item, unseen] of [
      [undefined, false],
      [{ consentAt, consentVersion: "2026-11-11" }, true],
      [{ consentAt, consentVersion: "2026-11-11", privacySeen: PRIVACY_VERSION }, false],
      [{ consentAt, consentVersion: PRIVACY_VERSION }, false]
    ] as const) {
      ddb.on(GetCommand).resolves({ Item: item });
      expect(await s.privacyUnseen("u1")).toBe(unseen);
    }
  });
  it("keeps the original acceptance when the notice is seen", async () => {
    ddb.on(UpdateCommand).resolves({});
    await new DynamoUserStore("t").savePrivacySeen("u1");
    const input = ddb.commandCalls(UpdateCommand)[0]!.args[0].input;
    expect(input.Key).toEqual({ pk: "USER#u1", sk: "PROFILE" });
    expect(input.UpdateExpression).toBe("SET privacySeen = :version");
  });
});

describe("DynamoUserStore round results", () => {
  const r = { found: 1, total: 2, falseAlarms: 0, contested: true, tricks: { cifra: { found: 1, total: 2 } } };
  it("appends to the day under the user, once per round id", async () => {
    ddb.on(UpdateCommand).resolvesOnce({}).rejectsOnce(ccf());
    const s = new DynamoUserStore("t");
    await s.saveRound("u1", "2026-11-11", "ex1", r);
    await expect(s.saveRound("u1", "2026-11-11", "ex1", r)).resolves.toBeUndefined();
    const input = ddb.commandCalls(UpdateCommand)[0]!.args[0].input;
    expect(input.Key).toEqual({ pk: "USER#u1", sk: "RESULT#2026-11-11" });
    expect(input.ConditionExpression).toBe("attribute_not_exists(#ids) OR NOT contains(#ids, :id)");
    expect(input.ExpressionAttributeValues).toEqual({ ":none": [], ":round": [r], ":ids": new Set(["ex1"]), ":id": "ex1" });
  });
  it("reads every page of results and nothing else of the user", async () => {
    ddb.on(QueryCommand)
      .resolvesOnce({ Items: [{ sk: "RESULT#2026-11-10", rounds: [r] }], LastEvaluatedKey: { pk: "USER#u1", sk: "RESULT#2026-11-10" } })
      .resolvesOnce({ Items: [{ sk: "RESULT#2026-11-11", rounds: [r, r] }] });
    expect(await new DynamoUserStore("t").results("u1")).toEqual([{ day: "2026-11-10", rounds: [r] }, { day: "2026-11-11", rounds: [r, r] }]);
    expect(ddb.commandCalls(QueryCommand)[0]!.args[0].input.ExpressionAttributeValues).toEqual({ ":pk": "USER#u1", ":from": "RESULT#", ":to": "RESULT#~" });
    ddb.on(QueryCommand).resolves({ Items: [] });
    await new DynamoUserStore("t").results("u1", "2026-11-09");
    expect(ddb.commandCalls(QueryCommand).at(-1)!.args[0].input.ExpressionAttributeValues).toMatchObject({ ":from": "RESULT#2026-11-09" });
  });
});

describe("MemoryUserStore (same semantics)", () => {
  it("caps, refunds and separates days", async () => {
    const s = new MemoryUserStore();
    for (let i = 1; i <= 3; i++) expect(await s.reserve("u", "d1", 3)).toBe(i);
    expect(await s.reserve("u", "d1", 3)).toBeNull();
    await s.refund("u", "d1");
    expect(await s.reserve("u", "d1", 3)).toBe(3);
    expect(await s.reserve("u", "d2", 3)).toBe(1);
    await s.refund("u", "d3");
    expect(await s.used("u", "d3")).toBe(0);
  });
  it("saves a round once and returns the days in order", async () => {
    const s = new MemoryUserStore(), r = { found: 1, total: 1, falseAlarms: 0, contested: true, tricks: {} };
    await s.saveRound("u", "2026-11-12", "b", r);
    await s.saveRound("u", "2026-11-11", "a", r);
    await s.saveRound("u", "2026-11-11", "a", r);
    expect(await s.results("u")).toEqual([{ day: "2026-11-11", rounds: [r] }, { day: "2026-11-12", rounds: [r] }]);
    expect(await s.results("u", "2026-11-12")).toEqual([{ day: "2026-11-12", rounds: [r] }]);
  });
});
