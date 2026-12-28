import {
  ConditionalCheckFailedException,
  DynamoDBClient
} from "@aws-sdk/client-dynamodb";
import { BatchWriteCommand, DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";

import { PRIVACY_VERSION } from "./config.js";
import type { DayResults, RoundResult } from "./progress.js";

/**
 * Stored items (one table):
 * - USER#<cognito sub> / PROFILE: when the terms were accepted, and the last privacy text seen. Removed on account delete.
 * - USER#<cognito sub> / RESULT#<rome day>: the numbers of the rounds finished that day (no text). Removed on account delete.
 * - GID#<sha256 of Google subject> / DAY#<rome day>: domande used that day.
 * - GID#<sha256 of Google subject> / MODEL#<rome day>: model calls made that day.
 *   Counters are keyed by the stable Google identity, not the Cognito sub, and are NOT removed on
 *   account delete: they expire by TTL, so deleting and signing in again cannot reset the day's caps.
 * - JTI#<token id> / JTI: an exercise token that has been used once (no exercise content). Expires by TTL.
 */
export type Counter = "DAY" | "MODEL";

export interface UserStore {
  /** Atomically takes one unit if fewer than `max` are used today. Returns the new used count, or null when the cap is reached. */
  reserve(owner: string, day: string, max: number, counter?: Counter): Promise<number | null>;
  /** Gives one unit back (never below zero). */
  refund(owner: string, day: string, counter?: Counter): Promise<void>;
  used(owner: string, day: string, counter?: Counter): Promise<number>;
  hasConsent(sub: string): Promise<boolean>;
  saveConsent(sub: string, at: Date): Promise<void>;
  /** True when the user accepted the terms before the privacy text in force and has not seen its notice yet. */
  privacyUnseen(sub: string): Promise<boolean>;
  /** Records that the notice was seen. The original acceptance (date and version) is kept as it was. */
  savePrivacySeen(sub: string): Promise<void>;
  /** Marks a token id as used. Returns false if it was already used (replay). */
  consumeToken(jti: string, expiresAtEpoch: number): Promise<boolean>;
  /** Adds a finished round to its day. Saving the same round id again changes nothing. */
  saveRound(sub: string, day: string, id: string, result: RoundResult): Promise<void>;
  /** Every day with at least one finished round, oldest first, optionally from a given day on. */
  results(sub: string, from?: string): Promise<DayResults[]>;
  /** Removes every item stored under the Cognito user (profile and round results). Day counters keyed by the Google identity stay until their TTL. */
  deleteAll(sub: string): Promise<void>;
}

const pk = (sub: string) => `USER#${sub}`;
const gid = (owner: string) => `GID#${owner}`;
const counterKey = (counter: Counter, day: string) => `${counter}#${day}`;
const PROFILE = "PROFILE";
const RESULT = "RESULT#";
const TWO_DAYS = 2 * 24 * 60 * 60;

export class DynamoUserStore implements UserStore {
  private readonly doc: DynamoDBDocumentClient;
  constructor(private readonly table: string, client = new DynamoDBClient({})) {
    this.doc = DynamoDBDocumentClient.from(client);
  }

  async reserve(owner: string, day: string, max: number, counter: Counter = "DAY"): Promise<number | null> {
    try {
      const out = await this.doc.send(new UpdateCommand({
        TableName: this.table,
        Key: { pk: gid(owner), sk: counterKey(counter, day) },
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

  async refund(owner: string, day: string, counter: Counter = "DAY"): Promise<void> {
    try {
      await this.doc.send(new UpdateCommand({
        TableName: this.table,
        Key: { pk: gid(owner), sk: counterKey(counter, day) },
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

  async used(owner: string, day: string, counter: Counter = "DAY"): Promise<number> {
    const out = await this.doc.send(new GetCommand({ TableName: this.table, Key: { pk: gid(owner), sk: counterKey(counter, day) }, ConsistentRead: true }));
    return Number(out.Item?.used ?? 0);
  }

  async hasConsent(sub: string): Promise<boolean> {
    const out = await this.doc.send(new GetCommand({ TableName: this.table, Key: { pk: pk(sub), sk: PROFILE }, ConsistentRead: true }));
    return Boolean(out.Item?.consentAt);
  }

  async saveConsent(sub: string, at: Date): Promise<void> {
    await this.doc.send(new PutCommand({ TableName: this.table, Item: { pk: pk(sub), sk: PROFILE, consentAt: at.toISOString(), consentVersion: PRIVACY_VERSION } }));
  }

  async privacyUnseen(sub: string): Promise<boolean> {
    const out = await this.doc.send(new GetCommand({ TableName: this.table, Key: { pk: pk(sub), sk: PROFILE }, ConsistentRead: true }));
    return Boolean(out.Item?.consentAt) && out.Item?.consentVersion !== PRIVACY_VERSION && out.Item?.privacySeen !== PRIVACY_VERSION;
  }

  async savePrivacySeen(sub: string): Promise<void> {
    await this.doc.send(new UpdateCommand({
      TableName: this.table,
      Key: { pk: pk(sub), sk: PROFILE },
      UpdateExpression: "SET privacySeen = :version",
      ConditionExpression: "attribute_exists(consentAt)",
      ExpressionAttributeValues: { ":version": PRIVACY_VERSION }
    }));
  }

  async consumeToken(jti: string, expiresAtEpoch: number): Promise<boolean> {
    try {
      await this.doc.send(new PutCommand({
        TableName: this.table,
        Item: { pk: `JTI#${jti}`, sk: "JTI", ttl: expiresAtEpoch },
        ConditionExpression: "attribute_not_exists(pk)"
      }));
      return true;
    } catch (e) {
      if (e instanceof ConditionalCheckFailedException) return false;
      throw e;
    }
  }

  async saveRound(sub: string, day: string, id: string, result: RoundResult): Promise<void> {
    try {
      await this.doc.send(new UpdateCommand({
        TableName: this.table,
        Key: { pk: pk(sub), sk: RESULT + day },
        UpdateExpression: "SET #rounds = list_append(if_not_exists(#rounds, :none), :round) ADD #ids :ids",
        ConditionExpression: "attribute_not_exists(#ids) OR NOT contains(#ids, :id)",
        ExpressionAttributeNames: { "#rounds": "rounds", "#ids": "ids" },
        ExpressionAttributeValues: { ":none": [], ":round": [result], ":ids": new Set([id]), ":id": id }
      }));
    } catch (e) {
      if (e instanceof ConditionalCheckFailedException) return;
      throw e;
    }
  }

  async results(sub: string, from = ""): Promise<DayResults[]> {
    const out: DayResults[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const page = await this.doc.send(new QueryCommand({
        TableName: this.table,
        KeyConditionExpression: "pk = :pk AND sk BETWEEN :from AND :to",
        ExpressionAttributeValues: { ":pk": pk(sub), ":from": RESULT + from, ":to": `${RESULT}~` },
        ConsistentRead: true,
        ExclusiveStartKey: start
      }));
      for (const i of page.Items ?? []) out.push({ day: String(i.sk).slice(RESULT.length), rounds: (i.rounds ?? []) as RoundResult[] });
      start = page.LastEvaluatedKey;
    } while (start);
    return out;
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
  /** Users who accepted an earlier privacy text and have not seen the notice. */
  readonly unseen = new Set<string>();
  readonly usedTokens = new Set<string>();
  /** sub -> day -> round id -> result */
  readonly rounds = new Map<string, Map<string, Map<string, RoundResult>>>();
  async reserve(owner: string, day: string, max: number, counter: Counter = "DAY") {
    const k = `${owner}|${counter}|${day}`, used = this.counts.get(k) ?? 0;
    if (used >= max) return null;
    this.counts.set(k, used + 1);
    return used + 1;
  }
  async refund(owner: string, day: string, counter: Counter = "DAY") {
    const k = `${owner}|${counter}|${day}`, used = this.counts.get(k) ?? 0;
    if (used > 0) this.counts.set(k, used - 1);
  }
  async used(owner: string, day: string, counter: Counter = "DAY") { return this.counts.get(`${owner}|${counter}|${day}`) ?? 0; }
  async hasConsent(sub: string) { return this.consent.has(sub); }
  async saveConsent(sub: string, at: Date) { this.consent.set(sub, at.toISOString()); }
  async privacyUnseen(sub: string) { return this.unseen.has(sub); }
  async savePrivacySeen(sub: string) { this.unseen.delete(sub); }
  async consumeToken(jti: string) {
    if (this.usedTokens.has(jti)) return false;
    this.usedTokens.add(jti);
    return true;
  }
  async saveRound(sub: string, day: string, id: string, result: RoundResult) {
    const days = this.rounds.get(sub) ?? new Map<string, Map<string, RoundResult>>();
    const rounds = days.get(day) ?? new Map<string, RoundResult>();
    if (!rounds.has(id)) rounds.set(id, result);
    this.rounds.set(sub, days.set(day, rounds));
  }
  async results(sub: string, from = ""): Promise<DayResults[]> {
    return [...(this.rounds.get(sub) ?? [])].filter(([day]) => day >= from).sort(([a], [b]) => a.localeCompare(b)).map(([day, r]) => ({ day, rounds: [...r.values()] }));
  }
  async deleteAll(sub: string) { this.consent.delete(sub); this.rounds.delete(sub); }
}
