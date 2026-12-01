/**
 * Phase 1.46A (revised) — governed participant readiness.
 *
 * Before 1.46A every activation prerequisite had a domain service and no
 * Production caller. This suite proves the callers reach those services under
 * the right authority, and only under it:
 *
 *   - **the participant's own acts** — profile sections, Marketplace Policy
 *     acceptance, the support-contact verification request, activation
 *     submission — through the session-bound `/api/participant/*` handler, where
 *     the session alone names the participant;
 *   - **proof of control** of the support address — only by consuming the token
 *     out of the delivered message, never by the request that sent it;
 *   - **the operator's act** — the activation decision — through
 *     `operator-readiness`, under a persisted `activation:review` grant, never
 *     on the operator's own participant;
 *   - **atomicity** (Phase 1.46A Revision) — a policy acceptance commits with the
 *     terms gate and status move it causes, or not at all; a verification
 *     request's outbox delivery commits with its act, before any send, or not
 *     at all.
 *
 * Phase 1.46A Revision (Governance G1-14, Contract §31.7): Sellers and Promoters
 * hold no provider payment account, so the operator payment-account commands
 * are gone. Activation approval still requires payment readiness until Phase
 * 1.46B removes that prerequisite; this suite proves the refusal, and seeds the
 * pre-revision record shape directly (`seedEnabledPaymentAccount`) only to reach
 * the approval path.
 *
 * Every transition is attributed by a `ParticipantReadinessAct`, or by the record
 * that already names its actor (acceptance, activation decision).
 *
 * Run ONLY against the identified disposable local MySQL database:
 *   RUN_DB_TESTS=1  DATABASE_URL=mysql://root@127.0.0.1:3308/monacado_phase0e2
 * The whole suite self-skips unless RUN_DB_TESTS=1. Never point at production.
 *
 * NO NETWORK: the mail port captures. Cleanup is SCOPED to this suite's prefixes.
 */

import "dotenv/config";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { disconnectPrisma, getPrisma } from "../src/server/db/client";
import { createAccount } from "../src/server/account/account-service";
import { createAccountSession } from "../src/server/account/account-session-service";
import { SESSION_COOKIE_NAME } from "../src/server/account/session-cookie";
import { createDraftParticipant } from "../src/server/marketplace/participant-service";
import type { ParticipantIdProvider } from "../src/server/marketplace/participant-ids";
import {
  PARTICIPANT_READINESS_ROUTE_ERROR_CODES as CODES,
  handleParticipantReadinessRequest,
  type ParticipantReadinessAction,
} from "../src/server/marketplace/participant-readiness-route-handler";
import { listReadinessActs } from "../src/server/marketplace/participant-readiness-acts";
import { readActiveMarketplacePolicy } from "../src/server/policy/marketplace-policy-service";
import { handleVerifyEmailRequest } from "../src/server/policy/verification-route-handler";
import { VERIFICATION_TOKEN_PARAM } from "../src/server/policy/verification-link";
import { createCapturingMailAdapter } from "../src/server/notifications/mail-port";
import { MONACADO_MARKETPLACE_POLICY_ID } from "../src/contracts/marketplace/marketplace-policy-content";
import {
  recordObservedProviderState,
  registerParticipantPaymentAccount,
} from "../src/server/marketplace/payment-account-service";
import type { MarketplaceRole } from "../src/contracts/marketplace/participant";
import { PARTICIPANT_PROFILE_SECTIONS } from "../src/contracts/marketplace/participant-record";
import {
  main as operatorReadiness,
  operatorReadinessConfirmPhrase,
  parseOperatorReadinessOptions,
} from "../scripts/operator-readiness";
import { grantAccountEntitlement } from "./support/entitlement-fixture";
import {
  deleteParticipantPolicyRows,
  ensureShippedMarketplacePolicyActive,
} from "./support/marketplace-policy-fixture";

const RUN = process.env.RUN_DB_TESTS === "1";
const db = RUN ? getPrisma() : (undefined as unknown as ReturnType<typeof getPrisma>);

const TAG = "PRA";
const EMAIL_PREFIX = "p146a-";
const PASSWORD = "correct-horse-battery-staple-146a";
const ORIGIN = "https://monacado.test";
const NOW = "2029-06-01T09:00:00.000Z";
/** Inside the verification token's TTL. */
const SOON = "2029-06-01T10:00:00.000Z";

let seq = 0;
function pad26(seed: string): string {
  const body = seed.toUpperCase().replace(/[ILOU]/g, "0");
  return (body + "0".repeat(26)).slice(0, 26);
}
function nextSuffix(): string {
  seq += 1;
  return pad26(`${TAG}${seq}`);
}
const ids: ParticipantIdProvider = {
  nextParticipantId: () => `mon:mpart:${nextSuffix()}`,
  nextRoleAssignmentId: () => `mon:mrole:${nextSuffix()}`,
  nextProfileId: () => `mon:mprof:${nextSuffix()}`,
  nextActivationId: () => `mon:mact:${nextSuffix()}`,
  nextPaymentAccountId: () => `mon:mpay:${nextSuffix()}`,
  nextRestrictionId: () => `mon:prst:${nextSuffix()}`,
  nextObligationId: () => `mon:nobl:${nextSuffix()}`,
};

const ALL_SECTIONS = Object.fromEntries(PARTICIPANT_PROFILE_SECTIONS.map((s) => [s, true]));

async function cleanup(): Promise<void> {
  const prefix = `mon:mpart:${TAG}`;
  const owned = { participantId: { startsWith: prefix } };
  await db.participantReadinessAct.deleteMany({ where: owned });
  await db.outboundEmailDelivery.deleteMany({ where: { recipientParticipantId: { startsWith: prefix } } });
  await deleteParticipantPolicyRows(db, prefix);
  await db.participantPaymentRequirementRow.deleteMany({ where: { paymentAccount: { is: owned } } });
  await db.participantPaymentAccount.deleteMany({ where: owned });
  await db.participantActivation.deleteMany({ where: owned });
  await db.participantProfile.deleteMany({ where: owned });
  await db.marketplaceRoleAssignment.deleteMany({ where: owned });
  await db.marketplaceParticipant.deleteMany({ where: { id: { startsWith: prefix } } });
  const mine = { account: { is: { email: { startsWith: EMAIL_PREFIX } } } };
  await db.accountSession.deleteMany({ where: mine });
  await db.accountEntitlement.deleteMany({ where: mine });
  await db.account.deleteMany({ where: { email: { startsWith: EMAIL_PREFIX } } });
}

async function seedAccount(verified: boolean): Promise<string> {
  seq += 1;
  const account = await createAccount(
    {
      name: "Synthetic Person",
      email: `${EMAIL_PREFIX}${seq}@example.invalid`,
      password: PASSWORD,
      createdAt: NOW,
      ...(verified ? { emailVerification: "ADMINISTRATIVE" } : {}),
    },
    { db },
  );
  return account.accountId;
}

/** A signed-in person, optionally already onboarded with `roles`. */
async function signIn(roles: MarketplaceRole[] | null, opts: { verified?: boolean } = {}) {
  const accountId = await seedAccount(opts.verified ?? true);
  const participantId =
    roles === null
      ? null
      : (await createDraftParticipant({ accountId, initialRoles: roles, now: NOW }, { db, ids })).participant
          .participantId;
  const { token } = await createAccountSession(
    { accountId, createdAt: NOW, ttlSeconds: 7 * 24 * 3_600 },
    { db },
  );
  return { accountId, participantId: participantId!, cookieHeader: `${SESSION_COOKIE_NAME}=${token}` };
}
type Person = Awaited<ReturnType<typeof signIn>>;

async function seedOperator(capabilities: Array<"activation:review">): Promise<string> {
  const accountId = await seedAccount(true);
  for (const capability of capabilities) {
    await grantAccountEntitlement({ accountId, capability, grantedAt: NOW }, { db });
  }
  return accountId;
}

let mail = createCapturingMailAdapter();

function call(
  action: ParticipantReadinessAction,
  cookieHeader: string | null,
  body: unknown,
  overrides: { originHeader?: string | null; rawBody?: string; db?: typeof db } = {},
) {
  return handleParticipantReadinessRequest(
    action,
    {
      contentType: "application/json",
      originHeader: overrides.originHeader === undefined ? ORIGIN : overrides.originHeader,
      cookieHeader,
      rawBody: overrides.rawBody ?? JSON.stringify(body),
    },
    { db: overrides.db ?? db, now: () => NOW, appOrigin: ORIGIN, verification: { port: mail, origin: ORIGIN } },
  );
}

async function activePolicy() {
  const active = await readActiveMarketplacePolicy(MONACADO_MARKETPLACE_POLICY_ID, { db });
  return { policyVersion: active.version.policyVersion, contentHash: active.version.contentHash };
}

/** The token exactly as the recipient obtains it: out of the delivered link. */
function tokenFromLatestMessage(): string {
  const text = mail.sent[mail.sent.length - 1]!.text;
  const match = text.match(/https:\/\/\S+/);
  if (match === null) throw new Error("no verification link in the delivered message");
  const token = new URL(match[0]).searchParams.get(VERIFICATION_TOKEN_PARAM);
  if (token === null) throw new Error("no token on the verification link");
  return token;
}

/** The participant's own four acts, through the routes, in order. */
async function completeOwnPrerequisites(person: Person): Promise<void> {
  expect((await call("profile", person.cookieHeader, { sections: ALL_SECTIONS })).status).toBe(200);
  expect((await call("policy-acceptance", person.cookieHeader, await activePolicy())).status).toBe(200);
  expect((await call("support-contact-verification", person.cookieHeader, {})).status).toBe(200);
  expect(await handleVerifyEmailRequest({ token: tokenFromLatestMessage(), at: SOON }, { db })).toEqual({
    outcome: "VERIFIED",
  });
  expect((await call("activation", person.cookieHeader, {})).status).toBe(200);
}

/**
 * The pre-revision payment-readiness record shape, written through the 0M.1
 * services directly. No caller writes it after the 1.46A Revision; approval
 * still reads it until Phase 1.46B removes the prerequisite.
 */
async function seedEnabledPaymentAccount(participantId: string): Promise<void> {
  const providerAccountRef = `acct_${participantId.slice("mon:mpart:".length)}`;
  await registerParticipantPaymentAccount({ participantId, provider: "STRIPE", providerAccountRef, now: NOW }, { db, ids });
  for (const [readiness, observedAt] of [
    ["PENDING_PROVIDER", NOW],
    ["ENABLED", SOON],
  ] as const) {
    await recordObservedProviderState(
      { participantId, provider: "STRIPE", providerAccountRef, readiness, observedAt, outstandingRequirements: [] },
      { db },
    );
  }
}

/** Run the operator CLI against this database with a confirmed `--execute`. */
async function operator(
  args: string[],
  opts: { execute?: boolean; confirm?: string } = {},
): Promise<{ code: number; out: Record<string, unknown> }> {
  const execute = opts.execute ?? true;
  const base = [...args, "--target=local"];
  const confirm = opts.confirm ?? operatorReadinessConfirmPhrase(parseOperatorReadinessOptions(base));
  const argv = execute ? [...base, "--execute", `--confirm=${confirm}`] : base;
  const lines: string[] = [];
  const code = await operatorReadiness(argv, { ...process.env, MONACADO_APP_ORIGIN: ORIGIN }, (l) => lines.push(l), {
    db,
    now: () => SOON,
  });
  return { code, out: JSON.parse(lines.join("\n")) as Record<string, unknown> };
}

type Db = typeof db;
/**
 * `db`, except that inside any interactive transaction `model.method` throws —
 * a fault injected after the transaction's earlier writes, to prove they roll
 * back with it. Outside transactions every call passes through.
 */
function faultingInTransaction(model: string, method: string): Db {
  const bind = (target: object, prop: string | symbol) => {
    const value = Reflect.get(target, prop) as unknown;
    return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(target) : value;
  };
  const wrapTx = (tx: object) =>
    new Proxy(tx, {
      get(target, prop) {
        if (prop !== model) return bind(target, prop);
        const delegate = Reflect.get(target, prop) as object;
        return new Proxy(delegate, {
          get(d, q) {
            if (q === method) return async () => { throw new Error("injected fault"); };
            return bind(d, q);
          },
        });
      },
    });
  return new Proxy(db, {
    get(target, prop) {
      if (prop === "$transaction") {
        return (fn: (tx: object) => Promise<unknown>, options?: unknown) =>
          (target.$transaction as (f: (tx: object) => Promise<unknown>, o?: unknown) => Promise<unknown>)(
            (tx) => fn(wrapTx(tx)),
            options,
          );
      }
      return bind(target, prop);
    },
  }) as Db;
}

const actsOf = async (participantId: string) =>
  (await listReadinessActs(participantId, { db })).map((a) => ({
    act: a.act,
    basis: a.basis,
    actor: a.actorAccountId,
    evidence: a.evidenceRef,
    outcome: a.outcome,
  }));

const statusOf = async (participantId: string) =>
  (await db.marketplaceParticipant.findUniqueOrThrow({ where: { id: participantId } })).status;

describe.skipIf(!RUN)("Phase 1.46A (revised) — governed participant readiness", () => {
  let REVIEWER = "";
  /** A staff account holding no grant. */
  let UNENTITLED = "";

  beforeEach(async () => {
    await cleanup();
    mail = createCapturingMailAdapter();
    REVIEWER = await seedOperator(["activation:review"]);
    UNENTITLED = await seedOperator([]);
    await ensureShippedMarketplacePolicyActive(db, { recordedByAccountId: REVIEWER, now: NOW });
  });
  afterAll(async () => {
    await cleanup();
    await disconnectPrisma();
  });

  it("takes a Seller from draft to UNDER_REVIEW through its own acts, and to ACTIVE by an entitled decision", async () => {
    const seller = await signIn(["SELLER"]);
    const pid = seller.participantId;

    await completeOwnPrerequisites(seller);
    expect(await statusOf(pid)).toBe("UNDER_REVIEW");

    /* Until Phase 1.46B, approval still requires payment readiness — which no
       caller can now establish. The refusal is the decision's own. */
    const blocked = await operator(["activation-decide", `--actor=${REVIEWER}`, `--participant=${pid}`]);
    expect(blocked).toMatchObject({
      code: 1,
      out: { result: "REFUSED", refusal: "ACTIVATION_PREREQUISITES_NOT_MET", reasons: ["PAYMENT_NOT_ENABLED"] },
    });
    expect(await statusOf(pid)).toBe("UNDER_REVIEW");

    await seedEnabledPaymentAccount(pid);

    /* The dry run previews against the same rules and writes nothing. */
    const preview = await operator(["activation-decide", `--actor=${REVIEWER}`, `--participant=${pid}`], { execute: false });
    expect(preview.out).toMatchObject({ result: "DRY_RUN", preflight: { participantStatus: "UNDER_REVIEW", approvalRefusals: [] } });
    expect(await statusOf(pid)).toBe("UNDER_REVIEW");

    const decided = await operator(["activation-decide", `--actor=${REVIEWER}`, `--participant=${pid}`]);
    expect(decided.code).toBe(0);
    expect(decided.out).toMatchObject({ result: "DECIDED", participantStatus: "ACTIVE" });

    /* Attribution. The participant's acts are the participant's; derived status
       moves cite the derivation; the verification request cites its committed
       outbox delivery. */
    const acts = await actsOf(pid);
    const activationId = (await db.participantActivation.findFirstOrThrow({ where: { participantId: pid } })).id;
    const deliveryId = (await db.outboundEmailDelivery.findFirstOrThrow({ where: { recipientParticipantId: pid } })).id;
    expect(acts).toEqual([
      { act: "PROFILE_SECTIONS_ASSERTED", basis: "PARTICIPANT_SESSION", actor: seller.accountId, evidence: "+ID+BS+RP+CP+RK+PC+DC", outcome: "INCOMPLETE" },
      { act: "PROFILE_STATUS_RECONCILED", basis: "PROFILE_DERIVATION", actor: seller.accountId, evidence: "DRAFT", outcome: "PROFILE_INCOMPLETE" },
      { act: "PROFILE_STATUS_RECONCILED", basis: "PROFILE_DERIVATION", actor: seller.accountId, evidence: "PROFILE_INCOMPLETE", outcome: "PROFILE_COMPLETE" },
      { act: "SUPPORT_CONTACT_VERIFICATION_REQUESTED", basis: "PARTICIPANT_SESSION", actor: seller.accountId, evidence: deliveryId, outcome: "PENDING" },
      { act: "ACTIVATION_SUBMITTED", basis: "PARTICIPANT_SESSION", actor: seller.accountId, evidence: activationId, outcome: "UNDER_REVIEW" },
    ]);

    /* The records that name their own actor carry the real one. */
    const acceptances = await db.participantPolicyAcceptance.findMany({ where: { participantId: pid } });
    expect(acceptances.map((a) => [a.audience, a.mechanism, a.acceptedByAccountId])).toEqual([
      ["SELLER", "ONBOARDING_AFFIRMATION", seller.accountId],
    ]);
    const activation = await db.participantActivation.findUniqueOrThrow({ where: { id: activationId } });
    expect(activation.decision).toBe("APPROVED");
    expect(activation.decidedByActorId).toBe(REVIEWER);
  });

  it("holds a Promoter to its own payment readiness, independently of a Seller's", async () => {
    const seller = await signIn(["SELLER"]);
    const promoter = await signIn(["PROMOTER"]);
    await completeOwnPrerequisites(seller);
    await completeOwnPrerequisites(promoter);
    await seedEnabledPaymentAccount(seller.participantId);

    /* The Seller's readiness does nothing for the Promoter. */
    const refused = await operator(["activation-decide", `--actor=${REVIEWER}`, `--participant=${promoter.participantId}`]);
    expect(refused.code).toBe(1);
    expect(refused.out).toMatchObject({ result: "REFUSED", refusal: "ACTIVATION_PREREQUISITES_NOT_MET", reasons: ["PAYMENT_NOT_ENABLED"] });
    expect(await statusOf(promoter.participantId)).toBe("UNDER_REVIEW");

    await seedEnabledPaymentAccount(promoter.participantId);
    expect((await operator(["activation-decide", `--actor=${REVIEWER}`, `--participant=${promoter.participantId}`])).out).toMatchObject({
      result: "DECIDED",
      participantStatus: "ACTIVE",
    });
    const accepted = await db.participantPolicyAcceptance.findMany({ where: { participantId: promoter.participantId } });
    expect(accepted.map((a) => a.audience)).toEqual(["PROMOTER"]);
  });

  describe("participant routes refuse what the session does not authorize", () => {
    it("refuses no session, a foreign origin, a non-JSON body, and keys outside the strict shape", async () => {
      const seller = await signIn(["SELLER"]);
      expect((await call("profile", null, { sections: { identity: true } })).status).toBe(401);
      expect((await call("profile", seller.cookieHeader, { sections: { identity: true } }, { originHeader: "https://evil.test" })).body).toEqual({
        error: CODES.crossOrigin,
      });
      expect((await call("profile", seller.cookieHeader, null, { rawBody: "not json" })).body).toEqual({ error: CODES.invalidRequest });
      /* A body can never name the participant it acts for. */
      for (const [action, body] of [
        ["profile", { sections: { identity: true }, participantId: seller.participantId }],
        ["profile", { sections: {} }],
        ["policy-acceptance", { ...(await activePolicy()), acceptedByAccountId: seller.accountId }],
        ["support-contact-verification", { participantId: seller.participantId }],
        ["activation", { reviewerAccountId: REVIEWER }],
      ] as const) {
        expect((await call(action, seller.cookieHeader, body)).body).toEqual({ error: CODES.invalidRequest });
      }
      expect(await actsOf(seller.participantId)).toEqual([]);
    });

    it("refuses an account with no participant", async () => {
      const person = await signIn(null);
      expect((await call("profile", person.cookieHeader, { sections: ALL_SECTIONS })).body).toEqual({
        error: CODES.refused,
        reason: "PARTICIPANT_REQUIRED",
      });
    });

    it("keeps the profile incomplete while the account's email is unverified, and refuses submission", async () => {
      const seller = await signIn(["SELLER"], { verified: false });
      await call("profile", seller.cookieHeader, { sections: ALL_SECTIONS });
      await call("policy-acceptance", seller.cookieHeader, await activePolicy());
      expect(await statusOf(seller.participantId)).toBe("PROFILE_INCOMPLETE");

      const submitted = await call("activation", seller.cookieHeader, {});
      expect(submitted.status).toBe(409);
      expect(submitted.body).toMatchObject({ error: CODES.submissionRefused, reasons: expect.arrayContaining(["PROFILE_NOT_COMPLETE"]) });
      expect(await db.participantActivation.count({ where: { participantId: seller.participantId } })).toBe(0);
    });

    it("keeps the profile incomplete until the terms are accepted — sections alone are not completeness", async () => {
      const seller = await signIn(["SELLER"]);
      expect((await call("profile", seller.cookieHeader, { sections: ALL_SECTIONS })).body).toMatchObject({
        participantStatus: "PROFILE_INCOMPLETE",
        completeness: "INCOMPLETE",
      });
      expect((await call("activation", seller.cookieHeader, {})).status).toBe(409);
    });

    it("accepts only the ACTIVE policy's exact version and hash", async () => {
      const seller = await signIn(["SELLER"]);
      const policy = await activePolicy();
      for (const body of [
        { ...policy, policyVersion: "9.9.9" },
        { ...policy, contentHash: `sha256:${"0".repeat(64)}` },
      ]) {
        const result = await call("policy-acceptance", seller.cookieHeader, body);
        expect(result.body).toEqual({ error: CODES.refused, reason: "POLICY_VERSION_NOT_CURRENT" });
      }
      expect(await db.participantPolicyAcceptance.count({ where: { participantId: seller.participantId } })).toBe(0);
      const profile = await db.participantProfile.findUnique({ where: { participantId: seller.participantId } });
      expect(profile?.termsAcceptedAt ?? null).toBeNull();
    });

    it("does not treat a verification request as verification", async () => {
      const seller = await signIn(["SELLER"]);
      await call("profile", seller.cookieHeader, { sections: ALL_SECTIONS });
      await call("policy-acceptance", seller.cookieHeader, await activePolicy());
      await call("support-contact-verification", seller.cookieHeader, {});
      await call("activation", seller.cookieHeader, {});
      await seedEnabledPaymentAccount(seller.participantId);

      /* The token was sent and never consumed. */
      const refused = await operator(["activation-decide", `--actor=${REVIEWER}`, `--participant=${seller.participantId}`]);
      expect(refused.out).toMatchObject({ result: "REFUSED", reasons: ["NO_VERIFIED_SUPPORT_CONTACT"] });

      /* Proof of control — the delivered token — is what verifies. */
      await handleVerifyEmailRequest({ token: tokenFromLatestMessage(), at: SOON }, { db });
      expect((await operator(["activation-decide", `--actor=${REVIEWER}`, `--participant=${seller.participantId}`])).out).toMatchObject({
        result: "DECIDED",
      });
    });

    it("refuses profile changes once submitted", async () => {
      const seller = await signIn(["SELLER"]);
      await completeOwnPrerequisites(seller);
      expect((await call("profile", seller.cookieHeader, { sections: { documents: false } })).body).toEqual({
        error: CODES.refused,
        reason: "PARTICIPANT_NOT_DRAFTING",
      });
      expect((await call("activation", seller.cookieHeader, {})).body).toMatchObject({ error: CODES.submissionRefused });
      expect(await statusOf(seller.participantId)).toBe("UNDER_REVIEW");
    });
  });

  describe("transactional consistency (Phase 1.46A Revision)", () => {
    it("commits a policy acceptance with the terms gate and status move it causes, or none of them", async () => {
      const seller = await signIn(["SELLER"]);
      const pid = seller.participantId;
      await call("profile", seller.cookieHeader, { sections: ALL_SECTIONS });
      expect(await statusOf(pid)).toBe("PROFILE_INCOMPLETE");
      const actsBefore = await actsOf(pid);

      /* The fault lands after the acceptance row and the terms gate are written,
         at the status edge's act. All three roll back together. */
      const faulted = await call("policy-acceptance", seller.cookieHeader, await activePolicy(), {
        db: faultingInTransaction("participantReadinessAct", "create"),
      });
      expect(faulted.status).toBe(503);
      expect(await db.participantPolicyAcceptance.count({ where: { participantId: pid } })).toBe(0);
      const profile = await db.participantProfile.findUniqueOrThrow({ where: { participantId: pid } });
      expect(profile.termsAcceptedAt).toBeNull();
      expect(await statusOf(pid)).toBe("PROFILE_INCOMPLETE");
      expect(await actsOf(pid)).toEqual(actsBefore);

      /* The retry is the whole act, once. */
      expect((await call("policy-acceptance", seller.cookieHeader, await activePolicy())).status).toBe(200);
      expect(await db.participantPolicyAcceptance.count({ where: { participantId: pid } })).toBe(1);
      expect(await statusOf(pid)).toBe("PROFILE_COMPLETE");
      /* Re-accepting is idempotent: no second row, no second edge. */
      const actsAfter = await actsOf(pid);
      expect((await call("policy-acceptance", seller.cookieHeader, await activePolicy())).status).toBe(200);
      expect(await db.participantPolicyAcceptance.count({ where: { participantId: pid } })).toBe(1);
      expect(await actsOf(pid)).toEqual(actsAfter);
    });

    it("commits a verification request's outbox delivery with its act, before any send, or neither", async () => {
      const seller = await signIn(["SELLER"]);
      const pid = seller.participantId;

      const faulted = await call("support-contact-verification", seller.cookieHeader, {}, {
        db: faultingInTransaction("participantReadinessAct", "create"),
      });
      expect(faulted.status).toBe(503);
      /* Nothing committed, so nothing was sent: no link exists without its act. */
      expect(mail.sent).toHaveLength(0);
      expect(await db.outboundEmailDelivery.count({ where: { recipientParticipantId: pid } })).toBe(0);
      expect(await actsOf(pid)).toEqual([]);

      expect((await call("support-contact-verification", seller.cookieHeader, {})).status).toBe(200);
      expect(mail.sent).toHaveLength(1);
      const delivery = await db.outboundEmailDelivery.findFirstOrThrow({ where: { recipientParticipantId: pid } });
      expect(await actsOf(pid)).toEqual([
        { act: "SUPPORT_CONTACT_VERIFICATION_REQUESTED", basis: "PARTICIPANT_SESSION", actor: seller.accountId, evidence: delivery.id, outcome: "PENDING" },
      ]);
    });
  });

  describe("operator acts refuse what the entitlement does not authorize", () => {
    it("refuses an unconfirmed execute as a usage error", async () => {
      const seller = await signIn(["SELLER"]);
      const result = await operator(["activation-decide", `--actor=${REVIEWER}`, `--participant=${seller.participantId}`], { confirm: "yes" });
      expect(result).toMatchObject({ code: 2, out: { result: "USAGE_ERROR" } });
    });

    it("refuses an activation decision by an unentitled operator, or by the participant's own account", async () => {
      const seller = await signIn(["SELLER"]);
      await completeOwnPrerequisites(seller);

      const unentitled = await operator(["activation-decide", `--actor=${UNENTITLED}`, `--participant=${seller.participantId}`]);
      expect(unentitled.out).toMatchObject({ result: "REFUSED", refusal: "ACTIVATION_REVIEWER_NOT_AUTHORIZED" });
      const preview = await operator(["activation-decide", `--actor=${UNENTITLED}`, `--participant=${seller.participantId}`], { execute: false });
      expect(preview.out).toMatchObject({ result: "REFUSED", refusal: "ACTIVATION_REVIEWER_NOT_AUTHORIZED" });

      await grantAccountEntitlement({ accountId: seller.accountId, capability: "activation:review", grantedAt: NOW }, { db });
      const self = await operator(["activation-decide", `--actor=${seller.accountId}`, `--participant=${seller.participantId}`]);
      expect(self.out).toMatchObject({ result: "REFUSED", refusal: "ACTIVATION_SELF_REVIEW_NOT_PERMITTED" });

      const activation = await db.participantActivation.findFirstOrThrow({ where: { participantId: seller.participantId } });
      expect(activation.decision).toBeNull();
    });

    it("no longer offers the participant payment-account commands, and they write nothing", async () => {
      const seller = await signIn(["SELLER"]);
      for (const command of ["payment-register", "payment-onboarding-link", "payment-sync"]) {
        const lines: string[] = [];
        const code = await operatorReadiness(
          [command, `--actor=${REVIEWER}`, `--participant=${seller.participantId}`, "--target=local"],
          { ...process.env, MONACADO_APP_ORIGIN: ORIGIN },
          (l) => lines.push(l),
          { db, now: () => SOON },
        );
        expect(code).toBe(2);
        expect(JSON.parse(lines.join("\n"))).toMatchObject({ result: "USAGE_ERROR" });
      }
      expect(await db.participantPaymentAccount.count({ where: { participantId: seller.participantId } })).toBe(0);
      expect(await actsOf(seller.participantId)).toEqual([]);
    });
  });
});
