/**
 * Offer-version pricing provenance (Phase 1.46C; G1-D1, D18 resolved 2026-12-04).
 *
 * The Seller defines the price `P` (Contract §15). When the Seller authors an
 * Offer version, Monacado derives a **reference wholesale** `W_ref` from `P`
 * under the versioned Commercial Policy applicable at that instant (§17.2, §28;
 * the platform default today — no Seller-specific wholesale agreement exists),
 * and a percentage commission is computed on `W_ref`, half-up, and FROZEN on the
 * version as `C` (§18, D18-1, D18-2).
 *
 * The reference is **provenance, never authority over a sale**. At every
 * transaction commitment the actual `W` is derived again under the terms then
 * in force (§20.4, D12), and the frozen `C` is compared with it; nothing here
 * participates in that, and nothing recorded here is ever recomputed.
 *
 * Pure. No database, clock, environment, randomness, or network. Server-only by
 * convention (not exported through the browser-facing barrel).
 */

import {
  ListingEconomicsError,
  calculateMorWholesaleAcquisition,
  type MonacadoWholesaleAcquisitionPolicy,
} from "./listing-source";
import {
  OfferReferencePricing,
  type OfferCommercialTerms,
  type OfferReferencePricing as ReferencePricing,
} from "./offer-source";

/** Why reference pricing could not be derived. A closed vocabulary. */
export type ReferencePricingRefusal =
  /** The policy is not in the Offer price's currency. */
  | "POLICY_CURRENCY_MISMATCH"
  /** `P` does not cover Monacado's retention, so `W_ref` would be negative. */
  | "REFERENCE_WHOLESALE_NEGATIVE";

export class ReferencePricingError extends Error {
  readonly code: ReferencePricingRefusal;
  constructor(code: ReferencePricingRefusal, message: string) {
    super(message);
    this.name = "ReferencePricingError";
    this.code = code;
  }
}

/**
 * Derive `W_ref` for a Seller-defined price under one exact, bindable
 * Commercial Policy version, and name that version. The rounding basis is the
 * policy's own (half-up to the minor unit) — the only one either calculator
 * admits. Throws `ReferencePricingError`.
 */
export function deriveOfferReferencePricing(input: {
  terms: OfferCommercialTerms;
  policy: MonacadoWholesaleAcquisitionPolicy;
}): ReferencePricing {
  const price = input.terms.price;
  if (price.type !== "SELLER_DEFINED") {
    throw new TypeError("reference pricing is derived only for a Seller-defined price");
  }
  if (input.policy.currency !== price.sellerPriceCurrency) {
    throw new ReferencePricingError(
      "POLICY_CURRENCY_MISMATCH",
      "the Commercial Policy is not denominated in the Offer price's currency",
    );
  }
  let wholesale: number;
  try {
    wholesale = calculateMorWholesaleAcquisition({
      commercialRetailPriceMinorUnits: price.sellerPriceMinorUnits,
      currency: price.sellerPriceCurrency,
      policy: input.policy,
    }).morWholesaleAcquisitionAmountMinorUnits;
  } catch (error) {
    if (error instanceof ListingEconomicsError && error.code === "NEGATIVE_ACQUISITION_AMOUNT") {
      throw new ReferencePricingError(
        "REFERENCE_WHOLESALE_NEGATIVE",
        "the Seller-defined price does not cover Monacado's retention under the applicable policy",
      );
    }
    throw error;
  }
  return OfferReferencePricing.parse({
    referenceWholesaleMinorUnits: wholesale,
    commercialPolicyId: input.policy.policyId,
    commercialPolicyVersion: input.policy.policyVersion,
    roundingBasis: input.policy.roundingPolicy,
  });
}

/**
 * Audit check: does a recorded reference still follow from `P` and the exact
 * policy version it names? Used to verify history, never to repair it — a
 * mismatch is a fault to surface. `policy` must be the version the record names.
 */
export function verifyOfferReferencePricing(input: {
  terms: OfferCommercialTerms;
  referencePricing: ReferencePricing;
  policy: MonacadoWholesaleAcquisitionPolicy;
}): boolean {
  if (
    input.policy.policyId !== input.referencePricing.commercialPolicyId ||
    input.policy.policyVersion !== input.referencePricing.commercialPolicyVersion
  ) {
    return false;
  }
  try {
    const derived = deriveOfferReferencePricing({ terms: input.terms, policy: input.policy });
    return (
      derived.referenceWholesaleMinorUnits === input.referencePricing.referenceWholesaleMinorUnits &&
      derived.roundingBasis === input.referencePricing.roundingBasis
    );
  } catch (error) {
    if (error instanceof ReferencePricingError) return false;
    throw error;
  }
}
