/**
 * Promoted Listings (Phase 1.45, Contract §13–§16.3, §18, §19) — SERVER ONLY.
 * The ONLY path that writes a promoted Listing version.
 *
 * A promoted Listing reuses the existing `Listing` aggregate with
 * `listingType = PROMOTED` and the `PackagePromotedPlacement` shape: Product +
 * Storefront + the Promoter as controller. Since Phase 1.46C (G1-D1) it has NO
 * PRICE of its own — it sells at the Seller-defined price of the governing
 * Offer version, and every version written here carries `retail: null`. It
 * names no Offer and copies no acceptance. Which Seller terms govern it, whether the
 * Promoter is authorized, and whether it accepted them are DERIVED at an instant
 * by `readPromotedListingCommerceIn` from:
 *
 *   - the Product's current Offer and its terms in force (`effectiveOfferTerms`);
 *   - the Promoter's current Promotion Authorization cycle;
 *   - that cycle's `PromotionOfferAcceptance` rows (Phase 1.44 coverage).
 *
 * So a Seller revision, a promotion starting or ending, a revocation or
 * cancellation, and a later re-approval write nothing here: the Listing's
 * lifecycle stays the Promoter's intent, and its commerce effectiveness is
 * re-derived. History is never rewritten.
 *
 * Three acts, each its own transaction:
 *
 *   - `createPromotedListingDraft` — an APPROVED cycle, Promoter + Storefront
 *     authority, not self-promotion, a Storefront not owned by the Seller (§14:
 *     that placement would be seller-direct), and no current placement. A
 *     request carrying any price input is refused
 *     (`PROMOTER_PRICING_NOT_PERMITTED`, Phase 1.46C).
 *   - `activatePromotedListing` — the full gate (`decidePromotedListingCommerce`,
 *     purpose ACTIVATION), including the five-ACTIVE Storefront limit counted
 *     under a Storefront row lock, against the exact version the Promoter saw.
 *   - `withdrawPromotedListing` — DRAFT or ACTIVE → WITHDRAWN, never gated.
 *
 * Phase 1.46C removed `setPromotedListingPrice`: a Promoter cannot set or
 * change a price. Its route answers `PROMOTER_PRICING_NOT_PERMITTED`.
 *
 * Locks: the Product row first (as every Offer, authorization, and acceptance
 * act does, so these serialize with Seller revisions and revocations), then the
 * Storefront row for activation.
 *
 * Not here: checkout, Orders, transaction snapshots, payment, payouts,
 * publication, and Listing copy. Checkout refuses every promoted Listing with
 * `PROMOTED_COMMERCE_NOT_ENABLED` until the transaction phase consumes
 * `readPromotedListingCommerceIn` with purpose TRANSACTION.
 */

import "../server-only";
import { Prisma } from "@prisma/client";
import {
  ACTIVE_LISTINGS_INCLUDED_PER_STOREFRONT,
  isPackagePromotedPlacement,
  isTerminalListingLifecycleState,
  type ListingLifecycleState,
  type MonacadoWholesaleAcquisitionPolicy,
  type PackagePromotedPlacement,
  type SellerPricedPromotedEconomics,
} from "../../contracts/marketplace/listing-source";
import {
  ActivatePromotedListingInput,
  CreatePromotedListingDraftInput,
  PROMOTED_LISTING_BLOCKERS,
  WithdrawPromotedListingInput,
  carriesPromoterPriceInput,
  decidePromotedListingCommerce,
  evaluatePromotedPrice,
  evaluatePromoterReadiness,
  type GoverningOfferTerms,
  type PromotedListingBlocker,
  type PromotedListingNotEvaluated,
  type PromotedListingPurpose,
  type PromotedPriceBlocker,
  type PromotedPriceResult,
} from "../../contracts/marketplace/promoted-listing";
import { acceptedTermsOf } from "../../contracts/marketplace/promotion-offer-acceptance";
import {
  clearSupersededCommercialUnavailabilityIn,
  readOpenCommercialUnavailabilityIn,
  recordCommercialUnavailability,
  recordCommercialUnavailabilityInTx,
  type OpenCommercialUnavailability,
  type PromotedCommercialConflict,
} from "./promoted-listing-availability-service";
import {
  commercialUnavailabilityReasonOf,
  sellerActionRequired,
} from "../../contracts/marketplace/promoted-listing-availability";
import { canCreatePromotedListing, isAllowed } from "../../contracts/marketplace/capability";
import { CommercialPolicyId } from "../../contracts/marketplace/commercial-policy";
import {
  commerceBlockingScopesForRole,
  evaluateParticipantAction,
} from "../../contracts/marketplace/restriction-enforcement";
import { isPubliclyAccessible } from "../../contracts/marketplace/storefront-source";
import type { OfferSourceVersion } from "../../contracts/marketplace/offer-source";
import { getPrisma } from "../db/client";
import { readProductLifecycleIn, readPromoterReadinessFactsIn } from "../product/product-lifecycle-service";
import { resolveActingSubject } from "./acting-subject-service";
import { getEffectiveWholesaleAcquisitionPolicy } from "./commercial-policy-service";
import { CommercialPolicyNotFoundError, NoActiveCommercialPolicyError } from "./commercial-policy-errors";
import { resolveCommerceApproval } from "./participant-commerce-approval-service";
import { assertParticipantMayAuthorMarketplaceState, readParticipantStanding } from "./participant-standing-service";
import { participantHoldsProductAuthority } from "./product-authority-service";
import { readCurrentPromotionAuthorizationIn } from "./promotion-authorization-read-service";
import {
  readOfferPackageContextIn,
  readPromotedTermsEligibilityIn,
  type StoredOfferAcceptance,
} from "./promotion-offer-acceptance-read-service";
import {
  CURRENT_PLACEMENT_INDEX,
  currentPlacementMarkerFor,
  placementToColumns,
  versionRowToSourceVersion,
} from "./listing-mapper";
import {
  insertFirstVersion,
  nextListingSourceRecordVersion,
  readSnapshotInTx,
  requireNoCurrentPlacement,
  requireStorefrontPlacementAuthority,
  storefrontPlacementAuthorityHeldIn,
  type ListingSnapshot,
} from "./listing-service";
import {
  cryptoListingIdProvider,
  cryptoListingRefProvider,
  type ListingIdProvider,
  type ListingRefProvider,
} from "./listing-ids";
import {
  CorruptListingRecordError,
  InvalidListingInputError,
  ListingAlreadyExistsError,
  ListingNotAuthorizedError,
  ListingNotFoundError,
  ListingNotWithdrawableError,
  ListingPersistenceFailureError,
  ListingProductNotFoundError,
  ListingStorefrontNotFoundError,
  ListingVersionStaleError,
  PromotedListingNotReadyError,
  PromotedListingRefusedError,
} from "./listing-errors";

type Db = ReturnType<typeof getPrisma>;
type Tx = Db | Prisma.TransactionClient;

export interface PromotedListingServiceDeps {
  db?: Db;
  ids?: ListingIdProvider;
  refs?: ListingRefProvider;
  /**
   * The effective Monacado wholesale-acquisition policy, resolved by the caller
   * (`resolvePromotedListingPolicy`). `null` when none is in force: every
   * economics check then refuses with `NO_EFFECTIVE_COMMERCIAL_POLICY`.
   */
  policy: MonacadoWholesaleAcquisitionPolicy | null;
}

function inputError(error: { issues: Array<{ path: PropertyKey[] }> }): InvalidListingInputError {
  return new InvalidListingInputError(Array.from(new Set(error.issues.map((i) => i.path.join(".") || "(root)"))));
}

/**
 * The effective commercial policy for promoted economics — the same
 * configured identity checkout prices under (`MONACADO_CHECKOUT_POLICY_ID`),
 * never a request parameter. `null` when the identity is unset or no version is
 * active, so the gates fail closed rather than inventing a rate.
 */
export async function resolvePromotedListingPolicy(
  db: Db,
  env: Record<string, string | undefined> = process.env,
): Promise<MonacadoWholesaleAcquisitionPolicy | null> {
  const policyId = CommercialPolicyId.safeParse(env.MONACADO_CHECKOUT_POLICY_ID ?? "");
  if (!policyId.success) return null;
  try {
    return await getEffectiveWholesaleAcquisitionPolicy(policyId.data, { db });
  } catch (error) {
    if (error instanceof NoActiveCommercialPolicyError || error instanceof CommercialPolicyNotFoundError) return null;
    throw error;
  }
}

// — Governing Seller terms —

/**
 * One Offer version as governing terms (Phase 1.46C): its Seller-defined price
 * and frozen commission, or — for a PROMOTABLE legacy wholesale version —
 * `pricing: null`, which the price gate refuses with
 * `OFFER_PRICING_PROVENANCE_MISSING` (D18-5). `null` for a version that is not
 * promotable at all.
 */
function governingTermsOf(version: OfferSourceVersion): GoverningOfferTerms | null {
  if (version.terms.promotion.type !== "PROMOTABLE") return null;
  const base = {
    sourceRecordVersion: version.sourceRecordVersion,
    internalOfferId: version.internalOfferId,
    offerSourceRecordId: version.offerSourceRecordId,
  };
  const terms = acceptedTermsOf(version);
  if (terms === null) return version.terms.price.type === "PAID" ? { ...base, pricing: null } : null;
  return {
    ...base,
    pricing: {
      sellerPriceMinorUnits: terms.sellerPriceMinorUnits,
      currency: terms.currency,
      frozenCommissionMinorUnits: terms.calculatedCommissionMinorUnits,
    },
  };
}

/**
 * The Seller terms in force at `at` — the running promotion, else the standing
 * version — and a SCHEDULED promotion's terms, for an advance warning. `inForce`
 * is `null` unless the Product's Offer is ACTIVE and still authored by the
 * participant holding Seller authority over the Product.
 */
async function readGoverningTermsIn(
  tx: Tx,
  internalProductId: string,
  sellerParticipantId: string | null,
  at: string,
): Promise<{ inForce: GoverningOfferTerms | null; upcoming: (GoverningOfferTerms & { effectiveFrom: string }) | null }> {
  const context = await readOfferPackageContextIn(tx, internalProductId, at);
  if (context === null || sellerParticipantId === null || context.offer.sellerParticipantId !== sellerParticipantId) {
    return { inForce: null, upcoming: null };
  }
  const { effective, state } = context;
  const inForceVersion =
    effective.kind === "NONE" ? null : effective.kind === "SCHEDULED_PROMOTION" ? state.promotion : state.standing;
  const upcomingTerms =
    context.promotionStatus === "SCHEDULED" && state.promotion !== null && state.promotion.promotionWindow !== null
      ? governingTermsOf(state.promotion)
      : null;
  return {
    inForce: inForceVersion === null ? null : governingTermsOf(inForceVersion),
    upcoming:
      upcomingTerms === null || state.promotion?.promotionWindow == null
        ? null
        : { ...upcomingTerms, effectiveFrom: state.promotion.promotionWindow.effectiveFrom },
  };
}

// — The commerce / readiness helper —

/**
 * One promoted Listing's commerce position at an instant — the result a later
 * transaction path binds. Internal ids appear here because this is a server
 * result; no route returns it as is.
 */
export interface PromotedListingCommerce {
  purpose: PromotedListingPurpose;
  eligible: boolean;
  blockers: PromotedListingBlocker[];
  notEvaluated: readonly PromotedListingNotEvaluated[];
  listing: {
    internalListingId: string;
    listingRef: string;
    listingSourceRecordId: string;
    listingSourceRecordVersion: string;
    lifecycle: ListingLifecycleState;
    storefrontId: string;
  };
  internalProductId: string;
  promoterParticipantId: string;
  /** The participant holding Seller authority over the Product, if any. */
  sellerParticipantId: string | null;
  /** The Seller terms in force and the economics at their Seller-defined price. */
  governingTerms: GoverningOfferTerms | null;
  economics: PromotedPriceResult | null;
  /** A SCHEDULED promotion's economics at its own Seller price — a warning only. */
  upcomingPromotion: { effectiveFrom: string; economics: PromotedPriceResult } | null;
  /**
   * Phase 1.46C/E (§20.4) — set when, under the policy in force, the frozen
   * commission of the governing version exceeds `W` or `W` is negative: the
   * exact version, its Seller, this Listing, and the policy version — for the
   * durable unavailability and notice a COMMITTING caller records after
   * refusing. Views record nothing.
   */
  commissionConflict: PromotedCommercialConflict | null;
  /**
   * Phase 1.46E — the open durable unavailability on the governing Offer
   * version, if any. While set, the gate refuses (`COMMERCIALLY_UNAVAILABLE`)
   * even if the policy in force would now let the version price.
   */
  commercialUnavailability: OpenCommercialUnavailability | null;
  /** On a pass only: exactly what governed — cycle, acceptance, versions, economics. */
  bound: {
    authorizationId: string;
    acceptance: { id: string; standingVersion: string; promotionVersion: string | null; acceptedAt: string };
    governing: {
      internalOfferId: string;
      offerSourceRecordId: string;
      standingVersion: string;
      promotionVersion: string | null;
      termsKind: "STANDING" | "SCHEDULED_PROMOTION";
      /** The version whose Seller price and frozen commission the economics used. */
      economicsVersion: string;
    };
    economics: SellerPricedPromotedEconomics;
  } | null;
}

/**
 * Derive whether a promoted Listing may activate (`ACTIVATION`) or transact
 * (`TRANSACTION`) at `at`. Reads only. Throws `ListingNotFoundError`, or
 * `PromotedListingRefusedError("NOT_PROMOTED_LISTING")` for a Listing that is
 * not a package-based promoted Listing.
 *
 * For ACTIVATION the caller holds the Storefront row lock, so the ACTIVE count
 * it reads cannot be overtaken before its write commits.
 */
export async function readPromotedListingCommerceIn(
  tx: Tx,
  input: {
    internalListingId: string;
    at: string;
    policy: MonacadoWholesaleAcquisitionPolicy | null;
    purpose: PromotedListingPurpose;
  },
): Promise<PromotedListingCommerce> {
  const { at, policy, purpose } = input;
  const { record, currentVersion, listingRef } = await readSnapshotInTx(tx, input.internalListingId);
  const placement = currentVersion.placement;
  if (!isPackagePromotedPlacement(placement)) throw new PromotedListingRefusedError("NOT_PROMOTED_LISTING");
  const internalProductId = currentVersion.internalProductId;
  const promoterParticipantId = currentVersion.controllingParticipantId;
  const storefrontId = currentVersion.storefrontId;

  const product = await readProductLifecycleIn(tx, internalProductId);
  const sellerParticipantId = product?.authorityParticipantId ?? null;
  const terms = await readPromotedTermsEligibilityIn(tx, { internalProductId, promoterParticipantId, at });
  const governing = await readGoverningTermsIn(tx, internalProductId, sellerParticipantId, at);

  const storefront = await tx.storefront.findUnique({ where: { internalStorefrontId: storefrontId } });
  if (storefront === null) throw new CorruptListingRecordError(["storefrontId"]);
  const controllerHasAuthority = await storefrontPlacementAuthorityHeldIn(tx, storefrontId, promoterParticipantId);
  const publiclyAccessible =
    purpose === "TRANSACTION" &&
    isPubliclyAccessible({
      lifecycle: storefront.lifecycle as never,
      visibility: storefront.visibility as never,
      goLiveApproval: await resolveCommerceApproval(tx, storefront.ownerParticipantId),
    });
  const activeListingCount =
    purpose === "ACTIVATION" ? await tx.listing.count({ where: { storefrontId, lifecycle: "ACTIVE" } }) : 0;

  /* Promoter readiness: going live is refused by ANY governed restriction (the
     Phase 1.15 Listing seam); a sale only by the PROMOTER commerce scopes. */
  const readiness = await readPromoterReadinessFactsIn(tx, promoterParticipantId);
  const commerceScopes: readonly string[] = commerceBlockingScopesForRole("PROMOTER");
  const promoterReadiness = evaluatePromoterReadiness({
    account: readiness.account,
    participant:
      readiness.participant === null
        ? null
        : {
            ...readiness.participant,
            restricted:
              purpose === "ACTIVATION"
                ? readiness.participant.restrictedScopes.length > 0
                : readiness.participant.restrictedScopes.some((s) => commerceScopes.includes(s)),
          },
  });
  let sellerMayTransact = true;
  if (purpose === "TRANSACTION") {
    sellerMayTransact =
      sellerParticipantId !== null &&
      evaluateParticipantAction({
        standing: await readParticipantStanding(tx, sellerParticipantId),
        requiredScopes: commerceBlockingScopesForRole("SELLER"),
      }).allowed;
  }

  /* Phase 1.46C — priced at the governing version's Seller-defined price, with
     its frozen commission, under the policy in force at `at` (D12). The
     Listing's own (legacy) retail is never read. */
  const economics = governing.inForce === null ? null : evaluatePromotedPrice({ terms: governing.inForce, policy });
  const upcomingPromotion =
    governing.upcoming === null
      ? null
      : {
          effectiveFrom: governing.upcoming.effectiveFrom,
          economics: evaluatePromotedPrice({ terms: governing.upcoming, policy }),
        };
  const conflictReason = economics !== null && !economics.ok ? commercialUnavailabilityReasonOf(economics.blocker) : null;
  const commissionConflict: PromotedCommercialConflict | null =
    conflictReason !== null && governing.inForce !== null && sellerParticipantId !== null && policy !== null
      ? {
          reasonCode: conflictReason,
          sellerParticipantId,
          internalListingId: record.internalListingId,
          internalProductId,
          internalOfferId: governing.inForce.internalOfferId,
          offerSourceRecordId: governing.inForce.offerSourceRecordId,
          offerSourceRecordVersion: governing.inForce.sourceRecordVersion,
          commercialPolicyId: policy.policyId,
          commercialPolicyVersion: policy.policyVersion,
        }
      : null;
  /* Phase 1.46E — a recorded conflict on the governing version holds, whatever
     the policy now says, until the Seller supersedes that version. */
  const commercialUnavailability =
    governing.inForce === null
      ? null
      : await readOpenCommercialUnavailabilityIn(tx, {
          offerSourceRecordId: governing.inForce.offerSourceRecordId,
          offerSourceRecordVersion: governing.inForce.sourceRecordVersion,
        });

  const decision = decidePromotedListingCommerce<StoredOfferAcceptance>({
    purpose,
    lifecycle: currentVersion.lifecycle,
    terms,
    storefront: {
      controllerHasAuthority,
      ownedBySeller: sellerParticipantId !== null && storefront.ownerParticipantId === sellerParticipantId,
      publiclyAccessible,
      activeListingCount,
    },
    promoterReadiness,
    sellerMayTransact,
    economics,
    commerciallyUnavailable: commercialUnavailability !== null,
    activeListingAllowance: ACTIVE_LISTINGS_INCLUDED_PER_STOREFRONT,
  });

  const bound =
    decision.eligible && terms.eligible && economics !== null && economics.ok && governing.inForce !== null
      ? {
          authorizationId: terms.authorizationId,
          acceptance: {
            id: terms.acceptance.id,
            standingVersion: terms.acceptance.standingVersion,
            promotionVersion: terms.acceptance.promotionVersion,
            acceptedAt: terms.acceptance.acceptedAt,
          },
          governing: { ...terms.governing, economicsVersion: governing.inForce.sourceRecordVersion },
          economics: economics.economics,
        }
      : null;

  /* The 1.44 decision can pass while no governing terms resolve here — the
     Offer's author no longer holds Seller authority over the Product. Never a
     refusal without a reason: that is the terms blocker. */
  const blockers =
    bound === null && decision.blockers.length === 0
      ? (["NO_OFFER_TERMS_IN_FORCE"] as PromotedListingBlocker[])
      : decision.blockers;

  return {
    purpose,
    eligible: bound !== null,
    blockers,
    notEvaluated: decision.notEvaluated,
    listing: {
      internalListingId: record.internalListingId,
      listingRef,
      listingSourceRecordId: record.listingSourceRecordId,
      listingSourceRecordVersion: currentVersion.sourceRecordVersion,
      lifecycle: currentVersion.lifecycle,
      storefrontId,
    },
    internalProductId,
    promoterParticipantId,
    sellerParticipantId,
    governingTerms: governing.inForce,
    economics,
    upcomingPromotion,
    commissionConflict,
    commercialUnavailability,
    bound,
  };
}

// — Capsule projection input (Phase 1.46D) —

/**
 * The authoritative price a promoted Listing's capsule may present, with the
 * internal identities the projection checks before discarding them.
 */
export interface PromotedListingProjectionInput {
  /** The Offer version whose Seller-defined price governs at `at`. */
  governingOfferVersion: string;
  sellerPriceMinorUnits: number;
  sellerPriceCurrency: string;
  internalOfferId: string;
  sellerParticipantId: string;
}

/**
 * Resolve what a promoted Listing's capsule may present at `at`, through the
 * **same** gate a sale uses (`readPromotedListingCommerceIn`, purpose
 * TRANSACTION): Promotion Authorization and acceptance, the Offer and terms in
 * force, Product lifecycle and resale availability, Storefront public access,
 * Seller and Promoter standing and restrictions, the Commercial Policy in
 * force, and `C ≤ W` (§20.4). The price is the governing Offer version's
 * Seller-defined `P` (`F = P`, D3 open) — never the Listing's legacy retail.
 *
 * Returns `null` whenever that gate would refuse a sale — including an
 * unresolved commission conflict — so a capsule can never present as
 * purchasable what the marketplace refuses. Reads only: like a Buyer's view,
 * it records no commercial-conflict notice (only a commitment does, §20.4).
 * Returns `null` for a Listing that is not a package-based promoted Listing.
 */
export async function readPromotedListingProjectionInputIn(
  tx: Tx,
  input: { internalListingId: string; at: string; policy: MonacadoWholesaleAcquisitionPolicy | null },
): Promise<PromotedListingProjectionInput | null> {
  let commerce: PromotedListingCommerce;
  try {
    commerce = await readPromotedListingCommerceIn(tx, { ...input, purpose: "TRANSACTION" });
  } catch (error) {
    if (error instanceof PromotedListingRefusedError && error.reason === "NOT_PROMOTED_LISTING") return null;
    throw error;
  }
  const bound = commerce.bound;
  if (!commerce.eligible || bound === null || commerce.sellerParticipantId === null) return null;
  return {
    governingOfferVersion: bound.governing.economicsVersion,
    sellerPriceMinorUnits: bound.economics.commercialRetailPriceMinorUnits,
    sellerPriceCurrency: bound.economics.currency,
    internalOfferId: bound.governing.internalOfferId,
    sellerParticipantId: commerce.sellerParticipantId,
  };
}

// — Governed availability evaluation (Phase 1.46E) —

/** The outcome of one governed availability evaluation. Server-side; internal ids. */
export interface PromotedListingAvailabilityEvaluation {
  internalListingId: string;
  /** `false` for a terminal Listing or a legacy (non-package) promoted placement: nothing evaluated. */
  evaluated: boolean;
  /** The gate's answer, after this evaluation's own recording. */
  available: boolean;
  blockers: PromotedListingBlocker[];
  sellerActionRequired: boolean;
  /** A §20.4 conflict was found and recorded (idempotently) by this evaluation. */
  recorded: boolean;
  /** Open rows on this Listing cleared because their Offer version can no longer govern. */
  cleared: number;
  unavailability: OpenCommercialUnavailability | null;
}

/**
 * Re-evaluate one promoted Listing's commercial availability at `at` and make
 * the result durable (Contract §20.4). One transaction, under the Product row
 * lock that Offer revisions, authorization decisions, and acceptances take, so
 * it serializes with the acts that change the answer:
 *
 *   1. clear open rows whose Offer version can no longer govern (the Seller's
 *      governed revision superseded it, or its promotion ended);
 *   2. run the gate — the same one activation, checkout, the public view, and
 *      the capsule input use (purpose ACTIVATION for a DRAFT, else
 *      TRANSACTION);
 *   3. if it finds a §20.4 conflict, record the durable unavailability and the
 *      Seller's notice together (EVALUATION).
 *
 * Restores nothing by itself: availability is whatever the gate then says.
 * Idempotent and safe to run concurrently. The caller supplies the effective
 * policy (`resolvePromotedListingPolicy`), as every gate caller does.
 */
export async function evaluatePromotedListingAvailability(
  input: { internalListingId: string; at: string },
  deps: { db?: Db; policy: MonacadoWholesaleAcquisitionPolicy | null },
): Promise<PromotedListingAvailabilityEvaluation> {
  const db = deps.db ?? getPrisma();
  return await db.$transaction(async (tx) => {
    /* Locks before any consistent read: InnoDB fixes a REPEATABLE READ
       snapshot at the first NON-locking read, so taking the Listing and Product
       locks first means everything below sees what a concurrent evaluation or
       recording committed before this one acquired the Product lock. */
    const locked = await tx.$queryRaw<Array<{ internalProductId: string }>>`
      SELECT internalProductId FROM Listing WHERE internalListingId = ${input.internalListingId} FOR SHARE`;
    if (locked[0] !== undefined) await lockProduct(tx, locked[0].internalProductId);
    const { record, currentVersion } = await readSnapshotInTx(tx, input.internalListingId);
    const idle = {
      internalListingId: record.internalListingId,
      evaluated: false,
      available: false,
      blockers: [] as PromotedListingBlocker[],
      sellerActionRequired: false,
      recorded: false,
      cleared: 0,
      unavailability: null,
    };
    if (!isPackagePromotedPlacement(currentVersion.placement) || isTerminalListingLifecycleState(currentVersion.lifecycle)) {
      return idle;
    }
    const cleared = await clearSupersededCommercialUnavailabilityIn(tx, {
      internalListingId: record.internalListingId,
      internalProductId: currentVersion.internalProductId,
      at: input.at,
    });
    const commerce = await readPromotedListingCommerceIn(tx, {
      internalListingId: record.internalListingId,
      at: input.at,
      policy: deps.policy,
      purpose: currentVersion.lifecycle === "DRAFT" ? "ACTIVATION" : "TRANSACTION",
    });
    let recorded = false;
    let unavailability = commerce.commercialUnavailability;
    let blockers = commerce.blockers;
    if (commerce.commissionConflict !== null) {
      await recordCommercialUnavailabilityInTx(tx, commerce.commissionConflict, { at: input.at, context: "EVALUATION" });
      recorded = true;
      unavailability = await readOpenCommercialUnavailabilityIn(tx, {
        offerSourceRecordId: commerce.commissionConflict.offerSourceRecordId,
        offerSourceRecordVersion: commerce.commissionConflict.offerSourceRecordVersion,
      });
      if (!blockers.includes("COMMERCIALLY_UNAVAILABLE")) {
        const found = blockers;
        blockers = PROMOTED_LISTING_BLOCKERS.filter((b) => b === "COMMERCIALLY_UNAVAILABLE" || found.includes(b));
      }
    }
    return {
      internalListingId: record.internalListingId,
      evaluated: true,
      available: commerce.eligible && !recorded,
      blockers,
      sellerActionRequired: sellerActionRequired(blockers),
      recorded,
      cleared,
      unavailability,
    };
  });
}

/**
 * Evaluate every non-terminal promoted Listing (each in its own transaction) —
 * the operation to run after a Commercial Policy change takes effect, so a
 * conflict it creates is recorded and the Seller notified without waiting for
 * a commitment attempt. Returns the per-Listing outcomes, oldest first.
 */
export async function evaluateAllPromotedListingsAvailability(
  input: { at: string },
  deps: { db?: Db; policy: MonacadoWholesaleAcquisitionPolicy | null },
): Promise<PromotedListingAvailabilityEvaluation[]> {
  const db = deps.db ?? getPrisma();
  const out: PromotedListingAvailabilityEvaluation[] = [];
  for (const internalListingId of await listPromotedListingsForAvailability(db)) {
    out.push(await evaluatePromotedListingAvailability({ internalListingId, at: input.at }, deps));
  }
  return out;
}

/**
 * The promoted Listings an availability sweep evaluates, oldest first: every
 * promoted Listing still holding its placement (terminal ones release it).
 * Phase 1.46G's reconciliation worker iterates this itself, so one Listing's
 * failure does not stop the rest.
 */
export async function listPromotedListingsForAvailability(db: Db): Promise<string[]> {
  const rows = await db.listing.findMany({
    where: { listingType: "PROMOTED", currentPlacementMarker: { not: null } },
    select: { internalListingId: true },
    orderBy: [{ createdAt: "asc" }, { internalListingId: "asc" }],
  });
  return rows.map((row) => row.internalListingId);
}

// — Writes —

/** Translate a database refusal; domain errors pass through unchanged. */
function mapWriteError(stage: string, error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    const target = JSON.stringify(error.meta?.target ?? "");
    if (target.includes(CURRENT_PLACEMENT_INDEX) || target.includes("currentPlacementMarker")) {
      throw new ListingAlreadyExistsError(error);
    }
    /* Two writes raced for the same next version label: the loser saw a
       version that is no longer current. */
    throw new ListingVersionStaleError();
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError || error instanceof Prisma.PrismaClientUnknownRequestError) {
    throw new ListingPersistenceFailureError(stage, error);
  }
  throw error;
}

async function lockProduct(tx: Prisma.TransactionClient, internalProductId: string): Promise<void> {
  await tx.$queryRaw`SELECT internalProductId FROM Product WHERE internalProductId = ${internalProductId} FOR UPDATE`;
}

/** The acting participant, or a bounded refusal naming the promoted capability. */
async function actingPromoterIn(tx: Tx, actingAccountId: string): Promise<string> {
  const subject = await resolveActingSubject(tx, actingAccountId);
  const participantId = subject.participant?.participantId;
  if (participantId === undefined) {
    throw new ListingNotAuthorizedError(canCreatePromotedListing(subject).capability, ["PARTICIPANT_REQUIRED"]);
  }
  return participantId;
}

/**
 * The caller's own package-based promoted Listing, by reference. Somebody
 * else's Listing and no Listing are one answer (`ListingNotFoundError`); the
 * caller's own Listing of another kind is `NOT_PROMOTED_LISTING`.
 */
async function ownPromotedListingIn(
  tx: Tx,
  listingRef: string,
  participantId: string,
): Promise<{ snapshot: ListingSnapshot; placement: PackagePromotedPlacement }> {
  const row = await tx.listing.findUnique({ where: { listingRef }, select: { internalListingId: true, controllingParticipantId: true } });
  if (row === null || row.controllingParticipantId !== participantId) throw new ListingNotFoundError();
  const snapshot = await readSnapshotInTx(tx, row.internalListingId);
  const placement = snapshot.currentVersion.placement;
  if (!isPackagePromotedPlacement(placement)) throw new PromotedListingRefusedError("NOT_PROMOTED_LISTING");
  return { snapshot, placement };
}

/** Insert the next immutable version and advance the pointer, lifecycle, and marker together. */
async function writeNextVersionIn(
  tx: Tx,
  snapshot: ListingSnapshot,
  next: { lifecycle: ListingLifecycleState; placement: PackagePromotedPlacement; actingAccountId: string; at: Date },
): Promise<void> {
  const current = snapshot.currentVersion;
  const label = nextListingSourceRecordVersion(current.sourceRecordVersion);
  if (label === undefined) throw new CorruptListingRecordError(["currentSourceRecordVersion"]);
  await tx.listingSourceRecordVersionRow.create({
    data: {
      listingSourceRecordId: current.listingSourceRecordId,
      sourceRecordVersion: label,
      supersedesSourceRecordVersion: current.sourceRecordVersion,
      internalListingId: current.internalListingId,
      sourceSystem: "monacado",
      sourceRecordType: "Listing",
      sourceClass: "governed-database-record",
      storefrontId: current.storefrontId,
      internalProductId: current.internalProductId,
      controllingParticipantId: current.controllingParticipantId,
      lifecycle: next.lifecycle,
      ...placementToColumns(next.placement),
      authorizedByParticipantId: current.controllingParticipantId,
      authorizedByActorId: next.actingAccountId,
      recordedAt: next.at,
    },
  });
  /* Guarded on the version read: a concurrent writer that advanced the pointer
     makes this update match nothing, and the whole write is refused as stale. */
  const moved = await tx.listing.updateMany({
    where: { internalListingId: current.internalListingId, currentSourceRecordVersion: current.sourceRecordVersion },
    data: {
      currentSourceRecordVersion: label,
      lifecycle: next.lifecycle,
      listingType: next.placement.listingType,
      currentPlacementMarker: currentPlacementMarkerFor(next.lifecycle),
    },
  });
  if (moved.count !== 1) throw new ListingVersionStaleError();
}

/** The current cycle for this Product + Promoter must be APPROVED. */
async function requireApprovedCycleIn(tx: Tx, internalProductId: string, promoterParticipantId: string): Promise<void> {
  const cycle = await readCurrentPromotionAuthorizationIn(tx, { internalProductId, promoterParticipantId });
  if (cycle === null || cycle.state !== "APPROVED") throw new PromotedListingRefusedError("AUTHORIZATION_NOT_APPROVED");
}

/**
 * Create a promoted DRAFT (Phase 1.45). Throws `InvalidListingInputError`,
 * `ListingNotAuthorizedError` (no participant, no drafting PROMOTER role, no
 * Storefront authority), `ParticipantActionNotPermittedError` (suspended),
 * `ListingProductNotFoundError`, `ListingStorefrontNotFoundError`,
 * `PromotedListingRefusedError` (`AUTHORIZATION_NOT_APPROVED`,
 * `SELF_PROMOTION`, `STOREFRONT_OWNED_BY_SELLER`,
 * `PROMOTER_PRICING_NOT_PERMITTED`), or `ListingAlreadyExistsError`.
 */
export async function createPromotedListingDraft(
  input: unknown,
  deps: PromotedListingServiceDeps,
): Promise<ListingSnapshot> {
  /* Phase 1.46C (G1-D1) — an explicit refusal, not a stripped field: a
     Promoter-stated price must never be silently dropped and look accepted. */
  if (carriesPromoterPriceInput(input)) throw new PromotedListingRefusedError("PROMOTER_PRICING_NOT_PERMITTED");
  const parsed = CreatePromotedListingDraftInput.safeParse(input);
  if (!parsed.success) throw inputError(parsed.error);
  const data = parsed.data;
  const db = deps.db ?? getPrisma();
  const ids = deps.ids ?? cryptoListingIdProvider;
  const internalListingId = ids.nextInternalListingId();
  const listingSourceRecordId = ids.nextListingSourceRecordId();
  const listingRef = (deps.refs ?? cryptoListingRefProvider).nextListingRef();

  try {
    return await db.$transaction(async (tx) => {
      const participantId = await actingPromoterIn(tx, data.actingAccountId);
      const product = await tx.product.findUnique({ where: { productRef: data.productRef }, select: { internalProductId: true } });
      if (product === null) throw new ListingProductNotFoundError();
      const storefront = await tx.storefront.findUnique({
        where: { publicHandle: data.storefrontHandle },
        select: { internalStorefrontId: true, ownerParticipantId: true },
      });
      if (storefront === null) throw new ListingStorefrontNotFoundError();
      const internalProductId = product.internalProductId;
      await lockProduct(tx, internalProductId);

      const decision = canCreatePromotedListing(await resolveActingSubject(tx, data.actingAccountId));
      if (!isAllowed(decision)) throw new ListingNotAuthorizedError(decision.capability, [...decision.reasonCodes]);
      await assertParticipantMayAuthorMarketplaceState(tx, participantId);
      await requireStorefrontPlacementAuthority(tx, {
        storefrontId: storefront.internalStorefrontId,
        controllingParticipantId: participantId,
        capability: decision.capability,
      });

      await requireApprovedCycleIn(tx, internalProductId, participantId);
      if (await participantHoldsProductAuthority(tx, internalProductId, participantId)) {
        throw new PromotedListingRefusedError("SELF_PROMOTION");
      }
      const sellerParticipantId = (await readProductLifecycleIn(tx, internalProductId))?.authorityParticipantId ?? null;
      if (sellerParticipantId !== null && storefront.ownerParticipantId === sellerParticipantId) {
        throw new PromotedListingRefusedError("STOREFRONT_OWNED_BY_SELLER");
      }
      await requireNoCurrentPlacement(tx, { internalProductId, storefrontId: storefront.internalStorefrontId });

      await insertFirstVersion(tx, {
        internalListingId,
        listingSourceRecordId,
        listingRef,
        storefrontId: storefront.internalStorefrontId,
        internalProductId,
        controllingParticipantId: participantId,
        /* No price: the Listing sells at the Seller-defined price (G1-D1). */
        placement: { listingType: "PROMOTED", termsBasis: "PROMOTION_PACKAGE", retail: null },
        authorizedByParticipantId: participantId,
        authorizedByActorId: data.actingAccountId,
        recordedAt: new Date(data.now),
      });
      return await readSnapshotInTx(tx, internalListingId);
    });
  } catch (error) {
    mapWriteError("createPromotedListingDraft", error);
  }
}

/**
 * Activate the caller's own promoted DRAFT, exactly as shown
 * (`expectedVersion`). Every blocker of the ACTIVATION gate is reported in one
 * `PromotedListingNotReadyError`; the five-ACTIVE limit is counted under the
 * Storefront row lock so two activations cannot both take the last slot.
 */
export async function activatePromotedListing(
  input: unknown,
  deps: PromotedListingServiceDeps,
): Promise<ListingSnapshot> {
  const parsed = ActivatePromotedListingInput.safeParse(input);
  if (!parsed.success) throw inputError(parsed.error);
  const data = parsed.data;
  const db = deps.db ?? getPrisma();
  /* Phase 1.46C (§20.4) — a commission conflict found by the gate, recorded
     as the Seller's notice AFTER the refused transaction rolls back. */
  let conflict: PromotedCommercialConflict | null = null;

  try {
    return await db.$transaction(async (tx) => {
      const participantId = await actingPromoterIn(tx, data.actingAccountId);
      const { snapshot, placement } = await ownPromotedListingIn(tx, data.listingRef, participantId);
      const current = snapshot.currentVersion;
      if (isTerminalListingLifecycleState(current.lifecycle)) throw new PromotedListingRefusedError("LISTING_TERMINAL");
      if (current.lifecycle !== "DRAFT") throw new PromotedListingRefusedError("LISTING_NOT_DRAFT");
      if (current.sourceRecordVersion !== data.expectedVersion) throw new ListingVersionStaleError();

      await lockProduct(tx, current.internalProductId);
      await tx.$queryRaw`SELECT internalStorefrontId FROM Storefront WHERE internalStorefrontId = ${current.storefrontId} FOR UPDATE`;

      const commerce = await readPromotedListingCommerceIn(tx, {
        internalListingId: current.internalListingId,
        at: data.now,
        policy: deps.policy,
        purpose: "ACTIVATION",
      });
      if (!commerce.eligible) {
        conflict = commerce.commissionConflict;
        throw new PromotedListingNotReadyError(commerce.blockers);
      }

      await writeNextVersionIn(tx, snapshot, {
        lifecycle: "ACTIVE",
        /* A legacy Promoter price is never carried forward onto a new version. */
        placement: { ...placement, retail: null },
        actingAccountId: data.actingAccountId,
        at: new Date(data.now),
      });
      return await readSnapshotInTx(tx, current.internalListingId);
    });
  } catch (error) {
    /* Phase 1.46E — the durable unavailability and the Seller's notice, together. */
    if (conflict !== null) await recordCommercialUnavailability(conflict, data.now, "ACTIVATION", { db });
    mapWriteError("activatePromotedListing", error);
  }
}

/**
 * Withdraw the caller's own DRAFT or ACTIVE promoted Listing. A stand-down:
 * no authorization, readiness, standing, or terms gate — a Promoter whose
 * approval was revoked, or who is suspended, must still be able to stop.
 * Releases the Product + Storefront pair.
 */
export async function withdrawPromotedListing(
  input: unknown,
  deps: Omit<PromotedListingServiceDeps, "policy"> = {},
): Promise<ListingSnapshot> {
  const parsed = WithdrawPromotedListingInput.safeParse(input);
  if (!parsed.success) throw inputError(parsed.error);
  const data = parsed.data;
  const db = deps.db ?? getPrisma();

  try {
    return await db.$transaction(async (tx) => {
      const participantId = await actingPromoterIn(tx, data.actingAccountId);
      const { snapshot, placement } = await ownPromotedListingIn(tx, data.listingRef, participantId);
      const current = snapshot.currentVersion;
      if (isTerminalListingLifecycleState(current.lifecycle)) throw new ListingNotWithdrawableError(current.lifecycle);
      await writeNextVersionIn(tx, snapshot, {
        lifecycle: "WITHDRAWN",
        placement: { ...placement, retail: null },
        actingAccountId: data.actingAccountId,
        at: new Date(data.now),
      });
      return await readSnapshotInTx(tx, current.internalListingId);
    });
  } catch (error) {
    mapWriteError("withdrawPromotedListing", error);
  }
}

// — The Promoter's own view —

/**
 * What a Promoter is shown for a promoted Listing (Phase 1.46C): the Seller's
 * price the Listing sells at, and the Promoter's compensation — the commission
 * frozen on the governing Offer version. No Seller proceeds, wholesale, or
 * policy identity (D4), and no price input of any kind: the Promoter has no
 * pricing authority.
 */
export type PromoterPriceView =
  | { ok: true; priceMinorUnits: number; promoterCommissionMinorUnits: number; currency: string }
  | { ok: false; blocker: PromotedPriceBlocker };

function promoterPriceView(result: PromotedPriceResult | null): PromoterPriceView | null {
  if (result === null) return null;
  if (!result.ok) return { ok: false, blocker: result.blocker };
  return {
    ok: true,
    priceMinorUnits: result.economics.commercialRetailPriceMinorUnits,
    promoterCommissionMinorUnits: result.economics.sellerFundedCommissionMinorUnits,
    currency: result.economics.currency,
  };
}

/** One of the Promoter's promoted Listings, as its account page shows it. References only. */
export interface PromoterListingView {
  listingRef: string;
  productRef: string;
  storefrontHandle: string;
  lifecycle: ListingLifecycleState;
  sourceRecordVersion: string;
  /** ACTIVATION blockers for a DRAFT; TRANSACTION blockers for an ACTIVE one. */
  blockers: PromotedListingBlocker[];
  /**
   * Phase 1.46E (§20.4) — the Listing is commercially unavailable because the
   * Seller's terms conflict with the wholesale: only the Seller can resolve it.
   * The Promoter is told that, never an amount.
   */
  sellerActionRequired: boolean;
  /** The Seller's price and the Promoter's commission under the terms in force, when there are any. */
  economics: PromoterPriceView | null;
  upcomingPromotion: { effectiveFrom: string; economics: PromoterPriceView | null } | null;
  /**
   * Phase 1.46 — where a buyer reaches this Listing, for an ACTIVE one only:
   * the existing buyer page, `/listings/{internalListingId}`. That page and
   * its checkout form already address a Listing by this id, so the path
   * discloses nothing a buyer does not already see; `null` otherwise.
   */
  buyerPath: string | null;
}

/**
 * The Promoter's non-terminal promoted Listings for one Product. Derived at
 * `at`; writes nothing. No Seller identity, no acceptance or authorization
 * id, and no internal id except inside an ACTIVE Listing's `buyerPath`.
 */
export async function readPromoterListingsForProductIn(
  tx: Tx,
  input: { internalProductId: string; promoterParticipantId: string; at: string; policy: MonacadoWholesaleAcquisitionPolicy | null },
): Promise<PromoterListingView[]> {
  const rows = await tx.listing.findMany({
    where: {
      internalProductId: input.internalProductId,
      controllingParticipantId: input.promoterParticipantId,
      listingType: "PROMOTED",
      currentPlacementMarker: { not: null },
    },
    select: { internalListingId: true, product: { select: { productRef: true } }, storefront: { select: { publicHandle: true } } },
    orderBy: { createdAt: "asc" },
  });
  const out: PromoterListingView[] = [];
  for (const row of rows) {
    const version = await readSnapshotInTx(tx, row.internalListingId);
    if (!isPackagePromotedPlacement(version.currentVersion.placement)) continue;
    const commerce = await readPromotedListingCommerceIn(tx, {
      internalListingId: row.internalListingId,
      at: input.at,
      policy: input.policy,
      purpose: version.currentVersion.lifecycle === "DRAFT" ? "ACTIVATION" : "TRANSACTION",
    });
    out.push({
      listingRef: commerce.listing.listingRef,
      productRef: row.product.productRef,
      storefrontHandle: row.storefront.publicHandle,
      lifecycle: commerce.listing.lifecycle,
      sourceRecordVersion: commerce.listing.listingSourceRecordVersion,
      blockers: commerce.blockers,
      sellerActionRequired: sellerActionRequired(commerce.blockers),
      economics: promoterPriceView(commerce.economics),
      upcomingPromotion:
        commerce.upcomingPromotion === null
          ? null
          : {
              effectiveFrom: commerce.upcomingPromotion.effectiveFrom,
              economics: promoterPriceView(commerce.upcomingPromotion.economics),
            },
      buyerPath:
        commerce.listing.lifecycle === "ACTIVE"
          ? `/listings/${encodeURIComponent(commerce.listing.internalListingId)}`
          : null,
    });
  }
  return out;
}

/** The Promoter's "Your listing" panel for one Product (Phase 1.46). References only. */
export interface PromoterListingPanel {
  /** Storefronts the Promoter may place this Product into now: controlled, not CLOSED, not already holding it. */
  storefrontHandles: string[];
  listings: PromoterListingView[];
}

/**
 * Everything `/promote/{productRef}` needs to show and act on the viewer's
 * own promoted Listings for that Product. Reads only; `null` for an unknown
 * Product. The policy is the configured checkout policy, so the economics shown
 * are the ones a sale would use.
 */
export async function readPromoterListingPanelIn(
  tx: Tx,
  input: { productRef: string; promoterParticipantId: string; at: string; policy: MonacadoWholesaleAcquisitionPolicy | null },
): Promise<PromoterListingPanel | null> {
  const product = await tx.product.findUnique({
    where: { productRef: input.productRef },
    select: { internalProductId: true },
  });
  if (product === null) return null;
  const listings = await readPromoterListingsForProductIn(tx, {
    internalProductId: product.internalProductId,
    promoterParticipantId: input.promoterParticipantId,
    at: input.at,
    policy: input.policy,
  });
  const storefronts = await tx.storefront.findMany({
    where: {
      lifecycle: { not: "CLOSED" },
      OR: [
        { ownerParticipantId: input.promoterParticipantId },
        { governanceAssignments: { some: { participantId: input.promoterParticipantId, status: "ACTIVE" } } },
      ],
    },
    select: { publicHandle: true },
    orderBy: { publicHandle: "asc" },
  });
  const placed = new Set(listings.map((l) => l.storefrontHandle));
  return {
    storefrontHandles: storefronts.map((s) => s.publicHandle).filter((h) => !placed.has(h)),
    listings,
  };
}

/** Re-export so callers reading a version row need not reach into the mapper. */
export { versionRowToSourceVersion };
