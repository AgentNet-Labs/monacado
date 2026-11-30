/**
 * SEC-1 — the auth routes with admission, containment, deferred mail, and the
 * new-unverified-account reset rule.
 *
 * NO MYSQL. Accounts live in `fake-account-db` (which records every call), the
 * per-email throttles are the existing fakes, and admission is the shipped
 * policy over an in-memory counter. Argon2id hashing is real.
 *
 * The persistence-backed versions of these properties are in the DB suites
 * (`auth-sign-up-route`, `auth-password-reset`, …); this file proves the
 * request-path ordering and uniformity that those suites cannot isolate.
 */

import { describe, expect, it } from "vitest";
import { handleSignUpRequest } from "../src/server/account/sign-up-route-handler";
import { handleSignInRequest } from "../src/server/account/sign-in-route-handler";
import {
  handlePasswordResetRequest,
  NEW_UNVERIFIED_ACCOUNT_RESET_HOLD_SECONDS,
  resetEmailWithheldForNewUnverifiedAccount,
} from "../src/server/account/password-reset-route-handlers";
import { observeTrustedNetwork } from "../src/server/security/trusted-network";
import { hashPassword } from "../src/server/account/password";
import { createFakeSignUpThrottle } from "./support/sign-up-throttle-fake";
import { createFakeSignInThrottle } from "./support/sign-in-throttle-fake";
import {
  ALLOW_ALL_AUTH_ADMISSION,
  createFakeAuthAdmission,
} from "./support/auth-admission-fake";
import { createFakeAccountDb } from "./support/fake-account-db";
import type { AuthThrottle } from "../src/server/account/auth-throttle";

const ORIGIN = "https://monacado.example";
const NOW = "2026-12-01T12:00:00.000Z";
const PASSWORD = "correct horse battery staple";
const ON_VERCEL = { MONACADO_TRUSTED_NETWORK_SOURCE: "VERCEL", VERCEL: "1" };
const net = (ip: string) =>
  observeTrustedNetwork(
    new Headers({ "x-vercel-id": "iad1::x", "x-vercel-forwarded-for": ip, "x-forwarded-for": ip }),
    ON_VERCEL,
  );

const permissiveThrottle: AuthThrottle = {
  admitAttempt: async () => ({ throttled: false }),
  clear: async () => undefined,
};

function signUp(
  email: string,
  opts: {
    db?: ReturnType<typeof createFakeAccountDb>;
    admission?: Parameters<typeof handleSignUpRequest>[1] extends infer D ? D extends { admission?: infer A } ? A : never : never;
    network?: ReturnType<typeof net>;
    env?: Record<string, string>;
    tasks?: Array<() => Promise<void>>;
  } = {},
) {
  const tasks = opts.tasks ?? [];
  return handleSignUpRequest(
    {
      contentType: "application/json",
      originHeader: ORIGIN,
      rawBody: JSON.stringify({ firstName: "Ada", lastName: "Lovelace", email, password: PASSWORD }),
      ...(opts.network !== undefined ? { network: opts.network } : {}),
    },
    {
      db: (opts.db ?? createFakeAccountDb()) as never,
      appOrigin: ORIGIN,
      now: () => NOW,
      throttle: createFakeSignUpThrottle(),
      admission: opts.admission ?? ALLOW_ALL_AUTH_ADMISSION,
      env: opts.env ?? {},
      defer: (task) => {
        tasks.push(task);
      },
    },
  );
}

describe("SEC-1 sign-up — distributed registration", () => {
  it("refuses the 4th registration from one network even though every address is new", async () => {
    const { admission } = createFakeAuthAdmission();
    const attacker = net("203.0.113.7");
    const statuses = [];
    for (let i = 0; i < 5; i += 1) {
      statuses.push((await signUp(`victim${i}@example.com`, { admission, network: attacker })).status);
    }
    expect(statuses).toEqual([200, 200, 200, 429, 429]);
  });

  it("throttles before the account is created and before the per-address budget is charged", async () => {
    const { admission } = createFakeAuthAdmission();
    const db = createFakeAccountDb();
    const attacker = net("203.0.113.8");
    for (let i = 0; i < 3; i += 1) await signUp(`v${i}@example.com`, { admission, network: attacker, db });
    const before = db.calls.length;
    const refused = await signUp("v9@example.com", { admission, network: attacker, db });
    expect(refused).toMatchObject({ status: 429, body: { error: "TOO_MANY_ATTEMPTS" } });
    expect(refused.headers["retry-after"]).toBe("3600");
    expect(db.calls.length).toBe(before);
  });

  it("fails closed (503) when admission cannot be evaluated", async () => {
    const { admission, backend } = createFakeAuthAdmission();
    backend.breakBackend();
    const db = createFakeAccountDb();
    expect((await signUp("a@example.com", { admission, db })).status).toBe(503);
    expect(db.calls).toEqual([]);
    /* And with no injected admission and no configuration at all. */
    const unconfigured = await handleSignUpRequest(
      { contentType: "application/json", originHeader: ORIGIN, rawBody: JSON.stringify({ firstName: "A", lastName: "B", email: "b@example.com", password: PASSWORD }) },
      { db: db as never, appOrigin: ORIGIN, throttle: createFakeSignUpThrottle(), env: {} },
    );
    expect(unconfigured.status).toBe(503);
  });

  it("contains with the same 503 for every address, and charges nothing", async () => {
    const { admission, backend } = createFakeAuthAdmission();
    const db = createFakeAccountDb();
    await signUp("existing@example.com", { db });
    const env = { MONACADO_SIGN_UP_MODE: "CLOSED" };
    const a = await signUp("existing@example.com", { db, admission, env });
    const b = await signUp("new@example.com", { db, admission, env });
    expect(a).toEqual(b);
    expect(a.status).toBe(503);
    expect(backend.keys()).toEqual([]);
  });

  it("refuses an unsupported challenge mode rather than running unchallenged", async () => {
    expect((await signUp("c@example.com", { env: { MONACADO_AUTH_CHALLENGE_MODE: "TURNSTILE" } })).status).toBe(503);
  });
});

describe("SEC-1 sign-up — enumeration and timing", () => {
  it("does identical response-path work for a new, an unverified, and a verified address", async () => {
    const db = createFakeAccountDb();
    await signUp("unverified@example.com", { db });
    await signUp("verified@example.com", { db });
    for (const row of db.accounts.values()) {
      if (row.normalizedEmail === "verified@example.com") row.emailVerifiedAt = new Date(NOW);
    }

    const answers = [];
    for (const email of ["fresh@example.com", "unverified@example.com", "verified@example.com"]) {
      db.calls.length = 0;
      const tasks: Array<() => Promise<void>> = [];
      const result = await signUp(email, { db, tasks });
      answers.push(result);
      /* Before the response: exactly one INSERT attempt. No lookup, no outbox
         write, no SMTP — those are all in the one deferred task. */
      expect(db.calls).toEqual(["account.create"]);
      expect(tasks).toHaveLength(1);
    }
    for (const a of answers) expect(JSON.stringify(a)).toBe(JSON.stringify(answers[0]));
    expect(answers[0]).toMatchObject({ status: 200, body: { registered: true } });
    expect(answers[0]!.headers["set-cookie"]).toBeUndefined();
  });

  it("does the mail lookup only inside the deferred task, and swallows its faults", async () => {
    const db = createFakeAccountDb();
    await signUp("dup@example.com", { db });
    const tasks: Array<() => Promise<void>> = [];
    db.calls.length = 0;
    await signUp("dup@example.com", { db, tasks });
    expect(db.calls).toEqual(["account.create"]);
    await expect(tasks[0]!()).resolves.toBeUndefined();
    expect(db.calls).toContain("account.findUnique");
  });
});

describe("SEC-1 sign-in — per-network admission, legitimate sign-in preserved", () => {
  async function seeded() {
    const db = createFakeAccountDb();
    db.accounts.set("mon:acct:TEST0000000000000000000000", {
      id: "mon:acct:TEST0000000000000000000000",
      name: "Op Erator",
      firstName: "Op",
      lastName: "Erator",
      email: "op@example.com",
      normalizedEmail: "op@example.com",
      passwordHash: await hashPassword(PASSWORD),
      status: "ACTIVE",
      createdAt: new Date("2026-11-02T18:40:07.828Z"),
      updatedAt: new Date("2026-11-02T18:40:07.828Z"),
      emailVerifiedAt: new Date("2026-11-02T18:40:42.178Z"),
      emailVerifiedVia: "SELF_SERVICE_TOKEN",
    });
    return db;
  }
  const signIn = (db: ReturnType<typeof createFakeAccountDb>, email: string, password: string, extra: Record<string, unknown>) =>
    handleSignInRequest(
      { contentType: "application/json", originHeader: ORIGIN, rawBody: JSON.stringify({ email, password }), ...(extra.network ? { network: extra.network as ReturnType<typeof net> } : {}) },
      { db: db as never, appOrigin: ORIGIN, now: () => NOW, throttle: createFakeSignInThrottle(), ...(extra.admission ? { admission: extra.admission as never } : {}) },
    );

  it("still signs a legitimate account in and issues the session cookie", async () => {
    const db = await seeded();
    const { admission } = createFakeAuthAdmission();
    const result = await signIn(db, "op@example.com", PASSWORD, { admission, network: net("198.51.100.5") });
    expect(result.status).toBe(200);
    expect(result.headers["set-cookie"]).toMatch(/HttpOnly/);
    expect(db.sessions).toHaveLength(1);
  });

  it("throttles one network spraying many addresses, with the same 429 as the address budget", async () => {
    const db = await seeded();
    const { admission } = createFakeAuthAdmission();
    const sprayer = net("203.0.113.66");
    const statuses = [];
    for (let i = 0; i < 31; i += 1) {
      statuses.push((await signIn(db, `guess${i}@example.com`, "wrong-password-x", { admission, network: sprayer })).status);
    }
    expect(statuses.slice(0, 30).every((s) => s === 401)).toBe(true);
    expect(statuses[30]).toBe(429);
    /* A different network signs in normally — no global lockout. */
    expect((await signIn(db, "op@example.com", PASSWORD, { admission, network: net("198.51.100.6") })).status).toBe(200);
  });

  it("is unaffected by the registration and reset containment switches", async () => {
    const db = await seeded();
    process.env.MONACADO_SIGN_UP_MODE = "CLOSED";
    process.env.MONACADO_PASSWORD_RESET_REQUEST_MODE = "CLOSED";
    try {
      expect((await signIn(db, "op@example.com", PASSWORD, { admission: ALLOW_ALL_AUTH_ADMISSION })).status).toBe(200);
    } finally {
      delete process.env.MONACADO_SIGN_UP_MODE;
      delete process.env.MONACADO_PASSWORD_RESET_REQUEST_MODE;
    }
  });
});

describe("SEC-1 password reset request", () => {
  it("withholds mail only for unverified accounts younger than 24 h", () => {
    const now = NOW;
    const at = (secondsAgo: number) => new Date(new Date(now).getTime() - secondsAgo * 1000);
    expect(resetEmailWithheldForNewUnverifiedAccount({ emailVerifiedAt: null, createdAt: at(20) }, now)).toBe(true);
    expect(
      resetEmailWithheldForNewUnverifiedAccount({ emailVerifiedAt: null, createdAt: at(NEW_UNVERIFIED_ACCOUNT_RESET_HOLD_SECONDS - 1) }, now),
    ).toBe(true);
    expect(
      resetEmailWithheldForNewUnverifiedAccount({ emailVerifiedAt: null, createdAt: at(NEW_UNVERIFIED_ACCOUNT_RESET_HOLD_SECONDS) }, now),
    ).toBe(false);
    expect(resetEmailWithheldForNewUnverifiedAccount({ emailVerifiedAt: at(5), createdAt: at(10) }, now)).toBe(false);
  });

  const reset = (email: string, extra: { admission?: never; network?: ReturnType<typeof net>; env?: Record<string, string>; db?: unknown; tasks?: Array<() => Promise<void>> } = {}) =>
    handlePasswordResetRequest(
      { contentType: "application/json", originHeader: ORIGIN, rawBody: JSON.stringify({ email }), ...(extra.network ? { network: extra.network } : {}) },
      {
        db: (extra.db ?? createFakeAccountDb()) as never,
        appOrigin: ORIGIN,
        now: () => NOW,
        throttle: permissiveThrottle,
        admission: extra.admission ?? ALLOW_ALL_AUTH_ADMISSION,
        env: extra.env ?? {},
        defer: (t) => extra.tasks?.push(t),
      },
    );

  it("throttles one network asking for resets across many addresses", async () => {
    const { admission } = createFakeAuthAdmission();
    const statuses = [];
    for (let i = 0; i < 7; i += 1) {
      statuses.push((await reset(`r${i}@example.com`, { admission: admission as never, network: net("203.0.113.7") })).status);
    }
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429, 429]);
  });

  it("contains with one uniform 503 and does no lookup", async () => {
    const db = createFakeAccountDb();
    const tasks: Array<() => Promise<void>> = [];
    const result = await reset("any@example.com", { env: { MONACADO_PASSWORD_RESET_REQUEST_MODE: "CLOSED" }, db, tasks });
    expect(result).toMatchObject({ status: 503, body: { error: "PASSWORD_RESET_UNAVAILABLE" } });
    expect(tasks).toHaveLength(0);
    expect(db.calls).toEqual([]);
  });

  it("answers identically and defers all lookup work, for every kind of address", async () => {
    const db = createFakeAccountDb();
    const answers = [];
    for (const email of ["nobody@example.com", "someone@example.com"]) {
      const tasks: Array<() => Promise<void>> = [];
      db.calls.length = 0;
      answers.push(await reset(email, { db, tasks }));
      expect(db.calls).toEqual([]);
      expect(tasks).toHaveLength(1);
    }
    expect(JSON.stringify(answers[0])).toBe(JSON.stringify(answers[1]));
  });
});
