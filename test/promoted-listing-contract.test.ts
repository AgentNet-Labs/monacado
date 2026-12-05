/**
 * Phase 1.45 / 1.46C — the pure promoted-Listing decisions: the economics of a
 * sale at the Seller-defined price under the governing terms (G1-D1, D18, D12),
 * Promoter readiness, and the ordered activation/transaction gate. No database.
 */

import {
  COMMERCIAL_UNAVAILABILITY_CLEARING_REASONS,
  SELLER_ACTION_REQUIRED_BLOCKERS,
  commercialUnavailabilityReasonOf,
  sellerActionRequired,
} from "../src/contracts/marketplace/promoted-listing-availability";
import { describe, expect, it } from "vitest";
import {
  ActivatePromotedListingInput,
  CreatePromotedListingDraftInput,
  PROMOTED_LISTING_BLOCKERS,
  PROMOTER_READINESS_BLOCKERS,
  PROMOTED_LISTING_NOT_EVALUATED,
  PROMOTER_PRICE_INPUT_KEYS,
  carriesPromoterPriceInput,
  decidePromotedListingCommerce,
  evaluatePromotedPrice,
  evaluatePromoterReadiness,
  type GoverningOfferTerms,
  type PromotedListingCommerceFacts,
  type PromoterReadinessFacts,
} from "../src/contracts/marketplace/promoted-listing";
import type { RecordedOfferAcceptance } from "../src/contracts/marketplace/promotion-offer-acceptance";
import {
  ACTIVE_LISTINGS_INCLUDED_PER_STOREFRONT,
  ListingPlacement,
  LISTING_BLOCKING_REASONS,
} from "../src/contracts/marketplace/listing-source";

/* Synthetic, in the shape of the Contract's §18 rule: 7.5% of retail + $1.00. */
const POLICY = {
  policyId: "mon:policy:acquisition/synthetic",
  policyVersion: "1",
  currency: "USD",
  retainedPercentageBasisPoints: 750,
  retainedFixedAmountMinorUnits: 100,
  roundingPolicy: "HALF_UP_TO_MINOR_UNIT" as const,
};

/** P = $50.00 set by the Seller; C = $4.00 frozen on the version. */
const TERMS: GoverningOfferTerms = {
  sourceRecordVersion: "1",
  internalOfferId: "mon:offer:synthetic",
  offerSourceRecordId: "mon:srec:synthetic",
  pricing: { sellerPriceMinorUnits: 5_000, currency: "USD", frozenCommissionMinorUnits: 400 },
};
const withPricing = (pricing: Partial<NonNullable<GoverningOfferTerms["pricing"]>>): GoverningOfferTerms => ({
  ...TERMS,
  pricing: { ...TERMS.pricing!, ...pricing },
});

const usd = (retailPriceMinorUnits: number) => ({ retailPriceMinorUnits, retailPriceCurrency: "USD" });

describe("Phase 1.46C — promoted economics at the Seller-defined price", () => {
  it("prices at P, derives W under the policy in force, and pays the Promoter exactly the frozen C", () => {
    /* retained = round(7.5% × 5000) + 100 = 375 + 100 = 475; W = 4525;
       Seller = W − C = 4125; Promoter = C = 400; 4125 + 400 + 475 = 5000 = P. */
    const result = evaluatePromotedPrice({ terms: TERMS, policy: POLICY });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("unreachable");
    expect(result.economics).toEqual({
      pricingModel: "SELLER_DEFINED_PRICE",
      commercialRetailPriceMinorUnits: 5_000,
      monacadoRetainedAmountMinorUnits: 475,
      morWholesaleAcquisitionAmountMinorUnits: 4_525,
      sellerFundedCommissionMinorUnits: 400,
      sellerProceedsMinorUnits: 4_125,
      currency: "USD",
      policyId: POLICY.policyId,
      policyVersion: "1",
    });
  });

  it("accepts C exactly equal to W, and refuses C one minor unit above it — never adjusting C (§20.4)", () => {
    const equal = evaluatePromotedPrice({ terms: withPricing({ frozenCommissionMinorUnits: 4_525 }), policy: POLICY });
    expect(equal.ok).toBe(true);
    if (!equal.ok) throw new Error("unreachable");
    expect(equal.economics.sellerProceedsMinorUnits).toBe(0);
    expect(equal.economics.sellerFundedCommissionMinorUnits).toBe(4_525);
    expect(evaluatePromotedPrice({ terms: withPricing({ frozenCommissionMinorUnits: 4_526 }), policy: POLICY })).toEqual({
      ok: false,
      blocker: "COMMISSION_EXCEEDS_WHOLESALE",
    });
  });

  it("D12 — a later policy derives a new W at commitment; the frozen C is unchanged, and a conflict refuses", () => {
    /* A stricter policy after the Seller authored the version: 20% + $1.00. */
    const stricter = { ...POLICY, policyVersion: "2", retainedPercentageBasisPoints: 2_000 };
    /* W under v2 = 5000 − (1000 + 100) = 3900. C = 400 still fits, untouched. */
    const fits = evaluatePromotedPrice({ terms: TERMS, policy: stricter });
    expect(fits.ok).toBe(true);
    if (!fits.ok) throw new Error("unreachable");
    expect(fits.economics.morWholesaleAcquisitionAmountMinorUnits).toBe(3_900);
    expect(fits.economics.sellerFundedCommissionMinorUnits).toBe(400);
    expect(fits.economics.policyVersion).toBe("2");
    /* A fixed C = $45.00 that fit W_ref under v1 (4525) exceeds W under v2. */
    const conflict = evaluatePromotedPrice({ terms: withPricing({ frozenCommissionMinorUnits: 4_500 }), policy: stricter });
    expect(conflict).toEqual({ ok: false, blocker: "COMMISSION_EXCEEDS_WHOLESALE" });
    expect(evaluatePromotedPrice({ terms: withPricing({ frozenCommissionMinorUnits: 4_500 }), policy: POLICY }).ok).toBe(true);
  });

  it("refuses legacy terms, no policy, a currency mismatch, and a price below the retention — each its own code", () => {
    expect(evaluatePromotedPrice({ terms: { ...TERMS, pricing: null }, policy: POLICY })).toEqual({
      ok: false,
      blocker: "OFFER_PRICING_PROVENANCE_MISSING",
    });
    /* Fails closed rather than inventing a rate. */
    expect(evaluatePromotedPrice({ terms: TERMS, policy: null })).toEqual({ ok: false, blocker: "NO_EFFECTIVE_COMMERCIAL_POLICY" });
    expect(evaluatePromotedPrice({ terms: withPricing({ currency: "EUR" }), policy: POLICY })).toEqual({
      ok: false,
      blocker: "PRICE_CURRENCY_MISMATCH",
    });
    expect(evaluatePromotedPrice({ terms: withPricing({ sellerPriceMinorUnits: 50, frozenCommissionMinorUnits: 0 }), policy: POLICY })).toEqual({
      ok: false,
      blocker: "WHOLESALE_NEGATIVE",
    });
  });

  it("uses the governing version's own P and C — a running promotion prices the sale", () => {
    const promotion: GoverningOfferTerms = {
      ...TERMS,
      sourceRecordVersion: "2",
      pricing: { sellerPriceMinorUnits: 4_000, currency: "USD", frozenCommissionMinorUnits: 300 },
    };
    const result = evaluatePromotedPrice({ terms: promotion, policy: POLICY });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("unreachable");
    expect(result.economics.commercialRetailPriceMinorUnits).toBe(4_000);
    expect(result.economics.sellerFundedCommissionMinorUnits).toBe(300);
  });

  it("reconciles P exactly across a sweep of prices, policies, and commissions", () => {
    for (const price of [1_00, 1_99, 4_433, 10_000, 99_999, 1_234_567]) {
      for (const bp of [0, 750, 1_250, 2_000]) {
        for (const c of [0, 1, 250, 9_999]) {
          const result = evaluatePromotedPrice({
            terms: withPricing({ sellerPriceMinorUnits: price, frozenCommissionMinorUnits: c }),
            policy: { ...POLICY, retainedPercentageBasisPoints: bp },
          });
          if (!result.ok) {
            expect(["COMMISSION_EXCEEDS_WHOLESALE", "WHOLESALE_NEGATIVE"]).toContain(result.blocker);
            continue;
          }
          const e = result.economics;
          expect(e.sellerProceedsMinorUnits + e.sellerFundedCommissionMinorUnits + e.monacadoRetainedAmountMinorUnits).toBe(price);
          expect(e.sellerFundedCommissionMinorUnits).toBe(c);
          expect(Number.isInteger(e.morWholesaleAcquisitionAmountMinorUnits)).toBe(true);
        }
      }
    }
  });
});

describe("Phase 1.46C — Promoter price inputs are refused, not ignored", () => {
  it("detects every price-shaped key a Promoter might send", () => {
    for (const key of PROMOTER_PRICE_INPUT_KEYS) expect(carriesPromoterPriceInput({ storefrontHandle: "s", [key]: "1" })).toBe(true);
    expect(carriesPromoterPriceInput({ storefrontHandle: "s" })).toBe(false);
    expect(carriesPromoterPriceInput(null)).toBe(false);
    expect(carriesPromoterPriceInput("retail")).toBe(false);
  });

  it("the draft input has no price member at all", () => {
    const base = {
      productRef: "mon:product:01J0000000000000000000000A",
      storefrontHandle: "shop",
      actingAccountId: "acct",
      now: "2026-10-29T00:00:00.000Z",
    };
    expect(Object.keys(CreatePromotedListingDraftInput.shape).sort()).toEqual(["actingAccountId", "now", "productRef", "storefrontHandle"]);
    expect(CreatePromotedListingDraftInput.safeParse({ ...base, retail: usd(5_000) }).success).toBe(false);
    expect(CreatePromotedListingDraftInput.safeParse({ ...base, retail: null }).success).toBe(false);
  });
});

const READY_ACCOUNT = { emailVerifiedAt: "2026-01-01T00:00:00.000Z", firstName: "Pat", lastName: "Doe" };
const READY_PARTICIPANT = {
  status: "ACTIVE",
  suspended: false,
  restricted: false,
  promoterRoleStatus: "ACTIVE",
  commerceApproval: "APPROVED",
};

describe("Phase 1.45 — Promoter readiness", () => {
  it("is empty for a fully ready Promoter", () => {
    expect(evaluatePromoterReadiness({ account: READY_ACCOUNT, participant: READY_PARTICIPANT })).toEqual([]);
  });

  it("reports every blocker, in order", () => {
    const facts: PromoterReadinessFacts = {
      account: { emailVerifiedAt: null, firstName: " ", lastName: null },
      participant: {
        status: "DRAFT",
        suspended: true,
        restricted: true,
        promoterRoleStatus: "PENDING",
        commerceApproval: "NONE",
      },
    };
    expect(evaluatePromoterReadiness(facts)).toEqual([
      "EMAIL_UNVERIFIED",
      "FIRST_NAME_MISSING",
      "LAST_NAME_MISSING",
      "PARTICIPANT_SUSPENDED",
      "PARTICIPANT_NOT_ACTIVE",
      "PROMOTER_ROLE_NOT_ACTIVE",
      "COMMERCE_APPROVAL_MISSING",
      "PARTICIPANT_RESTRICTED",
    ]);
  });

  it("Phase 1.46B — has no payment blocker (Contract §31.7)", () => {
    expect(PROMOTER_READINESS_BLOCKERS as readonly string[]).not.toContain("PAYMENT_NOT_READY");
    expect(PROMOTED_LISTING_BLOCKERS as readonly string[]).not.toContain("PAYMENT_NOT_READY");
  });

  it("stops at a missing participant", () => {
    expect(evaluatePromoterReadiness({ account: READY_ACCOUNT, participant: null })).toEqual(["PARTICIPANT_MISSING"]);
  });
});

type Acceptance = RecordedOfferAcceptance & { id: string };
const ELIGIBLE_TERMS = {
  notEvaluated: [],
  eligible: true as const,
  governing: {
    internalOfferId: "o",
    offerSourceRecordId: "s",
    standingVersion: "1",
    promotionVersion: null,
    termsKind: "STANDING" as const,
  },
  authorizationId: "a",
  acceptance: { id: "x" } as unknown as Acceptance,
};

function facts(overrides: Partial<PromotedListingCommerceFacts<Acceptance>> = {}): PromotedListingCommerceFacts<Acceptance> {
  return {
    purpose: "ACTIVATION",
    lifecycle: "DRAFT",
    terms: ELIGIBLE_TERMS as PromotedListingCommerceFacts<Acceptance>["terms"],
    storefront: { controllerHasAuthority: true, ownedBySeller: false, publiclyAccessible: false, activeListingCount: 0 },
    promoterReadiness: [],
    sellerMayTransact: true,
    economics: evaluatePromotedPrice({ terms: TERMS, policy: POLICY }),
    commerciallyUnavailable: false,
    activeListingAllowance: ACTIVE_LISTINGS_INCLUDED_PER_STOREFRONT,
    ...overrides,
  };
}

describe("Phase 1.45 — the promoted Listing commerce gate", () => {
  it("activates a ready DRAFT, and always names what it did not evaluate", () => {
    const decision = decidePromotedListingCommerce(facts());
    expect(decision).toEqual({ eligible: true, blockers: [], notEvaluated: PROMOTED_LISTING_NOT_EVALUATED });
  });

  it("includes five ACTIVE Listings per Storefront: the fifth activates, the sixth does not", () => {
    expect(ACTIVE_LISTINGS_INCLUDED_PER_STOREFRONT).toBe(5);
    const at = (activeListingCount: number) =>
      decidePromotedListingCommerce(
        facts({ storefront: { controllerHasAuthority: true, ownedBySeller: false, publiclyAccessible: false, activeListingCount } }),
      );
    expect(at(4).eligible).toBe(true);
    expect(at(5).blockers).toEqual(["STOREFRONT_ACTIVE_LISTING_LIMIT"]);
  });

  it("does not apply the limit, or require a draft, to a TRANSACTION — but requires public exposure and Seller standing", () => {
    const decision = decidePromotedListingCommerce(
      facts({
        purpose: "TRANSACTION",
        lifecycle: "ACTIVE",
        sellerMayTransact: false,
        storefront: { controllerHasAuthority: true, ownedBySeller: false, publiclyAccessible: false, activeListingCount: 99 },
      }),
    );
    expect(decision.blockers).toEqual(["SELLER_NOT_PERMITTED", "STOREFRONT_NOT_PUBLICLY_ACCESSIBLE"]);
  });

  it("reports every blocker in the declared order, deduplicated", () => {
    const decision = decidePromotedListingCommerce(
      facts({
        lifecycle: "ACTIVE",
        terms: { notEvaluated: [], eligible: false, blockers: ["AUTHORIZATION_NOT_APPROVED", "PRODUCT_NOT_ACTIVE"] },
        storefront: { controllerHasAuthority: false, ownedBySeller: true, publiclyAccessible: false, activeListingCount: 5 },
        promoterReadiness: ["COMMERCE_APPROVAL_MISSING"],
        economics: evaluatePromotedPrice({ terms: { ...TERMS, pricing: null }, policy: POLICY }),
      }),
    );
    expect(decision.eligible).toBe(false);
    expect(decision.blockers).toEqual([
      "LISTING_NOT_DRAFT",
      "PRODUCT_NOT_ACTIVE",
      "AUTHORIZATION_NOT_APPROVED",
      "STOREFRONT_AUTHORITY_REQUIRED",
      "STOREFRONT_OWNED_BY_SELLER",
      "COMMERCE_APPROVAL_MISSING",
      "OFFER_PRICING_PROVENANCE_MISSING",
      "STOREFRONT_ACTIVE_LISTING_LIMIT",
    ]);
    for (const b of decision.blockers) expect(PROMOTED_LISTING_BLOCKERS).toContain(b);
  });

  it("refuses a frozen commission above W at activation and at a transaction (§20.4)", () => {
    const conflict = evaluatePromotedPrice({ terms: withPricing({ frozenCommissionMinorUnits: 4_600 }), policy: POLICY });
    expect(decidePromotedListingCommerce(facts({ economics: conflict })).blockers).toEqual(["COMMISSION_EXCEEDS_WHOLESALE"]);
    expect(
      decidePromotedListingCommerce(
        facts({
          purpose: "TRANSACTION",
          lifecycle: "ACTIVE",
          economics: conflict,
          storefront: { controllerHasAuthority: true, ownedBySeller: false, publiclyAccessible: true, activeListingCount: 1 },
        }),
      ).blockers,
    ).toEqual(["COMMISSION_EXCEEDS_WHOLESALE"]);
  });

  it("a durable commercial unavailability refuses on its own, even where the policy would now price the version (1.46E)", () => {
    const priced = facts({
      purpose: "TRANSACTION",
      lifecycle: "ACTIVE",
      commerciallyUnavailable: true,
      storefront: { controllerHasAuthority: true, ownedBySeller: false, publiclyAccessible: true, activeListingCount: 1 },
    });
    expect(priced.economics?.ok).toBe(true);
    const decision = decidePromotedListingCommerce(priced);
    expect(decision.eligible).toBe(false);
    expect(decision.blockers).toEqual(["COMMERCIALLY_UNAVAILABLE"]);
    expect(decidePromotedListingCommerce(facts({ commerciallyUnavailable: true })).blockers).toEqual(["COMMERCIALLY_UNAVAILABLE"]);
  });

  it("a durable unavailability never hides an unrelated restriction — every blocker is still reported (1.46E)", () => {
    const decision = decidePromotedListingCommerce(
      facts({
        commerciallyUnavailable: true,
        promoterReadiness: ["PARTICIPANT_SUSPENDED"],
        terms: { eligible: false, blockers: ["AUTHORIZATION_NOT_APPROVED"] } as never,
      }),
    );
    expect(decision.blockers).toEqual(expect.arrayContaining(["AUTHORIZATION_NOT_APPROVED", "PARTICIPANT_SUSPENDED", "COMMERCIALLY_UNAVAILABLE"]));
  });

  it("names the Seller-action blockers and maps only §20.4 conflicts to a durable reason (1.46E)", () => {
    expect(sellerActionRequired(["COMMISSION_EXCEEDS_WHOLESALE"])).toBe(true);
    expect(sellerActionRequired(["WHOLESALE_NEGATIVE"])).toBe(true);
    expect(sellerActionRequired(["TERMS_NOT_ACCEPTED", "COMMERCIALLY_UNAVAILABLE"])).toBe(true);
    expect(sellerActionRequired(["AUTHORIZATION_NOT_APPROVED", "NO_EFFECTIVE_COMMERCIAL_POLICY"])).toBe(false);
    expect(commercialUnavailabilityReasonOf("COMMISSION_EXCEEDS_WHOLESALE")).toBe("COMMISSION_EXCEEDS_WHOLESALE");
    expect(commercialUnavailabilityReasonOf("WHOLESALE_NEGATIVE")).toBe("WHOLESALE_NEGATIVE");
    for (const other of ["NO_EFFECTIVE_COMMERCIAL_POLICY", "OFFER_PRICING_PROVENANCE_MISSING", "PRICE_CURRENCY_MISMATCH"]) {
      expect(commercialUnavailabilityReasonOf(other)).toBeNull();
    }
    for (const b of SELLER_ACTION_REQUIRED_BLOCKERS) expect(PROMOTED_LISTING_BLOCKERS).toContain(b);
    expect([...COMMERCIAL_UNAVAILABILITY_CLEARING_REASONS]).toEqual(["OFFER_VERSION_SUPERSEDED", "PROMOTION_ENDED"]);
  });

  it("has no Promoter-price blocker left in its vocabulary (1.46C)", () => {
    for (const retired of ["RETAIL_PRICE_MISSING", "NEGATIVE_PROMOTER_PROCEEDS", "RETAIL_ECONOMICS_NOT_VIABLE", "RETAIL_CURRENCY_MISMATCH"]) {
      expect(PROMOTED_LISTING_BLOCKERS as readonly string[]).not.toContain(retired);
    }
  });
});

describe("Phase 1.45 — the package-based placement shape", () => {
  it("names no Offer, may be unpriced, and refuses a legacy binding beside it", () => {
    expect(ListingPlacement.safeParse({ listingType: "PROMOTED", termsBasis: "PROMOTION_PACKAGE", retail: null }).success).toBe(true);
    expect(
      ListingPlacement.safeParse({
        listingType: "PROMOTED",
        termsBasis: "PROMOTION_PACKAGE",
        retail: usd(5_000),
        offerDependency: { internalOfferId: "x" },
      }).success,
    ).toBe(false);
    expect(ListingPlacement.safeParse({ listingType: "PROMOTED", termsBasis: "OFFER_COPY", retail: null }).success).toBe(false);
  });

  it("takes only references as draft input — no price, Offer, policy, or participant", () => {
    const base = {
      productRef: "mon:product:01J0000000000000000000000A",
      storefrontHandle: "shop",
      actingAccountId: "acct",
      now: "2026-10-29T00:00:00.000Z",
    };
    for (const extra of [{ offerRef: "x" }, { controllingParticipantId: "p" }, { acquisitionPolicy: POLICY }]) {
      expect(CreatePromotedListingDraftInput.safeParse({ ...base, ...extra }).success).toBe(false);
    }
    expect(ActivatePromotedListingInput.safeParse({ listingRef: "x", actingAccountId: "a", now: base.now }).success).toBe(false);
  });

  it("adds the bounded checkout-closure code to the buyer vocabulary", () => {
    expect(LISTING_BLOCKING_REASONS).toContain("PROMOTED_COMMERCE_NOT_ENABLED");
  });
});
