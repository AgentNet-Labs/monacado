/**
 * Governed participant activation service (Phase 0M.8) — SERVER ONLY.
 *
 * The phase 0M.5 pointed at. Its `advanceParticipantStatus` refuses
 * `UNDER_REVIEW` and `ACTIVE` "not because the 0M.1 transition table forbids
 * them, but because reaching them is a governed activation decision that belongs
 * on a `ParticipantActivation` row, and this phase writes none". This is the
 * service that writes them.
 *
 * Seven properties shape everything below:
 *
 *   1. **Submission and decision are separate acts, in separate calls.**
 *      `UNDER_REVIEW` is a state of its own (0M.1 §4.1), and a reviewer needs to
 *      see what was submitted before deciding it. One call that both submitted
 *      and approved would make "submitted" unobservable.
 *
 *   2. **No status reaches ACTIVE without an activation row.** Both writes
 *      happen in one transaction, so a participant can never be `ACTIVE` with no
 *      record of who decided it, and an activation can never be decided while
 *      the status it justified failed to move.
 *
 *   3. **Reviewer authority is a persisted internal entitlement, and does not
 *      extend to one's own participant.** Activation
 *      review is Monacado's own operational act, so it is authorized by the
 *      `activation:review` `AccountEntitlement` and evaluated by
 *      `canReviewParticipantActivation` against state read from the database on
 *      every call. No caller asserts its own authorization, and no marketplace
 *      role, participant ownership, or account ownership confers it.
 *      **Separation of duties then narrows it further:** an entitled account
 *      may review other participants and may never decide the activation of the
 *      participant it owns.
 *
 *   4. **Provider readiness is read as evidence and never written.** Approval
 *      requires `ENABLED`, which only the provider supplies. Nothing here
 *      touches `ParticipantPaymentAccount`, so a Monacado approval cannot
 *      fabricate a provider state — that is the 0M.1 §5 separation enforced
 *      structurally rather than described.
 *
 *   5. **No DECISION produces `RESTRICTED` or `SUSPENDED`**, behind their own
 *      phase gate. When this phase was written they had no machine-readable
 *      restriction scope, which `0M.R1` then supplied; refusing was the only
 *      answer that fabricated nothing.
 *
 *      **Phase 1.16:** an APPROVED participant may now come to rest at
 *      `RESTRICTED` — never because the review asked for it, but because a
 *      reconciliation counted authoritative restriction rows in the same
 *      transaction. `SUSPENDED` stays unreachable from this service entirely:
 *      an approval over an active suspension is refused, not reconciled.
 *
 *   6. **Append-only.** A decided activation is never re-decided; a second
 *      review is a second submission and a second row, so the first survives.
 *
 *   7. **Nothing reads a clock, generates randomness directly, or touches
 *      `process.env`.** Instants, identities, and the database are injected.
 *
 * No money moves here. No charge, order, payout, settlement, tax, ledger,
 * notification, or risk record is created — the durable activation and payment
 * state IS the audit evidence for this phase.
 */

import "../server-only";
import type { Prisma } from "@prisma/client";
import {
  DecideParticipantActivationInput,
  PARTICIPANT_STATUS_AFTER_REOPEN,
  ReopenParticipantActivationInput,
  SubmitParticipantActivationInput,
  evaluateActivationApproval,
  isActivationPhaseWritableParticipantStatus,
  isCoherentDecisionReason,
  participantStatusAfterDecision,
  requiresRestrictionScope,
  roleStatusOnActivationApproval,
  roleStatusOnActivationSubmission,
} from "../../contracts/marketplace/activation-review";
import {
  deriveProfileCompleteness,
  type ParticipantActivationRecord,
} from "../../contracts/marketplace/participant-record";
import { canSubmitActivation } from "../../contracts/marketplace/capability";
import {
  ACTIVATION_REVIEW_CAPABILITY,
  canReviewParticipantActivation,
  isInternallyAuthorized,
} from "../../contracts/account/internal-authorization";
import { resolveInternalAuthorizationSubject } from "../account/internal-authorization-service";
import {
  isValidParticipantTransition,
  isValidRoleAssignmentTransition,
} from "../../contracts/marketplace/lifecycle";
import {
  reconcileParticipantStatusForRestrictions,
  restrictedStatusIsSupported,
} from "../../contracts/marketplace/participant-restriction";
import type {
  ParticipantStatus,
  RoleAssignmentStatus,
} from "../../contracts/marketplace/participant";
import { getPrisma } from "../db/client";
import { cryptoParticipantIdProvider, type ParticipantIdProvider } from "./participant-ids";
import {
  ActivationAlreadyDecidedError,
  ActivationAlreadyReopenedError,
  ActivationNotReopenableError,
  ActivationNotPermittedInPhaseError,
  ActivationNotSubmittedError,
  ActivationPrerequisitesNotMetError,
  ActivationReviewerNotAuthorizedError,
  ActivationSelfReviewNotPermittedError,
  CorruptParticipantRecordError,
  IncoherentActivationDecisionError,
  InvalidParticipantInputError,
  InvalidParticipantTransitionError,
  ParticipantNotFoundError,
  ParticipantPersistenceFailureError,
  ParticipantSuspendedError,
  RestrictionScopeNotAvailableInPhaseError,
} from "./participant-errors";
import { activationRowToRecord, toMarketplaceSubject } from "./participant-mapper";
import { getActiveMarketplacePolicyVersionIn } from "../policy/marketplace-policy-service";
import {
  outstandingAcceptanceAudiences,
  requiredAcceptanceAudiences,
} from "../policy/policy-acceptance-service";
import { hasUsableSupportContactIn } from "../policy/support-contact-service";
import { MONACADO_MARKETPLACE_POLICY_ID } from "../../contracts/marketplace/marketplace-policy-content";

type Db = ReturnType<typeof getPrisma>;

export interface ActivationServiceDeps {
  db?: Db;
  ids?: ParticipantIdProvider;
  /**
   * Phase 1.46A — runs inside the submission's own transaction, after its
   * writes, so a caller can attribute the submission atomically. A throw rolls
   * the submission back.
   */
  afterSubmitIn?: (tx: Prisma.TransactionClient, snapshot: ActivationSnapshot) => Promise<void>;
}

const prismaCode = (error: unknown): string | undefined => {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
};

const isUniqueViolation = (error: unknown): boolean => prismaCode(error) === "P2002";

/** Errors that must escape a catch block UNWRAPPED — see participant-service. */
function isDomainError(error: unknown): boolean {
  return (
    error instanceof ParticipantNotFoundError ||
    error instanceof CorruptParticipantRecordError ||
    error instanceof ActivationNotSubmittedError ||
    error instanceof ActivationAlreadyDecidedError ||
    error instanceof ActivationNotReopenableError ||
    error instanceof ActivationAlreadyReopenedError ||
    error instanceof ActivationPrerequisitesNotMetError ||
    error instanceof ParticipantSuspendedError ||
    error instanceof ActivationReviewerNotAuthorizedError ||
    error instanceof ActivationSelfReviewNotPermittedError ||
    error instanceof IncoherentActivationDecisionError ||
    error instanceof ActivationNotPermittedInPhaseError ||
    error instanceof RestrictionScopeNotAvailableInPhaseError ||
    error instanceof InvalidParticipantTransitionError
  );
}

function inputError(error: {
  issues: Array<{ path: PropertyKey[]; message: string }>;
}): InvalidParticipantInputError {
  return new InvalidParticipantInputError(
    Array.from(new Set(error.issues.map((i) => i.path.join(".") || "(root)"))),
  );
}

export interface ActivationSnapshot {
  participantStatus: ParticipantStatus;
  activation: ParticipantActivationRecord;
}

/**
 * Submit an eligible participant for activation review.
 *
 * Authorization is the committed `canSubmitActivation` decision, evaluated
 * against a subject materialized from persisted state — not a local restatement
 * of its rules. It refuses a disabled account, a non-participant, an incomplete
 * profile, an already-submitted review, an already-admitted participant, and a
 * participant holding no activatable role, each with its own bounded reason code.
 *
 * Three writes, one transaction:
 *
 *   - the participant moves `PROFILE_COMPLETE → UNDER_REVIEW`, checked against
 *     the 0M.1 table rather than assumed;
 *   - every activatable role at `DRAFT` moves to `PENDING_ACTIVATION`, which is
 *     that status's own meaning — "included in a submitted activation";
 *   - one undecided `ParticipantActivation` row is appended.
 *
 * At most one undecided activation per participant is enforced by the
 * `undecidedForParticipantId` unique index rather than a read-then-write check,
 * so two concurrent submissions cannot both succeed.
 *
 * **Payment readiness is deliberately not a gate here.** 0M.1 §5: provider
 * onboarding and Monacado review are independent, and requiring one to start the
 * other would make a provider outage a Monacado review outage.
 */
export async function submitParticipantForActivation(
  input: unknown,
  deps: ActivationServiceDeps = {},
): Promise<ActivationSnapshot> {
  const parsed = SubmitParticipantActivationInput.safeParse(input);
  if (!parsed.success) throw inputError(parsed.error);
  const { participantId, submittedAt } = parsed.data;

  const db = deps.db ?? getPrisma();
  const ids = deps.ids ?? cryptoParticipantIdProvider;
  const at = new Date(submittedAt);
  const activationId = ids.nextActivationId();

  try {
    return await db.$transaction(async (tx) => {
      const participant = await tx.marketplaceParticipant.findUnique({
        where: { id: participantId },
      });
      if (participant === null) throw new ParticipantNotFoundError();

      const subject = await materializeSubjectInTx(tx, participant.accountId);
      const decision = canSubmitActivation(subject);
      if (decision.decision !== "ALLOW") {
        throw new ActivationPrerequisitesNotMetError([...decision.reasonCodes]);
      }

      const from = participant.status as ParticipantStatus;
      assertPhaseWritable("UNDER_REVIEW");
      if (!isValidParticipantTransition(from, "UNDER_REVIEW")) {
        throw new InvalidParticipantTransitionError(from, "UNDER_REVIEW");
      }

      await tx.marketplaceParticipant.update({
        where: { id: participantId },
        data: { status: "UNDER_REVIEW" },
      });

      await advanceRoles(tx, participantId, roleStatusOnActivationSubmission, null);

      await tx.participantActivation.create({
        data: {
          id: activationId,
          participantId,
          submittedAt: at,
          decision: null,
          decidedAt: null,
          decidedByActorId: null,
          decisionReasonCode: null,
          // Set while undecided and NULL once decided: the unique index on this
          // column is what enforces at most one undecided activation, since
          // MySQL has no partial indexes.
          undecidedForParticipantId: participantId,
        },
      });

      const snapshot = await readActivationSnapshotInTx(tx, participantId, activationId);
      if (deps.afterSubmitIn !== undefined) await deps.afterSubmitIn(tx, snapshot);
      return snapshot;
    });
  } catch (error) {
    if (isDomainError(error)) throw error;
    if (isUniqueViolation(error)) throw new ActivationAlreadyDecidedError(error);
    throw new ParticipantPersistenceFailureError("submitParticipantForActivation", error);
  }
}

/**
 * Decide one submitted activation.
 *
 * **Reviewer authority is a persisted internal entitlement.** Activation review
 * is a Monacado internal operational authority, not a marketplace participant
 * role, so it is the `activation:review` `AccountEntitlement` — evaluated by
 * `canReviewParticipantActivation` against a subject resolved from the database
 * on every call, never from a token claim and never from a cache, so a
 * revocation fails closed on the very next decision.
 *
 * **The caller supplies who is acting, never what they may do.**
 * `DecideParticipantActivationInput` has no authorization field at all, so there
 * is nothing to assert; `reviewerAccountId` names the acting internal account
 * and is the only identity involved.
 *
 * **Nothing else confers the authority.** Not holding SELLER, PROMOTER, or
 * BUYER; not owning the participant under review; not owning the account that
 * owns it; not `publication-worker:status:read`; not merely being
 * authenticated. `canReviewParticipantActivation` has no parameter capable of
 * carrying a role, a participant, or an ownership relation, so it cannot grant on
 * one — the same structural guarantee that keeps private profile data out of
 * `toMarketplaceSubject`. One human may legitimately hold both a participant
 * identity and this entitlement; the entitlement is still granted explicitly and
 * checked independently.
 *
 * **Separation of duties: an entitled reviewer may not decide their own.**
 * Holding `activation:review` is **necessary but not sufficient** — an account
 * may review other participants and may never decide the activation of the
 * participant it owns. Deciding one's own admission is the decision a governed
 * review exists to prevent, and no entitlement makes it self-governed. The
 * comparison reads the persisted `MarketplaceParticipant.accountId` foreign key;
 * nothing is inferred from an email, a name, a caller claim, or an identifier
 * prefix.
 *
 * Order of checks, and the order is the point:
 *
 *   1. **Reviewer authorization**, before any participant state is read. An
 *      unauthorized caller learns nothing about the participant — not whether it
 *      exists, not its status, and not what is outstanding on it.
 *   2. **Self-review**, from the persisted ownership FK, before the pending
 *      activation is looked up — so a self-reviewer does not learn whether a
 *      review is even outstanding. It carries its own bounded error, because
 *      "you may not review activations" and "you may not review *this* one" are
 *      different answers, and an operator told the first would go looking for a
 *      grant they already hold.
 *   3. **Decision/reason coherence.** An `APPROVED` row reading
 *      `PROVIDER_DECLINED` is an audit record that argues with itself.
 *   4. **An undecided activation exists**, and is claimed by its own id so a
 *      concurrent decision cannot double-decide it.
 *   5. **For `APPROVED` only**, every prerequisite — via
 *      `evaluateActivationApproval`, which collects all outstanding refusals
 *      rather than the first, and includes provider readiness `ENABLED`.
 *
 * `MORE_INFORMATION_REQUIRED` returns the participant to `PROFILE_INCOMPLETE`,
 * which the 0M.1 table permits from `UNDER_REVIEW` and which is what asking for
 * more information means without suspending anyone. `REJECTED` leaves the status
 * where it is: the lifecycle has no rejected state, `CLOSED` is terminal and
 * means the participant gave up, and closing on Monacado's behalf would end an
 * admission the participant may legitimately resubmit.
 */
export async function decideParticipantActivation(
  input: unknown,
  deps: ActivationServiceDeps = {},
): Promise<ActivationSnapshot> {
  const parsed = DecideParticipantActivationInput.safeParse(input);
  if (!parsed.success) throw inputError(parsed.error);
  const { participantId, decision, decisionReasonCode, reviewerAccountId, decidedAt } =
    parsed.data;

  const db = deps.db ?? getPrisma();

  // Authorization first, from persisted state, and outside the transaction that
  // reads the participant: an unauthorized caller must not reach a query about
  // the target at all.
  const reviewer = await resolveInternalAuthorizationSubject(reviewerAccountId, { db });
  const authorization = canReviewParticipantActivation(reviewer);
  if (!isInternallyAuthorized(authorization)) {
    throw new ActivationReviewerNotAuthorizedError([...authorization.reasonCodes]);
  }

  if (!isCoherentDecisionReason(decision, decisionReasonCode)) {
    throw new IncoherentActivationDecisionError(decision, decisionReasonCode);
  }

  const at = new Date(decidedAt);

  try {
    return await db.$transaction(async (tx) => {
      const participant = await tx.marketplaceParticipant.findUnique({
        where: { id: participantId },
      });
      if (participant === null) throw new ParticipantNotFoundError();

      // Separation of duties, from the persisted FK and nothing else.
      //
      // `MarketplaceParticipant.accountId` is the authoritative Account <-> participant
      // relationship — unique, non-null, and the same column every other
      // ownership question in this track reads. Ownership is never inferred from
      // an email, a display name, a caller claim, or the shape of an identifier:
      // prefix incompatibility is not a security control, and both sides here
      // are `mon:acct:` forms anyway.
      //
      // Checked before the pending activation is looked up, so a self-reviewer
      // does not even learn whether a review is outstanding.
      if (participant.accountId === reviewerAccountId) {
        throw new ActivationSelfReviewNotPermittedError();
      }

      const pending = await tx.participantActivation.findUnique({
        where: { undecidedForParticipantId: participantId },
      });
      if (pending === null) throw new ActivationNotSubmittedError();

      if (decision === "APPROVED") {
        /* Phase 1.15 — suspension dominates an approval. Checked before the
           prerequisites so a suspended participant is answered by the fact that
           actually governs them, rather than by whichever onboarding item
           happens to be outstanding. */
        await assertNotSuspended(tx, participantId);
        await assertApprovable(tx, participantId, participant.status as ParticipantStatus);
      }

      // Claim the row by its own id AND by its still-undecided marker, so a
      // concurrent decision updates zero rows rather than overwriting the first.
      const claimed = await tx.participantActivation.updateMany({
        where: { id: pending.id, undecidedForParticipantId: participantId },
        data: {
          decision,
          decidedAt: at,
          // The audit actor IS the authorized reviewer — one identity, resolved
          // once above. There is no second supplied value that could name
          // someone other than whoever was actually checked.
          decidedByActorId: reviewerAccountId,
          decisionReasonCode,
          undecidedForParticipantId: null,
        },
      });
      if (claimed.count !== 1) throw new ActivationAlreadyDecidedError();

      const nextStatus = participantStatusAfterDecision(decision);

      if (nextStatus !== null) {
        assertPhaseWritable(nextStatus);
        const from = participant.status as ParticipantStatus;
        if (!isValidParticipantTransition(from, nextStatus)) {
          throw new InvalidParticipantTransitionError(from, nextStatus);
        }
        await tx.marketplaceParticipant.update({
          where: { id: participantId },
          data: { status: nextStatus },
        });

        /* — Phase 1.16 · reconcile the admission against standing mitigation. —
         *
         * The review has decided, and the decision is written above exactly as
         * the reviewer made it. What follows is not a second decision: it applies
         * `0M.R1`'s own rule to the admission that was just granted, so the
         * stored status agrees with the authoritative restriction rows.
         *
         * WITHOUT IT, an approval wrote `ACTIVE` over standing restrictions. The
         * status then claimed a participant was unrestricted while the rows said
         * otherwise, and — worse — the state did not self-heal: lifting the last
         * restriction from `ACTIVE` warrants no transition, so nothing ever
         * corrected it.
         *
         * THE 0M.8 REFUSAL IS INTACT AND DELIBERATELY UNTOUCHED. `assertPhaseWritable`
         * still runs above, and still refuses `RESTRICTED` and `SUSPENDED` as
         * REVIEW OUTPUTS: `participantStatusAfterDecision` cannot return either,
         * and no caller can ask for one. The refusal's stated ground was that
         * such a status would have "no machine-readable content to write" — true
         * when nothing expressed WHICH capability was withheld, and discharged by
         * `0M.R1`'s scope vocabulary. Here the content is a counted row, read in
         * this transaction. The review is not imposing a restriction; it is
         * honouring one that a separately-authorized act already recorded.
         *
         * `SUSPENDED` is not reachable from this path at all: `assertNotSuspended`
         * refused the approval before any of this ran. */
        if (nextStatus === "ACTIVE") {
          await reconcileApprovedStatusInTx(tx, participantId);
        }
      }

      if (decision === "APPROVED") {
        await advanceRoles(tx, participantId, roleStatusOnActivationApproval, at);
      }

      return await readActivationSnapshotInTx(tx, participantId, pending.id);
    });
  } catch (error) {
    if (isDomainError(error)) throw error;
    throw new ParticipantPersistenceFailureError("decideParticipantActivation", error);
  }
}

export interface ActivationDecisionPreview {
  participantStatus: ParticipantStatus;
  /** Whether an undecided activation is waiting for a decision. */
  pendingActivation: boolean;
  /** An ACTIVE suspension refuses any approval (Phase 1.15). */
  suspended: boolean;
  /** Every outstanding approval refusal — empty when an approval would pass. */
  approvalRefusals: string[];
}

/**
 * What an approval would meet, without deciding anything (Phase 1.46A).
 *
 * The operator's dry run. It runs the decision's own first two checks — the
 * `activation:review` entitlement, then self-review — so it discloses nothing to
 * anyone the decision itself would refuse, and then reads the SAME prerequisite
 * evaluation an approval runs. Writes nothing.
 */
export async function previewActivationDecision(
  input: { participantId: string; reviewerAccountId: string },
  deps: ActivationServiceDeps = {},
): Promise<ActivationDecisionPreview> {
  const db = deps.db ?? getPrisma();
  const reviewer = await resolveInternalAuthorizationSubject(input.reviewerAccountId, { db });
  const authorization = canReviewParticipantActivation(reviewer);
  if (!isInternallyAuthorized(authorization)) {
    throw new ActivationReviewerNotAuthorizedError([...authorization.reasonCodes]);
  }
  try {
    return await db.$transaction(async (tx) => {
      const participant = await tx.marketplaceParticipant.findUnique({
        where: { id: input.participantId },
      });
      if (participant === null) throw new ParticipantNotFoundError();
      if (participant.accountId === input.reviewerAccountId) {
        throw new ActivationSelfReviewNotPermittedError();
      }
      const status = participant.status as ParticipantStatus;
      const pending = await tx.participantActivation.findUnique({
        where: { undecidedForParticipantId: input.participantId },
      });
      const suspensions = await tx.participantSuspension.count({
        where: { participantId: input.participantId, status: "ACTIVE" },
      });
      const approval = await readApprovalIn(tx, input.participantId, status);
      return {
        participantStatus: status,
        pendingActivation: pending !== null,
        suspended: suspensions > 0,
        approvalRefusals: [...approval.refusalCodes],
      };
    });
  } catch (error) {
    if (isDomainError(error)) throw error;
    throw new ParticipantPersistenceFailureError("previewActivationDecision", error);
  }
}

/** One submitted activation awaiting a decision, as the review queue shows it. */
export interface ActivationReviewQueueEntry {
  participantId: string;
  /** The participant's mName — the only participant identity shown to staff here. */
  marketplaceName: string | null;
  participantStatus: ParticipantStatus;
  roles: Array<{ role: string; status: string }>;
  submittedAt: string;
  /** An ACTIVE suspension refuses any approval (Phase 1.15). */
  suspended: boolean;
  /** Every outstanding approval refusal — empty when an approval would pass. */
  approvalRefusals: string[];
}

/** The queue is bounded; the oldest submissions are shown first. */
export const ACTIVATION_REVIEW_QUEUE_LIMIT = 50;

/**
 * The activations awaiting a decision (Phase 1.46A, operator review UI).
 *
 * The same two gates as the decision, in the same order: the persisted
 * `activation:review` grant is resolved first, outside any query about a
 * participant, so an unauthorized caller learns nothing — not even whether the
 * queue is empty. The reviewer's own participant is left out of the queue
 * entirely (self-review is refused, so it is not shown as decidable).
 *
 * Each entry carries the SAME approval evaluation the decision runs
 * (`readApprovalIn`), so what the page shows as outstanding is exactly what an
 * approval would refuse. Read-only; writes nothing. No name, email, profile
 * content, or support address is read — the mName identifies the participant.
 */
export async function listActivationReviewQueue(
  input: { reviewerAccountId: string },
  deps: ActivationServiceDeps = {},
): Promise<ActivationReviewQueueEntry[]> {
  const db = deps.db ?? getPrisma();
  const reviewer = await resolveInternalAuthorizationSubject(input.reviewerAccountId, { db });
  const authorization = canReviewParticipantActivation(reviewer);
  if (!isInternallyAuthorized(authorization)) {
    throw new ActivationReviewerNotAuthorizedError([...authorization.reasonCodes]);
  }
  try {
    const pending = await db.participantActivation.findMany({
      where: { undecidedForParticipantId: { not: null } },
      orderBy: [{ submittedAt: "asc" }, { id: "asc" }],
      take: ACTIVATION_REVIEW_QUEUE_LIMIT + 1,
      select: { participantId: true, submittedAt: true },
    });
    const entries: ActivationReviewQueueEntry[] = [];
    for (const row of pending) {
      /* One short read transaction per entry — each entry is internally
         consistent, exactly as the CLI's single-participant preview is, and no
         transaction spans the whole queue (Prisma's interactive-transaction
         timeout would bound the queue by database latency otherwise). */
      const entry = await db.$transaction(async (tx) => {
        const participant = await tx.marketplaceParticipant.findUnique({
          where: { id: row.participantId },
          select: { id: true, accountId: true, status: true, marketplaceName: true },
        });
        if (participant === null || participant.accountId === input.reviewerAccountId) return null;
        /* Decided between the queue read and this one: no longer pending. */
        const stillPending = await tx.participantActivation.findUnique({
          where: { undecidedForParticipantId: participant.id },
          select: { id: true },
        });
        if (stillPending === null) return null;
        const status = participant.status as ParticipantStatus;
        const roles = await tx.marketplaceRoleAssignment.findMany({
          where: { participantId: participant.id },
          orderBy: { role: "asc" },
          select: { role: true, status: true },
        });
        const suspensions = await tx.participantSuspension.count({
          where: { participantId: participant.id, status: "ACTIVE" },
        });
        const approval = await readApprovalIn(tx, participant.id, status);
        return {
          participantId: participant.id,
          marketplaceName: participant.marketplaceName,
          participantStatus: status,
          roles: roles.map((r) => ({ role: r.role, status: r.status })),
          submittedAt: row.submittedAt.toISOString(),
          suspended: suspensions > 0,
          approvalRefusals: [...approval.refusalCodes],
        } satisfies ActivationReviewQueueEntry;
      });
      if (entry !== null) entries.push(entry);
      if (entries.length === ACTIVATION_REVIEW_QUEUE_LIMIT) break;
    }
    return entries;
  } catch (error) {
    if (isDomainError(error)) throw error;
    throw new ParticipantPersistenceFailureError("listActivationReviewQueue", error);
  }
}

/** Every activation for a participant, newest submission first. Append-only history. */
export async function getParticipantActivationHistory(
  participantId: string,
  deps: ActivationServiceDeps = {},
): Promise<ParticipantActivationRecord[]> {
  const db = deps.db ?? getPrisma();
  try {
    const rows = await db.participantActivation.findMany({
      where: { participantId },
      orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
    });
    return rows.map(activationRowToRecord);
  } catch (error) {
    if (isDomainError(error)) throw error;
    throw new ParticipantPersistenceFailureError("getParticipantActivationHistory", error);
  }
}

// — Reopening a rejection (Phase 1.46B) —

/**
 * Reopen one `REJECTED` activation, returning the participant to corrective
 * setup so it can correct and submit again.
 *
 * Ruling (Phase 1.46B): a rejected participant cannot resubmit on its own; an
 * operator holding `activation:review` may reopen. The reopening **decides
 * nothing**: it admits no one, changes no role, and requires a fresh submission
 * and a fresh decision — the approval prerequisites are evaluated again then,
 * in full, by `decideParticipantActivation`.
 *
 * The same discipline as a decision, in the same order:
 *
 *   1. **Reviewer authorization** from the persisted entitlement, before any
 *      participant state is read.
 *   2. **Self-review** refused from the persisted ownership FK.
 *   3. **Something to reopen**: the participant is `UNDER_REVIEW` and its LATEST
 *      activation is `REJECTED` and not yet reopened. A pending, approved, or
 *      more-information decision is not reopenable (the last already returns the
 *      participant to setup).
 *   4. **One claim**: the rejection row is updated only where `decision =
 *      REJECTED` and `reopenedAt IS NULL`, so of two concurrent or repeated
 *      reopenings exactly one writes; the other is refused
 *      (`ActivationAlreadyReopenedError`) and changes nothing.
 *
 * **The rejection is preserved.** Only the three reopening columns are written;
 * the decision, its actor, reason, and instant are never touched, and the row
 * stays in the append-only history. The reopening's own actor (the session's
 * reviewer), reason code, and the server's instant are recorded on it.
 *
 * Status `UNDER_REVIEW → PROFILE_INCOMPLETE` is the 0M.1 table's own transition
 * (the one `MORE_INFORMATION_REQUIRED` uses), checked rather than assumed, and
 * written conditionally on the participant still being `UNDER_REVIEW`.
 */
export async function reopenParticipantActivation(
  input: unknown,
  deps: ActivationServiceDeps = {},
): Promise<ActivationSnapshot> {
  const parsed = ReopenParticipantActivationInput.safeParse(input);
  if (!parsed.success) throw inputError(parsed.error);
  const { participantId, reasonCode, reviewerAccountId, reopenedAt } = parsed.data;

  const db = deps.db ?? getPrisma();

  const reviewer = await resolveInternalAuthorizationSubject(reviewerAccountId, { db });
  const authorization = canReviewParticipantActivation(reviewer);
  if (!isInternallyAuthorized(authorization)) {
    throw new ActivationReviewerNotAuthorizedError([...authorization.reasonCodes]);
  }

  const at = new Date(reopenedAt);

  try {
    return await db.$transaction(async (tx) => {
      const participant = await tx.marketplaceParticipant.findUnique({
        where: { id: participantId },
      });
      if (participant === null) throw new ParticipantNotFoundError();
      if (participant.accountId === reviewerAccountId) {
        throw new ActivationSelfReviewNotPermittedError();
      }

      const latest = await tx.participantActivation.findFirst({
        where: { participantId },
        orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
      });
      if (latest === null || latest.decision !== "REJECTED") throw new ActivationNotReopenableError();
      if (latest.reopenedAt !== null) throw new ActivationAlreadyReopenedError();
      const from = participant.status as ParticipantStatus;
      if (from !== "UNDER_REVIEW") throw new ActivationNotReopenableError();

      const claimed = await tx.participantActivation.updateMany({
        where: { id: latest.id, decision: "REJECTED", reopenedAt: null },
        data: {
          reopenedAt: at,
          // The audit actor IS the authorized reviewer, resolved once above.
          reopenedByActorId: reviewerAccountId,
          reopenReasonCode: reasonCode,
        },
      });
      if (claimed.count !== 1) throw new ActivationAlreadyReopenedError();

      assertPhaseWritable(PARTICIPANT_STATUS_AFTER_REOPEN);
      if (!isValidParticipantTransition(from, PARTICIPANT_STATUS_AFTER_REOPEN)) {
        throw new InvalidParticipantTransitionError(from, PARTICIPANT_STATUS_AFTER_REOPEN);
      }
      const moved = await tx.marketplaceParticipant.updateMany({
        where: { id: participantId, status: "UNDER_REVIEW" },
        data: { status: PARTICIPANT_STATUS_AFTER_REOPEN },
      });
      if (moved.count !== 1) throw new ActivationNotReopenableError();

      return await readActivationSnapshotInTx(tx, participantId, latest.id);
    });
  } catch (error) {
    if (isDomainError(error)) throw error;
    throw new ParticipantPersistenceFailureError("reopenParticipantActivation", error);
  }
}

/** One rejected, not-yet-reopened activation, as the operator page lists it. */
export interface ReopenableActivationEntry {
  participantId: string;
  /** The public marketplace name, or `null` when none is set. No legal name or email. */
  marketplaceName: string | null;
  roles: Array<{ role: string; status: string }>;
  submittedAt: string;
  decidedAt: string;
  decisionReasonCode: string;
}

/**
 * Rejected activations awaiting a possible reopening — the participant still
 * `UNDER_REVIEW`, the latest activation `REJECTED` and not reopened — most
 * recently decided first, bounded, never the reviewer's own participant.
 * `activation:review` is checked first, exactly as for the review queue. Reads
 * only; writes nothing.
 */
export async function listReopenableActivations(
  input: { reviewerAccountId: string },
  deps: ActivationServiceDeps = {},
): Promise<ReopenableActivationEntry[]> {
  const db = deps.db ?? getPrisma();
  const reviewer = await resolveInternalAuthorizationSubject(input.reviewerAccountId, { db });
  const authorization = canReviewParticipantActivation(reviewer);
  if (!isInternallyAuthorized(authorization)) {
    throw new ActivationReviewerNotAuthorizedError([...authorization.reasonCodes]);
  }
  try {
    const participants = await db.marketplaceParticipant.findMany({
      where: { status: "UNDER_REVIEW", NOT: { accountId: input.reviewerAccountId } },
      select: {
        id: true,
        marketplaceName: true,
        roles: { select: { role: true, status: true }, orderBy: { role: "asc" } },
        activations: {
          orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
          take: 1,
          select: { decision: true, reopenedAt: true, submittedAt: true, decidedAt: true, decisionReasonCode: true },
        },
      },
      orderBy: { id: "asc" },
      take: 200,
    });
    return participants
      .flatMap((p) => {
        const latest = p.activations[0];
        if (latest === undefined || latest.decision !== "REJECTED" || latest.reopenedAt !== null) return [];
        if (latest.decidedAt === null || latest.decisionReasonCode === null) return [];
        return [
          {
            participantId: p.id,
            marketplaceName: p.marketplaceName,
            roles: p.roles,
            submittedAt: latest.submittedAt.toISOString(),
            decidedAt: latest.decidedAt.toISOString(),
            decisionReasonCode: latest.decisionReasonCode,
          } satisfies ReopenableActivationEntry,
        ];
      })
      .sort((a, b) => (a.decidedAt < b.decidedAt ? 1 : a.decidedAt > b.decidedAt ? -1 : 0))
      .slice(0, ACTIVATION_REVIEW_QUEUE_LIMIT);
  } catch (error) {
    if (isDomainError(error)) throw error;
    throw new ParticipantPersistenceFailureError("listReopenableActivations", error);
  }
}

// — Internals —

/**
 * The two phase gates, applied to any status this service is about to write.
 *
 * `RESTRICTED`/`SUSPENDED` are checked first and reported with the stronger
 * error: they are not merely a decision this phase declines to make, they have
 * no machine-readable content to write at all.
 */
function assertPhaseWritable(status: ParticipantStatus): void {
  if (requiresRestrictionScope(status)) {
    throw new RestrictionScopeNotAvailableInPhaseError(status);
  }
  if (!isActivationPhaseWritableParticipantStatus(status)) {
    throw new ActivationNotPermittedInPhaseError(status);
  }
}

/**
 * Every approval prerequisite, evaluated together.
 *
 * Reviewer authority is NOT among them — it is settled before this is reached,
 * against persisted entitlement state, and has its own bounded vocabulary.
 *
 * Reads provider readiness; writes none. Profile completeness is derived from
 * the stored markers and gates by 0M.5's own `deriveProfileCompleteness`, never
 * from a second copy of the rule and never from a stored column that does not
 * exist.
 */
/**
 * An activation review may not restore admission a suspension withdrew
 * (Phase 1.15).
 *
 * `participantStatusAfterDecision` answers only what the REVIEW decided, and an
 * approval wrote `ACTIVE` unconditionally. Against an active suspension that was
 * a governed decision undone by an unrelated one, and it left the participant in
 * a state nothing could repair: the suspension row keeps its
 * `activeForParticipantId` marker, so the participant read `ACTIVE`, still
 * carried an ACTIVE suspension, and could never be suspended again because the
 * unique marker was already claimed.
 *
 * REFUSED RATHER THAN RECONCILED. Landing the participant on `SUSPENDED` would
 * have been the other repair, and this phase declines to make it: `0M.8`'s
 * `assertPhaseWritable` deliberately refuses to write `RESTRICTED` or
 * `SUSPENDED` from an activation review at all, and reinterpreting a committed
 * refusal is not something an enforcement phase should do quietly. Refusing the
 * approval reaches the same safety through the authority that already exists —
 * reinstatement is the act that restores admission, with its own actor, reason,
 * and record.
 *
 * Restrictions are deliberately NOT refused here, and Phase 1.16 explains why
 * that is the right shape rather than a gap: a restriction is not a reason to
 * refuse admission, it is a reason the admission comes with something withheld.
 * So the approval succeeds and `reconcileApprovedStatusInTx` then lands the
 * participant at `RESTRICTED`.
 *
 * Phase 1.15 recorded the pre-reconciliation state as "a status/evidence
 * inconsistency worth correcting — but not an enforcement gap, because every
 * Phase 1.15 seam reads the governed restriction ROWS rather than the derived
 * status." That remained true and is now moot on this path. It is worth keeping
 * the reasoning in view: the seams still read rows, and a more accurate status is
 * not a licence to start reading status instead.
 */
/**
 * Apply the standing restriction evidence to an admission just granted
 * (Phase 1.16).
 *
 * Reads a count and writes at most one status. It creates no restriction, lifts
 * none, invents no reason code, and consults no risk score, rate, threshold, or
 * review disposition — the two facts it may read are the participant's status
 * and the number of ACTIVE restriction rows.
 *
 * Uses `0M.R1`'s committed reconciler rather than restating it, asked the
 * question it was written for: an `ACTIVE` participant acquiring its first
 * active restriction becomes `RESTRICTED`. Passing `"ACTIVE"` is honest — the
 * approval granted exactly that, and it is already written. The reconciler is
 * never shown `UNDER_REVIEW`, so its deliberate refusal to move a non-admitted
 * participant stays literally true.
 *
 * Double-guarded on the same count in the same transaction, the identical
 * discipline `reconcileStatusInTx` follows: the count that decides the
 * transition and the count that validates it cannot diverge.
 */
async function reconcileApprovedStatusInTx(
  tx: Prisma.TransactionClient,
  participantId: string,
): Promise<void> {
  const activeRestrictionCount = await tx.participantRestriction.count({
    where: { participantId, status: "ACTIVE" },
  });

  const next = reconcileParticipantStatusForRestrictions({
    currentStatus: "ACTIVE",
    activeRestrictionCount,
  });
  if (next !== "RESTRICTED") return;
  if (!restrictedStatusIsSupported(activeRestrictionCount)) return;
  if (!isValidParticipantTransition("ACTIVE", "RESTRICTED")) return;

  await tx.marketplaceParticipant.update({
    where: { id: participantId },
    data: { status: "RESTRICTED" },
  });
}

async function assertNotSuspended(
  tx: Prisma.TransactionClient,
  participantId: string,
): Promise<void> {
  const suspensions = await tx.participantSuspension.count({
    where: { participantId, status: "ACTIVE" },
  });
  if (suspensions > 0) throw new ParticipantSuspendedError();
}

async function assertApprovable(
  tx: Prisma.TransactionClient,
  participantId: string,
  participantStatus: ParticipantStatus,
): Promise<void> {
  const approval = await readApprovalIn(tx, participantId, participantStatus);
  if (approval.decision !== "ALLOW") {
    throw new ActivationPrerequisitesNotMetError([...approval.refusalCodes]);
  }
}

/** Every approval prerequisite, read and evaluated — the body `assertApprovable` refuses on. */
async function readApprovalIn(
  tx: Prisma.TransactionClient,
  participantId: string,
  participantStatus: ParticipantStatus,
): Promise<ReturnType<typeof evaluateActivationApproval>> {
  const profile = await tx.participantProfile.findUnique({ where: { participantId } });
  const profileComplete =
    profile !== null &&
    deriveProfileCompleteness(
      {
        identityComplete: profile.identityComplete,
        businessStructureComplete: profile.businessStructureComplete,
        representativesComplete: profile.representativesComplete,
        commercialProfileComplete: profile.commercialProfileComplete,
        riskComplete: profile.riskComplete,
        payoutConfigurationComplete: profile.payoutConfigurationComplete,
        documentsComplete: profile.documentsComplete,
      },
      {
        emailVerifiedAt: profile.emailVerifiedAt?.toISOString() ?? null,
        termsAcceptedAt: profile.termsAcceptedAt?.toISOString() ?? null,
        termsVersion: profile.termsVersion,
      },
    ) === "COMPLETE";

  const roles = await tx.marketplaceRoleAssignment.findMany({
    where: { participantId },
    orderBy: { role: "asc" },
  });

  /* — Phase 1.3 prerequisites —
   *
   * Both are READ here and SUPPLIED to the evaluator, which stays pure. An
   * activatable role that has not accepted the current terms, or a participant
   * with no reachable support contact, is refused with its own bounded code.
   *
   * The acceptance requirement is derived from the roles actually held, so a
   * seller-only participant is never asked to undertake promoter obligations.
   * A deployment with no ACTIVE policy leaves every required audience
   * outstanding — which fails closed, exactly as an unconfigured control should. */
  const activatableRoles = roles
    .filter((r) => r.status !== "REVOKED")
    .map((r) => r.role);

  const activePolicy = await getActiveMarketplacePolicyVersionIn(
    tx,
    MONACADO_MARKETPLACE_POLICY_ID,
  );
  const outstandingPolicyAudiences =
    activePolicy === null
      ? requiredAcceptanceAudiences(activatableRoles)
      : await outstandingAcceptanceAudiences(tx, {
          participantId,
          policyId: activePolicy.policyId,
          policyVersion: activePolicy.policyVersion,
          roles: activatableRoles,
        });

  const hasVerifiedSupportContact = await hasUsableSupportContactIn(tx, participantId);

  return evaluateActivationApproval({
    participantStatus,
    profileComplete,
    roles: roles.map((r) => ({
      role: r.role as "SELLER" | "PROMOTER" | "BUYER",
      status: r.status as RoleAssignmentStatus,
    })),
    outstandingPolicyAudiences,
    hasVerifiedSupportContact,
  });
}

/** Move each role through `next`, honouring the 0M.1 role transition table. */
async function advanceRoles(
  tx: Prisma.TransactionClient,
  participantId: string,
  next: (current: RoleAssignmentStatus) => RoleAssignmentStatus | null,
  activatedAt: Date | null,
): Promise<void> {
  const roles = await tx.marketplaceRoleAssignment.findMany({ where: { participantId } });
  for (const role of roles) {
    const from = role.status as RoleAssignmentStatus;
    const to = next(from);
    if (to === null || !isValidRoleAssignmentTransition(from, to)) continue;
    await tx.marketplaceRoleAssignment.update({
      where: { id: role.id },
      data: {
        status: to,
        ...(to === "ACTIVE" && activatedAt !== null ? { activatedAt } : {}),
      },
    });
  }
}

/** Materialize the subject `canSubmitActivation` takes, from persisted state. */
async function materializeSubjectInTx(tx: Prisma.TransactionClient, accountId: string) {
  const account = await tx.account.findUnique({ where: { id: accountId } });
  const participant = await tx.marketplaceParticipant.findUnique({ where: { accountId } });
  const roles =
    participant === null
      ? []
      : await tx.marketplaceRoleAssignment.findMany({
          where: { participantId: participant.id },
          orderBy: { role: "asc" },
        });
  const entitlements = await tx.accountEntitlement.findMany({
    where: { accountId, status: "ACTIVE" },
    orderBy: { capability: "asc" },
  });

  return toMarketplaceSubject({
    account,
    participant,
    roles,
    internalCapabilities: entitlements.map((e) => e.capability),
  });
}

async function readActivationSnapshotInTx(
  tx: Prisma.TransactionClient,
  participantId: string,
  activationId: string,
): Promise<ActivationSnapshot> {
  const participant = await tx.marketplaceParticipant.findUnique({ where: { id: participantId } });
  if (participant === null) throw new ParticipantNotFoundError();

  const row = await tx.participantActivation.findUnique({ where: { id: activationId } });
  if (row === null) throw new ActivationNotSubmittedError();

  return {
    participantStatus: participant.status as ParticipantStatus,
    activation: activationRowToRecord(row),
  };
}
