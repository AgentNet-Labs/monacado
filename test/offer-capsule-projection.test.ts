/**
 * Offer Capsule Projection tests (Phase 0M.2B; Offer capsule 3.0.0 since
 * Phase 1.46D — the fixture is a compliant Seller-priced version, and §12, §13,
 * §15, and §25 prove the 3.0.0 price, the withheld commission, the legacy
 * refusal, and the version rules, including historical 2.0.0 readability).
 *
 * NO DATABASE, NO NETWORK, NO CLOCK. The mapper is a pure function of one
 * identified source version plus one validated context; every instant in this
 * file is an explicit literal.
 *
 * The numbered `describe` blocks correspond one-to-one with the properties Phase
 * 0M.2B was required to prove.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { publishedContentHash } from "../src/contracts/integrity/hash";
import { COMMERCE_CONTEXT } from "../src/contracts/ontology/commerce.context";
import { ALL_TERMS } from "../src/contracts/ontology/commerce.ontology";
import {
  OfferSourceVersion,
  calculateOfferEconomics,
} from "../src/contracts/marketplace/offer-source";
import {
  FORBIDDEN_INTERNAL_ID_PREFIXES,
  LEGACY_OFFER_CAPSULE_SHAPE_VERSION,
  LegacyOfferCapsuleProjectionV2,
  OFFER_CAPSULE_SHAPE_VERSION,
  OFFER_TYPE,
  OfferCapsuleData,
  OfferCapsuleProjection,
  PUBLIC_COMMERCIAL_STATES,
  PublicCommercialState,
  findInternalIdentifiers,
  validateOfferCapsuleProjection,
} from "../src/contracts/marketplace/offer.capsule";
import {
  CORRECTED_OFFER_CAPSULE_MAJOR,
  SELLER_PRICED_OFFER_CAPSULE_MAJOR,
  SUPPORTED_OFFER_CAPSULE_VERSION,
  OFFER_PROJECTION_MAPPING_VERSION,
  OfferProjectionContext,
  OfferProjectionError,
  evaluateOfferProjectionEligibility,
  projectOfferCapsule,
} from "../src/contracts/marketplace/offer.projection";

// — Fixtures —

const body = (n: number): string => String(n).padStart(26, "0");
const opaque = (n: number): string => `${"0".repeat(25)}${n.toString(36).toUpperCase()}`;

const OFFER_SREC_ID = `mon:srec:${body(1)}`;
const INTERNAL_OFFER_ID = `mon:offer:${body(2)}`;
const PRODUCT_ID = `mon:product:${body(3)}`;
const OTHER_PRODUCT_ID = `mon:product:${body(4)}`;
const SELLER_PARTICIPANT_ID = `mon:mpart:${body(5)}`;
const OTHER_PARTICIPANT_ID = `mon:mpart:${body(6)}`;
const ACTOR_ID = `mon:actor:${body(7)}`;

const OFFER_NODE = `an:node:${opaque(1)}`;
const PRODUCT_NODE = `an:node:${opaque(2)}`;
const AUTHORITY_NODE = `an:node:${opaque(3)}`;
const CAPSULE_ID = `an:capsule:${opaque(4)}`;

/** A compliant Seller-priced version (Phase 1.46C): P = 100.00 USD. */
const SELLER_PRICE = { type: "SELLER_DEFINED", sellerPriceMinorUnits: 10_000, sellerPriceCurrency: "USD" } as const;
const SELLER_TERMS = { price: SELLER_PRICE, promotion: { type: "NOT_PROMOTABLE" } } as const;
/** W_ref under 7.5% + 1.00: 10 000 − (750 + 100) = 9 150. Never public. */
const REFERENCE_PRICING = {
  referenceWholesaleMinorUnits: 9_150,
  commercialPolicyId: "mon-standard-wholesale",
  commercialPolicyVersion: "7",
  roundingBasis: "HALF_UP_TO_MINOR_UNIT",
} as const;
/** A legacy wholesale-priced version — readable history, never published as 3.0.0. */
const PAID_TERMS = {
  price: { type: "PAID", wholesalePriceMinorUnits: 10_000, wholesalePriceCurrency: "USD" },
  promotion: { type: "NOT_PROMOTABLE" },
} as const;

const PCT_15 = { type: "PROMOTABLE", commission: { method: "PERCENT_OF_WHOLESALE", commissionBasisPoints: 1_500 } } as const;
const FIXED_25 = {
  type: "PROMOTABLE",
  commission: { method: "FIXED_AMOUNT", fixedCommissionMinorUnits: 2_500, fixedCommissionCurrency: "USD" },
} as const;

function sourceVersion(overrides: Record<string, unknown> = {}): OfferSourceVersion {
  const terms = (overrides.terms ?? SELLER_TERMS) as { price: { type: string } };
  const referencePricing =
    "referencePricing" in overrides
      ? (overrides.referencePricing as typeof REFERENCE_PRICING | null)
      : terms.price.type === "SELLER_DEFINED"
        ? REFERENCE_PRICING
        : null;
  return OfferSourceVersion.parse({
    offerSourceRecordId: OFFER_SREC_ID,
    sourceRecordVersion: "3",
    supersedesSourceRecordVersion: "2",
    internalOfferId: INTERNAL_OFFER_ID,
    sourceSystem: "monacado",
    sourceRecordType: "Offer",
    sourceClass: "governed-database-record",
    internalProductId: PRODUCT_ID,
    sellerParticipantId: SELLER_PARTICIPANT_ID,
    termsKind: "STANDING",
    terms: SELLER_TERMS,
    referencePricing,
    promotionWindow: null,
    basisStandingVersion: null,
    economics: calculateOfferEconomics(terms as never, referencePricing as never),
    authorizedBySellerParticipantId: SELLER_PARTICIPANT_ID,
    authorizedByActorId: ACTOR_ID,
    recordedAt: "2026-08-01T12:00:00.000Z",
    ...overrides,
  });
}

function projectionContext(overrides: Record<string, unknown> = {}): OfferProjectionContext {
  return OfferProjectionContext.parse({
    offerBinding: { offerNode: OFFER_NODE, internalOfferId: INTERNAL_OFFER_ID },
    productBinding: { productNode: PRODUCT_NODE, internalProductId: PRODUCT_ID },
    authorityBinding: {
      authorityNode: AUTHORITY_NODE,
      sellerParticipantId: SELLER_PARTICIPANT_ID,
    },
    sourceVersionBinding: { offerSourceRecordId: OFFER_SREC_ID, sourceRecordVersion: "3" },
    capsuleId: CAPSULE_ID,
    capsuleVersion: "3.0.0",
    mappingVersion: OFFER_PROJECTION_MAPPING_VERSION,
    generatedAt: "2026-08-02T09:00:00.000Z",
    nodePolicy: { ref: "mon:policy:node/offer", version: "1" },
    capsulePolicy: { ref: "mon:policy:capsule/offer", version: "1" },
    offerLifecycle: "ACTIVE",
    ...overrides,
  });
}

function project(
  sourceOverrides: Record<string, unknown> = {},
  contextOverrides: Record<string, unknown> = {},
) {
  return projectOfferCapsule({
    sourceVersion: sourceVersion(sourceOverrides),
    context: projectionContext(contextOverrides),
  });
}

function expectProjectionError(fn: () => unknown, code: string): void {
  try {
    fn();
    throw new Error(`expected OfferProjectionError(${code}), but no error was thrown`);
  } catch (error) {
    expect(error).toBeInstanceOf(OfferProjectionError);
    expect((error as OfferProjectionError).code).toBe(code);
  }
}

// — 1 —

describe("1. an exact OfferSourceVersion is required", () => {
  it("projects from a complete identified source version", () => {
    const capsule = project();
    expect(capsule.metadata.provenance.sourceRecordId).toBe(OFFER_SREC_ID);
    expect(capsule.metadata.provenance.sourceRecordVersion).toBe("3");
  });

  it("refuses a source version that does not validate", () => {
    expectProjectionError(
      () =>
        projectOfferCapsule({
          sourceVersion: { ...sourceVersion(), sourceRecordVersion: "" } as never,
          context: projectionContext(),
        }),
      "INVALID_SOURCE_VERSION",
    );
  });

  it("refuses a source version missing its identity", () => {
    const { offerSourceRecordId: _omitted, ...withoutId } = sourceVersion();
    expectProjectionError(
      () =>
        projectOfferCapsule({
          sourceVersion: withoutId as never,
          context: projectionContext(),
        }),
      "INVALID_SOURCE_VERSION",
    );
  });

  it("the context must name the exact version being projected", () => {
    expectProjectionError(
      () =>
        project(
          {},
          { sourceVersionBinding: { offerSourceRecordId: OFFER_SREC_ID, sourceRecordVersion: "2" } },
        ),
      "SOURCE_VERSION_BINDING_MISMATCH",
    );
    expectProjectionError(
      () =>
        project(
          {},
          {
            sourceVersionBinding: {
              offerSourceRecordId: `mon:srec:${body(99)}`,
              sourceRecordVersion: "3",
            },
          },
        ),
      "SOURCE_VERSION_BINDING_MISMATCH",
    );
  });
});

// — 2 —

describe("2. a current record or 'latest' input is impossible", () => {
  it("the mapper takes only a source version and a context", () => {
    /* There is no repository, no loader, and no 'latest' parameter to pass. */
    expect(projectOfferCapsule.length).toBe(1);
  });

  it("an OfferSourceRecord is not an OfferSourceVersion and is refused", () => {
    /* The current record carries `currentSourceRecordVersion`, `createdAt`, and
       `updatedAt`, and lacks the authorization trace — so handing one to the
       mapper fails at the schema rather than projecting today's facts under an
       old obligation. */
    const currentRecord = {
      offerSourceRecordId: OFFER_SREC_ID,
      internalOfferId: INTERNAL_OFFER_ID,
      currentSourceRecordVersion: "3",
      internalProductId: PRODUCT_ID,
      sellerParticipantId: SELLER_PARTICIPANT_ID,
      sourceSystem: "monacado",
      sourceRecordType: "Offer",
      sourceClass: "governed-database-record",
      currentPromotionVersion: null,
      offerRef: "ABCDEFGHJKMNPQRSTVWXYZ0123456789",
      createdAt: "2026-08-01T00:00:00.000Z",
      updatedAt: "2026-08-01T00:00:00.000Z",
    };
    expectProjectionError(
      () =>
        projectOfferCapsule({
          sourceVersion: currentRecord as never,
          context: projectionContext(),
        }),
      "INVALID_SOURCE_VERSION",
    );
  });

  it("the source module is never imported for a query helper", () => {
    const source = readFileSync(
      new URL("../src/contracts/marketplace/offer.projection.ts", import.meta.url),
      "utf8",
    );
    /* Code tokens only — the prose above deliberately uses the word "latest" to
       say the mapper must never read it. */
    for (const token of [
      "findFirst",
      "findMany",
      "findLatest",
      "getLatest",
      "prisma",
      "Repository",
      "OfferSourceRecord.parse",
    ]) {
      expect(source).not.toContain(token);
    }
  });
});

// — 3 —

describe("3. the projection context is strict", () => {
  it("rejects unknown keys", () => {
    expect(
      OfferProjectionContext.safeParse({ ...projectionContext(), publishedAt: "x" }).success,
    ).toBe(false);
    expect(
      OfferProjectionContext.safeParse({ ...projectionContext(), extra: 1 }).success,
    ).toBe(false);
  });

  it("requires every binding, the capsule identity, mapping version, and instant", () => {
    for (const key of [
      "offerBinding",
      "productBinding",
      "authorityBinding",
      "sourceVersionBinding",
      "capsuleId",
      "capsuleVersion",
      "mappingVersion",
      "generatedAt",
      "nodePolicy",
      "capsulePolicy",
    ]) {
      const partial = { ...projectionContext() } as Record<string, unknown>;
      delete partial[key];
      expect(OfferProjectionContext.safeParse(partial).success, `${key} must be required`).toBe(
        false,
      );
    }
  });

  it("requires a UTC generation instant and a semver capsule version", () => {
    expect(
      OfferProjectionContext.safeParse({
        ...projectionContext(),
        generatedAt: "2026-08-02T09:00:00+02:00",
      }).success,
    ).toBe(false);
    expect(
      OfferProjectionContext.safeParse({ ...projectionContext(), capsuleVersion: "1" }).success,
    ).toBe(false);
  });

  it("an invalid context fails closed", () => {
    expectProjectionError(
      () =>
        projectOfferCapsule({
          sourceVersion: sourceVersion(),
          context: { ...projectionContext(), capsuleVersion: "not-semver" } as never,
        }),
      "INVALID_PROJECTION_CONTEXT",
    );
  });
});

// — 4 —

describe("4. the Offer Node differs from the internal Offer identity", () => {
  it("the capsule binds to the Node, never to mon:offer:", () => {
    const capsule = project();
    expect(capsule.metadata.bindsToNode).toBe(OFFER_NODE);
    expect(capsule.metadata.bindsToNode).not.toBe(INTERNAL_OFFER_ID);
    expect(JSON.stringify(capsule)).not.toContain(INTERNAL_OFFER_ID);
  });

  it("an internal identifier cannot be used as a Node", () => {
    for (const bad of [INTERNAL_OFFER_ID, OFFER_SREC_ID, PRODUCT_ID, SELLER_PARTICIPANT_ID]) {
      expect(
        OfferProjectionContext.safeParse({
          ...projectionContext(),
          offerBinding: { offerNode: bad, internalOfferId: INTERNAL_OFFER_ID },
        }).success,
      ).toBe(false);
    }
  });

  it("a mismatched Offer binding is refused", () => {
    expectProjectionError(
      () =>
        project(
          {},
          {
            offerBinding: {
              offerNode: OFFER_NODE,
              internalOfferId: `mon:offer:${body(98)}`,
            },
          },
        ),
      "OFFER_BINDING_MISMATCH",
    );
  });
});

// — 5 —

describe("5. a Product binding mismatch fails", () => {
  it("refuses a Product binding for a different Product", () => {
    expectProjectionError(
      () =>
        project(
          {},
          { productBinding: { productNode: PRODUCT_NODE, internalProductId: OTHER_PRODUCT_ID } },
        ),
      "PRODUCT_BINDING_MISMATCH",
    );
  });

  it("the internal Product id never reaches the capsule", () => {
    const capsule = project();
    expect(capsule.data.relationships.itemOffered).toBe(PRODUCT_NODE);
    expect(JSON.stringify(capsule)).not.toContain(PRODUCT_ID);
  });
});

// — 6 —

describe("6. a Seller/public-authority binding mismatch fails", () => {
  it("refuses an authority binding for a different participant", () => {
    expectProjectionError(
      () =>
        project(
          {},
          {
            authorityBinding: {
              authorityNode: AUTHORITY_NODE,
              sellerParticipantId: OTHER_PARTICIPANT_ID,
            },
          },
        ),
      "AUTHORITY_BINDING_MISMATCH",
    );
  });

  it("the participant id never reaches the capsule", () => {
    const capsule = project();
    expect(capsule.data.relationships.offeredBy).toBe(AUTHORITY_NODE);
    expect(JSON.stringify(capsule)).not.toContain(SELLER_PARTICIPANT_ID);
  });
});

// — 7–11 —

describe("7–11. eligibility maps the recorded lifecycle correctly (Phase 1.42)", () => {
  /* Since Phase 1.42 the lifecycle is Seller authority recorded as acts, not a
     version fact; it reaches the projection as a recorded context value. */
  const atLifecycle = (offerLifecycle: string) => project({}, { offerLifecycle });

  it("DRAFT is ineligible", () => {
    expect(evaluateOfferProjectionEligibility({ lifecycle: "DRAFT" })).toEqual({
      eligible: false,
      reason: "DRAFT_NOT_PUBLIC",
    });
    expectProjectionError(() => atLifecycle("DRAFT"), "NOT_PROJECTION_ELIGIBLE");
  });

  it("ACTIVE maps to AVAILABLE", () => {
    expect(evaluateOfferProjectionEligibility({ lifecycle: "ACTIVE" })).toEqual({
      eligible: true,
      commercialState: "AVAILABLE",
    });
    expect(project().data.commercialState).toBe("AVAILABLE");
  });

  it("PAUSED maps to TEMPORARILY_UNAVAILABLE", () => {
    expect(evaluateOfferProjectionEligibility({ lifecycle: "PAUSED" })).toEqual({
      eligible: true,
      commercialState: "TEMPORARILY_UNAVAILABLE",
    });
    expect(atLifecycle("PAUSED").data.commercialState).toBe("TEMPORARILY_UNAVAILABLE");
  });

  it("ENDED maps to ENDED", () => {
    expect(evaluateOfferProjectionEligibility({ lifecycle: "ENDED" })).toEqual({
      eligible: true,
      commercialState: "ENDED",
    });
    expect(atLifecycle("ENDED").data.commercialState).toBe("ENDED");
  });

  it("WITHDRAWN is ineligible in this phase; SUSPENDED is not a lifecycle at all", () => {
    expect(evaluateOfferProjectionEligibility({ lifecycle: "WITHDRAWN" })).toEqual({
      eligible: false,
      reason: "WITHDRAWN_PUBLICATION_DEFERRED",
    });
    expectProjectionError(() => atLifecycle("WITHDRAWN"), "NOT_PROJECTION_ELIGIBLE");
    expect(() => atLifecycle("SUSPENDED")).toThrow();
  });

  it("a lifecycle on the source version is refused — it is not a version fact", () => {
    expect(() => sourceVersion({ lifecycle: "ACTIVE" })).toThrow();
  });

  it("the public vocabulary cannot express DRAFT, SUSPENDED, or WITHDRAWN", () => {
    expect(PUBLIC_COMMERCIAL_STATES).toEqual(["AVAILABLE", "TEMPORARILY_UNAVAILABLE", "ENDED"]);
    for (const internal of ["DRAFT", "SUSPENDED", "WITHDRAWN"]) {
      expect(PublicCommercialState.safeParse(internal).success).toBe(false);
    }
  });

  it("producing an ENDED projection publishes, supersedes, and revokes nothing", () => {
    const capsule = project({}, { offerLifecycle: "ENDED" });
    for (const key of ["publishedBy", "publishedAt", "supersedes", "revokes"]) {
      expect(Object.keys(capsule.metadata)).not.toContain(key);
    }
  });
});

// — 12 (Phase 1.46D) —

describe("12. a version without an authoritative Seller price does not publish", () => {
  it("a legacy PAID (wholesale) version is refused — its wholesale is never read as P", () => {
    expectProjectionError(() => project({ terms: PAID_TERMS }), "UNSUPPORTED_PRICE_MODEL");
    expectProjectionError(
      () => project({ terms: { price: PAID_TERMS.price, promotion: PCT_15 } }),
      "UNSUPPORTED_PRICE_MODEL",
    );
  });

  it("a legacy FREE version is refused", () => {
    expectProjectionError(
      () => project({ terms: { price: { type: "FREE" }, promotion: { type: "NOT_PROMOTABLE" } } }),
      "UNSUPPORTED_PRICE_MODEL",
    );
  });

  it("a Seller-defined version without its reference pricing cannot even be a source version", () => {
    expect(() => sourceVersion({ referencePricing: null })).toThrow();
  });

  it("the refusal precedes nothing it could leak: lifecycle and bindings still fail first", () => {
    expectProjectionError(
      () => project({ terms: PAID_TERMS }, { offerLifecycle: "DRAFT" }),
      "NOT_PROJECTION_ELIGIBLE",
    );
  });
});

// — 13 (Phase 1.46D) —

describe("13. a Seller-priced projection publishes P in minor units with its currency", () => {
  it("carries the exact Seller-defined price and currency", () => {
    expect(project().data.price).toEqual({
      priceType: "SELLER_DEFINED",
      sellerPriceMinorUnits: 10_000,
      sellerPriceCurrency: "USD",
    });
  });

  it("never converts money to a decimal", () => {
    const serialized = JSON.stringify(project());
    expect(serialized).toContain('"sellerPriceMinorUnits":10000');
    expect(serialized).not.toContain("100.00");
    expect(
      OfferCapsuleData.safeParse({
        ...project().data,
        price: { priceType: "SELLER_DEFINED", sellerPriceMinorUnits: 99.99, sellerPriceCurrency: "USD" },
      }).success,
    ).toBe(false);
  });

  it("the 3.0.0 price has no wholesale, FREE, or PAID form", () => {
    const data = project().data;
    for (const price of [
      { priceType: "FREE" },
      { priceType: "PAID", wholesalePriceMinorUnits: 10_000, wholesalePriceCurrency: "USD" },
      { ...data.price, wholesalePriceMinorUnits: 9_150 },
    ]) {
      expect(OfferCapsuleData.safeParse({ ...data, price }).success).toBe(false);
    }
  });

  it("publishes nothing derived from P: no reference wholesale, no policy, no rounding basis", () => {
    const serialized = JSON.stringify(project({ terms: { price: SELLER_PRICE, promotion: PCT_15 } }));
    for (const hidden of ["9150", "referenceWholesale", "mon-standard-wholesale", "commercialPolicy", "HALF_UP", "roundingBasis"]) {
      expect(serialized, hidden).not.toContain(hidden);
    }
  });
});

// — 14 —

const PROMOTION_WINDOW = {
  effectiveFrom: "2026-09-01T00:00:00.000Z",
  effectiveUntil: "2026-10-01T00:00:00.000Z",
};
const promotionSource = (window = PROMOTION_WINDOW) => ({
  termsKind: "SCHEDULED_PROMOTION",
  promotionWindow: window,
  basisStandingVersion: "2",
});

describe("14. a validity interval comes only from a promotion window (Phase 1.42)", () => {
  it("omits both bounds on a STANDING version", () => {
    const capsule = project();
    expect(Object.keys(capsule.data)).not.toContain("validFrom");
    expect(Object.keys(capsule.data)).not.toContain("validThrough");
  });

  it("emits both bounds from a SCHEDULED_PROMOTION version's window", () => {
    const capsule = project(promotionSource());
    expect(capsule.data.validFrom).toBe(PROMOTION_WINDOW.effectiveFrom);
    expect(capsule.data.validThrough).toBe(PROMOTION_WINDOW.effectiveUntil);
  });

  it("a window on a STANDING version, or none on a promotion, is refused", () => {
    expect(() => sourceVersion({ promotionWindow: PROMOTION_WINDOW })).toThrow();
    expect(() => sourceVersion({ ...promotionSource(), promotionWindow: null })).toThrow();
    expect(() => sourceVersion({ ...promotionSource(), basisStandingVersion: null })).toThrow();
  });

  it("an explicit null bound is not a valid public representation", () => {
    expect(
      OfferCapsuleData.safeParse({ ...project().data, validFrom: null }).success,
    ).toBe(false);
  });

  it("absence produces one hash, not two", () => {
    /* The source has exactly one representation of "no interval", so there is
       exactly one capsule and one hash for it. */
    const a = project();
    const b = project();
    expect(a.metadata.contentHash).toBe(b.metadata.contentHash);
  });

  it("ordering survives projection", () => {
    expect(
      OfferCapsuleData.safeParse({
        ...project().data,
        validFrom: "2026-10-01T00:00:00.000Z",
        validThrough: "2026-09-01T00:00:00.000Z",
      }).success,
    ).toBe(false);
  });
});

// — 15 (Phase 1.46D) —

describe("15. promotability is published; commission terms are not (Contract §30)", () => {
  it("a promotable version says so, and carries no commission", () => {
    for (const promotion of [PCT_15, FIXED_25]) {
      const capsule = project({ terms: { price: SELLER_PRICE, promotion } });
      expect(capsule.data.promotable).toBe(true);
      expect(Object.keys(capsule.data)).not.toContain("commission");
    }
  });

  it("a non-promotable version says so", () => {
    expect(project().data.promotable).toBe(false);
  });

  it("no rate, method, or amount reaches the capsule — W_ref would be recoverable from rate and amount", () => {
    /* 15% of W_ref 9 150 = 1 373 (half-up); a fixed 2 500. Neither appears. */
    for (const promotion of [PCT_15, FIXED_25]) {
      const serialized = JSON.stringify(project({ terms: { price: SELLER_PRICE, promotion } }));
      for (const hidden of ["commission", "Commission", "1500", "1373", "2500", "PERCENT_OF_WHOLESALE", "FIXED_AMOUNT"]) {
        expect(serialized, hidden).not.toContain(hidden);
      }
    }
  });

  it("the shape refuses a commission member, so none can be hand-assembled", () => {
    const data = project({ terms: { price: SELLER_PRICE, promotion: PCT_15 } }).data;
    expect(
      OfferCapsuleData.safeParse({
        ...data,
        commission: { commissionMethod: "PERCENT_OF_WHOLESALE", commissionBasisPoints: 1_500, calculatedCommissionMinorUnits: 1_373 },
      }).success,
    ).toBe(false);
  });

  it("two versions differing only in commission terms produce the same public claim set", () => {
    const a = project({ terms: { price: SELLER_PRICE, promotion: PCT_15 } });
    const b = project({ terms: { price: SELLER_PRICE, promotion: FIXED_25 } });
    expect(a.data).toEqual(b.data);
    expect(a.metadata.contentHash).toBe(b.metadata.contentHash);
  });
});

// — 16 —

describe("16. Product descriptive facts are not embedded", () => {
  it("the Offer carries a Product reference, not Product claims", () => {
    const capsule = project();
    for (const productField of [
      "name",
      "description",
      "image",
      "productVersion",
      "specifications",
      "capabilities",
      "generalAvailabilityState",
      "category",
    ]) {
      expect(Object.keys(capsule.data)).not.toContain(productField);
      expect(
        OfferCapsuleData.safeParse({ ...capsule.data, [productField]: "x" }).success,
      ).toBe(false);
    }
  });

  it("the only Product linkage is a Node reference", () => {
    expect(project().data.relationships.itemOffered).toBe(PRODUCT_NODE);
  });
});

// — 17 —

describe("17. internal identifiers are excluded", () => {
  it("no internal identifier appears anywhere in the capsule", () => {
    const capsule = project();
    expect(findInternalIdentifiers(capsule)).toEqual([]);
    const serialized = JSON.stringify(capsule);
    for (const prefix of FORBIDDEN_INTERNAL_ID_PREFIXES) {
      expect(serialized).not.toContain(prefix);
    }
  });

  it("the guard finds an internal identifier smuggled into a string field", () => {
    const capsule = project();
    const tampered = {
      ...capsule,
      metadata: {
        ...capsule.metadata,
        provenance: { ...capsule.metadata.provenance, source: `monacado:Offer:${INTERNAL_OFFER_ID}` },
      },
    };
    expect(findInternalIdentifiers(tampered).length).toBeGreaterThan(0);
    expect(validateOfferCapsuleProjection(tampered).ok).toBe(false);
  });

  it("the source-record identifier is the approved provenance pattern, and is kept", () => {
    /* `mon:srec:` is deliberately NOT forbidden: it is the already-approved
       Product provenance identifier — opaque, business-meaning-free, and the
       whole point of provenance is tracing a claim to the exact governed record
       version behind it. No *new* internal identifier is introduced beyond it. */
    const provenance = project().metadata.provenance;
    expect(provenance.sourceRecordId).toBe(OFFER_SREC_ID);
    expect(FORBIDDEN_INTERNAL_ID_PREFIXES).not.toContain("mon:srec:");
    for (const prefix of ["mon:offer:", "mon:product:", "mon:mpart:", "mon:acct:", "mon:actor:"]) {
      expect(FORBIDDEN_INTERNAL_ID_PREFIXES).toContain(prefix);
    }
  });
});

// — 18 —

describe("18. private and transactional fields are excluded", () => {
  it("no account, session, entitlement, profile, provider, or financial field is accepted", () => {
    const data = project().data;
    for (const forbidden of [
      "accountId",
      "sessionId",
      "entitlement",
      "privateProfile",
      "stripeAccountId",
      "paymentProviderId",
      "bankAccount",
      "taxId",
      "orderId",
      "checkout",
      "refund",
      "settlement",
      "payout",
      "earnedCommission",
      "platformFee",
      "processingFee",
      "internalCost",
      "internalMargin",
      "retentionState",
      "legalHold",
      "auditInternals",
    ]) {
      expect(
        OfferCapsuleData.safeParse({ ...data, [forbidden]: "x" }).success,
        `${forbidden} must be refused`,
      ).toBe(false);
    }
  });

  it("the authorization trace stays private", () => {
    const serialized = JSON.stringify(project());
    expect(serialized).not.toContain(ACTOR_ID);
    expect(serialized).not.toContain("authorizedByActorId");
    expect(serialized).not.toContain("authorizedBySellerParticipantId");
  });
});

// — 19 —

describe("19. deferred extensions are excluded", () => {
  it("no deferred Offer extension may enter the capsule", () => {
    const data = project().data;
    for (const extension of [
      "discounts",
      "inventoryQuantity",
      "variants",
      "territoryEligibility",
      "taxTreatment",
      "shippingConstraints",
      "subscriptionTerms",
      "rentalTerms",
      "licenseDuration",
      "usageLimits",
      "categoryComplianceTerms",
      "nonMonetaryIncentives",
    ]) {
      expect(OfferCapsuleData.safeParse({ ...data, [extension]: {} }).success).toBe(false);
    }
  });

  it("there is no metadata or extension bag in data", () => {
    const data = project().data;
    for (const bag of ["metadata", "extensions", "custom", "attributes", "extra"]) {
      expect(OfferCapsuleData.safeParse({ ...data, [bag]: {} }).success).toBe(false);
    }
  });
});

// — 20 —

describe("20. provenance is represented but not created", () => {
  it("restates the source version, mapping, and generation facts", () => {
    const provenance = project().metadata.provenance;
    expect(provenance.sourceRecordId).toBe(OFFER_SREC_ID);
    expect(provenance.sourceRecordVersion).toBe("3");
    expect(provenance.sourceSystem).toBe("monacado");
    expect(provenance.sourceRecordType).toBe("Offer");
    expect(provenance.sourceClass).toBe("governed-database-record");
    expect(provenance.generatorVersion).toBe(OFFER_PROJECTION_MAPPING_VERSION);
    expect(provenance.generatedAt).toBe("2026-08-02T09:00:00.000Z");
    expect(provenance.assertionKind).toBe("Asserted");
  });

  it("acquiredAt is the instant the database recorded the fact, not a new one", () => {
    expect(project().metadata.provenance.acquiredAt).toBe("2026-08-01T12:00:00.000Z");
    expect(project().metadata.provenance.acquiredAt).toBe(sourceVersion().recordedAt);
  });

  it("the method says this is a projection of a governed source version", () => {
    expect(project().metadata.provenance.method).toBe("governed-source-version-projection");
  });

  it("policy references are carried, not invented", () => {
    const capsule = project();
    expect(capsule.metadata.nodePolicy).toEqual({ ref: "mon:policy:node/offer", version: "1" });
    expect(capsule.metadata.capsulePolicy).toEqual({
      ref: "mon:policy:capsule/offer",
      version: "1",
    });
  });
});

// — 21 —

describe("21. the same inputs produce an identical capsule and hash", () => {
  it("is deterministic across repeated calls", () => {
    const first = project();
    const second = project();
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(first.metadata.contentHash).toBe(second.metadata.contentHash);
  });

  it("the hash is the shared published-capsule hash over the capsule", () => {
    const capsule = project();
    expect(capsule.metadata.contentHash).toBe(publishedContentHash(capsule));
    expect(capsule.metadata.contentHash).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it("key order in the context object does not change the hash", () => {
    const reordered = projectOfferCapsule({
      sourceVersion: sourceVersion(),
      context: OfferProjectionContext.parse({
        offerLifecycle: "ACTIVE",
        capsulePolicy: { ref: "mon:policy:capsule/offer", version: "1" },
        nodePolicy: { ref: "mon:policy:node/offer", version: "1" },
        generatedAt: "2026-08-02T09:00:00.000Z",
        mappingVersion: OFFER_PROJECTION_MAPPING_VERSION,
        capsuleVersion: "3.0.0",
        capsuleId: CAPSULE_ID,
        sourceVersionBinding: { sourceRecordVersion: "3", offerSourceRecordId: OFFER_SREC_ID },
        authorityBinding: {
          sellerParticipantId: SELLER_PARTICIPANT_ID,
          authorityNode: AUTHORITY_NODE,
        },
        productBinding: { internalProductId: PRODUCT_ID, productNode: PRODUCT_NODE },
        offerBinding: { internalOfferId: INTERNAL_OFFER_ID, offerNode: OFFER_NODE },
      }),
    });
    expect(reordered.metadata.contentHash).toBe(project().metadata.contentHash);
  });
});

// — 22 —

describe("22. a material public change changes the hash", () => {
  const baseline = () => project().metadata.contentHash;

  it("price, state, promotion, interval, and bindings each change it", () => {
    const variants = [
      project({}, { offerLifecycle: "PAUSED" }),
      project({}, { offerLifecycle: "ENDED" }),
      project({
        terms: { price: { ...SELLER_PRICE, sellerPriceMinorUnits: 12_000 }, promotion: { type: "NOT_PROMOTABLE" } },
        referencePricing: { ...REFERENCE_PRICING, referenceWholesaleMinorUnits: 11_000 },
      }),
      project({
        terms: { price: { ...SELLER_PRICE, sellerPriceCurrency: "EUR" }, promotion: { type: "NOT_PROMOTABLE" } },
      }),
      project({ terms: { price: SELLER_PRICE, promotion: PCT_15 } }),
      project(promotionSource()),
      project({}, { generatedAt: "2026-08-02T10:00:00.000Z" }),
    ];
    const hashes = new Set(variants.map((c) => c.metadata.contentHash));
    expect(hashes.size).toBe(variants.length);
    for (const hash of hashes) expect(hash).not.toBe(baseline());
  });

  it("a different source version changes it", () => {
    const other = projectOfferCapsule({
      sourceVersion: sourceVersion({ sourceRecordVersion: "4" }),
      context: projectionContext({
        sourceVersionBinding: { offerSourceRecordId: OFFER_SREC_ID, sourceRecordVersion: "4" },
      }),
    });
    expect(other.metadata.contentHash).not.toBe(baseline());
  });
});

// — 23 —

describe("23. operational publication data cannot affect the projection", () => {
  it("no publication, worker, receipt, archive, or monitoring field is accepted anywhere", () => {
    for (const intruder of [
      { publicationRetryState: "PENDING" },
      { workerLeaseState: "LEASED" },
      { receiptProcessingState: "DONE" },
      { archiveLocation: "s3://x" },
      { monitoringCounters: { runs: 1 } },
      { lastReadAt: "2026-08-02T00:00:00.000Z" },
    ]) {
      /* Not on the source version… */
      expect(OfferSourceVersion.safeParse({ ...sourceVersion(), ...intruder }).success).toBe(false);
      /* …not on the context… */
      expect(
        OfferProjectionContext.safeParse({ ...projectionContext(), ...intruder }).success,
      ).toBe(false);
      /* …and not in the output. */
      expect(OfferCapsuleData.safeParse({ ...project().data, ...intruder }).success).toBe(false);
    }
  });

  it("the capsule metadata carries no publication state", () => {
    const capsule = project();
    expect(Object.keys(capsule.metadata).sort()).toEqual([
      "bindsToNode",
      "capsuleId",
      "capsulePolicy",
      "contentHash",
      "nodePolicy",
      "provenance",
      "version",
    ]);
  });
});

// — 24 —

describe("24. unknown keys and enum values fail", () => {
  it("the top level is exactly the four ANS members", () => {
    const capsule = project();
    expect(Object.keys(capsule).sort()).toEqual(["@context", "@type", "data", "metadata"]);
    expect(OfferCapsuleProjection.safeParse({ ...capsule, extra: 1 }).success).toBe(false);
  });

  it("@type must be Offer", () => {
    const capsule = project();
    expect(capsule["@type"]).toBe(OFFER_TYPE);
    expect(OfferCapsuleProjection.safeParse({ ...capsule, "@type": "Product" }).success).toBe(false);
  });

  it("unknown enum values are refused", () => {
    const capsule = project();
    expect(
      OfferCapsuleProjection.safeParse({
        ...capsule,
        data: { ...capsule.data, commercialState: "SUSPENDED" },
      }).success,
    ).toBe(false);
    expect(
      OfferCapsuleData.safeParse({
        ...capsule.data,
        price: { priceType: "SUBSCRIPTION", wholesalePriceMinorUnits: 1, wholesalePriceCurrency: "USD" },
      }).success,
    ).toBe(false);
  });

  it("metadata is strict", () => {
    const capsule = project();
    expect(
      OfferCapsuleProjection.safeParse({
        ...capsule,
        metadata: { ...capsule.metadata, publishedBy: "an:publisher:monacado-platform" },
      }).success,
    ).toBe(false);
  });

  it("every ontology term the capsule uses resolves through the context", () => {
    const ontologyTerms = new Set(ALL_TERMS.map((t) => t.term));
    const structural = new Set(["@context", "@type", "metadata", "data"]);
    const seen = new Set<string>();
    const collect = (node: unknown): void => {
      if (node === null || typeof node !== "object") return;
      if (Array.isArray(node)) return node.forEach(collect);
      for (const [k, v] of Object.entries(node)) {
        if (!structural.has(k)) seen.add(k);
        collect(v);
      }
    };
    collect(project());
    for (const term of seen) {
      if (ontologyTerms.has(term)) {
        expect(term in COMMERCE_CONTEXT, `${term} must be mapped in the context`).toBe(true);
      }
    }
    /* And the Offer-specific terms really are present. */
    for (const term of [
      "commercialState",
      "priceType",
      "wholesalePriceMinorUnits",
      "wholesalePriceCurrency",
      "commissionMethod",
      "calculatedCommissionMinorUnits",
      "offeredBy",
      "itemOffered",
    ]) {
      expect(term in COMMERCE_CONTEXT, term).toBe(true);
    }
  });

  it("the mapper reads no ambient state", () => {
    for (const file of ["offer.projection.ts", "offer.capsule.ts"]) {
      const source = readFileSync(
        new URL(`../src/contracts/marketplace/${file}`, import.meta.url),
        "utf8",
      );
      for (const token of ["process.env", "Date.now", "new Date", "Math.random", "fetch("]) {
        expect(source, `${file} must not reference ${token}`).not.toContain(token);
      }
    }
  });
});

// — 25 (Phase 0M.2C; Phase 1.46D) —

describe("25. Offer capsule 3.0.0 versioning, and historical 2.0.0 readability", () => {
  const percent = { terms: { price: SELLER_PRICE, promotion: PCT_15 } };

  /** A capsule as the pre-1.46D mapper produced it: 2.0.0, wholesale-priced. */
  function historicalV2Capsule() {
    const current = project();
    return {
      ...current,
      metadata: { ...current.metadata, version: LEGACY_OFFER_CAPSULE_SHAPE_VERSION },
      data: {
        ...current.data,
        price: { priceType: "PAID", wholesalePriceMinorUnits: 10_000, wholesalePriceCurrency: "USD" },
        promotable: true,
        commission: { commissionMethod: "PERCENT_OF_WHOLESALE", commissionBasisPoints: 2_000, calculatedCommissionMinorUnits: 2_000 },
      },
    };
  }

  it("excludes promoter retail price, price floors, and MSRP", () => {
    const data = project(percent).data;
    for (const forbidden of [
      "promoterRetailPrice",
      "retailPrice",
      "suggestedRetailPrice",
      "minimumRetailPrice",
      "creatorPriceFloor",
      "msrp",
    ]) {
      expect(OfferCapsuleData.safeParse({ ...data, [forbidden]: 1 }).success, forbidden).toBe(false);
    }
    expect(JSON.stringify(project(percent))).not.toContain("etailPrice");
  });

  it("excludes creator confirmation and a dedicated creator-proceeds claim", () => {
    const data = project(percent).data;
    for (const forbidden of [
      "creatorConfirmedEconomics",
      "creatorConfirmation",
      "calculatedCreatorGrossProceedsMinorUnits",
      "creatorGrossProceeds",
      "platformFee",
      "processingFee",
      "finalRetailPrice",
    ]) {
      expect(OfferCapsuleData.safeParse({ ...data, [forbidden]: 1 }).success, forbidden).toBe(false);
    }
    expect(JSON.stringify(project(percent))).not.toContain("GrossProceeds");
  });

  it("rejects the pre-correction generic-price semantics", () => {
    expect(
      OfferCapsuleData.safeParse({
        ...project().data,
        price: { priceType: "PAID", priceMinorUnits: 10_000, priceCurrency: "USD" },
      }).success,
    ).toBe(false);
  });

  it("emits the supported capsule and mapping version pair", () => {
    expect(CORRECTED_OFFER_CAPSULE_MAJOR).toBe(2);
    expect(SELLER_PRICED_OFFER_CAPSULE_MAJOR).toBe(3);
    expect(SUPPORTED_OFFER_CAPSULE_VERSION).toBe("3.0.0");
    expect(OFFER_CAPSULE_SHAPE_VERSION).toBe("3.0.0");
    expect(OFFER_PROJECTION_MAPPING_VERSION).toBe("offer-projection/3.0.0");
    expect(project().metadata.version).toBe(SUPPORTED_OFFER_CAPSULE_VERSION);
    expect(project().metadata.provenance.generatorVersion).toBe(OFFER_PROJECTION_MAPPING_VERSION);
  });

  it("any pre-Seller-price major — including the historical 2.0.0 — is refused as stale", () => {
    for (const capsuleVersion of ["2.0.0", "2.9.9", "1.0.0", "0.1.0"]) {
      expectProjectionError(() => project({}, { capsuleVersion }), "STALE_CAPSULE_MAJOR_VERSION");
    }
  });

  it("a future major, or an unreviewed 3.x minor or patch, is refused as unsupported", () => {
    for (const capsuleVersion of ["4.0.0", "3.1.0", "3.0.1"]) {
      expectProjectionError(() => project({}, { capsuleVersion }), "UNSUPPORTED_CAPSULE_VERSION");
    }
  });

  it("a wrong mapping version is refused", () => {
    for (const mappingVersion of ["offer-projection/2.0.0", "offer-projection/3.1.0", "custom"]) {
      expectProjectionError(() => project({}, { mappingVersion }), "UNSUPPORTED_MAPPING_VERSION");
    }
  });

  it("a historical 2.0.0 capsule stays readable as exactly what it is", () => {
    const result = validateOfferCapsuleProjection(historicalV2Capsule());
    expect(result.ok, result.errors?.join("; ")).toBe(true);
    expect(result.version).toBe("2.0.0");
    expect(LegacyOfferCapsuleProjectionV2.safeParse(historicalV2Capsule()).success).toBe(true);
  });

  it("a capsule is never read under a shape it does not claim", () => {
    /* 2.0.0 data labelled 3.0.0, and 3.0.0 data labelled 2.0.0, both fail. */
    const v2 = historicalV2Capsule();
    expect(validateOfferCapsuleProjection({ ...v2, metadata: { ...v2.metadata, version: "3.0.0" } }).ok).toBe(false);
    const v3 = project();
    expect(validateOfferCapsuleProjection({ ...v3, metadata: { ...v3.metadata, version: "2.0.0" } }).ok).toBe(false);
    expect(OfferCapsuleProjection.safeParse({ ...v3, metadata: { ...v3.metadata, version: "2.0.0" } }).success).toBe(false);
  });

  it("an unknown version is rejected explicitly, never read best-effort", () => {
    const v3 = project();
    for (const version of ["1.0.0", "2.1.0", "3.0.1", "4.0.0"]) {
      const result = validateOfferCapsuleProjection({ ...v3, metadata: { ...v3.metadata, version } });
      expect(result.ok).toBe(false);
      expect(result.errors?.[0]).toContain("unsupported Offer capsule version");
    }
    expect(validateOfferCapsuleProjection(project()).version).toBe("3.0.0");
  });

  it("identical inputs produce an identical capsule and hash; a price change changes it", () => {
    expect(JSON.stringify(project(percent))).toBe(JSON.stringify(project(percent)));
    const repriced = project({
      terms: { price: { ...SELLER_PRICE, sellerPriceMinorUnits: 12_000 }, promotion: PCT_15 },
      referencePricing: { ...REFERENCE_PRICING, referenceWholesaleMinorUnits: 11_000 },
    });
    expect(repriced.metadata.contentHash).not.toBe(project(percent).metadata.contentHash);
  });
});
