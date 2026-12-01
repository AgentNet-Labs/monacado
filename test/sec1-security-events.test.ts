/**
 * SEC-1 — durable security events under the interim D21 ruling.
 *
 * Pure: the recorder, classifier, purge, and purge gate run against in-memory
 * doubles. The table DDL is pinned against Prisma's own generation separately.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildSecurityEventRow,
  purgeExpiredSecurityEvents,
  securityEventRetentionCutoff,
  securityEventSink,
  SECURITY_EVENT_PURGE_BATCH,
} from "../src/server/security/security-event-service";
import { classifyAuthResult, submittedEmailOf } from "../src/server/security/auth-security-events";
import { handleSecurityEventPurgeRequest } from "../src/server/security/security-event-purge-route-handler";
import { observeTrustedNetwork } from "../src/server/security/trusted-network";

const SECRET = "p".repeat(40);
const NOW = "2026-12-01T12:00:00.000Z";
const ON_VERCEL = { MONACADO_TRUSTED_NETWORK_SOURCE: "VERCEL", VERCEL: "1" };
const network = observeTrustedNetwork(
  new Headers({ "x-vercel-id": "iad1::x", "x-vercel-forwarded-for": "203.0.113.7", "x-vercel-ip-country": "US" }),
  ON_VERCEL,
);

describe("SEC-1 security event row — what is and is not stored", () => {
  const row = buildSecurityEventRow(
    { action: "SIGN_UP", outcome: "ACCEPTED", reason: null, subjectEmail: "Victim@Example.com" },
    network,
    NOW,
    SECRET,
    "mon:sevt:X",
  );

  it("stores no raw IP and no submitted address anywhere", () => {
    const flat = JSON.stringify(row);
    expect(flat).not.toContain("203.0.113");
    expect(flat.toLowerCase()).not.toContain("victim@example.com");
    expect(row.networkPseudonym).toMatch(/^[0-9a-f]{64}$/);
    expect(row.subjectDigest).toMatch(/^[0-9a-f]{64}$/);
    expect(row.subjectDigest).not.toBe(row.networkPseudonym);
  });

  it("links one address across case/whitespace variants", () => {
    const again = buildSecurityEventRow(
      { action: "SIGN_IN", outcome: "FAILED", reason: "INVALID_CREDENTIALS", subjectEmail: " victim@example.com " },
      network,
      NOW,
      SECRET,
      "mon:sevt:Y",
    );
    expect(again.subjectDigest).toBe(row.subjectDigest);
  });

  it("records source, country, policy version, and 'not evaluated' as NULL rather than clean", () => {
    expect(row).toMatchObject({
      networkSource: "VERCEL_EDGE",
      networkCountry: "US",
      policyVersion: "SEC-1.v1",
      classificationSource: null,
      classificationConfidence: null,
      anonymizerVpn: null,
      anonymizerTor: null,
    });
  });

  it("stores no pseudonyms at all without the dedicated secret (never a raw value instead)", () => {
    const bare = buildSecurityEventRow(
      { action: "SIGN_UP", outcome: "ACCEPTED", reason: null, subjectEmail: "a@example.com" },
      network,
      NOW,
      null,
      "mon:sevt:Z",
    );
    expect(bare.networkPseudonym).toBeNull();
    expect(bare.subjectDigest).toBeNull();
  });

  it("refuses codes outside the closed vocabulary", () => {
    expect(() =>
      buildSecurityEventRow({ action: "SIGN_UP", outcome: "ACCEPTED", reason: "free text" as never }, network, NOW, SECRET, "x"),
    ).toThrow();
  });

  it("has no column that could hold a credential or token", () => {
    const schema = readFileSync("prisma/schema.prisma", "utf8");
    const model = schema.slice(schema.indexOf("model SecurityEvent {"), schema.indexOf("model SecurityEventAudit {"));
    const fields = model
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => /^[a-z][A-Za-z]* /.test(l))
      .map((l) => l.split(/\s+/)[0]!);
    expect(fields).toContain("networkPseudonym");
    for (const f of fields) expect(f).not.toMatch(/password|token|session|^ip|ipAddress|email/i);
  });
});

describe("SEC-1 recorder never affects the request", () => {
  it("defers the write and swallows a database fault", async () => {
    const tasks: Array<() => Promise<void>> = [];
    const db = { securityEvent: { create: async () => { throw new Error("db down"); } } };
    securityEventSink(network, (t) => tasks.push(t), { db: db as never, env: { MONACADO_NETWORK_PSEUDONYM_SECRET: SECRET } })({
      action: "SIGN_IN",
      outcome: "FAILED",
      reason: "INVALID_CREDENTIALS",
    });
    expect(tasks).toHaveLength(1);
    await expect(tasks[0]!()).resolves.toBeUndefined();
  });

  it("writes the pseudonymised row when healthy", async () => {
    const written: unknown[] = [];
    const tasks: Array<() => Promise<void>> = [];
    const db = { securityEvent: { create: async (a: { data: unknown }) => written.push(a.data) } };
    securityEventSink(network, (t) => tasks.push(t), { db: db as never, env: { MONACADO_NETWORK_PSEUDONYM_SECRET: SECRET }, now: () => NOW })({
      action: "SIGN_UP",
      outcome: "THROTTLED",
      reason: null,
      subjectEmail: "x@example.com",
    });
    await tasks[0]!();
    expect(written).toHaveLength(1);
    expect(JSON.stringify(written[0])).not.toMatch(/203\.0\.113|x@example\.com/);
  });
});

describe("SEC-1 result classification", () => {
  it("maps each route answer without revealing what the response hid", () => {
    expect(classifyAuthResult("SIGN_UP", { status: 200, body: { registered: true } }, { env: {} })).toMatchObject({ outcome: "ACCEPTED", reason: null });
    expect(classifyAuthResult("SIGN_UP", { status: 429, body: {} }, { env: {} }).outcome).toBe("THROTTLED");
    expect(classifyAuthResult("SIGN_UP", { status: 503, body: {} }, { env: { MONACADO_SIGN_UP_MODE: "CLOSED" } }).outcome).toBe("CONTAINED");
    expect(classifyAuthResult("SIGN_UP", { status: 503, body: {} }, { env: {} }).outcome).toBe("UNAVAILABLE");
    expect(classifyAuthResult("SIGN_IN", { status: 503, body: {} }, { env: { MONACADO_SIGN_UP_MODE: "CLOSED" } }).outcome).toBe("UNAVAILABLE");
    expect(classifyAuthResult("SIGN_IN", { status: 200, body: { accountId: "mon:acct:A" } })).toMatchObject({ outcome: "SUCCEEDED", accountRef: "mon:acct:A" });
    expect(classifyAuthResult("SIGN_IN", { status: 401, body: {} })).toMatchObject({ outcome: "FAILED", reason: "INVALID_CREDENTIALS" });
    expect(classifyAuthResult("PASSWORD_RESET_COMPLETE", { status: 400, body: { error: "PASSWORD_RESET_LINK_INVALID" } }).reason).toBe("LINK_INVALID");
    expect(classifyAuthResult("EMAIL_VERIFICATION_CONFIRM", { status: 200, body: { outcome: "VERIFIED" }, accountId: "mon:acct:B" })).toMatchObject({
      outcome: "SUCCEEDED",
      accountRef: "mon:acct:B",
    });
    expect(classifyAuthResult("SIGN_UP", { status: 403, body: {} }).reason).toBe("CROSS_ORIGIN");
  });

  it("extracts only a bounded string email field", () => {
    expect(submittedEmailOf('{"email":"a@b.c","password":"x"}')).toBe("a@b.c");
    expect(submittedEmailOf("not json")).toBeNull();
    expect(submittedEmailOf('{"email":5}')).toBeNull();
    expect(submittedEmailOf(JSON.stringify({ email: "a".repeat(400) }))).toBeNull();
  });

  it("every auth route records its event", () => {
    for (const path of [
      "app/api/auth/sign-up/route.ts",
      "app/api/auth/sign-in/route.ts",
      "app/api/auth/password-reset/request/route.ts",
      "app/api/auth/password-reset/complete/route.ts",
      "app/api/auth/verify-email/confirm/route.ts",
    ]) {
      expect(readFileSync(path, "utf8")).toMatch(/securityEventSink\(network, \(task\) => after\(task\)\)/);
    }
  });
});

describe("SEC-1 90-day retention purge", () => {
  it("cuts off at exactly 90 days", () => {
    expect(securityEventRetentionCutoff(NOW).toISOString()).toBe("2026-09-02T12:00:00.000Z");
  });

  it("deletes in bounded batches, each committed with its own PURGE audit row", async () => {
    const deletes = [SECURITY_EVENT_PURGE_BATCH, 17];
    const audits: Array<Record<string, unknown>> = [];
    let transactions = 0;
    const tx = {
      $executeRaw: async () => deletes.shift() ?? 0,
      securityEventAudit: { create: async (a: { data: Record<string, unknown> }) => audits.push(a.data) },
    };
    const db = { $transaction: async <T>(fn: (t: typeof tx) => Promise<T>) => ((transactions += 1), fn(tx)) };
    const r = await purgeExpiredSecurityEvents({ now: NOW }, { db: db as never });
    expect(r).toMatchObject({ deleted: SECURITY_EVENT_PURGE_BATCH + 17, complete: true });
    expect(transactions).toBe(2);
    expect(audits.map((a) => [a.kind, a.actor, a.rowCount, a.detail])).toEqual([
      ["PURGE", "SCHEDULER", SECURITY_EVENT_PURGE_BATCH, "batch"],
      ["PURGE", "SCHEDULER", 17, "complete"],
    ]);

    const emptyTx = { ...tx, $executeRaw: async () => 0 };
    await purgeExpiredSecurityEvents({ now: NOW }, { db: { $transaction: async <T>(fn: (t: typeof emptyTx) => Promise<T>) => fn(emptyTx) } as never });
    expect(audits).toHaveLength(3);
    expect(audits[2]).toMatchObject({ rowCount: 0, detail: "complete" });
  });

  it("is triggerable only with the scheduler bearer secret", async () => {
    let ran = 0;
    const purge = async () => {
      ran += 1;
      return { deleted: 0, complete: true, cutoff: NOW };
    };
    const env = { CRON_SECRET: "c".repeat(40) };
    expect((await handleSecurityEventPurgeRequest({ authorizationHeader: null, now: NOW }, { env, purge })).status).toBe(401);
    expect((await handleSecurityEventPurgeRequest({ authorizationHeader: "Bearer wrong", now: NOW }, { env, purge })).status).toBe(401);
    expect((await handleSecurityEventPurgeRequest({ authorizationHeader: "Bearer x", now: NOW }, { env: {}, purge })).status).toBe(401);
    expect(ran).toBe(0);
    expect((await handleSecurityEventPurgeRequest({ authorizationHeader: `Bearer ${env.CRON_SECRET}`, now: NOW }, { env, purge })).status).toBe(200);
    expect(ran).toBe(1);
  });

  it("is scheduled daily in vercel.json", () => {
    const crons = JSON.parse(readFileSync("vercel.json", "utf8")).crons as Array<{ path: string; schedule: string }>;
    expect(crons).toContainEqual({ path: "/api/internal/operations/security-events/purge", schedule: "17 4 * * *" });
  });
});
