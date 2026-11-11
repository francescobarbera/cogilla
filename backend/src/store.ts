import {
  ConditionalCheckFailedException,
  DynamoDBClient
} from "@aws-sdk/client-dynamodb";
import { BatchWriteCommand, DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";

/**
 * Per-user data: one counter item per Europe/Rome day, plus one profile item recording consent.
 * Nothing else about the user (and nothing about exercises) is stored.
 */
export interface UserStore {
  /** Atomically takes one domanda if fewer than `max` are used today. Returns the new used count, or null when the cap is reached. */
  reserve(sub: string, day: string, max: number): Promise<number | null>;
  /** Gives one domanda back (never below zero). */
  refund(sub: string, day: string): Promise<void>;
  used(sub: string, day: string): Promise<number>;
  hasConsent(sub: string): Promise<boolean>;
  saveConsent(sub: string, at: Date): Promise<void>;
  /** Removes every item that belongs to the user. */
  deleteAll(sub: string): Promise<void>;
}

const pk = (sub: string) => `USER#${sub}`;
const dayKey = (day: string) => `DAY#${day}`;
const PROFILE = "PROFILE";
const TWO_DAYS = 2 * 24 * 60 * 60;

export class DynamoUserStore implements UserStore {
  private readonly doc: DynamoDBDocumentClient;
  constructor(private readonly table: string, client = new DynamoDBClient({})) {
    this.doc = DynamoDBDocumentClient.from(client);
  }

  async reserve(sub: string, day: string, max: number): Promise<number | null> {
    try {
      const out = await this.doc.send(new UpdateCommand({
        TableName: this.table,
        Key: { pk: pk(sub), sk: dayKey(day) },
        UpdateExpression: "ADD #used :one SET #ttl = if_not_exists(#ttl, :ttl)",
        ConditionExpression: "attribute_not_exists(#used) OR #used < :max",
        ExpressionAttributeNames: { "#used": "used", "#ttl": "ttl" },
        ExpressionAttributeValues: { ":one": 1, ":max": max, ":ttl": Math.floor(Date.now() / 1000) + TWO_DAYS },
        ReturnValues: "UPDATED_NEW"
      }));
      return Number(out.Attributes?.used ?? 1);
    } catch (e) {
      if (e instanceof ConditionalCheckFailedException) return null;
      throw e;
    }
  }

  async refund(sub: string, day: string): Promise<void> {
    try {
      await this.doc.send(new UpdateCommand({
        TableName: this.table,
        Key: { pk: pk(sub), sk: dayKey(day) },
        UpdateExpression: "ADD #used :minus",
        ConditionExpression: "#used > :zero",
        ExpressionAttributeNames: { "#used": "used" },
        ExpressionAttributeValues: { ":minus": -1, ":zero": 0 }
      }));
    } catch (e) {
      if (e instanceof ConditionalCheckFailedException) return;
      throw e;
    }
  }

  async used(sub: string, day: string): Promise<number> {
    const out = await this.doc.send(new GetCommand({ TableName: this.table, Key: { pk: pk(sub), sk: dayKey(day) }, ConsistentRead: true }));
    return Number(out.Item?.used ?? 0);
  }

  async hasConsent(sub: string): Promise<boolean> {
    const out = await this.doc.send(new GetCommand({ TableName: this.table, Key: { pk: pk(sub), sk: PROFILE }, ConsistentRead: true }));
    return Boolean(out.Item?.consentAt);
  }

  async saveConsent(sub: string, at: Date): Promise<void> {
    await this.doc.send(new PutCommand({ TableName: this.table, Item: { pk: pk(sub), sk: PROFILE, consentAt: at.toISOString(), consentVersion: "2026-11-11" } }));
  }

  async deleteAll(sub: string): Promise<void> {
    let start: Record<string, unknown> | undefined;
    do {
      const page = await this.doc.send(new QueryCommand({
        TableName: this.table,
        KeyConditionExpression: "pk = :pk",
        ExpressionAttributeValues: { ":pk": pk(sub) },
        ProjectionExpression: "pk, sk",
        ExclusiveStartKey: start
      }));
      const keys = (page.Items ?? []).map(i => ({ pk: i.pk as string, sk: i.sk as string }));
      for (let i = 0; i < keys.length; i += 25) {
        let batch: Record<string, unknown>[] = keys.slice(i, i + 25).map(Key => ({ DeleteRequest: { Key } }));
        for (let tries = 0; batch.length && tries < 5; tries++) {
          const res = await this.doc.send(new BatchWriteCommand({ RequestItems: { [this.table]: batch } }));
          batch = (res.UnprocessedItems?.[this.table] ?? []) as Record<string, unknown>[];
        }
        if (batch.length) throw new Error("delete_incomplete");
      }
      start = page.LastEvaluatedKey;
    } while (start);
  }
}

/** In-memory store with the same semantics, used by tests and the local E2E server. */
export class MemoryUserStore implements UserStore {
  readonly counts = new Map<string, number>();
  readonly consent = new Map<string, string>();
  async reserve(sub: string, day: string, max: number) {
    const k = `${sub}|${day}`, used = this.counts.get(k) ?? 0;
    if (used >= max) return null;
    this.counts.set(k, used + 1);
    return used + 1;
  }
  async refund(sub: string, day: string) {
    const k = `${sub}|${day}`, used = this.counts.get(k) ?? 0;
    if (used > 0) this.counts.set(k, used - 1);
  }
  async used(sub: string, day: string) { return this.counts.get(`${sub}|${day}`) ?? 0; }
  async hasConsent(sub: string) { return this.consent.has(sub); }
  async saveConsent(sub: string, at: Date) { this.consent.set(sub, at.toISOString()); }
  async deleteAll(sub: string) {
    for (const k of [...this.counts.keys()]) if (k.startsWith(`${sub}|`)) this.counts.delete(k);
    this.consent.delete(sub);
  }
}
