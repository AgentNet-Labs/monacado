/**
 * Commercial Policy activation reconciliation (Phase 1.46G) — SERVER ONLY.
 *
 * Processes the durable intents that `activateCommercialPolicyVersion` writes
 * in its own transaction. Each intent asks for one thing: re-evaluate every
 * promoted Listing under the terms now in force, so a conflict a policy change
 * created (`C > W`, `W < 0`, Contract §20.4) is recorded with its Seller notice
 * without waiting for a commitment attempt. Transactions are refused by the
 * gate immediately regardless; this makes the state durable and visible.
 *
 * What it reuses, unchanged:
 *   - `evaluatePromotedListingAvailability` (1.46E) for each Listing: the
 *     commerce gate, the durable record, the idempotent Seller notice, the
 *     Product lock. There is no second eligibility authority here.
 *   - the checkout policy resolution every gate caller uses
 *     (`MONACADO_CHECKOUT_POLICY_ID` → the ACTIVE version).
 *
 * What it never does:
 *   - change `P`, `C`, or `W`;
 *   - clear a conflict because the policy changed (ruling R1). The evaluation
 *     clears only rows whose Offer version can no longer govern;
 *   - run inside, or roll back, the activation transaction.
 *
 * Retry policy (owner policy, 2026-12-05): a commercial-rule failure is not
 * an error here; it is recorded on the Listing with its Seller notice, and the
 * intent completes. A transient communication failure (or an interrupted
 * claim) earns exactly ONE automatic retry. Configuration, schema, business
 * rule and unclassified failures, and a failed retry, are terminal: FAILED,
 * surfaced to operators by the scheduled route, recoverable only by an
 * operator holding `commercial-policy:govern`.
 *
 * Reliability: a bounded lease claim (conditional update, so concurrent workers
 * take an intent at most once at a time); an expired lease is reclaimed, and
 * that reclaim is the one retry. Completion is guarded by
 * the claim's lock token, so a worker whose lease was taken over cannot
 * overwrite the new owner's outcome. Every evaluation is idempotent, so a
 * repeated or overlapping sweep converges on the same rows and notices.
 *
 * Recovery: an operator holding `commercial-policy:govern` may return a FAILED
 * intent to RETRYABLE; each decision is an immutable recovery row.
 */

import "../server-only";
import { randomBytes } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { CROCKFORD_ALPHABET } from "../../contracts/capsule/identity";
import { CommercialPolicyId } from "../../contracts/marketplace/commercial-policy";
import {
  canGovernCommercialPolicy,
  isInternallyAuthorized,
} from "../../contracts/account/internal-authorization";
import { resolveInternalAuthorizationSubject } from "../account/internal-authorization-service";
import { getPrisma } from "../db/client";
import { getEffectiveWholesaleAcquisitionPolicy } from "./commercial-policy-service";
import { CommercialPolicyNotFoundError, NoActiveCommercialPolicyError } from "./commercial-policy-errors";
import {
  evaluatePromotedListingAvailability,
  listPromotedListingsForAvailability,
} from "./promoted-listing-service";

type Db = ReturnType<typeof getPrisma> | PrismaClient;

// — Vocabulary —

export const COMMERCIAL_POLICY_RECONCILIATION_STATUSES = [
  "PENDING",
  "PROCESSING",
  "RETRYABLE",
  "COMPLETED",
  "FAILED",
] as const;
export type CommercialPolicyReconciliationStatus = (typeof COMMERCIAL_POLICY_RECONCILIATION_STATUSES)[number];

export const COMMERCIAL_POLICY_RECONCILIATION_DISPOSITIONS = ["SWEPT", "NOT_CHECKOUT_POLICY"] as const;

/** Fixed codes and summaries: nothing from a raw error ever reaches the row. */
export const COMMERCIAL_POLICY_RECONCILIATION_ERRORS = {
  CHECKOUT_POLICY_UNCONFIGURED: "The worker has no valid checkout policy id configured.",
  CHECKOUT_POLICY_NOT_ACTIVE: "The checkout policy has no ACTIVE version.",
  LISTING_EVALUATION_FAILED: "A promoted Listing evaluation failed to communicate with the database.",
  SWEEP_FAILED: "The sweep could not reach the database.",
  LISTING_EVALUATION_REJECTED: "A promoted Listing evaluation failed for a reason a retry cannot change.",
  SWEEP_REJECTED: "The sweep failed for a reason a retry cannot change.",
  LEASE_EXPIRED: "The claim's lease expired after the final attempt.",
} as const;
export type CommercialPolicyReconciliationErrorCode = keyof typeof COMMERCIAL_POLICY_RECONCILIATION_ERRORS;

/**
 * The only codes that earn the single automatic retry: a transient
 * communication failure (owner policy, 2026-12-05). Everything else
 * (configuration, schema, business rule, or an unclassified error) goes to
 * FAILED on the attempt that found it, raises the operator alert, and waits
 * for governed recovery. A commercial-rule failure is never an error here at
 * all: it is the Listing's recorded unavailability and Seller notice, and the
 * intent completes.
 */
export const TRANSIENT_RECONCILIATION_ERROR_CODES: ReadonlySet<CommercialPolicyReconciliationErrorCode> = new Set([
  "SWEEP_FAILED",
  "LISTING_EVALUATION_FAILED",
]);

/** Prisma codes for a lost, refused, timed-out, or conflicting database exchange. */
const TRANSIENT_PRISMA_CODES = new Set(["P1001", "P1002", "P1008", "P1017", "P2024", "P2028", "P2034"]);
/** MySQL deadlock (1213) and lock-wait timeout (1205), as a raw query reports them. */
const TRANSIENT_MYSQL_CODES = new Set(["1213", "1205"]);

/**
 * Whether `error`, or a cause it carries (domain errors retain the driver error
 * as a non-enumerable `internalCause`), is a transient communication failure.
 * Unrecognised errors are not: they are never retried automatically.
 */
export function isTransientCommunicationFailure(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 6 && current !== null && typeof current === "object"; depth += 1) {
    if (current instanceof Prisma.PrismaClientInitializationError) return true;
    if (current instanceof Prisma.PrismaClientKnownRequestError) {
      if (TRANSIENT_PRISMA_CODES.has(current.code)) return true;
      const mysql = (current.meta as { code?: unknown } | undefined)?.code;
      if (current.code === "P2010" && typeof mysql === "string" && TRANSIENT_MYSQL_CODES.has(mysql)) return true;
      return false;
    }
    const next = (current as { internalCause?: unknown; cause?: unknown });
    current = next.internalCause ?? next.cause;
  }
  return false;
}

/**
 * Whether `MONACADO_CHECKOUT_POLICY_ID` in `env` is present and well formed.
 * A format check only: whether the policy has an ACTIVE version is the
 * worker's question, answered from the database.
 */
export function isCheckoutPolicyConfigured(env: Record<string, string | undefined>): boolean {
  return CommercialPolicyId.safeParse(env.MONACADO_CHECKOUT_POLICY_ID ?? "").success;
}

/** The first attempt and exactly one automatic retry (owner policy, 2026-12-05). */
export const MAX_RECONCILIATION_ATTEMPTS = 2;
export const DEFAULT_RECONCILIATION_LEASE_SECONDS = 15 * 60;
const BASE_RETRY_DELAY_SECONDS = 60;
const MAX_RETRY_DELAY_SECONDS = 60 * 60;
const MAX_ITEMS_PER_RUN = 50;

/** 60 s, 120 s, 240 s, … capped at one hour. With one retry, only the first step (60 s) is reached. */
export function reconciliationRetryDelaySeconds(attempt: number): number {
  return Math.min(BASE_RETRY_DELAY_SECONDS * 2 ** Math.max(0, attempt - 1), MAX_RETRY_DELAY_SECONDS);
}

// — Errors —

export class CommercialPolicyReconciliationActorNotAuthorizedError extends Error {
  readonly code = "COMMERCIAL_POLICY_RECONCILIATION_NOT_AUTHORIZED" as const;
  constructor(readonly reasonCodes: readonly string[]) {
    super("The actor may not govern Commercial Policy reconciliation");
    this.name = "CommercialPolicyReconciliationActorNotAuthorizedError";
  }
}

export class CommercialPolicyReconciliationNotFoundError extends Error {
  readonly code = "COMMERCIAL_POLICY_RECONCILIATION_NOT_FOUND" as const;
  constructor() {
    super("No such Commercial Policy reconciliation");
    this.name = "CommercialPolicyReconciliationNotFoundError";
  }
}

export class CommercialPolicyReconciliationNotRecoverableError extends Error {
  readonly code = "COMMERCIAL_POLICY_RECONCILIATION_NOT_RECOVERABLE" as const;
  constructor(readonly status: string) {
    super("Only a FAILED reconciliation can be recovered");
    this.name = "CommercialPolicyReconciliationNotRecoverableError";
  }
}

export class InvalidCommercialPolicyReconciliationInputError extends Error {
  readonly code = "INVALID_COMMERCIAL_POLICY_RECONCILIATION_INPUT" as const;
  constructor(readonly fields: readonly string[]) {
    super("Invalid Commercial Policy reconciliation input");
    this.name = "InvalidCommercialPolicyReconciliationInputError";
  }
}

// — Worker —

export interface CommercialPolicyReconciliationWorkerDeps {
  db?: Db;
  /** Supplies `MONACADO_CHECKOUT_POLICY_ID`, as for every gate caller. */
  env?: Record<string, string | undefined>;
  /** Every instant the worker uses; read once per step. */
  clock?: () => Date;
  leaseSeconds?: number;
  lockToken?: () => string;
}

export type ReconciliationItemOutcome =
  | "COMPLETED"
  | "RETRY_SCHEDULED"
  | "FAILED"
  | "LEASE_EXPIRED_FAILED"
  | "CLAIM_LOST";

export interface ReconciliationItemResult {
  reconciliationId: string;
  policyId: string;
  policyVersion: string;
  attempt: number;
  outcome: ReconciliationItemOutcome;
  disposition: "SWEPT" | "NOT_CHECKOUT_POLICY" | null;
  errorCode: CommercialPolicyReconciliationErrorCode | null;
  listingsExamined: number;
  listingsRecorded: number;
  listingsFailed: number;
}

export interface ReconciliationRunResult {
  claimed: number;
  items: ReconciliationItemResult[];
}

const opaque = (n = 26): string => {
  const bytes = randomBytes(n);
  let out = "";
  for (let i = 0; i < n; i += 1) out += CROCKFORD_ALPHABET[bytes[i]! % CROCKFORD_ALPHABET.length];
  return out;
};

const plusSeconds = (at: Date, seconds: number): Date => new Date(at.getTime() + seconds * 1_000);

type SweepOutcome =
  | { ok: true; disposition: "SWEPT" | "NOT_CHECKOUT_POLICY"; examined: number; recorded: number; failed: 0 }
  | { ok: false; code: CommercialPolicyReconciliationErrorCode; examined: number; recorded: number; failed: number };

/** One sweep under the checkout policy now in force. Never throws. */
async function sweep(
  db: Db,
  intent: { policyId: string },
  env: Record<string, string | undefined>,
  at: Date,
): Promise<SweepOutcome> {
  const checkout = CommercialPolicyId.safeParse(env.MONACADO_CHECKOUT_POLICY_ID ?? "");
  if (!checkout.success) return { ok: false, code: "CHECKOUT_POLICY_UNCONFIGURED", examined: 0, recorded: 0, failed: 0 };
  /* The configured policy is resolved BEFORE deciding the intent is not ours:
     a configuration naming a policy that does not exist, or has no ACTIVE
     version, is an error, never a silent NOT_CHECKOUT_POLICY completion. */
  let policy;
  try {
    policy = await getEffectiveWholesaleAcquisitionPolicy(checkout.data, { db: db as ReturnType<typeof getPrisma> });
  } catch (error) {
    if (error instanceof NoActiveCommercialPolicyError || error instanceof CommercialPolicyNotFoundError) {
      return { ok: false, code: "CHECKOUT_POLICY_NOT_ACTIVE", examined: 0, recorded: 0, failed: 0 };
    }
    return { ok: false, code: isTransientCommunicationFailure(error) ? "SWEEP_FAILED" : "SWEEP_REJECTED", examined: 0, recorded: 0, failed: 0 };
  }
  /* An activation of a policy checkout does not price under changes no gate
     answer: nothing to evaluate. */
  if (intent.policyId !== checkout.data) {
    return { ok: true, disposition: "NOT_CHECKOUT_POLICY", examined: 0, recorded: 0, failed: 0 };
  }
  let listingIds: string[];
  try {
    listingIds = await listPromotedListingsForAvailability(db as ReturnType<typeof getPrisma>);
  } catch (error) {
    return { ok: false, code: isTransientCommunicationFailure(error) ? "SWEEP_FAILED" : "SWEEP_REJECTED", examined: 0, recorded: 0, failed: 0 };
  }
  let recorded = 0;
  let failed = 0;
  let rejected = 0;
  const iso = at.toISOString();
  for (const internalListingId of listingIds) {
    try {
      const result = await evaluatePromotedListingAvailability(
        { internalListingId, at: iso },
        { db: db as ReturnType<typeof getPrisma>, policy },
      );
      if (result.recorded) recorded += 1;
    } catch (error) {
      /* One Listing's failure never stops the rest. Every evaluation already
         done is idempotent, so a retry (if earned) converges. */
      failed += 1;
      if (!isTransientCommunicationFailure(error)) rejected += 1;
    }
  }
  if (rejected > 0) return { ok: false, code: "LISTING_EVALUATION_REJECTED", examined: listingIds.length, recorded, failed };
  if (failed > 0) return { ok: false, code: "LISTING_EVALUATION_FAILED", examined: listingIds.length, recorded, failed };
  return { ok: true, disposition: "SWEPT", examined: listingIds.length, recorded, failed: 0 };
}

/**
 * Claim and process due reconciliation intents, at most `maxItems` (1–50).
 * Bounded and one-shot: it returns when nothing more is due or the bound is
 * reached. Safe to run concurrently with itself.
 *
 * `claimUntil`, when given, is the last instant (by `clock`) at which a new
 * intent may be claimed: a time-boxed caller (the scheduled route) stops
 * taking work while it still has time to finish what it holds. An intent
 * already claimed always runs to its outcome.
 */
export async function processCommercialPolicyReconciliations(
  input: { maxItems?: number; claimUntil?: Date } = {},
  deps: CommercialPolicyReconciliationWorkerDeps = {},
): Promise<ReconciliationRunResult> {
  const db = deps.db ?? getPrisma();
  const env = deps.env ?? process.env;
  const clock = deps.clock ?? (() => new Date());
  const leaseSeconds = deps.leaseSeconds ?? DEFAULT_RECONCILIATION_LEASE_SECONDS;
  const nextLockToken = deps.lockToken ?? (() => `mon:lock:${opaque()}`);
  const maxItems = Math.min(Math.max(1, Math.trunc(input.maxItems ?? 10)), MAX_ITEMS_PER_RUN);
  if (!Number.isFinite(leaseSeconds) || leaseSeconds < 60 || leaseSeconds > 3_600) {
    throw new InvalidCommercialPolicyReconciliationInputError(["leaseSeconds"]);
  }

  const items: ReconciliationItemResult[] = [];
  let claimed = 0;
  const skip = new Set<string>();

  while (claimed < maxItems) {
    const now = clock();
    if (input.claimUntil !== undefined && now.getTime() > input.claimUntil.getTime()) break;
    const candidate = await db.commercialPolicyReconciliation.findFirst({
      where: {
        id: { notIn: [...skip] },
        OR: [
          { status: { in: ["PENDING", "RETRYABLE"] }, availableAt: { lte: now } },
          { status: "PROCESSING", leaseExpiresAt: { lte: now } },
        ],
      },
      orderBy: [{ availableAt: "asc" }, { id: "asc" }],
    });
    if (candidate === null) break;
    skip.add(candidate.id);

    const base = {
      reconciliationId: candidate.id,
      policyId: candidate.policyId,
      policyVersion: candidate.policyVersion,
    };

    /* An expired claim on the final attempt: no attempts remain. */
    if (candidate.status === "PROCESSING" && candidate.attemptCount >= MAX_RECONCILIATION_ATTEMPTS) {
      const failed = await db.commercialPolicyReconciliation.updateMany({
        where: { id: candidate.id, status: "PROCESSING", lockToken: candidate.lockToken },
        data: {
          status: "FAILED",
          lockToken: null,
          leaseExpiresAt: null,
          lastErrorCode: "LEASE_EXPIRED",
          lastErrorSummary: COMMERCIAL_POLICY_RECONCILIATION_ERRORS.LEASE_EXPIRED,
        },
      });
      if (failed.count === 1) {
        items.push({
          ...base,
          attempt: candidate.attemptCount,
          outcome: "LEASE_EXPIRED_FAILED",
          disposition: null,
          errorCode: "LEASE_EXPIRED",
          listingsExamined: 0,
          listingsRecorded: 0,
          listingsFailed: 0,
        });
      }
      continue;
    }

    /* Claim: conditional on exactly the state just read, so of two workers
       racing for the same intent only one update matches. */
    const lockToken = nextLockToken();
    const attempt = candidate.attemptCount + 1;
    const claim = await db.commercialPolicyReconciliation.updateMany({
      where: {
        id: candidate.id,
        status: candidate.status,
        attemptCount: candidate.attemptCount,
        lockToken: candidate.lockToken,
      },
      data: {
        status: "PROCESSING",
        lockToken,
        leaseExpiresAt: plusSeconds(now, leaseSeconds),
        attemptCount: attempt,
      },
    });
    if (claim.count !== 1) continue;
    claimed += 1;

    const at = clock();
    const result = await sweep(db, candidate, env, at);
    const finishedAt = clock();
    const counts = { listingsExamined: result.examined, listingsRecorded: result.recorded, listingsFailed: result.failed };

    let outcome: ReconciliationItemOutcome;
    let data;
    if (result.ok) {
      outcome = "COMPLETED";
      data = {
        status: "COMPLETED",
        disposition: result.disposition,
        completedAt: finishedAt,
        lastErrorCode: null,
        lastErrorSummary: null,
      };
    } else if (attempt >= MAX_RECONCILIATION_ATTEMPTS || !TRANSIENT_RECONCILIATION_ERROR_CODES.has(result.code)) {
      outcome = "FAILED";
      data = {
        status: "FAILED",
        lastErrorCode: result.code,
        lastErrorSummary: COMMERCIAL_POLICY_RECONCILIATION_ERRORS[result.code],
      };
    } else {
      outcome = "RETRY_SCHEDULED";
      data = {
        status: "RETRYABLE",
        availableAt: plusSeconds(finishedAt, reconciliationRetryDelaySeconds(attempt)),
        lastErrorCode: result.code,
        lastErrorSummary: COMMERCIAL_POLICY_RECONCILIATION_ERRORS[result.code],
      };
    }
    /* Guarded by this claim's token: if the lease expired and another worker
       took the intent over, this outcome is not ours to write. */
    const finished = await db.commercialPolicyReconciliation.updateMany({
      where: { id: candidate.id, status: "PROCESSING", lockToken },
      data: { ...data, ...counts, lockToken: null, leaseExpiresAt: null },
    });
    items.push({
      ...base,
      attempt,
      outcome: finished.count === 1 ? outcome : "CLAIM_LOST",
      disposition: result.ok ? result.disposition : null,
      errorCode: result.ok ? null : result.code,
      ...counts,
    });
  }
  return { claimed, items };
}

// — Operator: status and recovery —

async function assertGovernor(db: Db, actingAccountId: string): Promise<void> {
  const subject = await resolveInternalAuthorizationSubject(actingAccountId, { db: db as ReturnType<typeof getPrisma> });
  const decision = canGovernCommercialPolicy(subject);
  if (!isInternallyAuthorized(decision)) {
    throw new CommercialPolicyReconciliationActorNotAuthorizedError([...decision.reasonCodes]);
  }
}

export interface CommercialPolicyReconciliationView {
  reconciliationId: string;
  policyId: string;
  policyVersion: string;
  requestedAt: string;
  status: CommercialPolicyReconciliationStatus;
  attemptCount: number;
  availableAt: string;
  leaseExpiresAt: string | null;
  disposition: string | null;
  completedAt: string | null;
  listingsExamined: number;
  listingsRecorded: number;
  listingsFailed: number;
  lastErrorCode: string | null;
  recoveries: number;
}

/**
 * The newest reconciliations, optionally of given statuses (at most 100).
 * Authorized before any read.
 */
export async function listCommercialPolicyReconciliations(
  input: { actingAccountId: string; statuses?: readonly CommercialPolicyReconciliationStatus[]; limit?: number },
  deps: { db?: Db } = {},
): Promise<CommercialPolicyReconciliationView[]> {
  const db = deps.db ?? getPrisma();
  await assertGovernor(db, input.actingAccountId);
  const limit = Math.min(Math.max(1, Math.trunc(input.limit ?? 20)), 100);
  const rows = await db.commercialPolicyReconciliation.findMany({
    where: input.statuses && input.statuses.length > 0 ? { status: { in: [...input.statuses] } } : {},
    orderBy: [{ requestedAt: "desc" }, { id: "asc" }],
    take: limit,
    include: { _count: { select: { recoveries: true } } },
  });
  return rows.map((r) => ({
    reconciliationId: r.id,
    policyId: r.policyId,
    policyVersion: r.policyVersion,
    requestedAt: r.requestedAt.toISOString(),
    status: r.status as CommercialPolicyReconciliationStatus,
    attemptCount: r.attemptCount,
    availableAt: r.availableAt.toISOString(),
    leaseExpiresAt: r.leaseExpiresAt?.toISOString() ?? null,
    disposition: r.disposition,
    completedAt: r.completedAt?.toISOString() ?? null,
    listingsExamined: r.listingsExamined,
    listingsRecorded: r.listingsRecorded,
    listingsFailed: r.listingsFailed,
    lastErrorCode: r.lastErrorCode,
    recoveries: r._count.recoveries,
  }));
}

// — Operator report (Phase 1.46G final closure) —

export const RECONCILIATION_REPORT_CATEGORIES = ["COMMERCIAL", "TECHNICAL"] as const;
export type ReconciliationReportCategory = (typeof RECONCILIATION_REPORT_CATEGORIES)[number];
/** OPEN: a recorded commercial conflict. FAILED / RETRYABLE: a reconciliation. */
export const RECONCILIATION_REPORT_STATUSES = ["OPEN", "FAILED", "RETRYABLE"] as const;
export type ReconciliationReportStatus = (typeof RECONCILIATION_REPORT_STATUSES)[number];

export interface ReconciliationReportRow {
  category: ReconciliationReportCategory;
  /** A fixed code: a §20.4 conflict reason, or a reconciliation error code. */
  reasonCode: string;
  status: ReconciliationReportStatus;
  /** Who must act: the Seller (commercial terms), Monacado (terminal technical failure), or nobody yet (the automatic retry is pending). */
  actionRequired: "SELLER" | "MONACADO_OPERATOR" | "NONE";
  /** The commercial-unavailability record, or the reconciliation. Opaque. */
  recordId: string;
  sellerParticipantId: string | null;
  offerRef: string | null;
  offerVersion: string | null;
  listingRef: string | null;
  policyId: string | null;
  policyVersion: string | null;
  /** When the condition was first recorded: the conflict's detection, or the reconciliation's request. */
  firstRecordedAt: string;
  /** Last state change of a reconciliation; for a conflict, its detection. */
  lastChangedAt: string;
  ageDays: number;
}

/**
 * Unresolved commercial conflicts and technical reconciliation failures, on
 * demand, oldest first (at most 500). Read-only, authorized
 * (`commercial-policy:govern`) before any read, and free of private
 * economics: codes, identifiers, and dates only. Nothing is sent anywhere.
 */
export async function listUnresolvedReconciliationFailures(
  input: {
    actingAccountId: string;
    at: string;
    categories?: readonly ReconciliationReportCategory[];
    statuses?: readonly ReconciliationReportStatus[];
    sellerParticipantId?: string;
    minAgeDays?: number;
    limit?: number;
  },
  deps: { db?: Db } = {},
): Promise<ReconciliationReportRow[]> {
  const db = deps.db ?? getPrisma();
  await assertGovernor(db, input.actingAccountId);
  const at = new Date(input.at);
  if (Number.isNaN(at.getTime())) throw new InvalidCommercialPolicyReconciliationInputError(["at"]);
  const limit = Math.min(Math.max(1, Math.trunc(input.limit ?? 100)), 500);
  const minAgeDays = Math.max(0, input.minAgeDays ?? 0);
  const recordedBy = new Date(at.getTime() - minAgeDays * 86_400_000);
  const wantCategory = (c: ReconciliationReportCategory) => !input.categories?.length || input.categories.includes(c);
  const wantStatus = (s: ReconciliationReportStatus) => !input.statuses?.length || input.statuses.includes(s);
  const ageDays = (from: Date) => Math.max(0, Math.floor((at.getTime() - from.getTime()) / 86_400_000));
  const rows: ReconciliationReportRow[] = [];

  if (wantCategory("COMMERCIAL") && wantStatus("OPEN")) {
    const conflicts = await db.promotedListingCommercialUnavailability.findMany({
      where: {
        clearedAt: null,
        detectedAt: { lte: recordedBy },
        ...(input.sellerParticipantId === undefined ? {} : { sellerParticipantId: input.sellerParticipantId }),
      },
      orderBy: [{ detectedAt: "asc" }, { id: "asc" }],
      take: limit,
      include: { listing: { select: { listingRef: true } } },
    });
    const offers = new Map(
      (await db.offer.findMany({
        where: { internalOfferId: { in: [...new Set(conflicts.map((c) => c.internalOfferId))] } },
        select: { internalOfferId: true, offerRef: true },
      })).map((o) => [o.internalOfferId, o.offerRef]),
    );
    for (const c of conflicts) {
      rows.push({
        category: "COMMERCIAL",
        reasonCode: c.reasonCode,
        status: "OPEN",
        actionRequired: "SELLER",
        recordId: c.id,
        sellerParticipantId: c.sellerParticipantId,
        offerRef: offers.get(c.internalOfferId) ?? null,
        offerVersion: c.offerSourceRecordVersion,
        listingRef: c.listing.listingRef,
        policyId: c.commercialPolicyId,
        policyVersion: c.commercialPolicyVersion,
        firstRecordedAt: c.detectedAt.toISOString(),
        lastChangedAt: c.detectedAt.toISOString(),
        ageDays: ageDays(c.detectedAt),
      });
    }
  }

  const technicalStatuses = (["FAILED", "RETRYABLE"] as const).filter(wantStatus);
  if (wantCategory("TECHNICAL") && technicalStatuses.length > 0 && input.sellerParticipantId === undefined) {
    const failures = await db.commercialPolicyReconciliation.findMany({
      where: { status: { in: [...technicalStatuses] }, requestedAt: { lte: recordedBy } },
      orderBy: [{ requestedAt: "asc" }, { id: "asc" }],
      take: limit,
    });
    for (const f of failures) {
      rows.push({
        category: "TECHNICAL",
        reasonCode: f.lastErrorCode ?? "UNKNOWN",
        status: f.status as "FAILED" | "RETRYABLE",
        actionRequired: f.status === "FAILED" ? "MONACADO_OPERATOR" : "NONE",
        recordId: f.id,
        sellerParticipantId: null,
        offerRef: null,
        offerVersion: null,
        listingRef: null,
        policyId: f.policyId,
        policyVersion: f.policyVersion,
        firstRecordedAt: f.requestedAt.toISOString(),
        lastChangedAt: f.updatedAt.toISOString(),
        ageDays: ageDays(f.requestedAt),
      });
    }
  }

  return rows
    .sort((a, b) => a.firstRecordedAt.localeCompare(b.firstRecordedAt) || a.recordId.localeCompare(b.recordId))
    .slice(0, limit);
}

const REASON_CODE_RE = /^[A-Z][A-Z0-9_]{1,63}$/;

/**
 * Return a FAILED reconciliation to RETRYABLE, due at `at`, with a fresh
 * attempt budget. Authorized before any read; the decision and the state it
 * was made against are recorded immutably in the same transaction.
 */
export async function recoverCommercialPolicyReconciliation(
  input: { reconciliationId: string; actingAccountId: string; reasonCode: string; at: string },
  deps: { db?: Db; recoveryId?: () => string } = {},
): Promise<{ recoveryId: string; reconciliationId: string; status: "RETRYABLE" }> {
  const at = new Date(input.at);
  const invalid: string[] = [];
  if (!REASON_CODE_RE.test(input.reasonCode)) invalid.push("reasonCode");
  if (Number.isNaN(at.getTime())) invalid.push("at");
  if (!input.reconciliationId.startsWith("mon:cprc:")) invalid.push("reconciliationId");
  if (invalid.length > 0) throw new InvalidCommercialPolicyReconciliationInputError(invalid);

  const db = deps.db ?? getPrisma();
  await assertGovernor(db, input.actingAccountId);
  const recoveryId = (deps.recoveryId ?? (() => `mon:cprr:${opaque()}`))();

  return await db.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ status: string; attemptCount: number; lastErrorCode: string | null }>>`
      SELECT status, attemptCount, lastErrorCode FROM CommercialPolicyReconciliation
      WHERE id = ${input.reconciliationId} FOR UPDATE`;
    const row = locked[0];
    if (row === undefined) throw new CommercialPolicyReconciliationNotFoundError();
    if (row.status !== "FAILED") throw new CommercialPolicyReconciliationNotRecoverableError(row.status);
    await tx.commercialPolicyReconciliationRecovery.create({
      data: {
        id: recoveryId,
        reconciliationId: input.reconciliationId,
        decidedByAccountId: input.actingAccountId,
        decidedAt: at,
        reasonCode: input.reasonCode,
        priorStatus: row.status,
        priorAttemptCount: Number(row.attemptCount),
        priorErrorCode: row.lastErrorCode,
      },
    });
    await tx.commercialPolicyReconciliation.update({
      where: { id: input.reconciliationId },
      data: { status: "RETRYABLE", attemptCount: 0, availableAt: at },
    });
    return { recoveryId, reconciliationId: input.reconciliationId, status: "RETRYABLE" as const };
  });
}
