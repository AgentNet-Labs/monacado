/**
 * SEC-1 — security behaviour against REAL MySQL and a REAL Upstash-protocol
 * Redis (the local `dev/local-mysql/compose.yml` services).
 *
 *   RUN_DB_TESTS=1 DATABASE_URL=mysql://root@127.0.0.1:3308/monacado_phase0e2
 *   SEC1_REDIS_REST_URL=http://127.0.0.1:8079  (default)
 *   SEC1_REDIS_REST_TOKEN=local-only-redis-rest-token  (default)
 *
 * What the pure suites cannot prove and this does:
 *   - the shipped Lua admission script, through the real @upstash/redis client,
 *     for both the existing per-email throttle and SEC-1 network admission;
 *   - refused / unavailable requests leave NO account row (transaction safety);
 *   - SecurityEvent rows persist without IP or address, and the retention purge
 *     SQL (DELETE … ORDER BY … LIMIT ?) runs on MySQL 8.4 and audits itself;
 *   - verification POST under genuinely concurrent MySQL transactions, and
 *     rollback when the account update fails mid-transaction.
 *
 * Never Production: refuses to run unless DATABASE_URL points at 127.0.0.1.
 */

import "dotenv/config";
import { Redis } from "@upstash/redis";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { disconnectPrisma, getPrisma } from "../src/server/db/client";
import { handleSignUpRequest } from "../src/server/account/sign-up-route-handler";
import { handleAccountVerificationConfirmRequest } from "../src/server/account/account-verification-route-handler";
import { consumeAccountEmailChallenge } from "../src/server/account/account-email-verification-service";
import { redisAuthThrottle, type AuthThrottleBackend } from "../src/server/account/auth-throttle";
import { SIGN_IN_THROTTLE_POLICY } from "../src/server/account/sign-in-abuse-protection";
import { redisAuthAdmission, type AuthAdmission } from "../src/server/security/auth-admission";
import { observeTrustedNetwork } from "../src/server/security/trusted-network";
import {
  auditSecurityEventRead,
  purgeExpiredSecurityEvents,
  securityEventSink,
} from "../src/server/security/security-event-service";
import { createCapturingMailAdapter } from "../src/server/notifications/mail-port";
import { dispatchEmailDeliveriesNow } from "../src/server/notifications/email-dispatcher";
import { VERIFY_ACCOUNT_EMAIL_PATH } from "../src/server/account/account-verification-notice";
import { createFakeSignUpThrottle } from "./support/sign-up-throttle-fake";
import { ALLOW_ALL_AUTH_ADMISSION } from "./support/auth-admission-fake";

const RUN = process.env.RUN_DB_TESTS === "1";
const db = RUN ? getPrisma() : (undefined as unknown as ReturnType<typeof getPrisma>);
const describeDb = RUN ? describe : describe.skip;

const REDIS_URL = process.env.SEC1_REDIS_REST_URL ?? "http://127.0.0.1:8079";
const REDIS_TOKEN = process.env.SEC1_REDIS_REST_TOKEN ?? "local-only-redis-rest-token";
const SECRET = "sec1-integration-network-secret-0123456789";
const THROTTLE_SECRET = "sec1-integration-throttle-secret-0123456789";

const ORIGIN = "https://monacado.test";
const NOW = "2028-11-01T09:00:00.000Z";
const PREFIX = "sec1int";
const PASSWORD = "a-correct-horse-battery";
const ON_VERCEL = { MONACADO_TRUSTED_NETWORK_SOURCE: "VERCEL", VERCEL: "1" };

let seq = 0;
let run = "";
const nextEmail = () => `${PREFIX}${run}${(seq += 1)}@example.com`;
const net = (ip: string) =>
  observeTrustedNetwork(
    new Headers({ "x-vercel-id": "iad1::sec1", "x-vercel-forwarded-for": ip, "x-vercel-ip-country": "US" }),
    ON_VERCEL,
  );

let redis: Redis;

async function cleanup(): Promise<void> {
  const ids = (await db.account.findMany({ where: { email: { startsWith: PREFIX } }, select: { id: true } })).map((a) => a.id);
  if (ids.length > 0) {
    await db.accountEmailVerificationChallenge.deleteMany({ where: { accountId: { in: ids } } });
    await db.outboundEmailDelivery.deleteMany({ where: { subjectRef: { in: ids } } });
    await db.accountSession.deleteMany({ where: { accountId: { in: ids } } });
    await db.account.deleteMany({ where: { id: { in: ids } } });
  }
  await db.securityEvent.deleteMany({ where: { policyVersion: "SEC-1.v1", id: { startsWith: "mon:sevt:" } } });
  await db.securityEventAudit.deleteMany({ where: { actor: { startsWith: "sec1-integration" } } });
}

const signUp = (email: string, deps: { admission?: AuthAdmission; network?: ReturnType<typeof net>; port?: ReturnType<typeof createCapturingMailAdapter> } = {}) =>
  handleSignUpRequest(
    {
      contentType: "application/json",
      originHeader: ORIGIN,
      rawBody: JSON.stringify({ firstName: "Sec", lastName: "One", email, password: PASSWORD }),
      ...(deps.network ? { network: deps.network } : {}),
    },
    {
      db,
      appOrigin: ORIGIN,
      now: () => NOW,
      throttle: createFakeSignUpThrottle(),
      admission: deps.admission ?? ALLOW_ALL_AUTH_ADMISSION,
      env: {},
      mailPort: deps.port ?? createCapturingMailAdapter(),
      verificationOrigin: ORIGIN,
    },
  );

function tokenFrom(port: ReturnType<typeof createCapturingMailAdapter>): string {
  const text = JSON.stringify(port.sent);
  const match = text.match(/https?:\/\/[^\s"\\]+/);
  expect(match).not.toBeNull();
  const url = new URL(match![0]);
  expect(url.pathname).toBe(VERIFY_ACCOUNT_EMAIL_PATH);
  return url.searchParams.get("token")!;
}

const confirm = (token: string, deps: { db?: unknown } = {}) =>
  handleAccountVerificationConfirmRequest(
    { contentType: "application/json", originHeader: ORIGIN, rawBody: JSON.stringify({ token }) },
    { db: (deps.db ?? db) as never, appOrigin: ORIGIN, now: () => NOW },
  );

describeDb("SEC-1 — security integration (MySQL + Upstash-protocol Redis)", () => {
  beforeAll(async () => {
    const url = process.env.DATABASE_URL ?? "";
    if (!/@127\.0\.0\.1:|@localhost:/.test(url)) throw new Error("SEC-1 integration suite runs against local MySQL only");
    redis = new Redis({ url: REDIS_URL, token: REDIS_TOKEN });
    expect(await redis.ping()).toBe("PONG");
  });

  beforeEach(async () => {
    run = Math.random().toString(36).slice(2, 8);
    await cleanup();
  });

  afterAll(async () => {
    await cleanup();
    await disconnectPrisma();
  });

  describe("Upstash throttling through the real client and Lua script", () => {
    it("the existing per-email sign-in throttle admits 8 per window, then refuses with a TTL", async () => {
      const throttle = redisAuthThrottle(redis as unknown as AuthThrottleBackend, THROTTLE_SECRET, SIGN_IN_THROTTLE_POLICY, (c) =>
        c instanceof Error ? c : new Error(String(c)),
      );
      const id = nextEmail();
      const decisions = [];
      for (let i = 0; i < SIGN_IN_THROTTLE_POLICY.limit + 1; i += 1) decisions.push(await throttle.admitAttempt(id));
      expect(decisions.slice(0, SIGN_IN_THROTTLE_POLICY.limit).every((d) => !d.throttled)).toBe(true);
      const last = decisions.at(-1)!;
      expect(last.throttled).toBe(true);
      if (last.throttled) {
        expect(last.retryAfterSeconds).toBeGreaterThan(0);
        expect(last.retryAfterSeconds).toBeLessThanOrEqual(SIGN_IN_THROTTLE_POLICY.windowSeconds);
      }
      await throttle.clear(id);
      expect((await throttle.admitAttempt(id)).throttled).toBe(false);
      await throttle.clear(id);
    });

    it("network admission: distributed addresses from one network, keys pseudonymous, TTL <= 1 h", async () => {
      const admission = redisAuthAdmission(redis as unknown as AuthThrottleBackend, `${SECRET}-${run}`);
      const attacker = net(`198.51.100.${(seq % 200) + 1}`);
      const outcomes = [];
      for (let i = 0; i < 4; i += 1) outcomes.push((await admission.admit("SIGN_UP", attacker)).admitted);
      expect(outcomes).toEqual([true, true, true, false]);

      const keys = await redis.keys("monacado:net:*");
      expect(keys.length).toBeGreaterThan(0);
      for (const key of keys) {
        expect(key).not.toMatch(/198\.51\.100|203\.0\.113/);
        const ttl = await redis.ttl(key);
        expect(ttl).toBeGreaterThan(0);
        expect(ttl).toBeLessThanOrEqual(3600);
      }
      const agg = await redis.ttl("monacado:agg:signup");
      expect(agg).toBeLessThanOrEqual(3600);
      await redis.del(...keys, "monacado:agg:signup");
    });
  });

  describe("failed requests leave no partial state", () => {
    it("a network-throttled sign-up creates no account", async () => {
      const admission = redisAuthAdmission(redis as unknown as AuthThrottleBackend, `${SECRET}-${run}-b`);
      const attacker = net(`203.0.113.${(seq % 200) + 1}`);
      const emails = [nextEmail(), nextEmail(), nextEmail(), nextEmail()];
      const statuses = [];
      for (const e of emails) statuses.push((await signUp(e, { admission, network: attacker })).status);
      expect(statuses).toEqual([200, 200, 200, 429]);
      expect(await db.account.count({ where: { email: emails[3]! } })).toBe(0);
      expect(await db.account.count({ where: { email: { in: emails.slice(0, 3) } } })).toBe(3);
      await redis.del(...(await redis.keys("monacado:net:*")), "monacado:agg:signup");
    });

    it("unavailable admission (Redis down) answers 503 and creates no account", async () => {
      const dead = new Redis({ url: "http://127.0.0.1:9", token: "x", retry: { retries: 0 } });
      const admission = redisAuthAdmission(dead as unknown as AuthThrottleBackend, SECRET);
      const email = nextEmail();
      expect((await signUp(email, { admission, network: net("192.0.2.10") })).status).toBe(503);
      expect(await db.account.count({ where: { email } })).toBe(0);
    });
  });

  describe("SecurityEvent persistence and 90-day retention", () => {
    it("persists a pseudonymous row with no IP and no address", async () => {
      const tasks: Array<() => Promise<void>> = [];
      const email = nextEmail();
      securityEventSink(net("203.0.113.250"), (t) => tasks.push(t), {
        db,
        env: { MONACADO_NETWORK_PSEUDONYM_SECRET: SECRET },
        now: () => NOW,
      })({ action: "SIGN_UP", outcome: "THROTTLED", reason: null, subjectEmail: email });
      await tasks[0]!();
      const rows = await db.securityEvent.findMany({ where: { occurredAt: new Date(NOW), action: "SIGN_UP" } });
      expect(rows).toHaveLength(1);
      const flat = JSON.stringify(rows[0]);
      expect(flat).not.toContain("203.0.113.250");
      expect(flat).not.toContain(email);
      expect(rows[0]).toMatchObject({ outcome: "THROTTLED", networkSource: "VERCEL_EDGE", networkCountry: "US", policyVersion: "SEC-1.v1", anonymizerVpn: null });
      expect(rows[0]!.networkPseudonym).toMatch(/^[0-9a-f]{64}$/);
    });

    it("purges exactly the rows older than 90 days, in batches, and audits the run", async () => {
      const base = { action: "SIGN_IN", outcome: "FAILED", networkSource: "UNAVAILABLE", policyVersion: "SEC-1.v1" };
      const purgeNow = "2028-11-01T00:00:00.000Z";
      const old = new Date("2028-08-02T23:59:59.000Z"); // 90 days + 1 s before
      const kept = new Date("2028-08-03T00:00:01.000Z"); // 90 days − 1 s before
      await db.securityEvent.createMany({
        data: [
          ...Array.from({ length: 3 }, (_, i) => ({ ...base, id: `mon:sevt:OLD${run}${i}`, occurredAt: old, createdAt: old })),
          { ...base, id: `mon:sevt:KEEP${run}`, occurredAt: kept, createdAt: kept },
        ],
      });
      const result = await purgeExpiredSecurityEvents({ now: purgeNow }, { db });
      expect(result.complete).toBe(true);
      expect(result.deleted).toBeGreaterThanOrEqual(3);
      expect(await db.securityEvent.count({ where: { id: { startsWith: `mon:sevt:OLD${run}` } } })).toBe(0);
      expect(await db.securityEvent.count({ where: { id: `mon:sevt:KEEP${run}` } })).toBe(1);
      const audit = await db.securityEventAudit.findFirst({ where: { kind: "PURGE", at: new Date(purgeNow) }, orderBy: { at: "desc" } });
      expect(audit).toMatchObject({ actor: "SCHEDULER", detail: "complete" });
      expect(audit!.rowCount).toBe(result.deleted);
      await db.securityEventAudit.deleteMany({ where: { kind: "PURGE", at: new Date(purgeNow) } });
    });

    it("SEC-1C: a deletion never commits without its audit row (audit failure rolls the batch back)", async () => {
      const base = { action: "SIGN_IN", outcome: "FAILED", networkSource: "UNAVAILABLE", policyVersion: "SEC-1.v1" };
      const purgeNow = "2028-11-02T00:00:00.000Z";
      const old = new Date("2028-07-01T00:00:00.000Z");
      await db.securityEvent.create({ data: { ...base, id: `mon:sevt:RB${run}`, occurredAt: old, createdAt: old } });
      const failingAudit = new Proxy(db, {
        get(target, prop, receiver) {
          if (prop !== "$transaction") return Reflect.get(target, prop, receiver);
          return (fn: (tx: unknown) => Promise<unknown>) =>
            target.$transaction((tx) =>
              fn(new Proxy(tx, {
                get(t, p, r) {
                  if (p === "securityEventAudit") return { create: async () => { throw new Error("audit unavailable"); } };
                  return Reflect.get(t, p, r);
                },
              })),
            );
        },
      });
      await expect(purgeExpiredSecurityEvents({ now: purgeNow }, { db: failingAudit as never })).rejects.toThrow("audit unavailable");
      expect(await db.securityEvent.count({ where: { id: `mon:sevt:RB${run}` } })).toBe(1);
      expect(await db.securityEventAudit.count({ where: { kind: "PURGE", at: new Date(purgeNow) } })).toBe(0);
      await purgeExpiredSecurityEvents({ now: purgeNow }, { db });
      expect(await db.securityEvent.count({ where: { id: `mon:sevt:RB${run}` } })).toBe(0);
      await db.securityEventAudit.deleteMany({ where: { kind: "PURGE", at: new Date(purgeNow) } });
    });

    it("records an operator read before it happens", async () => {
      await auditSecurityEventRead({ actor: `sec1-integration-${run}`, since: new Date(NOW), scope: "summary:24h", now: NOW }, { db });
      expect(await db.securityEventAudit.count({ where: { kind: "READ", actor: `sec1-integration-${run}` } })).toBe(1);
    });
  });

  describe("email verification POST under real transactions", () => {
    async function issued() {
      const port = createCapturingMailAdapter();
      const email = nextEmail();
      expect((await signUp(email, { port })).status).toBe(200);
      const account = await db.account.findFirstOrThrow({ where: { email } });
      return { token: tokenFrom(port), accountId: account.id };
    }

    it("two concurrent confirmations: exactly one verifies", async () => {
      const { token, accountId } = await issued();
      const outcomes = await Promise.all([confirm(token), confirm(token), confirm(token)]);
      const names = outcomes.map((o) => (o.body as { outcome?: string }).outcome).sort();
      expect(names.filter((n) => n === "VERIFIED")).toHaveLength(1);
      expect(names.filter((n) => n === "ALREADY_USED").length).toBe(2);
      const challenges = await db.accountEmailVerificationChallenge.findMany({ where: { accountId } });
      expect(challenges.filter((c) => c.state === "CONSUMED")).toHaveLength(1);
      expect((await db.account.findUniqueOrThrow({ where: { id: accountId } })).emailVerifiedVia).toBe("SELF_SERVICE_TOKEN");
    });

    it("rolls back the consumption when the account update fails mid-transaction", async () => {
      const { token, accountId } = await issued();
      const failing = {
        $transaction: <T,>(fn: (tx: unknown) => Promise<T>) =>
          db.$transaction((tx) =>
            fn(
              new Proxy(tx, {
                get(target, prop, receiver) {
                  if (prop === "account") {
                    return {
                      findUnique: (a: never) => target.account.findUnique(a),
                      update: async () => {
                        throw new Error("simulated failure after consume");
                      },
                    };
                  }
                  return Reflect.get(target, prop, receiver);
                },
              }),
            ),
          ),
      };
      await expect(consumeAccountEmailChallenge({ token, at: NOW }, { db: failing as never })).rejects.toThrow(/simulated/);
      const challenge = await db.accountEmailVerificationChallenge.findFirstOrThrow({ where: { accountId } });
      expect(challenge.state).toBe("PENDING");
      expect(challenge.consumedAt).toBeNull();
      expect((await db.account.findUniqueOrThrow({ where: { id: accountId } })).emailVerifiedAt).toBeNull();
      /* And the link still works afterwards. */
      expect((await confirm(token)).body).toEqual({ outcome: "VERIFIED" });
    });
  });

  it("SEC-1B: the dispatch hold keeps a sign-up's email durable and unsent until lifted", async () => {
    const port = createCapturingMailAdapter();
    const before = process.env.MONACADO_EMAIL_DISPATCH_MODE;
    process.env.MONACADO_EMAIL_DISPATCH_MODE = "HOLD";
    try {
      const email = nextEmail();
      const r = await signUp(email, { port });
      expect(r.status).toBeLessThan(300);
      expect(port.sent).toHaveLength(0);
      const account = await db.account.findUniqueOrThrow({ where: { normalizedEmail: email } });
      const row = await db.outboundEmailDelivery.findFirstOrThrow({
        where: { subjectKind: "ACCOUNT_EMAIL", subjectRef: account.id },
      });
      expect(row.status).toBe("PENDING");
      expect(account.emailVerifiedAt).toBeNull();
      const held = await dispatchEmailDeliveriesNow({ deliveryIds: [row.id], now: NOW }, port, { db });
      expect(held.claimed).toBe(0);
      expect((await db.outboundEmailDelivery.findUniqueOrThrow({ where: { id: row.id } })).status).toBe("PENDING");

      process.env.MONACADO_EMAIL_DISPATCH_MODE = "OPEN";
      const lifted = await dispatchEmailDeliveriesNow({ deliveryIds: [row.id], now: NOW }, port, { db, origin: ORIGIN });
      expect(lifted).toMatchObject({ claimed: 1, delivered: 1 });
      expect(port.sent).toHaveLength(1);
    } finally {
      if (before === undefined) delete process.env.MONACADO_EMAIL_DISPATCH_MODE;
      else process.env.MONACADO_EMAIL_DISPATCH_MODE = before;
    }
  });
});
