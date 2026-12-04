/**
 * The Market Eligibility Policy service (Contract §8.1, §28; G1-M) — SERVER ONLY.
 *
 * Records immutable DRAFT versions, activates one under a governed act, and
 * reads the active version for the deterministic evaluator in
 * `contracts/marketplace/market-eligibility.ts`.
 *
 * Authority: recording and activating both require an active
 * `marketplace-policy:govern` entitlement — §28 places this policy under the
 * Marketplace Policy's discipline. Checked before anything is read or written,
 * so an unauthorized activation can never retire the standing version on its
 * way to a refusal (the Phase 1.20 lesson from the risk policy).
 *
 * The reader recomputes the content hash. A row whose content no longer
 * matches is reported as INTEGRITY_FAILURE, which the evaluator denies.
 */

import "../server-only";
import type { Prisma } from "@prisma/client";
import { canonicalHash } from "../../contracts/integrity/hash";
import {
  canGovernMarketplacePolicy,
  isInternallyAuthorized,
} from "../../contracts/account/internal-authorization";
import {
  MarketEligibilityPolicyContent,
  normalizeMarketEligibilityContent,
  type MarketEligibilityPolicyState,
} from "../../contracts/marketplace/market-eligibility";
import { resolveInternalAuthorizationSubject } from "../account/internal-authorization-service";
import { getPrisma } from "../db/client";

type Db = ReturnType<typeof getPrisma>;
type Tx = Db | Prisma.TransactionClient;

export interface MarketEligibilityDeps {
  db?: Db;
}

/** The single policy's identity. An identifier only — it encodes no rule. */
export const MARKET_ELIGIBILITY_POLICY_ID = "mon:mepol:MARKETPLACE";

export class MarketEligibilityPolicyError extends Error {
  constructor(
    readonly code:
      | "INVALID_INPUT"
      | "ACTOR_NOT_AUTHORIZED"
      | "VERSION_EXISTS"
      | "VERSION_NOT_FOUND"
      | "VERSION_RETIRED"
      | "VERSION_INTEGRITY_FAILURE",
    message: string,
  ) {
    super(message);
    this.name = "MarketEligibilityPolicyError";
  }
}

const POLICY_VERSION_RE = /^[0-9]+\.[0-9]+\.[0-9]+$/;

async function assertGovernAuthority(db: Tx, accountId: string): Promise<void> {
  const subject = await resolveInternalAuthorizationSubject(accountId, { db: db as Db });
  if (!isInternallyAuthorized(canGovernMarketplacePolicy(subject))) {
    throw new MarketEligibilityPolicyError("ACTOR_NOT_AUTHORIZED", "That account may not govern market eligibility");
  }
}

export interface MarketEligibilityVersionRecord {
  policyId: string;
  policyVersion: string;
  status: "DRAFT" | "ACTIVE" | "RETIRED";
  content: MarketEligibilityPolicyContent;
  contentHash: string;
  basis: string;
  recordedByAccountId: string;
  recordedAt: string;
  activatedAt: string | null;
  activatedByAccountId: string | null;
}

type Row = Prisma.MarketEligibilityPolicyVersionRowGetPayload<object>;

function verifiedContent(row: Row): MarketEligibilityPolicyContent | null {
  const parsed = MarketEligibilityPolicyContent.safeParse(row.content);
  if (!parsed.success) return null;
  const normalized = normalizeMarketEligibilityContent(parsed.data);
  return canonicalHash(normalized) === row.contentHash && canonicalHash(row.content) === row.contentHash
    ? normalized
    : null;
}

function toRecord(row: Row): MarketEligibilityVersionRecord {
  const content = verifiedContent(row);
  if (content === null) {
    throw new MarketEligibilityPolicyError("VERSION_INTEGRITY_FAILURE", "Stored content does not match its hash");
  }
  return {
    policyId: row.policyId,
    policyVersion: row.policyVersion,
    status: row.status as MarketEligibilityVersionRecord["status"],
    content,
    contentHash: row.contentHash,
    basis: row.basis,
    recordedByAccountId: row.recordedByAccountId,
    recordedAt: row.recordedAt.toISOString(),
    activatedAt: row.activatedAt?.toISOString() ?? null,
    activatedByAccountId: row.activatedByAccountId,
  };
}

/** Record one immutable DRAFT version. Activation is a separate act. */
export async function recordMarketEligibilityPolicyVersion(
  input: {
    policyVersion: string;
    content: unknown;
    basis: string;
    recordedByAccountId: string;
    recordedAt: string;
  },
  deps: MarketEligibilityDeps = {},
): Promise<MarketEligibilityVersionRecord> {
  const db = deps.db ?? getPrisma();
  await assertGovernAuthority(db, input.recordedByAccountId);

  const parsed = MarketEligibilityPolicyContent.safeParse(input.content);
  const basis = (input.basis ?? "").trim();
  if (!parsed.success || !POLICY_VERSION_RE.test(input.policyVersion) || basis === "" || basis.length > 500) {
    throw new MarketEligibilityPolicyError("INVALID_INPUT", "Invalid market eligibility policy version input");
  }
  const content = normalizeMarketEligibilityContent(parsed.data);
  const recordedAt = new Date(input.recordedAt);

  const exists = await db.marketEligibilityPolicyVersionRow.findUnique({
    where: { policyId_policyVersion: { policyId: MARKET_ELIGIBILITY_POLICY_ID, policyVersion: input.policyVersion } },
    select: { seq: true },
  });
  /* A version number names one content forever; the unique index is the
     backstop for a concurrent duplicate. */
  if (exists !== null) throw new MarketEligibilityPolicyError("VERSION_EXISTS", "That version is already recorded");

  return await db.$transaction(async (tx) => {
    await tx.marketEligibilityPolicy.upsert({
      where: { id: MARKET_ELIGIBILITY_POLICY_ID },
      create: { id: MARKET_ELIGIBILITY_POLICY_ID, label: "Market Eligibility Policy", createdAt: recordedAt },
      update: {},
    });
    const row = await tx.marketEligibilityPolicyVersionRow.create({
      data: {
        policyId: MARKET_ELIGIBILITY_POLICY_ID,
        policyVersion: input.policyVersion,
        /* DRAFT only: there is no status parameter, so nothing can be recorded
           as already governing. */
        status: "DRAFT",
        content,
        contentHash: canonicalHash(content),
        basis,
        recordedByAccountId: input.recordedByAccountId,
        recordedAt,
        activeMarker: null,
      },
    });
    return toRecord(row);
  });
}

/**
 * Put one version in force, retiring the incumbent, in one transaction. The
 * target's integrity is verified before anything changes; the activeMarker
 * unique index forbids two ACTIVE versions even under concurrency.
 */
export async function activateMarketEligibilityPolicyVersion(
  input: { policyVersion: string; activatedByAccountId: string; activatedAt: string },
  deps: MarketEligibilityDeps = {},
): Promise<MarketEligibilityVersionRecord> {
  const db = deps.db ?? getPrisma();
  await assertGovernAuthority(db, input.activatedByAccountId);
  const at = new Date(input.activatedAt);

  return await db.$transaction(async (tx) => {
    const target = await tx.marketEligibilityPolicyVersionRow.findUnique({
      where: {
        policyId_policyVersion: { policyId: MARKET_ELIGIBILITY_POLICY_ID, policyVersion: input.policyVersion },
      },
    });
    if (target === null) throw new MarketEligibilityPolicyError("VERSION_NOT_FOUND", "No such version");
    if (target.status === "RETIRED") {
      throw new MarketEligibilityPolicyError("VERSION_RETIRED", "A retired version cannot be activated");
    }
    if (verifiedContent(target) === null) {
      throw new MarketEligibilityPolicyError("VERSION_INTEGRITY_FAILURE", "Stored content does not match its hash");
    }
    if (target.status === "ACTIVE") return toRecord(target);

    await tx.marketEligibilityPolicyVersionRow.updateMany({
      where: { policyId: MARKET_ELIGIBILITY_POLICY_ID, status: "ACTIVE" },
      data: { status: "RETIRED", retiredAt: at, retiredByAccountId: input.activatedByAccountId, activeMarker: null },
    });
    const row = await tx.marketEligibilityPolicyVersionRow.update({
      where: { seq: target.seq },
      data: {
        status: "ACTIVE",
        activeMarker: MARKET_ELIGIBILITY_POLICY_ID,
        activatedAt: at,
        activatedByAccountId: input.activatedByAccountId,
      },
    });
    return toRecord(row);
  });
}

/**
 * The state the evaluator needs. Never throws for an ordinary state: no
 * version is NONE, a tampered version is INTEGRITY_FAILURE — both deny.
 */
export async function readMarketEligibilityPolicyStateIn(tx: Tx): Promise<MarketEligibilityPolicyState> {
  const row = await tx.marketEligibilityPolicyVersionRow.findFirst({
    where: { policyId: MARKET_ELIGIBILITY_POLICY_ID, status: "ACTIVE" },
  });
  if (row === null) return { kind: "NONE" };
  const content = verifiedContent(row);
  return content === null
    ? { kind: "INTEGRITY_FAILURE", policyVersion: row.policyVersion }
    : { kind: "ACTIVE", policyVersion: row.policyVersion, content };
}

export async function readMarketEligibilityPolicyState(
  deps: MarketEligibilityDeps = {},
): Promise<MarketEligibilityPolicyState> {
  return readMarketEligibilityPolicyStateIn(deps.db ?? getPrisma());
}

/** Every version, newest first, for operator inspection. */
export async function listMarketEligibilityPolicyVersions(
  deps: MarketEligibilityDeps = {},
): Promise<Array<{ policyVersion: string; status: string; contentHash: string; intact: boolean; basis: string }>> {
  const rows = await (deps.db ?? getPrisma()).marketEligibilityPolicyVersionRow.findMany({
    where: { policyId: MARKET_ELIGIBILITY_POLICY_ID },
    orderBy: { seq: "desc" },
  });
  return rows.map((r) => ({
    policyVersion: r.policyVersion,
    status: r.status,
    contentHash: r.contentHash,
    intact: verifiedContent(r) !== null,
    basis: r.basis,
  }));
}
