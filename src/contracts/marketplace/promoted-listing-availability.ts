/**
 * Promoted Listing commercial availability (Phase 1.46E; Contract §20.4, D18;
 * 1.46C ruling 6) — the bounded vocabulary of the durable record.
 *
 * A promoted Listing is **commercially unavailable** when, under the wholesale
 * terms that would govern a new commitment, the commission frozen on the
 * governing Offer version exceeds the wholesale `W` — or `W` is negative. The
 * commerce gate derives that at every evaluation; a *governed* evaluation that
 * finds it (activation, a checkout commitment, or an explicit availability
 * evaluation) also records it durably, with the Seller's notice, in one
 * transaction. The record then holds the Listing unavailable until the Seller
 * supersedes that Offer version (§20.4: "the Seller resolves the conflict only
 * through a new governed Offer version").
 *
 * Pure: no database, clock, or environment.
 */

import { z } from "zod";
import type { PromotedListingBlocker } from "./promoted-listing";

/** Why the Listing is unavailable. Never amounts. */
export const COMMERCIAL_UNAVAILABILITY_REASONS = ["COMMISSION_EXCEEDS_WHOLESALE", "WHOLESALE_NEGATIVE"] as const;
export const CommercialUnavailabilityReason = z.enum(COMMERCIAL_UNAVAILABILITY_REASONS);
export type CommercialUnavailabilityReason = z.infer<typeof CommercialUnavailabilityReason>;

/** Which governed evaluation detected it. A Buyer's view is not one: it records nothing. */
export const COMMERCIAL_UNAVAILABILITY_DETECTION_CONTEXTS = ["ACTIVATION", "CHECKOUT", "EVALUATION"] as const;
export const CommercialUnavailabilityDetectionContext = z.enum(COMMERCIAL_UNAVAILABILITY_DETECTION_CONTEXTS);
export type CommercialUnavailabilityDetectionContext = z.infer<typeof CommercialUnavailabilityDetectionContext>;

/**
 * Why a record was cleared: its Offer version can no longer govern. There is
 * deliberately no policy-change or operator code — neither is authorized to
 * restore (see the Phase 1.46E brief, ruling R1).
 */
export const COMMERCIAL_UNAVAILABILITY_CLEARING_REASONS = ["OFFER_VERSION_SUPERSEDED", "PROMOTION_ENDED"] as const;
export const CommercialUnavailabilityClearingReason = z.enum(COMMERCIAL_UNAVAILABILITY_CLEARING_REASONS);
export type CommercialUnavailabilityClearingReason = z.infer<typeof CommercialUnavailabilityClearingReason>;

/** Gate blockers that mean "the Seller's terms conflict with the wholesale" — the Seller must act. */
export const SELLER_ACTION_REQUIRED_BLOCKERS = [
  "COMMISSION_EXCEEDS_WHOLESALE",
  "WHOLESALE_NEGATIVE",
  "COMMERCIALLY_UNAVAILABLE",
] as const satisfies readonly PromotedListingBlocker[];

/** True when any blocker is a commercial conflict only the Seller can resolve (§20.4). */
export function sellerActionRequired(blockers: readonly string[]): boolean {
  const codes: readonly string[] = SELLER_ACTION_REQUIRED_BLOCKERS;
  return blockers.some((b) => codes.includes(b));
}

/** Map a price blocker to a durable reason, or `null` when it is not a §20.4 conflict. */
export function commercialUnavailabilityReasonOf(blocker: string): CommercialUnavailabilityReason | null {
  return blocker === "COMMISSION_EXCEEDS_WHOLESALE" || blocker === "WHOLESALE_NEGATIVE" ? blocker : null;
}
