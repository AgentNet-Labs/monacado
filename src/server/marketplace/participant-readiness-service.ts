/**
 * A participant's own activation prerequisites (Phase 1.46A) — SERVER ONLY.
 *
 * Every act here is the PARTICIPANT's, taken by its own authenticated account
 * through a session-bound route, and every one goes through the domain service
 * that already owns it:
 *
 *   | Act                            | Owning service                        |
 *   |--------------------------------|---------------------------------------|
 *   | assert / withdraw profile sections | `upsertParticipantProfileIn`      |
 *   | profile status (derived)       | `reconcileParticipantProfileStatusIn` |
 *   | accept the Marketplace Policy  | `recordPolicyAcceptance`              |
 *   | ask to verify the support address | `requestEmailContactVerification`  |
 *   | submit for activation review   | `submitParticipantForActivation`      |
 *
 * Four properties shape it:
 *
 *   1. **The actor IS the session's account, and the subject is its own
 *      participant.** No input names a participant or an account; the
 *      participant is found by the persisted `accountId` foreign key of the
 *      `ActingAccount` the route resolved. There is nothing to forge.
 *
 *   2. **Nothing here can satisfy a prerequisite that belongs to someone
 *      else.** Email verification comes from `Account` (Contract §7: the
 *      account's verified address is the authoritative marker). Support-contact
 *      control is proved only by consuming the emailed challenge at
 *      `/verify-email` — requesting one verifies nothing. Payment readiness is the
 *      provider's, and activation approval is a reviewer's; neither is reachable
 *      from this file.
 *
 *   3. **Status follows derived completeness.** No caller names a target
 *      status. After a profile write the participant is reconciled against
 *      `deriveProfileCompleteness` through the 0M.1 transition table.
 *
 *   4. **Attributed.** Each transition whose own record names no actor gets a
 *      `ParticipantReadinessAct` in the same transaction — including the
 *      verification request, whose act commits with its outbox delivery before
 *      anything is sent (Phase 1.46A Revision). A policy acceptance
 *      needs none — its row already records the accepting account, the exact
 *      version and content hash, the mechanism, and the instants.
 */

import "../server-only";
import type { Prisma } from "@prisma/client";
import type { MailPort } from "../../contracts/marketplace/notification-delivery";
import type { ParticipantStatus } from "../../contracts/marketplace/participant";
import {
  isDraftWritableParticipantStatus,
  type ParticipantProfileSection,
} from "../../contracts/marketplace/participant-record";
import {
  AcceptMarketplacePolicyRequest,
  AssertProfileSectionsRequest,
  profileAssertionEvidence,
  sectionsToMarkers,
} from "../../contracts/marketplace/participant-readiness";
import { MONACADO_MARKETPLACE_POLICY_ID } from "../../contracts/marketplace/marketplace-policy-content";
import type { ActingAccount } from "../account/acting-participant-boundary";
import { getPrisma } from "../db/client";
import { readActiveMarketplacePolicyIn } from "../policy/marketplace-policy-service";
import { recordPolicyAcceptanceIn, requiredAcceptanceAudiences } from "../policy/policy-acceptance-service";
import { NoActivePolicyError } from "../policy/policy-errors";
import { requestEmailContactVerification } from "../policy/verification-notice-service";
import { submitParticipantForActivation } from "./activation-service";
import { cryptoParticipantIdProvider, type ParticipantIdProvider, type ReadinessActIdProvider } from "./participant-ids";
import { ParticipantReadinessRefusedError } from "./participant-readiness-errors";
import { recordReadinessActIn } from "./participant-readiness-acts";
import { reconcileParticipantProfileStatusIn, upsertParticipantProfileIn } from "./participant-service";

type Db = ReturnType<typeof getPrisma>;

export interface ParticipantReadinessDeps {
  db?: Db;
  ids?: ParticipantIdProvider;
  actIds?: ReadinessActIdProvider;
}

/** Statuses in which a participant may still accept the terms its review reads. */
const ACCEPTING_STATUSES: readonly ParticipantStatus[] = [
  "DRAFT",
  "PROFILE_INCOMPLETE",
  "PROFILE_COMPLETE",
  "UNDER_REVIEW",
];

async function ownParticipant(db: Db | Prisma.TransactionClient, actor: ActingAccount) {
  const participant = await db.marketplaceParticipant.findUnique({
    where: { accountId: actor.accountId },
    include: { roles: { select: { role: true, status: true } } },
  });
  if (participant === null) throw new ParticipantReadinessRefusedError("PARTICIPANT_REQUIRED");
  return participant;
}

/** Attribute each derived status edge to the act that caused it. */
async function recordStatusEdgesIn(
  tx: Prisma.TransactionClient,
  edges: Array<{ from: ParticipantStatus; to: ParticipantStatus }>,
  context: { participantId: string; actorAccountId: string; actedAt: string; actIds: ReadinessActIdProvider | undefined },
): Promise<void> {
  for (const edge of edges) {
    await recordReadinessActIn(
      tx,
      {
        participantId: context.participantId,
        act: "PROFILE_STATUS_RECONCILED",
        basis: "PROFILE_DERIVATION",
        actorAccountId: context.actorAccountId,
        evidenceRef: edge.from,
        outcome: edge.to,
        actedAt: context.actedAt,
      },
      context.actIds,
    );
  }
}

export interface ProfileAssertionResult {
  participantStatus: ParticipantStatus;
  completeness: "COMPLETE" | "INCOMPLETE";
}

/**
 * The participant asserts (or withdraws) which profile sections it has
 * completed.
 *
 * The email gate is refreshed from `Account.emailVerifiedAt` on every
 * assertion, never taken from the caller, so an unverified account's profile can
 * never derive COMPLETE. The terms gate is not touched here — it is set only by
 * an actual Marketplace Policy acceptance.
 */
export async function assertOwnProfileSectionsAs(
  actor: ActingAccount,
  input: { sections: Partial<Record<ParticipantProfileSection, boolean>>; now: string },
  deps: ParticipantReadinessDeps = {},
): Promise<ProfileAssertionResult> {
  const { sections } = AssertProfileSectionsRequest.parse({ sections: input.sections });
  const db = deps.db ?? getPrisma();
  const ids = deps.ids ?? cryptoParticipantIdProvider;

  return await db.$transaction(async (tx) => {
    const participant = await ownParticipant(tx, actor);
    if (!isDraftWritableParticipantStatus(participant.status as ParticipantStatus)) {
      throw new ParticipantReadinessRefusedError("PARTICIPANT_NOT_DRAFTING");
    }
    const account = await tx.account.findUnique({
      where: { id: actor.accountId },
      select: { emailVerifiedAt: true },
    });

    const profile = await upsertParticipantProfileIn(tx, ids, {
      participantId: participant.id,
      markers: sectionsToMarkers(sections),
      gates: { emailVerifiedAt: account?.emailVerifiedAt?.toISOString() ?? null },
    });
    await recordReadinessActIn(
      tx,
      {
        participantId: participant.id,
        act: "PROFILE_SECTIONS_ASSERTED",
        basis: "PARTICIPANT_SESSION",
        actorAccountId: actor.accountId,
        evidenceRef: profileAssertionEvidence(sections),
        outcome: profile.completeness,
        actedAt: input.now,
      },
      deps.actIds,
    );

    const edges = await reconcileParticipantProfileStatusIn(tx, participant.id);
    await recordStatusEdgesIn(tx, edges, {
      participantId: participant.id,
      actorAccountId: actor.accountId,
      actedAt: input.now,
      actIds: deps.actIds,
    });
    return {
      participantStatus: edges.at(-1)?.to ?? (participant.status as ParticipantStatus),
      completeness: profile.completeness,
    };
  });
}

export interface PolicyAcceptanceResult {
  policyVersion: string;
  acceptances: Array<{ audience: string; acceptanceId: string; alreadyAccepted: boolean }>;
  participantStatus: ParticipantStatus;
}

/**
 * The participant accepts the ACTIVE Marketplace Policy, for every activatable
 * role it holds, naming the exact version and content hash it was shown.
 *
 * Recorded as `ONBOARDING_AFFIRMATION` by the session's own account — the
 * participant's explicit act, never `OPERATOR_RECORDED`. A version or hash that
 * is not the current ACTIVE one is refused, so an acceptance can only attach to
 * terms the participant actually saw. Repeating it is idempotent (the service's
 * unique index returns the existing row).
 *
 * While drafting, the acceptance also discharges the profile's terms gate — the
 * accepted instant and version, which is what 0M.5 Decision 2 requires ("they
 * agreed" with "to what") — and the status is reconciled, in the SAME
 * transaction as the acceptances (Phase 1.46A Revision).
 */
export async function acceptOwnMarketplacePolicyAs(
  actor: ActingAccount,
  input: { policyVersion: string; contentHash: string; now: string },
  deps: ParticipantReadinessDeps = {},
): Promise<PolicyAcceptanceResult> {
  const request = AcceptMarketplacePolicyRequest.parse({
    policyVersion: input.policyVersion,
    contentHash: input.contentHash,
  });
  const db = deps.db ?? getPrisma();
  const ids = deps.ids ?? cryptoParticipantIdProvider;

  /* ONE transaction (Phase 1.46A Revision): the ACTIVE-version check, every
     audience's acceptance, the terms gate, and the status reconciliation commit
     together or not at all. Before, each acceptance committed on its own and
     the gate followed in a second transaction, so a failure in between left the
     participant having accepted with its readiness never advanced — or having
     accepted for one role and not the other. */
  return await db.$transaction(async (tx) => {
    const participant = await ownParticipant(tx, actor);
    if (!ACCEPTING_STATUSES.includes(participant.status as ParticipantStatus)) {
      throw new ParticipantReadinessRefusedError("PARTICIPANT_NOT_DRAFTING");
    }
    const audiences = requiredAcceptanceAudiences(
      participant.roles.filter((r) => r.status !== "REVOKED").map((r) => r.role),
    );
    if (audiences.length === 0) throw new ParticipantReadinessRefusedError("NO_ACTIVATABLE_ROLE");

    let active: Awaited<ReturnType<typeof readActiveMarketplacePolicyIn>>;
    try {
      active = await readActiveMarketplacePolicyIn(tx, MONACADO_MARKETPLACE_POLICY_ID);
    } catch (error) {
      if (error instanceof NoActivePolicyError) throw new ParticipantReadinessRefusedError("NO_ACTIVE_POLICY");
      throw error;
    }
    if (
      active.version.policyVersion !== request.policyVersion ||
      active.version.contentHash !== request.contentHash
    ) {
      throw new ParticipantReadinessRefusedError("POLICY_VERSION_NOT_CURRENT");
    }

    const acceptances: PolicyAcceptanceResult["acceptances"] = [];
    /* The terms gate records when the participant had accepted for EVERY role it
       holds — the latest of the acceptance instants, earlier ones included. */
    let acceptedAt = "";
    for (const audience of audiences) {
      const { acceptance, alreadyAccepted } = await recordPolicyAcceptanceIn(tx, {
        participantId: participant.id,
        policyId: active.version.policyId,
        policyVersion: active.version.policyVersion,
        audience,
        mechanism: "ONBOARDING_AFFIRMATION",
        acceptedByAccountId: actor.accountId,
        acceptedAt: input.now,
        recordedAt: input.now,
      });
      acceptances.push({ audience, acceptanceId: acceptance.acceptanceId, alreadyAccepted });
      if (acceptance.acceptedAt > acceptedAt) acceptedAt = acceptance.acceptedAt;
    }

    /* Past drafting (UNDER_REVIEW) the acceptance stands but the profile is no
       longer self-editable, so the gate is left as it is. */
    if (!isDraftWritableParticipantStatus(participant.status as ParticipantStatus)) {
      return {
        policyVersion: active.version.policyVersion,
        acceptances,
        participantStatus: participant.status as ParticipantStatus,
      };
    }
    await upsertParticipantProfileIn(tx, ids, {
      participantId: participant.id,
      gates: { termsAcceptedAt: acceptedAt, termsVersion: active.version.policyVersion },
    });
    const edges = await reconcileParticipantProfileStatusIn(tx, participant.id);
    await recordStatusEdgesIn(tx, edges, {
      participantId: participant.id,
      actorAccountId: actor.accountId,
      actedAt: input.now,
      actIds: deps.actIds,
    });
    return {
      policyVersion: active.version.policyVersion,
      acceptances,
      participantStatus: edges.at(-1)?.to ?? (participant.status as ParticipantStatus),
    };
  });
}

/**
 * The participant asks Monacado to email a verification link to its primary
 * profile address (the account's own email), so it can prove control of the
 * address buyers will reach it at.
 *
 * This only REQUESTS. The contact becomes VERIFIED solely when the emailed,
 * single-use, 24-hour token is consumed at `/verify-email` — the existing
 * challenge mechanism, unchanged. `requestEmailContactVerification` itself
 * re-checks that the acting account owns the participant.
 */
export async function requestOwnSupportContactVerificationAs(
  actor: ActingAccount,
  input: { now: string },
  port: MailPort | undefined,
  deps: ParticipantReadinessDeps & { origin?: string } = {},
): Promise<{ deliveryStatus: string }> {
  const db = deps.db ?? getPrisma();
  const participant = await ownParticipant(db, actor);
  const { delivery } = await requestEmailContactVerification(
    {
      participantId: participant.id,
      purpose: "PRIMARY_PROFILE",
      actingAccountId: actor.accountId,
      now: input.now,
    },
    port,
    {
      db,
      ...(deps.origin !== undefined ? { origin: deps.origin } : {}),
      /* Attributed in the transaction that commits the delivery, before any
         send (Phase 1.46A Revision): there is no sent link without its act, and
         no act without its committed delivery. The outcome is the commitment
         (`PENDING`); the delivery row carries every later attempt. */
      afterEnqueueIn: async (tx, committed) => {
        await recordReadinessActIn(
          tx,
          {
            participantId: participant.id,
            act: "SUPPORT_CONTACT_VERIFICATION_REQUESTED",
            basis: "PARTICIPANT_SESSION",
            actorAccountId: actor.accountId,
            evidenceRef: committed.deliveryId,
            outcome: committed.status,
            actedAt: input.now,
          },
          deps.actIds,
        );
      },
    },
  );
  return { deliveryStatus: delivery.status };
}

/**
 * The participant submits itself for activation review.
 *
 * `submitParticipantForActivation` decides, unchanged: a complete profile at
 * `PROFILE_COMPLETE`, an activatable role, no review already outstanding. The
 * submitting account is attributed in the submission's own transaction.
 */
export async function submitOwnActivationAs(
  actor: ActingAccount,
  input: { now: string },
  deps: ParticipantReadinessDeps = {},
): Promise<{ participantStatus: ParticipantStatus; activationId: string }> {
  const db = deps.db ?? getPrisma();
  const participant = await ownParticipant(db, actor);
  const snapshot = await submitParticipantForActivation(
    { participantId: participant.id, submittedAt: input.now },
    {
      db,
      ...(deps.ids !== undefined ? { ids: deps.ids } : {}),
      afterSubmitIn: async (tx, submitted) => {
        await recordReadinessActIn(
          tx,
          {
            participantId: participant.id,
            act: "ACTIVATION_SUBMITTED",
            basis: "PARTICIPANT_SESSION",
            actorAccountId: actor.accountId,
            evidenceRef: submitted.activation.activationId,
            outcome: submitted.participantStatus,
            actedAt: input.now,
          },
          deps.actIds,
        );
      },
    },
  );
  return { participantStatus: snapshot.participantStatus, activationId: snapshot.activation.activationId };
}
