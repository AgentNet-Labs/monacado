/**
 * Promoted Listing commercial availability (Phase 1.46E; Contract §20.4, D18;
 * 1.46C ruling 6) — SERVER ONLY.
 *
 * ## One authority, recorded
 *
 * The commerce gate (`readPromotedListingCommerceIn`) stays the single
 * authority on whether a promoted Listing may activate or sell. This module
 * makes one of its findings DURABLE: when a governed evaluation finds that the
 * commission frozen on the governing Offer version exceeds the wholesale `W`
 * derived under the Commercial Policy in force (or `W < 0`), it records a
 * `PromotedListingCommercialUnavailability` row — and the gate then refuses
 * every promoted Listing on that Offer version with `COMMERCIALLY_UNAVAILABLE`
 * while the row is open, whatever the policy says later. The public Listing
 * view, the Promoter's panel, the capsule projection input, activation, and
 * checkout all read the gate, so they cannot disagree.
 *
 * ## The transition and its evidence are one transaction
 *
 * `recordCommercialUnavailabilityInTx` writes the Seller's
 * `OFFER_COMMERCIAL_CONFLICT` notice (idempotent by its obligation key) and
 * one row per affected Listing referencing it (idempotent by the unique
 * (Listing, Offer record, version) key), in the caller's transaction. Neither
 * can exist without the other. Repeated or concurrent detections converge on
 * one notice and one row per Listing.
 *
 * Who records: a refused **commitment** (activation, a checkout commitment),
 * after its own transaction rolls back, and an explicit **evaluation**
 * (`evaluatePromotedListingAvailability`). A Buyer viewing a Listing, a
 * capsule projection, and a Promoter's panel read only: a view is not a
 * commitment.
 *
 * ## Restoration
 *
 * A row is cleared — once, never deleted — only when its Offer version can no
 * longer govern: the Seller's governed revision superseded it, or the
 * promotion it belongs to ended. Clearing never restores anything by itself:
 * the Listing becomes purchasable only when the gate passes every other check
 * again (authorization, the Promoter's acceptance of the new terms, Product,
 * Offer, standing, policy, `C ≤ W` under the new version). A Commercial Policy
 * change does NOT clear a row (§20.4: the Seller resolves the conflict only
 * through a new governed Offer version); nor can an operator — neither is a
 * clearing reason. Whether either should be is an open ruling (Phase 1.46E
 * brief, R1).
 *
 * Nothing here writes a Listing version, modifies `C`, `W_ref`, or `P`, or
 * reads or overwrites a suspension, revocation, or other restriction.
 */

import "../server-only";
import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { CROCKFORD_ALPHABET } from "../../contracts/capsule/identity";
import {
  isPackagePromotedPlacement,
  isTerminalListingLifecycleState,
  type MonacadoWholesaleAcquisitionPolicy,
} from "../../contracts/marketplace/listing-source";
import type {
  CommercialUnavailabilityClearingReason,
  CommercialUnavailabilityDetectionContext,
  CommercialUnavailabilityReason,
} from "../../contracts/marketplace/promoted-listing-availability";
import { getPrisma } from "../db/client";
import { upsertObligationInTx } from "./notification-obligation-service";
import { cryptoParticipantIdProvider, type ParticipantIdProvider } from "./participant-ids";
import { readOfferPackageContextIn } from "./promotion-offer-acceptance-read-service";
import { readSnapshotInTx } from "./listing-service";

type Db = ReturnType<typeof getPrisma>;
type Tx = Db | Prisma.TransactionClient;

/**
 * A §20.4 conflict found by the gate: the exact Offer version, its Seller, the
 * Listing evaluated, and the policy version `W` was derived under.
 */
export interface PromotedCommercialConflict {
  reasonCode: CommercialUnavailabilityReason;
  sellerParticipantId: string;
  internalListingId: string;
  internalProductId: string;
  internalOfferId: string;
  offerSourceRecordId: string;
  offerSourceRecordVersion: string;
  commercialPolicyId: string;
  commercialPolicyVersion: string;
}

/** The open durable state the gate reads. Internal; no route returns it as is. */
export interface OpenCommercialUnavailability {
  id: string;
  reasonCode: CommercialUnavailabilityReason;
  offerSourceRecordVersion: string;
  commercialPolicyId: string;
  commercialPolicyVersion: string;
  detectedAt: string;
}

function nextUnavailabilityId(): string {
  const bytes = randomBytes(26);
  let body = "";
  for (let i = 0; i < 26; i += 1) body += CROCKFORD_ALPHABET[bytes[i]! % CROCKFORD_ALPHABET.length];
  return `mon:lcun:${body}`;
}

/**
 * The earliest open unavailability recorded against an exact Offer version, by
 * ANY Listing — so every promoted Listing governed by that version, including
 * one created after the detection, is held alike.
 */
export async function readOpenCommercialUnavailabilityIn(
  tx: Tx,
  offer: { offerSourceRecordId: string; offerSourceRecordVersion: string },
): Promise<OpenCommercialUnavailability | null> {
  const row = await tx.promotedListingCommercialUnavailability.findFirst({
    where: {
      offerSourceRecordId: offer.offerSourceRecordId,
      offerSourceRecordVersion: offer.offerSourceRecordVersion,
      clearedAt: null,
    },
    orderBy: [{ detectedAt: "asc" }, { id: "asc" }],
  });
  if (row === null) return null;
  return {
    id: row.id,
    reasonCode: row.reasonCode as CommercialUnavailabilityReason,
    offerSourceRecordVersion: row.offerSourceRecordVersion,
    commercialPolicyId: row.commercialPolicyId,
    commercialPolicyVersion: row.commercialPolicyVersion,
    detectedAt: row.detectedAt.toISOString(),
  };
}

/** The Product's non-terminal, package-based promoted Listings — the ones the Offer version governs. */
async function governedPromotedListingIdsIn(tx: Tx, internalProductId: string): Promise<string[]> {
  const rows = await tx.listing.findMany({
    where: { internalProductId, listingType: "PROMOTED", currentPlacementMarker: { not: null } },
    select: { internalListingId: true },
    orderBy: { internalListingId: "asc" },
  });
  const out: string[] = [];
  for (const row of rows) {
    const snapshot = await readSnapshotInTx(tx, row.internalListingId);
    if (!isPackagePromotedPlacement(snapshot.currentVersion.placement)) continue;
    if (isTerminalListingLifecycleState(snapshot.currentVersion.lifecycle)) continue;
    out.push(row.internalListingId);
  }
  return out;
}

/**
 * Record the conflict durably, with the Seller's notice, in the CALLER's
 * transaction. Idempotent and safe under concurrency: the notice converges on
 * its obligation key, and each Listing's row on its unique key (INSERT
 * IGNORE). Returns the notice id and the Listings now holding an open row.
 */
export async function recordCommercialUnavailabilityInTx(
  tx: Prisma.TransactionClient,
  conflict: PromotedCommercialConflict,
  input: { at: string; context: CommercialUnavailabilityDetectionContext; ids?: ParticipantIdProvider },
): Promise<{ notificationObligationId: string; internalListingIds: string[] }> {
  const ids = input.ids ?? cryptoParticipantIdProvider;
  const notice = await upsertObligationInTx(tx, {
    id: ids.nextObligationId(),
    recipientParticipantId: conflict.sellerParticipantId,
    category: "OFFER_COMMERCIAL_CONFLICT",
    subject: { kind: "OFFER", ref: conflict.offerSourceRecordId, versionRef: conflict.offerSourceRecordVersion },
    contextCode: conflict.reasonCode,
    createdAt: input.at,
  });
  const governed = await governedPromotedListingIdsIn(tx, conflict.internalProductId);
  const listingIds = Array.from(new Set([conflict.internalListingId, ...governed])).sort();
  const detectedAt = new Date(input.at);
  await tx.promotedListingCommercialUnavailability.createMany({
    data: listingIds.map((internalListingId) => ({
      id: nextUnavailabilityId(),
      internalListingId,
      internalProductId: conflict.internalProductId,
      internalOfferId: conflict.internalOfferId,
      offerSourceRecordId: conflict.offerSourceRecordId,
      offerSourceRecordVersion: conflict.offerSourceRecordVersion,
      sellerParticipantId: conflict.sellerParticipantId,
      commercialPolicyId: conflict.commercialPolicyId,
      commercialPolicyVersion: conflict.commercialPolicyVersion,
      reasonCode: conflict.reasonCode,
      detectionContext: input.context,
      detectedAt,
      notificationObligationId: notice.obligationId,
    })),
    skipDuplicates: true,
  });
  return { notificationObligationId: notice.obligationId, internalListingIds: listingIds };
}

/** The Product row lock every Offer, authorization, acceptance, and availability act takes. */
export async function lockProductForAvailabilityIn(tx: Prisma.TransactionClient, internalProductId: string): Promise<void> {
  await tx.$queryRaw`SELECT internalProductId FROM Product WHERE internalProductId = ${internalProductId} FOR UPDATE`;
}

/**
 * Record after a refused commitment, in its own short transaction (the
 * refusal's own transaction has rolled back). Never replaces the refusal: a
 * failure here is reported as `false`, and the caller rethrows its refusal.
 */
export async function recordCommercialUnavailability(
  conflict: PromotedCommercialConflict,
  at: string,
  context: CommercialUnavailabilityDetectionContext,
  deps: { db?: Db; ids?: ParticipantIdProvider } = {},
): Promise<boolean> {
  const db = deps.db ?? getPrisma();
  try {
    await db.$transaction(async (tx) => {
      /* FIRST statement, and a locking read: it serializes with every other
         recording and evaluation for this Product, and — because InnoDB takes
         a REPEATABLE READ snapshot only at the first non-locking read — every
         read after it sees what a concurrent winner committed. */
      await lockProductForAvailabilityIn(tx, conflict.internalProductId);
      await recordCommercialUnavailabilityInTx(tx, conflict, { at, context, ...(deps.ids ? { ids: deps.ids } : {}) });
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Clear, once, every open row on this Listing whose Offer version can no
 * longer govern at `at`. A version still able to govern — the standing
 * version, or a promotion that is scheduled or running — is never cleared,
 * even while another version governs (a promotion over a conflicted standing
 * version leaves it held for when the promotion ends). An Offer that is no
 * longer the Product's current Offer can govern nothing.
 */
export async function clearSupersededCommercialUnavailabilityIn(
  tx: Prisma.TransactionClient,
  input: { internalListingId: string; internalProductId: string; at: string },
): Promise<number> {
  const open = await tx.promotedListingCommercialUnavailability.findMany({
    where: { internalListingId: input.internalListingId, clearedAt: null },
  });
  if (open.length === 0) return 0;
  const context = await readOfferPackageContextIn(tx, input.internalProductId, input.at);
  let cleared = 0;
  for (const row of open) {
    let reason: CommercialUnavailabilityClearingReason | null = null;
    if (context === null || context.offer.offerSourceRecordId !== row.offerSourceRecordId) {
      reason = context === null ? null : "OFFER_VERSION_SUPERSEDED";
    } else if (row.offerSourceRecordVersion === context.state.standing.sourceRecordVersion) {
      reason = null;
    } else if (context.state.promotion?.sourceRecordVersion === row.offerSourceRecordVersion) {
      const status = context.promotionStatus;
      reason = status === "SCHEDULED" || status === "RUNNING" ? null : "PROMOTION_ENDED";
    } else {
      reason = "OFFER_VERSION_SUPERSEDED";
    }
    if (reason === null) continue;
    const { count } = await tx.promotedListingCommercialUnavailability.updateMany({
      where: { id: row.id, clearedAt: null },
      data: { clearedAt: new Date(input.at), clearedReasonCode: reason },
    });
    cleared += count;
  }
  return cleared;
}
