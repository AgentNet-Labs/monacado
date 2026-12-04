/**
 * Product lifecycle from the database (Phase 1.39) — SERVER ONLY.
 *
 * Gathers the authoritative facts `deriveProductLifecycle`
 * (`contracts/product/product-lifecycle.ts`) decides on, and nothing else. The
 * lifecycle is never stored: every caller — the account page, activation, and
 * suspension — derives it here, from the rows as this transaction sees them.
 *
 * Reads only. It takes a transaction, so activation and suspension decide on the
 * same rows they write.
 *
 * Facts read:
 *   - the CURRENT source version: completeness, tax classification, authority;
 *   - every version written since the current activation (continuity);
 *   - the authoring participant's account (email verification, declared names —
 *     never `Account.name`), status, SELLER role, commerce
 *     approval, governed standing, and the append-only counts the activation
 *     basis compares;
 *   - Product suspensions and the current activation.
 *
 * No Storefront, Listing, Offer, Order, or publication row is read. The one
 * payment row read is the legacy `ParticipantPaymentAccount` instant a
 * Stripe-era activation basis recorded (see `readLegacyPaymentEnabledSince`);
 * it never gates anything.
 */

import "../server-only";
import type { Prisma } from "@prisma/client";
import {
  deriveProductLifecycle,
  taxClassificationReady,
  type ProductActivationBasis,
  type ProductActivationBasisNow,
  type ProductActivationReadinessFacts,
  type ProductLifecycle,
} from "../../contracts/product/product-lifecycle";
import type { ParticipantStatus } from "../../contracts/marketplace/participant";
import { getPrisma } from "../db/client";
import { resolveCommerceApproval } from "../marketplace/participant-commerce-approval-service";
import { readParticipantStanding, readProductActivationStanding } from "../marketplace/participant-standing-service";
import { versionGrantsProductAuthority } from "../marketplace/product-authority-service";
import {
  PRODUCT_COMPLETENESS_COLUMNS,
  evaluateCompletenessOfVersionRow,
} from "./product-completeness-service";

type Tx = ReturnType<typeof getPrisma> | Prisma.TransactionClient;

/** The version columns lifecycle reads: completeness, tax, and authority. */
const LIFECYCLE_VERSION_COLUMNS = {
  ...PRODUCT_COMPLETENESS_COLUMNS,
  seq: true,
  taxClassification: true,
  authorityCreatorParticipantId: true,
  authorityAuthorizationState: true,
  authorityScope: true,
} as const;

/** The participant-level facts, shared by every Product the participant authors. */
interface ParticipantLifecycleFacts {
  readiness: Pick<ProductActivationReadinessFacts, "account" | "participant">;
  basisNow: Omit<ProductActivationBasisNow, "productSuspensionCount">;
}

export interface ProductLifecycleRead {
  internalProductId: string;
  productRef: string;
  sourceRecordId: string;
  currentSourceRecordVersion: string;
  currentVersionSeq: bigint;
  /** The participant the CURRENT version grants creator authority to, if any. */
  authorityParticipantId: string | null;
  lifecycle: ProductLifecycle;
  basisNow: ProductActivationBasisNow;
  /** The current activation row's id, whether or not it is in effect. */
  currentActivationId: string | null;
}

const iso = (d: Date | null): string | null => (d === null ? null : d.toISOString());

/**
 * The legacy provider record's `ENABLED` instant (Phase 1.46B).
 *
 * Provider payment readiness is no longer a readiness fact (Contract §31.7,
 * G1-14): nothing here gates activation, Offers, or Listings on it, and no
 * caller can create or change a `ParticipantPaymentAccount` any more. It is read
 * ONLY so a Stripe-era activation, whose basis recorded this instant, keeps the
 * continuity it was granted under — a lapse already recorded stays a lapse
 * (§9.2). A new activation records `null` and never compares it.
 *
 * Fail-closed exactly as before: no row, a row not `ENABLED`, or two rows (a
 * state the retired registration path refused to create) read as `null`, which
 * can only break, never establish, a legacy basis.
 */
async function readLegacyPaymentEnabledSince(tx: Tx, participantId: string): Promise<Date | null> {
  const rows = await tx.participantPaymentAccount.findMany({
    where: { participantId },
    select: { readiness: true, readinessEnabledSince: true },
    take: 2,
  });
  if (rows.length !== 1) return null;
  return rows[0]!.readiness === "ENABLED" ? rows[0]!.readinessEnabledSince : null;
}

async function readParticipantLifecycleFacts(
  tx: Tx,
  participantId: string | null,
): Promise<ParticipantLifecycleFacts> {
  const empty: ParticipantLifecycleFacts = {
    readiness: { account: { emailVerifiedAt: null, firstName: null, lastName: null }, participant: null },
    basisNow: {
      participantId: null,
      emailVerifiedAt: null,
      sellerRoleActivatedAt: null,
      paymentEnabledSince: null,
      restrictionCount: 0,
      participantSuspensionCount: 0,
      nonApprovalDecisionCount: 0,
    },
  };
  if (participantId === null) return empty;

  const participant = await tx.marketplaceParticipant.findUnique({
    where: { id: participantId },
    select: {
      status: true,
      account: { select: { emailVerifiedAt: true, firstName: true, lastName: true } },
    },
  });
  if (participant === null) return empty;

  const [sellerRole, standing, legacyPaymentEnabledSince, approval, restrictionCount, suspensionCount, nonApprovals] =
    await Promise.all([
      tx.marketplaceRoleAssignment.findUnique({
        where: { participantId_role: { participantId, role: "SELLER" } },
        select: { status: true, activatedAt: true },
      }),
      readProductActivationStanding(tx, participantId),
      readLegacyPaymentEnabledSince(tx, participantId),
      resolveCommerceApproval(tx, participantId),
      tx.participantRestriction.count({ where: { participantId } }),
      tx.participantSuspension.count({ where: { participantId } }),
      tx.participantCommerceApproval.count({
        where: { participantId, decision: { not: "APPROVED" } },
      }),
    ]);

  /* An ACTIVE role with no recorded activation instant cannot anchor a basis;
     it reads as its own not-active marker rather than as a hole. */
  const sellerRoleActivatedAt = sellerRole?.status === "ACTIVE" ? sellerRole.activatedAt : null;
  const sellerRoleStatus =
    sellerRole === null
      ? null
      : sellerRole.status === "ACTIVE" && sellerRoleActivatedAt === null
        ? "ACTIVE_UNDATED"
        : sellerRole.status;

  return {
    readiness: {
      account: {
        emailVerifiedAt: iso(participant.account.emailVerifiedAt),
        firstName: participant.account.firstName,
        lastName: participant.account.lastName,
      },
      participant: {
        status: participant.status as ParticipantStatus,
        suspended: standing.suspended,
        productActivationRestricted: standing.productActivationRestricted,
        sellerRoleStatus,
        commerceApproval: approval,
      },
    },
    basisNow: {
      participantId,
      emailVerifiedAt: iso(participant.account.emailVerifiedAt),
      sellerRoleActivatedAt: iso(sellerRoleActivatedAt),
      paymentEnabledSince: iso(legacyPaymentEnabledSince),
      restrictionCount,
      participantSuspensionCount: suspensionCount,
      nonApprovalDecisionCount: nonApprovals,
    },
  };
}

/**
 * The Seller-standing half of activation readiness for one participant — the
 * account and participant facts `readProductLifecycleIn` decides on, exported so
 * Offer activation (Phase 1.42) reads them from the one reader rather than a
 * copy.
 */
export async function readSellerReadinessFactsIn(
  tx: Tx,
  participantId: string,
): Promise<ParticipantLifecycleFacts["readiness"]> {
  return (await readParticipantLifecycleFacts(tx, participantId)).readiness;
}

/**
 * The Promoter-readiness facts for one participant (Phase 1.45) — the same
 * account, participant, and commerce-approval reads Seller readiness
 * uses, with the PROMOTER role. `restrictedScopes` are the participant's active
 * governed restriction scopes; the caller decides which ones withhold its act
 * (any, for a Listing going live; the PROMOTER commerce scopes, for a sale).
 */
export async function readPromoterReadinessFactsIn(
  tx: Tx,
  participantId: string,
): Promise<{
  account: { emailVerifiedAt: string | null; firstName: string | null; lastName: string | null };
  participant: {
    status: string;
    suspended: boolean;
    restrictedScopes: readonly string[];
    promoterRoleStatus: string | null;
    commerceApproval: string;
  } | null;
}> {
  const participant = await tx.marketplaceParticipant.findUnique({
    where: { id: participantId },
    select: {
      status: true,
      account: { select: { emailVerifiedAt: true, firstName: true, lastName: true } },
    },
  });
  if (participant === null) {
    return { account: { emailVerifiedAt: null, firstName: null, lastName: null }, participant: null };
  }
  const [role, standing, approval] = await Promise.all([
    tx.marketplaceRoleAssignment.findUnique({
      where: { participantId_role: { participantId, role: "PROMOTER" } },
      select: { status: true },
    }),
    readParticipantStanding(tx, participantId),
    resolveCommerceApproval(tx, participantId),
  ]);
  return {
    account: {
      emailVerifiedAt: iso(participant.account.emailVerifiedAt),
      firstName: participant.account.firstName,
      lastName: participant.account.lastName,
    },
    participant: {
      status: participant.status,
      suspended: standing.suspended,
      restrictedScopes: standing.activeScopes,
      promoterRoleStatus: role?.status ?? null,
      commerceApproval: approval,
    },
  };
}

/** The recorded basis of one activation row, as the contract compares it. */
function basisOfActivationRow(row: {
  participantId: string;
  basisEmailVerifiedAt: Date;
  basisSellerRoleActivatedAt: Date;
  basisPaymentEnabledSince: Date | null;
  basisRestrictionCount: number;
  basisParticipantSuspensionCount: number;
  basisNonApprovalDecisionCount: number;
  basisProductSuspensionCount: number;
}): ProductActivationBasis {
  return {
    participantId: row.participantId,
    emailVerifiedAt: row.basisEmailVerifiedAt.toISOString(),
    sellerRoleActivatedAt: row.basisSellerRoleActivatedAt.toISOString(),
    paymentEnabledSince: iso(row.basisPaymentEnabledSince),
    restrictionCount: row.basisRestrictionCount,
    participantSuspensionCount: row.basisParticipantSuspensionCount,
    nonApprovalDecisionCount: row.basisNonApprovalDecisionCount,
    productSuspensionCount: row.basisProductSuspensionCount,
  };
}

/**
 * The effective lifecycle of one Product, or `null` when the Product (or its
 * current version) does not exist.
 *
 * `participantFacts` lets a caller deriving several Products of one participant
 * read the participant-level facts once; it never changes the answer.
 */
export async function readProductLifecycleIn(
  tx: Tx,
  internalProductId: string,
  participantFacts: Map<string, ParticipantLifecycleFacts> = new Map(),
): Promise<ProductLifecycleRead | null> {
  const product = await tx.product.findUnique({
    where: { internalProductId },
    select: { productRef: true, sourceRecordId: true, currentSourceRecordVersion: true },
  });
  if (product === null) return null;

  const current = await tx.productSourceRecordVersionRow.findUnique({
    where: {
      sourceRecordId_sourceRecordVersion: {
        sourceRecordId: product.sourceRecordId,
        sourceRecordVersion: product.currentSourceRecordVersion,
      },
    },
    select: LIFECYCLE_VERSION_COLUMNS,
  });
  if (current === null) return null;

  const authorityParticipantId =
    current.authorityCreatorParticipantId !== null &&
    versionGrantsProductAuthority(current, current.authorityCreatorParticipantId)
      ? current.authorityCreatorParticipantId
      : null;

  const cacheKey = authorityParticipantId ?? "";
  let facts = participantFacts.get(cacheKey);
  if (facts === undefined) {
    facts = await readParticipantLifecycleFacts(tx, authorityParticipantId);
    participantFacts.set(cacheKey, facts);
  }

  const [activeSuspensions, productSuspensionCount, activation] = await Promise.all([
    tx.productSuspension.count({ where: { internalProductId, status: "ACTIVE" } }),
    tx.productSuspension.count({ where: { internalProductId } }),
    tx.productActivation.findUnique({ where: { currentForProductId: internalProductId } }),
  ]);

  let activationAuthority = null;
  if (activation !== null) {
    const later = await tx.productSourceRecordVersionRow.findMany({
      where: { sourceRecordId: product.sourceRecordId, seq: { gt: activation.activatedVersionSeq } },
      select: LIFECYCLE_VERSION_COLUMNS,
    });
    const laterVersionsHeld = later.every(
      (v) =>
        evaluateCompletenessOfVersionRow(v).complete &&
        taxClassificationReady({ classification: v.taxClassification, deliveryMode: v.factDeliveryMode }) &&
        versionGrantsProductAuthority(v, activation.participantId),
    );
    activationAuthority = {
      basis: basisOfActivationRow(activation),
      laterVersionsHeld,
      suspensionsRecordingThisActivation: await tx.productSuspension.count({
        where: { activationIdBeforeSuspension: activation.id },
      }),
    };
  }

  const basisNow: ProductActivationBasisNow = { ...facts.basisNow, productSuspensionCount };
  const lifecycle = deriveProductLifecycle({
    readiness: {
      productSuspended: activeSuspensions > 0,
      contentComplete: evaluateCompletenessOfVersionRow(current).complete,
      account: facts.readiness.account,
      participant: facts.readiness.participant,
      tax: { classification: current.taxClassification, deliveryMode: current.factDeliveryMode },
    },
    basisNow,
    activation: activationAuthority,
  });

  return {
    internalProductId,
    productRef: product.productRef,
    sourceRecordId: product.sourceRecordId,
    currentSourceRecordVersion: product.currentSourceRecordVersion,
    currentVersionSeq: current.seq,
    authorityParticipantId,
    lifecycle,
    basisNow,
    currentActivationId: activation?.id ?? null,
  };
}
