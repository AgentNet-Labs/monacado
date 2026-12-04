/**
 * SEC-1 — account email verification: GET displays, only an explicit POST
 * consumes.
 *
 * NO MYSQL. The consumer runs against a small in-memory transaction double that
 * reproduces the one property under test — a conditional `updateMany` out of
 * PENDING — and interleaves concurrent callers at every `await`, the way two
 * requests interleave against a real database under REPEATABLE READ.
 * `auth-account-verification.integration.test.ts` remains the persistence proof.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  accountAddressDigest,
  hashAccountVerificationToken,
} from "../src/server/account/account-email-verification-service";
import {
  accountVerificationPageModel,
  handleAccountVerificationConfirmRequest,
} from "../src/server/account/account-verification-route-handler";
import * as confirmRoute from "../app/api/auth/verify-email/confirm/route";
import {
  ACCOUNT_VERIFICATION_CONFIRM_ENDPOINT,
  submitAccountVerificationConfirm,
} from "../app/verify-account-email/verify-account-email-submission";

const ORIGIN = "https://monacado.example";
const NOW = "2026-12-01T12:00:00.000Z";
const TOKEN = "A".repeat(20) + "b".repeat(20) + "_-9";

function fakeVerificationDb() {
  const challenge = {
    id: "mon:aevc:TEST",
    accountId: "mon:acct:TEST",
    addressDigest: accountAddressDigest("person@example.com"),
    tokenDigest: hashAccountVerificationToken(TOKEN),
    state: "PENDING",
    issuedAt: new Date("2026-12-01T11:00:00.000Z"),
    expiresAt: new Date("2026-12-02T11:00:00.000Z"),
    consumedAt: null as Date | null,
  };
  const account = {
    id: "mon:acct:TEST",
    normalizedEmail: "person@example.com",
    emailVerifiedAt: null as Date | null,
    emailVerifiedVia: null as string | null,
  };
  let touched = 0;
  const tx = {
    accountEmailVerificationChallenge: {
      async findUnique({ where }: { where: { tokenDigest: string } }) {
        touched += 1;
        return where.tokenDigest === challenge.tokenDigest ? { ...challenge } : null;
      },
      async update({ data }: { data: Partial<typeof challenge> }) {
        Object.assign(challenge, data);
        return challenge;
      },
      async updateMany({ where, data }: { where: { id: string; state: string }; data: Partial<typeof challenge> }) {
        await Promise.resolve();
        if (where.id === challenge.id && challenge.state === where.state) {
          Object.assign(challenge, data);
          return { count: 1 };
        }
        return { count: 0 };
      },
    },
    account: {
      async findUnique() {
        return { ...account };
      },
      async update({ data }: { data: Partial<typeof account> }) {
        Object.assign(account, data);
        return account;
      },
    },
  };
  return {
    challenge,
    account,
    touched: () => touched,
    db: { ...tx, $transaction: async <T>(fn: (t: typeof tx) => Promise<T>) => fn(tx) },
  };
}

const confirm = (f: ReturnType<typeof fakeVerificationDb>, body: unknown, extra: { origin?: string | null; type?: string } = {}) =>
  handleAccountVerificationConfirmRequest(
    {
      contentType: extra.type ?? "application/json",
      originHeader: extra.origin === undefined ? ORIGIN : extra.origin,
      rawBody: typeof body === "string" ? body : JSON.stringify(body),
    },
    { db: f.db as never, appOrigin: ORIGIN, now: () => NOW },
  );

describe("SEC-1 — opening the emailed link verifies nothing", () => {
  it("the GET page model is pure: it only checks the token's shape", () => {
    expect(accountVerificationPageModel({ token: TOKEN })).toEqual({ token: TOKEN });
    expect(accountVerificationPageModel({ token: "short" })).toEqual({ token: null });
    expect(accountVerificationPageModel({ token: [TOKEN, TOKEN] })).toEqual({ token: null });
    expect(accountVerificationPageModel({})).toEqual({ token: null });
  });

  it("the page imports nothing that can consume a token or read the database", () => {
    const source = readFileSync("app/verify-account-email/page.tsx", "utf8");
    const imports = source.split("\n").filter((l) => /^\s*import\b/.test(l) || /from "/.test(l)).join("\n");
    expect(imports).not.toMatch(/consumeAccountEmailChallenge|handleAccountVerifyEmailRequest|getPrisma|db\/client|email-verification-service/);
    expect(source).not.toMatch(/consumeAccountEmailChallenge\(|handleAccountVerifyEmailRequest\(/);
  });

  it("the client form consumes only on submit (no effect or render-time call)", () => {
    const source = readFileSync("app/verify-account-email/verify-account-email-form.tsx", "utf8");
    expect(source).not.toMatch(/useEffect/);
    const calls = source.match(/submitAccountVerificationConfirm\(/g) ?? [];
    expect(calls).toHaveLength(1);
    expect(source).toMatch(/async function onConfirm\(event[^)]*\)\s*\{[\s\S]*submitAccountVerificationConfirm\(token\)/);
  });

  it("the confirm endpoint exports POST only — GET, HEAD and prefetch get 405", () => {
    expect(Object.keys(confirmRoute).filter((k) => /^[A-Z]+$/.test(k))).toEqual(["POST"]);
  });

  it("a scanner fetching the link leaves the challenge PENDING and the account unverified", () => {
    /* The link points at the page, never at the endpoint. */
    const f = fakeVerificationDb();
    accountVerificationPageModel({ token: TOKEN });
    expect(f.touched()).toBe(0);
    expect(f.challenge.state).toBe("PENDING");
    expect(f.account.emailVerifiedAt).toBeNull();
  });
});

describe("SEC-1 — explicit POST confirmation", () => {
  it("verifies once, with unchanged provenance, and refuses a replay as already used", async () => {
    const f = fakeVerificationDb();
    const first = await confirm(f, { token: TOKEN });
    expect(first).toMatchObject({ status: 200, body: { outcome: "VERIFIED" } });
    expect(first.accountId).toBe("mon:acct:TEST");
    expect(JSON.stringify(first.body)).not.toContain("mon:acct");
    expect(f.challenge.state).toBe("CONSUMED");
    expect(f.challenge.consumedAt?.toISOString()).toBe(NOW);
    expect(f.account).toMatchObject({ emailVerifiedVia: "SELF_SERVICE_TOKEN" });
    expect((await confirm(f, { token: TOKEN })).body).toEqual({ outcome: "ALREADY_USED" });
  });

  it("lets exactly one of two concurrent confirmations win (conditional update)", async () => {
    const f = fakeVerificationDb();
    const outcomes = await Promise.all([confirm(f, { token: TOKEN }), confirm(f, { token: TOKEN })]);
    expect(outcomes.map((o) => (o.body as { outcome: string }).outcome).sort()).toEqual(["ALREADY_USED", "VERIFIED"]);
  });

  it("refuses an expired token without consuming it", async () => {
    const f = fakeVerificationDb();
    f.challenge.expiresAt = new Date("2026-12-01T11:59:59.000Z");
    expect((await confirm(f, { token: TOKEN })).body).toEqual({ outcome: "NOT_VALID" });
    expect(f.account.emailVerifiedAt).toBeNull();
  });

  it("refuses cross-origin, non-JSON, extra fields, and malformed tokens before any lookup", async () => {
    const f = fakeVerificationDb();
    expect((await confirm(f, { token: TOKEN }, { origin: "https://evil.example" })).status).toBe(403);
    expect((await confirm(f, `token=${TOKEN}`, { type: "application/x-www-form-urlencoded" })).status).toBe(400);
    expect((await confirm(f, { token: TOKEN, accountId: "x" })).status).toBe(400);
    expect((await confirm(f, "not json")).status).toBe(400);
    expect((await confirm(f, { token: "short" })).body).toEqual({ outcome: "NOT_VALID" });
    expect(f.touched()).toBe(0);
    expect(f.challenge.state).toBe("PENDING");
  });

  it("the browser sends exactly one JSON POST with the token and nothing else", async () => {
    const seen: Array<{ url: string; init: RequestInit }> = [];
    const outcome = await submitAccountVerificationConfirm(TOKEN, {
      fetchImpl: (async (url: string, init: RequestInit) => {
        seen.push({ url, init });
        return new Response(JSON.stringify({ outcome: "VERIFIED" }), { status: 200 });
      }) as unknown as typeof fetch,
    });
    expect(outcome).toBe("VERIFIED");
    expect(seen).toHaveLength(1);
    expect(seen[0]!.url).toBe(ACCOUNT_VERIFICATION_CONFIRM_ENDPOINT);
    expect(seen[0]!.init.method).toBe("POST");
    expect(JSON.parse(String(seen[0]!.init.body))).toEqual({ token: TOKEN });
  });
});
