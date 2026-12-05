/**
 * Promoted Listings (Phase 1.45, Contract §13, §14, §15, §16.3, §18, §19) — pure.
 *
 * A promoted Listing is the Promoter's placement of a Seller's Product in a
 * Storefront the Promoter controls. Since Phase 1.46C (G1-D1) it has NO PRICE
 * of its own: it sells at the Seller-defined price `P` of the governing Offer
 * version, and the Promoter has no pricing authority (Contract §15, §18). It is
 * a `PackagePromotedPlacement`: it NAMES NO OFFER. Its authority is derived at
 * an instant from records Phases 1.41–1.44 already keep:
 *
 *   Product → current Promotion Authorization cycle (APPROVED)
 *           → acceptance covering the Seller terms in force → Listing
 *
 * So a Seller revision, a promotion starting or ending, a revocation, or a
 * re-approval writes nothing on the Listing: the gate below simply answers
 * differently. Listing lifecycle is the Promoter's intent; commerce
 * effectiveness is derived.
 *
 * Three permissions, kept apart:
 *
 *   - **draft** — an APPROVED cycle, Promoter + Storefront authority, not
 *     self-promotion, no current placement. No payment readiness, commerce
 *     approval, terms in force, or acceptance is needed — and no price may be
 *     supplied at all.
 *   - **activate** — everything in `decidePromotedListingCommerce` with
 *     purpose `ACTIVATION`, including the five-ACTIVE Storefront limit.
 *   - **transact** — the same gate with purpose `TRANSACTION`, at the instant
 *     of sale. Nothing consumes it yet: checkout refuses every promoted Listing
 *     until the transaction phase wires it.
 *
 * Economics (Phase 1.46C): `P` and the frozen commission `C` come from the
 * governing Offer version in force — the promotion while it runs, else the
 * standing terms. `W` is derived from `P` under the supplied Commercial Policy
 * (the one in force at the instant: D12), and `C ≤ W` is required (§20.4): a
 * frozen commission above `W` makes the promotion unavailable and is never
 * adjusted. Promoter compensation is exactly `C`. Nothing is stored.
 */

import { z } from "zod";
import {
  ListingEconomicsError,
  ListingSourceRecordVersion,
  calculateSellerPricedPromotedEconomics,
  type ListingLifecycleState,
  type MonacadoWholesaleAcquisitionPolicy,
  type SellerPricedPromotedEconomics,
} from "./listing-source";
import { ListingRef, ProductRef } from "./listing-record";
import { PublicHandle } from "./storefront-source";
import type {
  PromotedTermsBlocker,
  PromotedTermsEligibility,
  RecordedOfferAcceptance,
} from "./promotion-offer-acceptance";

const ActingAccountId = z.string().min(1).max(191);

// — Inputs —

/**
 * Create a promoted DRAFT. Two selectors; the Promoter is resolved from the
 * session, and nothing names an Offer, a version, a cycle, or an acceptance —
 * those are derived.
 *
 * Phase 1.46C (G1-D1): there is no price member. A request that still carries
 * one (`retail`, or any other price-shaped key) is refused by the service with
 * `PROMOTER_PRICING_NOT_PERMITTED` before anything is read — an explicit
 * refusal, not a silently ignored field.
 */
export const CreatePromotedListingDraftInput = z.strictObject({
  productRef: ProductRef,
  storefrontHandle: PublicHandle,
  actingAccountId: ActingAccountId,
  now: z.iso.datetime(),
});
export type CreatePromotedListingDraftInput = z.infer<typeof CreatePromotedListingDraftInput>;

/**
 * Request keys through which a Promoter might try to state a price or an
 * economic figure (Phase 1.46C). Their presence is refused with
 * `PROMOTER_PRICING_NOT_PERMITTED` at every promoted-Listing boundary.
 */
export const PROMOTER_PRICE_INPUT_KEYS = [
  "retail",
  "price",
  "retailPrice",
  "retailPriceMinorUnits",
  "amount",
  "currency",
  "spread",
  "margin",
  "commission",
] as const;

/** True when a request body carries any Promoter price input. */
export function carriesPromoterPriceInput(body: unknown): boolean {
  if (body === null || typeof body !== "object") return false;
  return PROMOTER_PRICE_INPUT_KEYS.some((key) => Object.prototype.hasOwnProperty.call(body, key));
}

/**
 * Activate the Promoter's own DRAFT. `expectedVersion` is the Listing version
 * the Promoter was shown: a price change in between is a 409, never a silent
 * activation of a different price.
 */
export const ActivatePromotedListingInput = z.strictObject({
  listingRef: ListingRef,
  expectedVersion: ListingSourceRecordVersion,
  actingAccountId: ActingAccountId,
  now: z.iso.datetime(),
});
export type ActivatePromotedListingInput = z.infer<typeof ActivatePromotedListingInput>;

/** Withdraw the Promoter's own DRAFT or ACTIVE Listing. A stand-down: never gated. */
export const WithdrawPromotedListingInput = z.strictObject({
  listingRef: ListingRef,
  actingAccountId: ActingAccountId,
  now: z.iso.datetime(),
});
export type WithdrawPromotedListingInput = z.infer<typeof WithdrawPromotedListingInput>;

// — Promoter readiness —

/**
 * Why the Promoter itself may not sell (Contract §5, §16.3(5)). The same
 * vocabulary as Offer activation's Seller readiness, with the PROMOTER role.
 * Provider payment readiness is not a blocker (Contract §31.7, Phase 1.46B):
 * the Promoter's commerce approval is the governed gate.
 */
export const PROMOTER_READINESS_BLOCKERS = [
  "EMAIL_UNVERIFIED",
  "FIRST_NAME_MISSING",
  "LAST_NAME_MISSING",
  "PARTICIPANT_MISSING",
  "PARTICIPANT_SUSPENDED",
  "PARTICIPANT_NOT_ACTIVE",
  "PROMOTER_ROLE_NOT_ACTIVE",
  "COMMERCE_APPROVAL_MISSING",
  "PARTICIPANT_RESTRICTED",
] as const;
export type PromoterReadinessBlocker = (typeof PROMOTER_READINESS_BLOCKERS)[number];

export interface PromoterReadinessFacts {
  account: { emailVerifiedAt: string | null; firstName: string | null; lastName: string | null };
  participant: {
    status: string;
    suspended: boolean;
    /** A governed restriction withholds this purpose (see the server reader). */
    restricted: boolean;
    promoterRoleStatus: string | null;
    commerceApproval: string;
  } | null;
}

const nonBlank = (value: string | null): boolean => value !== null && value.trim() !== "";

/** Every Promoter readiness blocker that applies. Pure. */
export function evaluatePromoterReadiness(facts: PromoterReadinessFacts): PromoterReadinessBlocker[] {
  const blockers: PromoterReadinessBlocker[] = [];
  if (facts.account.emailVerifiedAt === null) blockers.push("EMAIL_UNVERIFIED");
  if (!nonBlank(facts.account.firstName)) blockers.push("FIRST_NAME_MISSING");
  if (!nonBlank(facts.account.lastName)) blockers.push("LAST_NAME_MISSING");
  const p = facts.participant;
  if (p === null) {
    blockers.push("PARTICIPANT_MISSING");
    return blockers;
  }
  if (p.suspended) blockers.push("PARTICIPANT_SUSPENDED");
  if (p.status !== "ACTIVE") blockers.push("PARTICIPANT_NOT_ACTIVE");
  if (p.promoterRoleStatus !== "ACTIVE") blockers.push("PROMOTER_ROLE_NOT_ACTIVE");
  if (p.commerceApproval !== "APPROVED") blockers.push("COMMERCE_APPROVAL_MISSING");
  if (p.restricted) blockers.push("PARTICIPANT_RESTRICTED");
  return blockers;
}

// — Promoted price economics (Phase 1.46C) —

/**
 * Why the Seller terms in force cannot be sold through a promoted Listing at
 * this instant. A closed vocabulary.
 *
 *   - `OFFER_PRICING_PROVENANCE_MISSING` — the governing version is legacy
 *     history with no Seller-defined price (D18-5);
 *   - `NO_EFFECTIVE_COMMERCIAL_POLICY` — no policy is in force to derive `W`;
 *   - `PRICE_CURRENCY_MISMATCH` — the policy is not in the price's currency;
 *   - `WHOLESALE_NEGATIVE` — `P` does not cover Monacado's retention;
 *   - `COMMISSION_EXCEEDS_WHOLESALE` — the frozen `C` exceeds `W` under the
 *     terms in force (§20.4): the promotion is unavailable and the Seller must
 *     revise; `C` is never adjusted.
 */
export const PROMOTED_PRICE_BLOCKERS = [
  "OFFER_PRICING_PROVENANCE_MISSING",
  "NO_EFFECTIVE_COMMERCIAL_POLICY",
  "PRICE_CURRENCY_MISMATCH",
  "WHOLESALE_NEGATIVE",
  "COMMISSION_EXCEEDS_WHOLESALE",
] as const;
export type PromotedPriceBlocker = (typeof PROMOTED_PRICE_BLOCKERS)[number];

/**
 * The Seller terms a promoted sale is priced on: one exact Offer version's
 * Seller-defined price and frozen commission — or a legacy version, which
 * carries neither and cannot be sold (`pricing: null`).
 */
export interface GoverningOfferTerms {
  /** The exact version whose price and commission apply (P while it runs, else S). */
  sourceRecordVersion: string;
  internalOfferId: string;
  offerSourceRecordId: string;
  pricing: {
    sellerPriceMinorUnits: number;
    currency: string;
    /** `C`, frozen on the version — never recomputed. */
    frozenCommissionMinorUnits: number;
  } | null;
}

export type PromotedPriceResult =
  | { ok: true; economics: SellerPricedPromotedEconomics }
  | { ok: false; blocker: PromotedPriceBlocker };

/**
 * One authoritative evaluation of a promoted sale at the Seller-defined price,
 * under the governing terms and the supplied policy (the one in force at the
 * instant asked about). Pure.
 */
export function evaluatePromotedPrice(input: {
  terms: GoverningOfferTerms;
  policy: MonacadoWholesaleAcquisitionPolicy | null;
}): PromotedPriceResult {
  const { terms, policy } = input;
  if (terms.pricing === null) return { ok: false, blocker: "OFFER_PRICING_PROVENANCE_MISSING" };
  if (policy === null) return { ok: false, blocker: "NO_EFFECTIVE_COMMERCIAL_POLICY" };
  if (policy.currency !== terms.pricing.currency) return { ok: false, blocker: "PRICE_CURRENCY_MISMATCH" };
  try {
    return {
      ok: true,
      economics: calculateSellerPricedPromotedEconomics({
        sellerPriceMinorUnits: terms.pricing.sellerPriceMinorUnits,
        currency: terms.pricing.currency,
        frozenCommissionMinorUnits: terms.pricing.frozenCommissionMinorUnits,
        policy,
      }),
    };
  } catch (error) {
    if (!(error instanceof ListingEconomicsError)) throw error;
    if (error.code === "COMMISSION_EXCEEDS_WHOLESALE") return { ok: false, blocker: "COMMISSION_EXCEEDS_WHOLESALE" };
    if (error.code === "NEGATIVE_ACQUISITION_AMOUNT") return { ok: false, blocker: "WHOLESALE_NEGATIVE" };
    if (error.code === "POLICY_CURRENCY_MISMATCH") return { ok: false, blocker: "PRICE_CURRENCY_MISMATCH" };
    throw error;
  }
}

// — The promoted-Listing commerce gate —

/**
 * Every reason a promoted Listing may not activate or transact, in this order.
 * A closed vocabulary; every applicable one is reported, never just the first.
 */
export const PROMOTED_LISTING_BLOCKERS = [
  "LISTING_NOT_DRAFT",
  "LISTING_NOT_ACTIVE",
  "PRODUCT_NOT_ACTIVE",
  "RESALE_NOT_AVAILABLE",
  "NO_OFFER_TERMS_IN_FORCE",
  "AUTHORIZATION_NOT_APPROVED",
  "SELF_PROMOTION",
  "TERMS_NOT_ACCEPTED",
  "STOREFRONT_AUTHORITY_REQUIRED",
  "STOREFRONT_OWNED_BY_SELLER",
  ...PROMOTER_READINESS_BLOCKERS,
  "SELLER_NOT_PERMITTED",
  ...PROMOTED_PRICE_BLOCKERS,
  /**
   * Phase 1.46E (§20.4) — a durable commercial unavailability is open on the
   * governing Offer version: a conflict was recorded and the Seller has not yet
   * superseded that version. Holds even if the policy in force now would let
   * the version price (a policy change does not resolve it).
   */
  "COMMERCIALLY_UNAVAILABLE",
  "STOREFRONT_ACTIVE_LISTING_LIMIT",
  "STOREFRONT_NOT_PUBLICLY_ACCESSIBLE",
] as const;
export type PromotedListingBlocker = (typeof PROMOTED_LISTING_BLOCKERS)[number];

/** Gates this decision does not evaluate. Always returned, so a pass is never mistaken for more. */
export const PROMOTED_LISTING_NOT_EVALUATED = ["CROSS_ACCOUNT_ECONOMIC_PRINCIPAL", "TRANSACTION_CONDITIONS"] as const;
export type PromotedListingNotEvaluated = (typeof PROMOTED_LISTING_NOT_EVALUATED)[number];

export type PromotedListingPurpose = "ACTIVATION" | "TRANSACTION";

export interface PromotedListingCommerceFacts<A extends RecordedOfferAcceptance> {
  purpose: PromotedListingPurpose;
  lifecycle: ListingLifecycleState;
  /** The 1.44 promoted-terms decision for this Product + Promoter at the instant. */
  terms: PromotedTermsEligibility<A>;
  storefront: {
    controllerHasAuthority: boolean;
    ownedBySeller: boolean;
    /** TRANSACTION only. */
    publiclyAccessible: boolean;
    /** ACTIVATION only: ACTIVE Listings already in this Storefront. */
    activeListingCount: number;
  };
  promoterReadiness: readonly PromoterReadinessBlocker[];
  /** TRANSACTION only: the Seller's governed standing permits a new sale. */
  sellerMayTransact: boolean;
  /** `null` when no Seller terms are in force (already a terms blocker). */
  economics: PromotedPriceResult | null;
  /** Phase 1.46E — an open durable commercial unavailability names the governing Offer version. */
  commerciallyUnavailable: boolean;
  activeListingAllowance: number;
}

export type PromotedListingCommerceDecision = {
  notEvaluated: readonly PromotedListingNotEvaluated[];
  blockers: PromotedListingBlocker[];
  eligible: boolean;
};

/**
 * May this promoted Listing activate (purpose `ACTIVATION`) or transact
 * (purpose `TRANSACTION`) at the instant its facts were read? Pure; reports
 * every blocker. Storefront exposure is a transaction condition only — a Listing
 * may be ACTIVE in a Storefront that is not yet live — and the five-ACTIVE
 * limit applies only to a new activation.
 */
export function decidePromotedListingCommerce<A extends RecordedOfferAcceptance>(
  facts: PromotedListingCommerceFacts<A>,
): PromotedListingCommerceDecision {
  const blockers: PromotedListingBlocker[] = [];
  const activation = facts.purpose === "ACTIVATION";
  if (activation && facts.lifecycle !== "DRAFT") blockers.push("LISTING_NOT_DRAFT");
  if (!activation && facts.lifecycle !== "ACTIVE") blockers.push("LISTING_NOT_ACTIVE");
  if (!facts.terms.eligible) blockers.push(...(facts.terms.blockers as PromotedTermsBlocker[]));
  if (!facts.storefront.controllerHasAuthority) blockers.push("STOREFRONT_AUTHORITY_REQUIRED");
  if (facts.storefront.ownedBySeller) blockers.push("STOREFRONT_OWNED_BY_SELLER");
  blockers.push(...facts.promoterReadiness);
  if (!activation && !facts.sellerMayTransact) blockers.push("SELLER_NOT_PERMITTED");
  if (facts.economics !== null && !facts.economics.ok) blockers.push(facts.economics.blocker);
  if (facts.commerciallyUnavailable) blockers.push("COMMERCIALLY_UNAVAILABLE");
  if (activation && facts.storefront.activeListingCount >= facts.activeListingAllowance) {
    blockers.push("STOREFRONT_ACTIVE_LISTING_LIMIT");
  }
  if (!activation && !facts.storefront.publiclyAccessible) blockers.push("STOREFRONT_NOT_PUBLICLY_ACCESSIBLE");

  const ordered = PROMOTED_LISTING_BLOCKERS.filter((b) => blockers.includes(b));
  return { notEvaluated: PROMOTED_LISTING_NOT_EVALUATED, blockers: ordered, eligible: ordered.length === 0 };
}
