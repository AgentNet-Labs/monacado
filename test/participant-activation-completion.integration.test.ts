/**
 * Phase 1.46A — Participant Activation Completion.
 *
 * The governed sequence end to end, through the HTTP handlers a browser reaches:
 *
 *   account → Seller/Promoter setup → profile checklist → Marketplace Policy
 *   acceptance → support-contact verification (consuming the delivered token) →
 *   submission → the operator review queue → an entitled decision through
 *   `POST /api/internal/participants/{id}/activation-decision` → ACTIVE status
 *   and ACTIVE roles.
 *
 * And the refusals around it: incomplete profile, missing policy acceptance,
 * unverified support contact, duplicate and concurrent submissions,
 * unauthenticated / unentitled / self / cross-origin decisions, retired provider
 * reasons, and concurrent decisions. No payment account is created anywhere:
 * approval no longer reads provider payment readiness (Contract §31.7, G1-14).
 *
 * Run ONLY against the persistent local MySQL database:
 *   RUN_DB_TESTS=1  (DATABASE_URL from .env, 127.0.0.1:3308)
 * Self-skips unless RUN_DB_TESTS=1. NO NETWORK: the mail port captures.
 * Cleanup is scoped to this suite's prefixes.
 */

import "dotenv/config";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { disconnectPrisma, getPrisma } from "../src/server/db/client";
import { createAccount } from "../src/server/account/account-service";
import { createAccountSession } from "../src/server/account/account-session-service";
import { SESSION_COOKIE_NAME } from "../src/server/account/session-cookie";
import { readAccountReadiness } from "../src/server/account/account-readiness-home";
import { createDraftParticipant } from "../src/server/marketplace/participant-service";
import type { ParticipantIdProvider } from "../src/server/marketplace/participant-ids";
import {
  PARTICIPANT_READINESS_ROUTE_ERROR_CODES as READINESS,
  handleParticipantReadinessRequest,
  type ParticipantReadinessAction,
} from "../src/server/marketplace/participant-readiness-route-handler";
import {
  ACTIVATION_DECISION_ROUTE_ERROR_CODES as DECISION,
  ACTIVATION_REOPEN_ROUTE_ERROR_CODES as REOPEN,
  handleActivationDecisionRequest,
  handleActivationReopenRequest,
} from "../src/server/marketplace/activation-decision-route-handler";
import { listActivationReviewQueue, listReopenableActivations } from "../src/server/marketplace/activation-service";
import { ActivationReviewerNotAuthorizedError } from "../src/server/marketplace/participant-errors";
import { readActiveMarketplacePolicy } from "../src/server/policy/marketplace-policy-service";
import { handleVerifyEmailRequest } from "../src/server/policy/verification-route-handler";
import { VERIFICATION_TOKEN_PARAM } from "../src/server/policy/verification-link";
import { createCapturingMailAdapter } from "../src/server/notifications/mail-port";
import { MONACADO_MARKETPLACE_POLICY_ID } from "../src/contracts/marketplace/marketplace-policy-content";
import type { MarketplaceRole } from "../src/contracts/marketplace/participant";
import { PARTICIPANT_PROFILE_SECTIONS } from "../src/contracts/marketplace/participant-record";
import { grantAccountEntitlement } from "./support/entitlement-fixture";
import {
  deleteParticipantPolicyRows,
  ensureShippedMarketplacePolicyActive,
} from "./support/marketplace-policy-fixture";

const RUN = process.env.RUN_DB_TESTS === "1";
const db = RUN ? getPrisma() : (undefined as unknown as ReturnType<typeof getPrisma>);

const TAG = "PAC";
const EMAIL_PREFIX = "p146c-";
const PASSWORD = "correct-horse-battery-staple-146c";
const ORIGIN = "https://monacado.test";
const NOW = "2029-07-01T09:00:00.000Z";
/** Inside the verification token's TTL. */
const SOON = "2029-07-01T10:00:00.000Z";
/** Reopenings (Phase 1.46B) — after the decision, inside the sessions' lifetime. */
const LATER = "2029-07-02T09:00:00.000Z";
const LATEST = "2029-07-03T09:00:00.000Z";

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
  await db.participantActivation.deleteMany({ where: owned });
  await db.participantProfile.deleteMany({ where: owned });
  await db.marketplaceRoleAssignment.deleteMany({ where: owned });
  await db.marketplaceParticipant.deleteMany({ where: { id: { startsWith: prefix } } });
  const mine = { account: { is: { email: { startsWith: EMAIL_PREFIX } } } };
  await db.accountSession.deleteMany({ where: mine });
  await db.accountEntitlement.deleteMany({ where: mine });
  await db.account.deleteMany({ where: { email: { startsWith: EMAIL_PREFIX } } });
}

async function seedAccount(): Promise<string> {
  seq += 1;
  const account = await createAccount(
    {
      name: "Synthetic Person",
      email: `${EMAIL_PREFIX}${seq}@example.invalid`,
      password: PASSWORD,
      createdAt: NOW,
      emailVerification: "ADMINISTRATIVE",
    },
    { db },
  );
  return account.accountId;
}

async function sessionFor(accountId: string): Promise<string> {
  const { token } = await createAccountSession({ accountId, createdAt: NOW, ttlSeconds: 7 * 24 * 3_600 }, { db });
  return `${SESSION_COOKIE_NAME}=${token}`;
}

async function signIn(roles: MarketplaceRole[]) {
  const accountId = await seedAccount();
  const participantId = (await createDraftParticipant({ accountId, initialRoles: roles, now: NOW }, { db, ids }))
    .participant.participantId;
  return { accountId, participantId, cookieHeader: await sessionFor(accountId) };
}
type Person = Awaited<ReturnType<typeof signIn>>;

async function seedReviewer(entitled: boolean) {
  const accountId = await seedAccount();
  if (entitled) await grantAccountEntitlement({ accountId, capability: "activation:review", grantedAt: NOW }, { db });
  return { accountId, cookieHeader: await sessionFor(accountId) };
}
type Reviewer = Awaited<ReturnType<typeof seedReviewer>>;

let mail = createCapturingMailAdapter();

function act(action: ParticipantReadinessAction, person: Person, body: unknown, at: string = NOW) {
  return handleParticipantReadinessRequest(
    action,
    { contentType: "application/json", originHeader: ORIGIN, cookieHeader: person.cookieHeader, rawBody: JSON.stringify(body) },
    { db, now: () => at, appOrigin: ORIGIN, verification: { port: mail, origin: ORIGIN } },
  );
}
/** A resubmission after a reopening happens after it — never at the original submission's instant. */
const RESUBMITTED = "2029-07-02T12:00:00.000Z";

function decide(
  reviewer: { cookieHeader: string | null },
  participantId: string,
  body: unknown,
  overrides: { originHeader?: string | null } = {},
) {
  return handleActivationDecisionRequest(
    {
      participantId,
      contentType: "application/json",
      originHeader: overrides.originHeader === undefined ? ORIGIN : overrides.originHeader,
      cookieHeader: reviewer.cookieHeader,
      rawBody: JSON.stringify(body),
    },
    { db, now: () => SOON, appOrigin: ORIGIN },
  );
}
const APPROVE = { decision: "APPROVED", reasonCode: "PREREQUISITES_SATISFIED" };
const REJECT = { decision: "REJECTED", reasonCode: "NOT_ELIGIBLE_UNDER_POLICY" };

/** Phase 1.46B — the governed REOPEN of a rejection, through its route. */
function reopen(
  reviewer: { cookieHeader: string | null },
  participantId: string,
  body: unknown,
  overrides: { originHeader?: string | null; now?: string } = {},
) {
  return handleActivationReopenRequest(
    {
      participantId,
      contentType: "application/json",
      originHeader: overrides.originHeader === undefined ? ORIGIN : overrides.originHeader,
      cookieHeader: reviewer.cookieHeader,
      rawBody: JSON.stringify(body),
    },
    { db, now: () => overrides.now ?? LATER, appOrigin: ORIGIN },
  );
}
const CORRECTABLE = { reasonCode: "CORRECTABLE_DEFICIENCY" };

async function activePolicy() {
  const active = await readActiveMarketplacePolicy(MONACADO_MARKETPLACE_POLICY_ID, { db });
  return { policyVersion: active.version.policyVersion, contentHash: active.version.contentHash };
}

function tokenFromLatestMessage(): string {
  const text = mail.sent[mail.sent.length - 1]!.text;
  const match = text.match(/https:\/\/\S+/);
  if (match === null) throw new Error("no verification link in the delivered message");
  const token = new URL(match[0]).searchParams.get(VERIFICATION_TOKEN_PARAM);
  if (token === null) throw new Error("no token on the verification link");
  return token;
}

async function verifySupport(person: Person): Promise<void> {
  expect((await act("support-contact-verification", person, {})).status).toBe(200);
  expect(await handleVerifyEmailRequest({ token: tokenFromLatestMessage(), at: SOON }, { db })).toEqual({ outcome: "VERIFIED" });
}

/** Steps 3–6 of the governed sequence, through the participant's own routes. */
async function completeAndSubmit(person: Person): Promise<void> {
  expect((await act("profile", person, { sections: ALL_SECTIONS })).status).toBe(200);
  expect((await act("policy-acceptance", person, await activePolicy())).status).toBe(200);
  await verifySupport(person);
  expect((await act("activation", person, {})).status).toBe(200);
}

const statusOf = async (participantId: string) =>
  (await db.marketplaceParticipant.findUniqueOrThrow({ where: { id: participantId } })).status;
const rolesOf = async (participantId: string) =>
  (await db.marketplaceRoleAssignment.findMany({ where: { participantId }, orderBy: { role: "asc" } })).map((r) => [
    r.role,
    r.status,
  ]);
const progressOf = async (person: Person) => {
  const participant = await db.marketplaceParticipant.findUniqueOrThrow({ where: { id: person.participantId } });
  const roles = await db.marketplaceRoleAssignment.findMany({ where: { participantId: person.participantId } });
  const home = await readAccountReadiness(db, participant, roles, { accountEmailVerified: true });
  return home!.progress;
};
const queueEntry = async (reviewer: Reviewer, participantId: string) =>
  (await listActivationReviewQueue({ reviewerAccountId: reviewer.accountId }, { db })).find(
    (e) => e.participantId === participantId,
  );

describe.skipIf(!RUN)("Phase 1.46A — Participant Activation Completion", () => {
  let REVIEWER: Reviewer;
  let SECOND_REVIEWER: Reviewer;
  let UNENTITLED: Reviewer;

  beforeEach(async () => {
    await cleanup();
    mail = createCapturingMailAdapter();
    REVIEWER = await seedReviewer(true);
    SECOND_REVIEWER = await seedReviewer(true);
    UNENTITLED = await seedReviewer(false);
    await ensureShippedMarketplacePolicyActive(db, { recordedByAccountId: REVIEWER.accountId, now: NOW });
  });
  afterAll(async () => {
    await cleanup();
    await disconnectPrisma();
  });

  it("takes a Seller and Promoter from setup to ACTIVE through the queue and an entitled decision — no payment account", async () => {
    const person = await signIn(["SELLER", "PROMOTER"]);
    const pid = person.participantId;
    expect(await progressOf(person)).toMatchObject({ stage: "SETUP", canSubmit: false });

    await completeAndSubmit(person);
    expect(await statusOf(pid)).toBe("UNDER_REVIEW");
    expect(await progressOf(person)).toEqual({ stage: "SUBMITTED", outstanding: [], canSubmit: false });
    expect(await rolesOf(pid)).toEqual([
      ["PROMOTER", "PENDING_ACTIVATION"],
      ["SELLER", "PENDING_ACTIVATION"],
    ]);

    /* The queue shows the same evaluation the decision runs: nothing outstanding. */
    const entry = await queueEntry(REVIEWER, pid);
    expect(entry).toMatchObject({ participantStatus: "UNDER_REVIEW", approvalRefusals: [], suspended: false });
    expect(entry!.marketplaceName).toMatch(/^[a-z0-9]{4,16}$/);
    expect(JSON.stringify(entry)).not.toContain("@");

    const decided = await decide(REVIEWER, pid, APPROVE);
    expect(decided).toMatchObject({
      status: 200,
      body: { participantStatus: "ACTIVE", decision: "APPROVED", reasonCode: "PREREQUISITES_SATISFIED" },
    });
    expect(await statusOf(pid)).toBe("ACTIVE");
    expect(await rolesOf(pid)).toEqual([
      ["PROMOTER", "ACTIVE"],
      ["SELLER", "ACTIVE"],
    ]);
    expect(await progressOf(person)).toEqual({ stage: "APPROVED", outstanding: [], canSubmit: false });

    /* Audit: the decision row names the session's account, the reason, and the instant. */
    const row = await db.participantActivation.findFirstOrThrow({ where: { participantId: pid } });
    expect(row).toMatchObject({
      decision: "APPROVED",
      decidedByActorId: REVIEWER.accountId,
      decisionReasonCode: "PREREQUISITES_SATISFIED",
      undecidedForParticipantId: null,
    });
    expect(row.decidedAt?.toISOString()).toBe(SOON);

    /* Both audiences accepted by the participant itself; no payment account anywhere. */
    const acceptances = await db.participantPolicyAcceptance.findMany({ where: { participantId: pid }, orderBy: { audience: "asc" } });
    expect(acceptances.map((a) => [a.audience, a.mechanism, a.acceptedByAccountId])).toEqual([
      ["PROMOTER", "ONBOARDING_AFFIRMATION", person.accountId],
      ["SELLER", "ONBOARDING_AFFIRMATION", person.accountId],
    ]);
    expect(await db.participantPaymentAccount.count({ where: { participantId: pid } })).toBe(0);

    /* Decided once: it leaves the queue, and a second decision has nothing to decide. */
    expect(await queueEntry(REVIEWER, pid)).toBeUndefined();
    expect((await decide(SECOND_REVIEWER, pid, APPROVE)).body).toEqual({ error: DECISION.notSubmitted });
  });

  describe("prerequisites", () => {
    it("refuses submission with an incomplete profile, and offers no submit", async () => {
      const seller = await signIn(["SELLER"]);
      await act("profile", seller, { sections: { ...ALL_SECTIONS, documents: false } });
      await act("policy-acceptance", seller, await activePolicy());
      await verifySupport(seller);
      expect(await progressOf(seller)).toEqual({ stage: "SETUP", outstanding: ["CHECKLIST_INCOMPLETE"], canSubmit: false });
      const refused = await act("activation", seller, {});
      expect(refused).toMatchObject({ status: 409, body: { error: READINESS.submissionRefused, reasons: ["PROFILE_NOT_COMPLETE"] } });
      expect(await db.participantActivation.count({ where: { participantId: seller.participantId } })).toBe(0);
    });

    it("refuses submission without policy acceptance (the terms gate), and approval when an audience's acceptance is missing", async () => {
      const seller = await signIn(["SELLER"]);
      await act("profile", seller, { sections: ALL_SECTIONS });
      await verifySupport(seller);
      expect(await progressOf(seller)).toEqual({ stage: "SETUP", outstanding: ["POLICY_NOT_ACCEPTED"], canSubmit: false });
      expect((await act("activation", seller, {})).body).toMatchObject({ reasons: ["PROFILE_NOT_COMPLETE"] });

      /* Accepted and submitted; then the acceptance record is absent at decision
         time. The approval re-reads it and refuses. */
      await act("policy-acceptance", seller, await activePolicy());
      expect((await act("activation", seller, {})).status).toBe(200);
      await db.participantPolicyAcceptance.deleteMany({ where: { participantId: seller.participantId } });
      expect((await queueEntry(REVIEWER, seller.participantId))!.approvalRefusals).toEqual(["MARKETPLACE_POLICY_NOT_ACCEPTED"]);
      expect(await decide(REVIEWER, seller.participantId, APPROVE)).toMatchObject({
        status: 409,
        body: { error: DECISION.prerequisites, reasons: ["MARKETPLACE_POLICY_NOT_ACCEPTED"] },
      });
      expect(await statusOf(seller.participantId)).toBe("UNDER_REVIEW");
    });

    it("Phase 1.46B ruling — offers submission before support verification, and approval refuses an unverified one", async () => {
      const seller = await signIn(["SELLER"]);
      await act("profile", seller, { sections: ALL_SECTIONS });
      await act("policy-acceptance", seller, await activePolicy());
      expect(await statusOf(seller.participantId)).toBe("PROFILE_COMPLETE");
      /* Submission is offered with the item still listed — it is an approval prerequisite. */
      expect(await progressOf(seller)).toEqual({
        stage: "READY_TO_SUBMIT",
        outstanding: ["SUPPORT_EMAIL_UNVERIFIED"],
        canSubmit: true,
      });

      /* A request is not verification. The submission is admitted (its gate is
         PROFILE_COMPLETE); the approval refuses it. */
      expect((await act("support-contact-verification", seller, {})).status).toBe(200);
      expect((await act("activation", seller, {})).status).toBe(200);
      expect((await queueEntry(REVIEWER, seller.participantId))!.approvalRefusals).toEqual(["NO_VERIFIED_SUPPORT_CONTACT"]);
      expect(await decide(REVIEWER, seller.participantId, APPROVE)).toMatchObject({
        status: 409,
        body: { reasons: ["NO_VERIFIED_SUPPORT_CONTACT"] },
      });
      expect(await progressOf(seller)).toMatchObject({ stage: "SUBMITTED", outstanding: ["SUPPORT_EMAIL_UNVERIFIED"] });

      /* Proof of control — the delivered token — is what verifies. */
      await handleVerifyEmailRequest({ token: tokenFromLatestMessage(), at: SOON }, { db });
      expect((await decide(REVIEWER, seller.participantId, APPROVE)).status).toBe(200);
      expect(await statusOf(seller.participantId)).toBe("ACTIVE");
    });
  });

  describe("submission", () => {
    it("refuses a duplicate submission", async () => {
      const seller = await signIn(["SELLER"]);
      await completeAndSubmit(seller);
      expect(await act("activation", seller, {})).toMatchObject({
        status: 409,
        body: { error: READINESS.submissionRefused, reasons: ["ACTIVATION_ALREADY_SUBMITTED"] },
      });
      expect(await db.participantActivation.count({ where: { participantId: seller.participantId } })).toBe(1);
    });

    it("lets exactly one of two concurrent submissions through", async () => {
      const seller = await signIn(["SELLER"]);
      await act("profile", seller, { sections: ALL_SECTIONS });
      await act("policy-acceptance", seller, await activePolicy());
      await verifySupport(seller);
      const results = await Promise.all([act("activation", seller, {}), act("activation", seller, {})]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await db.participantActivation.count({ where: { participantId: seller.participantId } })).toBe(1);
      expect(await statusOf(seller.participantId)).toBe("UNDER_REVIEW");
    });
  });

  describe("operator authority", () => {
    it("refuses unauthenticated, cross-origin, unentitled, self, and body-named-reviewer decisions, writing nothing", async () => {
      const seller = await signIn(["SELLER"]);
      await completeAndSubmit(seller);
      const pid = seller.participantId;

      expect((await decide({ cookieHeader: null }, pid, APPROVE)).status).toBe(401);
      expect((await decide(REVIEWER, pid, APPROVE, { originHeader: "https://evil.test" })).body).toEqual({ error: DECISION.crossOrigin });
      expect(await decide(UNENTITLED, pid, APPROVE)).toMatchObject({ status: 403, body: { error: DECISION.notAuthorized } });
      /* Authorization is answered before the participant is looked up. */
      expect((await decide(UNENTITLED, `mon:mpart:${pad26("PACNOSUCH")}`, APPROVE)).body).toEqual({ error: DECISION.notAuthorized });
      await expect(listActivationReviewQueue({ reviewerAccountId: UNENTITLED.accountId }, { db })).rejects.toBeInstanceOf(
        ActivationReviewerNotAuthorizedError,
      );
      for (const body of [
        { ...APPROVE, reviewerAccountId: REVIEWER.accountId },
        { ...APPROVE, decidedAt: NOW },
        { decision: "APPROVED" },
      ]) {
        expect((await decide(REVIEWER, pid, body)).body).toEqual({ error: DECISION.invalidRequest });
      }

      /* The participant's own account, even when entitled, may not review itself —
         and its own participant is not in its queue. */
      await grantAccountEntitlement({ accountId: seller.accountId, capability: "activation:review", grantedAt: NOW }, { db });
      expect(await decide(seller, pid, APPROVE)).toMatchObject({ status: 403, body: { error: DECISION.selfReview } });
      expect(await queueEntry({ accountId: seller.accountId, cookieHeader: seller.cookieHeader }, pid)).toBeUndefined();

      const row = await db.participantActivation.findFirstOrThrow({ where: { participantId: pid } });
      expect(row.decision).toBeNull();
      expect(await statusOf(pid)).toBe("UNDER_REVIEW");
    });

    it("refuses the retired provider reasons and incoherent pairs", async () => {
      const seller = await signIn(["SELLER"]);
      await completeAndSubmit(seller);
      for (const body of [
        { decision: "REJECTED", reasonCode: "PROVIDER_DECLINED" },
        { decision: "MORE_INFORMATION_REQUIRED", reasonCode: "PROVIDER_ONBOARDING_INCOMPLETE" },
        { decision: "APPROVED", reasonCode: "NOT_ELIGIBLE_UNDER_POLICY" },
        { decision: "ACTIVE", reasonCode: "PREREQUISITES_SATISFIED" },
      ]) {
        expect(await decide(REVIEWER, seller.participantId, body)).toMatchObject({ status: 400, body: { error: DECISION.invalidRequest } });
      }
      expect((await db.participantActivation.findFirstOrThrow({ where: { participantId: seller.participantId } })).decision).toBeNull();
    });

    it("lets exactly one of two concurrent decisions win, and records the winner", async () => {
      const seller = await signIn(["SELLER"]);
      await completeAndSubmit(seller);
      const results = await Promise.all([
        decide(REVIEWER, seller.participantId, APPROVE),
        decide(SECOND_REVIEWER, seller.participantId, { decision: "REJECTED", reasonCode: "NOT_ELIGIBLE_UNDER_POLICY" }),
      ]);
      const won = results.filter((r) => r.status === 200);
      const lost = results.filter((r) => r.status !== 200);
      expect(won).toHaveLength(1);
      expect(lost).toHaveLength(1);
      expect([DECISION.alreadyDecided, DECISION.notSubmitted]).toContain(lost[0]!.body.error);

      const rows = await db.participantActivation.findMany({ where: { participantId: seller.participantId } });
      expect(rows).toHaveLength(1);
      const winner = won[0] === results[0] ? REVIEWER.accountId : SECOND_REVIEWER.accountId;
      expect(rows[0]!.decidedByActorId).toBe(winner);
      expect(await statusOf(seller.participantId)).toBe(won[0] === results[0] ? "ACTIVE" : "UNDER_REVIEW");
    });
  });

  describe("decisions the participant can see and act on", () => {
    it("returns a participant to setup on MORE_INFORMATION_REQUIRED, and lets it resubmit and be approved", async () => {
      const seller = await signIn(["SELLER"]);
      await completeAndSubmit(seller);
      const asked = await decide(REVIEWER, seller.participantId, {
        decision: "MORE_INFORMATION_REQUIRED",
        reasonCode: "PROFILE_SECTION_OUTSTANDING",
      });
      expect(asked).toMatchObject({ status: 200, body: { participantStatus: "PROFILE_INCOMPLETE" } });
      expect(await progressOf(seller)).toMatchObject({ stage: "MORE_INFORMATION_REQUIRED", canSubmit: false });

      /* The participant edits and saves its checklist, which re-derives the status. */
      expect((await act("profile", seller, { sections: ALL_SECTIONS })).status).toBe(200);
      expect(await statusOf(seller.participantId)).toBe("PROFILE_COMPLETE");
      expect(await progressOf(seller)).toEqual({ stage: "READY_TO_SUBMIT", outstanding: [], canSubmit: true });
      expect((await act("activation", seller, {})).status).toBe(200);
      expect((await decide(SECOND_REVIEWER, seller.participantId, APPROVE)).status).toBe(200);
      expect(await statusOf(seller.participantId)).toBe("ACTIVE");

      const history = await db.participantActivation.findMany({
        where: { participantId: seller.participantId },
        orderBy: { id: "asc" },
      });
      /* Both decided at the same pinned instant, so compare as a set. */
      expect(history.map((h) => [h.decision, h.decisionReasonCode, h.decidedByActorId]).sort()).toEqual([
        ["APPROVED", "PREREQUISITES_SATISFIED", SECOND_REVIEWER.accountId],
        ["MORE_INFORMATION_REQUIRED", "PROFILE_SECTION_OUTSTANDING", REVIEWER.accountId],
      ]);
    });

    it("shows a rejection as NOT_APPROVED, not as still under review, and offers no resubmission", async () => {
      const seller = await signIn(["SELLER"]);
      await completeAndSubmit(seller);
      expect(
        (await decide(REVIEWER, seller.participantId, { decision: "REJECTED", reasonCode: "NOT_ELIGIBLE_UNDER_POLICY" })).status,
      ).toBe(200);
      expect(await statusOf(seller.participantId)).toBe("UNDER_REVIEW");
      expect(await progressOf(seller)).toEqual({ stage: "NOT_APPROVED", outstanding: [], canSubmit: false });
      expect(await rolesOf(seller.participantId)).toEqual([["SELLER", "PENDING_ACTIVATION"]]);
      expect(await queueEntry(REVIEWER, seller.participantId)).toBeUndefined();
    });
  });

  describe("Phase 1.46B ruling — REOPEN of a rejection", () => {
    async function rejected() {
      const seller = await signIn(["SELLER"]);
      await completeAndSubmit(seller);
      expect((await decide(REVIEWER, seller.participantId, REJECT)).status).toBe(200);
      return seller;
    }

    it("reopens to corrective setup, preserves the rejection, and requires a fresh submission and a fresh decision", async () => {
      const seller = await rejected();
      const pid = seller.participantId;
      const before = await db.participantActivation.findFirstOrThrow({ where: { participantId: pid } });
      expect((await listReopenableActivations({ reviewerAccountId: SECOND_REVIEWER.accountId }, { db })).map((e) => e.participantId)).toContain(pid);

      expect(await reopen(SECOND_REVIEWER, pid, CORRECTABLE)).toMatchObject({
        status: 200,
        body: { participantStatus: "PROFILE_INCOMPLETE", reopenReasonCode: "CORRECTABLE_DEFICIENCY" },
      });
      expect(await statusOf(pid)).toBe("PROFILE_INCOMPLETE");
      expect(await rolesOf(pid)).toEqual([["SELLER", "PENDING_ACTIVATION"]]);
      expect(await progressOf(seller)).toMatchObject({ stage: "REOPENED", canSubmit: false });

      /* The rejection stands unaltered, and the reopening is recorded beside it. */
      const after = await db.participantActivation.findFirstOrThrow({ where: { participantId: pid } });
      expect({ ...after, reopenedAt: null, reopenedByActorId: null, reopenReasonCode: null }).toEqual(before);
      expect(after.decision).toBe("REJECTED");
      expect(after.decidedByActorId).toBe(REVIEWER.accountId);
      expect(after.reopenedByActorId).toBe(SECOND_REVIEWER.accountId);
      expect(after.reopenReasonCode).toBe("CORRECTABLE_DEFICIENCY");
      expect(after.reopenedAt?.toISOString()).toBe(LATER);
      expect(await listReopenableActivations({ reviewerAccountId: SECOND_REVIEWER.accountId }, { db })).toEqual([]);

      /* Reopening approves nothing: there is nothing to decide until a fresh submission. */
      expect(await decide(REVIEWER, pid, APPROVE)).toMatchObject({ status: 409, body: { error: DECISION.notSubmitted } });

      /* The participant corrects and resubmits; the new submission needs its own decision. */
      expect((await act("profile", seller, { sections: ALL_SECTIONS }, RESUBMITTED)).status).toBe(200);
      expect(await progressOf(seller)).toEqual({ stage: "READY_TO_SUBMIT", outstanding: [], canSubmit: true });
      expect((await act("activation", seller, {}, RESUBMITTED)).status).toBe(200);
      expect(await statusOf(pid)).toBe("UNDER_REVIEW");
      expect(await queueEntry(REVIEWER, pid)).toBeDefined();
      expect((await decide(REVIEWER, pid, APPROVE)).status).toBe(200);
      expect(await statusOf(pid)).toBe("ACTIVE");

      const history = await db.participantActivation.findMany({ where: { participantId: pid } });
      expect(history.map((h) => [h.decision, h.reopenReasonCode]).sort()).toEqual([
        ["APPROVED", null],
        ["REJECTED", "CORRECTABLE_DEFICIENCY"],
      ]);
    });

    it("refuses unauthenticated, cross-origin, unentitled, self, unknown-reason, and body-named-actor reopenings, writing nothing", async () => {
      const seller = await rejected();
      const pid = seller.participantId;

      expect((await reopen({ cookieHeader: null }, pid, CORRECTABLE)).status).toBe(401);
      expect((await reopen(REVIEWER, pid, CORRECTABLE, { originHeader: "https://evil.test" })).body).toEqual({ error: REOPEN.crossOrigin });
      expect(await reopen(UNENTITLED, pid, CORRECTABLE)).toMatchObject({ status: 403, body: { error: REOPEN.notAuthorized } });
      /* Authorization is answered before the participant is looked up. */
      expect((await reopen(UNENTITLED, `mon:mpart:${pad26("PACNOSUCH")}`, CORRECTABLE)).body).toEqual({ error: REOPEN.notAuthorized });
      await expect(listReopenableActivations({ reviewerAccountId: UNENTITLED.accountId }, { db })).rejects.toBeInstanceOf(
        ActivationReviewerNotAuthorizedError,
      );
      expect((await reopen(REVIEWER, `mon:mpart:${pad26("PACNOSUCH")}`, CORRECTABLE)).body).toEqual({ error: REOPEN.notAvailable });
      for (const body of [
        { reasonCode: "PROVIDER_DECLINED" },
        { reasonCode: "" },
        {},
        { ...CORRECTABLE, reviewerAccountId: REVIEWER.accountId },
        { ...CORRECTABLE, reopenedAt: NOW },
        { ...CORRECTABLE, participantStatus: "ACTIVE" },
      ]) {
        expect(await reopen(REVIEWER, pid, body)).toMatchObject({ status: 400, body: { error: REOPEN.invalidRequest } });
      }
      await grantAccountEntitlement({ accountId: seller.accountId, capability: "activation:review", grantedAt: NOW }, { db });
      expect(await reopen(seller, pid, CORRECTABLE)).toMatchObject({ status: 403, body: { error: REOPEN.selfReview } });

      const row = await db.participantActivation.findFirstOrThrow({ where: { participantId: pid } });
      expect([row.reopenedAt, row.reopenedByActorId, row.reopenReasonCode]).toEqual([null, null, null]);
      expect(await statusOf(pid)).toBe("UNDER_REVIEW");
    });

    it("reopens only a standing rejection — never an undecided, approved, or more-information activation", async () => {
      const pending = await signIn(["SELLER"]);
      await completeAndSubmit(pending);
      expect(await reopen(REVIEWER, pending.participantId, CORRECTABLE)).toMatchObject({ status: 409, body: { error: REOPEN.notReopenable } });

      const asked = await signIn(["SELLER"]);
      await completeAndSubmit(asked);
      await decide(REVIEWER, asked.participantId, { decision: "MORE_INFORMATION_REQUIRED", reasonCode: "PROFILE_SECTION_OUTSTANDING" });
      expect(await reopen(REVIEWER, asked.participantId, CORRECTABLE)).toMatchObject({ status: 409, body: { error: REOPEN.notReopenable } });

      const approved = await signIn(["SELLER"]);
      await completeAndSubmit(approved);
      await decide(REVIEWER, approved.participantId, APPROVE);
      expect(await reopen(REVIEWER, approved.participantId, CORRECTABLE)).toMatchObject({ status: 409, body: { error: REOPEN.notReopenable } });
      expect(await statusOf(approved.participantId)).toBe("ACTIVE");

      const fresh = await signIn(["SELLER"]);
      expect(await reopen(REVIEWER, fresh.participantId, CORRECTABLE)).toMatchObject({ status: 409, body: { error: REOPEN.notReopenable } });
    });

    it("refuses a duplicate reopening, and lets exactly one of two concurrent reopenings through", async () => {
      const seller = await rejected();
      expect((await reopen(REVIEWER, seller.participantId, CORRECTABLE)).status).toBe(200);
      expect(await reopen(SECOND_REVIEWER, seller.participantId, CORRECTABLE)).toMatchObject({
        status: 409,
        body: { error: REOPEN.alreadyReopened },
      });

      const racing = await rejected();
      const results = await Promise.all([
        reopen(REVIEWER, racing.participantId, CORRECTABLE),
        reopen(SECOND_REVIEWER, racing.participantId, { reasonCode: "DECISION_RECONSIDERED" }),
      ]);
      const won = results.filter((r) => r.status === 200);
      const lost = results.filter((r) => r.status !== 200);
      expect(won).toHaveLength(1);
      expect(lost).toHaveLength(1);
      expect([REOPEN.alreadyReopened, REOPEN.notReopenable]).toContain(lost[0]!.body.error);
      const row = await db.participantActivation.findFirstOrThrow({ where: { participantId: racing.participantId } });
      expect(row.reopenedByActorId).toBe(won[0] === results[0] ? REVIEWER.accountId : SECOND_REVIEWER.accountId);
      expect(await statusOf(racing.participantId)).toBe("PROFILE_INCOMPLETE");
    });

    it("a second rejection after a reopening is itself reopenable — the first stays as recorded", async () => {
      const seller = await rejected();
      await reopen(REVIEWER, seller.participantId, CORRECTABLE);
      await act("profile", seller, { sections: ALL_SECTIONS }, RESUBMITTED);
      expect((await act("activation", seller, {}, RESUBMITTED)).status).toBe(200);
      expect((await decide(SECOND_REVIEWER, seller.participantId, { decision: "REJECTED", reasonCode: "SUBMISSION_WITHDRAWN" })).status).toBe(200);
      expect(await progressOf(seller)).toMatchObject({ stage: "NOT_APPROVED", canSubmit: false });
      expect((await reopen(REVIEWER, seller.participantId, { reasonCode: "DECISION_RECONSIDERED" }, { now: LATEST })).status).toBe(200);
      const history = await db.participantActivation.findMany({ where: { participantId: seller.participantId } });
      expect(history.map((h) => [h.decisionReasonCode, h.reopenReasonCode]).sort()).toEqual([
        ["NOT_ELIGIBLE_UNDER_POLICY", "CORRECTABLE_DEFICIENCY"],
        ["SUBMISSION_WITHDRAWN", "DECISION_RECONSIDERED"],
      ]);
    });
  });
});
