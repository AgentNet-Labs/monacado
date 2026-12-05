/**
 * Offer Capsule Projection Shape (Phase 0M.2B; corrected to 2.0.0 by 0M.2C;
 * **3.0.0 by Phase 1.46D**).
 *
 * **Versions.** `3.0.0` is the shape this module produces: the Seller-defined
 * price `P` of a `SELLER_DEFINED` Offer version (G1-D1), with no commission, no
 * reference wholesale, and no Monacado economics (Contract §30). `2.0.0` — the
 * wholesale-priced shape — is kept as a **historical, read-only** schema so a
 * capsule produced under it still validates as what it is; nothing produces it
 * any longer, and a legacy wholesale version is never re-labelled as `3.0.0`.
 * `validateOfferCapsuleProjection` dispatches on `metadata.version` and refuses
 * any other version explicitly.
 *
 * The strict public representation produced from **one explicitly identified
 * immutable `OfferSourceVersion`**. It is a projection, not a record: it asserts
 * nothing the database does not already hold, and nothing here can be written
 * back (ADR §12).
 *
 * Five properties shape everything below:
 *
 *   1. **The envelope is the established one.** Exactly `@context`, `@type`,
 *      `metadata`, `data` (ANS §3), with every metadata member reused from
 *      `capsule/envelope.ts`. No second envelope convention is invented.
 *
 *   2. **Public identity comes only from the projection context.** `data` carries
 *      Registrar-issued Node IRIs. It never carries `mon:offer:`, `mon:srec:`,
 *      `mon:product:`, `mon:mpart:`, `mon:acct:`, or `mon:actor:` — a value scan
 *      refuses any internal identifier anywhere in the capsule, so an internal id
 *      cannot leak through a field that happens to accept strings.
 *
 *   3. **`publishedBy`, `publishedAt`, `supersedes`, and `revokes` are absent.**
 *      Those are publication facts, and this phase publishes nothing. A
 *      projection that carried them would be asserting an event that never
 *      happened.
 *
 *   4. **Product claims are not restated.** No name, description, image,
 *      category, specifications, or capabilities. The Product capsule is the
 *      creator's authority (ADR §2); an Offer that copied it would create a
 *      second, divergent answer to what the thing is.
 *
 *   5. **The source's own rules survive projection unchanged.** The published
 *      price is the version's own Seller-defined price in integer minor units;
 *      the projection re-validates rather than trusting its input, and repairs
 *      nothing. (Under 2.0.0: FREE carried no money, PAID was positive integer
 *      minor units, promotion required PAID, and a fixed commission could not
 *      exceed the price.)
 *
 * Pure data. No clock, no randomness, no I/O.
 */

import { z } from "zod";
import {
  AnsNodeId,
  CapsuleId,
  ContentHash,
  ContextValue,
  PolicyRef,
  ProvenanceRecord,
  SemVer,
} from "../capsule/envelope";
import { findInternalIdentifiers } from "../capsule/internal-identifiers";
import {
  CurrencyCode,
  MAX_COMMISSION_BASIS_POINTS,
  MAX_MINOR_UNIT_AMOUNT,
  MIN_COMMISSION_BASIS_POINTS,
  MinorUnitAmount,
} from "./offer-source";

export const OFFER_TYPE = "Offer" as const;

const OfferType = z.union([
  z.literal(OFFER_TYPE),
  z.array(z.string().min(1)).refine((arr) => arr.includes(OFFER_TYPE), {
    message: `@type must include "${OFFER_TYPE}"`,
  }),
]);

// — Public commercial state —

/**
 * What a consumer of the capsule is told about the Offer's commercial standing.
 *
 * Derived from the authoritative lifecycle; never a copy of it. Since Phase
 * 1.42 that lifecycle is Seller authority recorded as acts: `ACTIVE` is
 * `AVAILABLE`, `PAUSED` is `TEMPORARILY_UNAVAILABLE`, and a derived `ENDED` is
 * `ENDED`. `DRAFT` and `WITHDRAWN` have no public member, because an Offer in
 * either is not projected at all (and `SUSPENDED` is reserved, not a state).
 */
export const PUBLIC_COMMERCIAL_STATES = [
  "AVAILABLE",
  "TEMPORARILY_UNAVAILABLE",
  "ENDED",
] as const;
export const PublicCommercialState = z.enum(PUBLIC_COMMERCIAL_STATES);
export type PublicCommercialState = z.infer<typeof PublicCommercialState>;

// — Public price —

/**
 * Money survives projection in **minor units**, exactly as the source holds it.
 *
 * schema.org `price` is a decimal, which is why this is a Monacado term: emitting
 * `9.99` would hand a consumer a float where the authoritative record has an
 * integer, and the two would disagree at the third decimal place of some
 * currency.
 */
export const PublicFreePrice = z.strictObject({
  priceType: z.literal("FREE"),
});

/**
 * **2.0.0 (historical) —** the **wholesale** price: what the creator was owed,
 * not what a buyer pays. Superseded by G1-D1 (Phase 1.46C): a Seller no longer
 * enters wholesale, and no 3.0.0 capsule carries one.
 */
export const PublicPaidPrice = z.strictObject({
  priceType: z.literal("PAID"),
  wholesalePriceMinorUnits: MinorUnitAmount,
  wholesalePriceCurrency: CurrencyCode,
});

/** 2.0.0 (historical). A FREE Offer has no field for an amount or a currency. */
export const PublicOfferPrice = z.discriminatedUnion("priceType", [
  PublicFreePrice,
  PublicPaidPrice,
]);
export type PublicOfferPrice = z.infer<typeof PublicOfferPrice>;

/**
 * **3.0.0 —** the Seller-defined price `P` of the Offer version (G1-D1;
 * Contract §15, §17.2), in integer minor units with its explicit currency.
 *
 * It is the **Seller's commercial term**, deliberately named as such: it is not
 * Monacado's final Buyer price `F`. Today `F = P` (D3 open), and the Listing
 * capsule — not this one — states what a Buyer pays. Keeping the two distinct
 * means a future governed adjustment of `F` changes the Listing capsule and
 * leaves this claim true.
 *
 * Nothing derived from `P` is published: not the reference wholesale `W_ref`,
 * not the commercial policy it was derived under, not the commission (§30).
 */
export const PublicSellerDefinedPrice = z.strictObject({
  priceType: z.literal("SELLER_DEFINED"),
  sellerPriceMinorUnits: MinorUnitAmount,
  sellerPriceCurrency: CurrencyCode,
});
export type PublicSellerDefinedPrice = z.infer<typeof PublicSellerDefinedPrice>;

// — Public commission —

/**
 * **2.0.0 (historical) —** the commission a creator offers a promoter, and the
 * **exact amount** a completed sale owes.
 *
 * **Not part of 3.0.0.** Under D18 a percentage commission is computed on the
 * reference wholesale `W_ref`; publishing the rate beside the amount would let
 * any consumer recover `W_ref` — Monacado's economics with the Seller — and the
 * commission itself is Seller–Promoter economics, not a governed public fact
 * (Contract §30). Promoters read commission terms through the authenticated
 * Promotable Catalog, never through a public capsule.
 *
 * The calculated amount is published because a rate alone forces every consumer
 * to re-derive it — and to agree with Monacado's rounding while doing so.
 *
 * A fixed commission states its own currency: a monetary amount published
 * without one is not a monetary amount. It is required to equal the wholesale
 * currency and is checked against it, not assumed. A percentage carries basis
 * points; there is no money in the rate itself to denominate.
 *
 * **Creator gross proceeds are deliberately not a public claim.** What a creator
 * nets is between the creator and Monacado; a promoter needs the commission, and
 * a buyer needs neither.
 */
export const PublicPercentOfWholesaleCommission = z.strictObject({
  commissionMethod: z.literal("PERCENT_OF_WHOLESALE"),
  commissionBasisPoints: z.int().min(MIN_COMMISSION_BASIS_POINTS).max(MAX_COMMISSION_BASIS_POINTS),
  /** The exact amount a completed sale owes, computed from the wholesale price. */
  calculatedCommissionMinorUnits: z.int().min(0).max(MAX_MINOR_UNIT_AMOUNT),
});

export const PublicFixedAmountCommission = z.strictObject({
  commissionMethod: z.literal("FIXED_AMOUNT"),
  fixedCommissionMinorUnits: MinorUnitAmount,
  fixedCommissionCurrency: CurrencyCode,
  calculatedCommissionMinorUnits: z.int().min(0).max(MAX_MINOR_UNIT_AMOUNT),
});

export const PublicOfferCommission = z.discriminatedUnion("commissionMethod", [
  PublicPercentOfWholesaleCommission,
  PublicFixedAmountCommission,
]);
export type PublicOfferCommission = z.infer<typeof PublicOfferCommission>;

// — Relationships —

/**
 * The two Node references an Offer makes.
 *
 * Both are Registrar-issued opaque ANS Node IDs supplied by the projection
 * context. `AnsNodeId` structurally refuses a semantic or internal value, so a
 * `mon:product:` id cannot be passed off as a Product Node.
 */
export const OfferRelationships = z.strictObject({
  /** The Product Node these terms are for (schema.org `itemOffered`). */
  itemOffered: AnsNodeId,
  /** The approved public authority Node offering them. */
  offeredBy: AnsNodeId,
});
export type OfferRelationships = z.infer<typeof OfferRelationships>;

// — Data —

/**
 * The complete public Offer claim set.
 *
 * `validFrom` / `validThrough` are **omitted** when the source version has no
 * window — since Phase 1.42, a STANDING version never has one, and a
 * SCHEDULED_PROMOTION version always carries both bounds. They are optional rather than nullable, so an explicit
 * `null` is refused and two spellings cannot coexist.
 */
export const LegacyOfferCapsuleDataBaseV2 = z.strictObject({
  commercialState: PublicCommercialState,
  price: PublicOfferPrice,
  promotable: z.boolean(),
  /** Present if and only if `promotable` is true. */
  commission: PublicOfferCommission.optional(),
  validFrom: z.iso.datetime().optional(),
  validThrough: z.iso.datetime().optional(),
  relationships: OfferRelationships,
});

/** 2.0.0 (historical) — the complete wholesale-priced claim set. */
export const LegacyOfferCapsuleDataV2 = LegacyOfferCapsuleDataBaseV2.superRefine((data, ctx) => {
  if (data.promotable && data.commission === undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["commission"],
      message: "a promotable Offer must publish its commission terms",
    });
  }
  if (!data.promotable && data.commission !== undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["commission"],
      message: "commission terms may only appear on a promotable Offer",
    });
  }
  if (data.promotable && data.price.priceType === "FREE") {
    ctx.addIssue({
      code: "custom",
      path: ["promotable"],
      message: "a FREE Offer cannot be promotable; a paid commission requires a PAID Offer",
    });
  }
  if (data.commission !== undefined && data.price.priceType === "PAID") {
    if (data.commission.calculatedCommissionMinorUnits > data.price.wholesalePriceMinorUnits) {
      ctx.addIssue({
        code: "custom",
        path: ["commission", "calculatedCommissionMinorUnits"],
        message: "a commission must not exceed the wholesale price",
      });
    }
    if (data.commission.commissionMethod === "FIXED_AMOUNT") {
      if (data.commission.fixedCommissionMinorUnits > data.price.wholesalePriceMinorUnits) {
        ctx.addIssue({
          code: "custom",
          path: ["commission", "fixedCommissionMinorUnits"],
          message: "a fixed commission must not exceed the wholesale price",
        });
      }
      /* The published currency is checked against the wholesale price, not
         trusted: a capsule whose commission is denominated differently cannot be
         assembled by hand or by a future mapper that got it wrong. */
      if (data.commission.fixedCommissionCurrency !== data.price.wholesalePriceCurrency) {
        ctx.addIssue({
          code: "custom",
          path: ["commission", "fixedCommissionCurrency"],
          message: "a fixed commission must be in the same currency as the wholesale price",
        });
      }
    }
  }
  refineWindow(data, ctx);
});
export type LegacyOfferCapsuleDataV2 = z.infer<typeof LegacyOfferCapsuleDataV2>;

function refineWindow(
  data: { validFrom?: string; validThrough?: string },
  ctx: z.RefinementCtx,
): void {
  if (
    data.validFrom !== undefined &&
    data.validThrough !== undefined &&
    Date.parse(data.validThrough) <= Date.parse(data.validFrom)
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["validThrough"],
      message: "validThrough must be later than validFrom",
    });
  }
}

/**
 * **3.0.0 —** the complete public claim set of a Seller-priced Offer version.
 *
 *   - `commercialState`: the Seller's lifecycle, as before. It is a statement
 *     about the **terms**, not a claim that anything is purchasable — only a
 *     Listing capsule makes that claim (Contract D15 interim).
 *   - `price`: the Seller-defined price `P` (above).
 *   - `promotable`: whether these Seller terms admit promotion. No commission
 *     rate or amount accompanies it (see the commission note above).
 *   - `validFrom` / `validThrough`: a SCHEDULED_PROMOTION version's window,
 *     omitted together on a STANDING version.
 *   - `relationships`: the Product Node and the Seller's public authority Node.
 *
 * The exact Offer version and its pricing provenance are carried, as for every
 * projection, by `metadata.provenance` (`sourceRecordId@sourceRecordVersion`).
 */
export const OfferCapsuleDataBase = z.strictObject({
  commercialState: PublicCommercialState,
  price: PublicSellerDefinedPrice,
  promotable: z.boolean(),
  validFrom: z.iso.datetime().optional(),
  validThrough: z.iso.datetime().optional(),
  relationships: OfferRelationships,
});

export const OfferCapsuleData = OfferCapsuleDataBase.superRefine(refineWindow);
export type OfferCapsuleData = z.infer<typeof OfferCapsuleData>;

// — Metadata —

/**
 * Projection-stage metadata.
 *
 * Every member is reused from the shared envelope. `publishedBy`, `publishedAt`,
 * `supersedes`, and `revokes` are **deliberately absent**: they are facts about a
 * publication event, and this phase performs none. They arrive when a publication
 * phase actually publishes.
 *
 * `capsuleId` and `bindsToNode` are **supplied by the projection context, not
 * issued here** — binding to an identifier someone else issued is not the same
 * act as issuing one (ADR §11.2).
 */
export const OfferProjectionMetadata = z.strictObject({
  capsuleId: CapsuleId,
  bindsToNode: AnsNodeId,
  version: SemVer,
  provenance: ProvenanceRecord,
  nodePolicy: PolicyRef,
  capsulePolicy: PolicyRef,
  contentHash: ContentHash,
});
export type OfferProjectionMetadata = z.infer<typeof OfferProjectionMetadata>;

// — Internal-identifier guard —

/**
 * The guard moved to `capsule/internal-identifiers` in Phase 0M.3B, when the
 * Storefront projection needed the same rule — a rule two capsules share belongs
 * in one place, not copied.
 *
 * Re-exported here so this module's public surface is unchanged. The shared list
 * additionally refuses `mon:storefront:`, which strengthens this capsule too.
 */
export {
  FORBIDDEN_INTERNAL_ID_PREFIXES,
  findInternalIdentifiers,
  type InternalIdentifierFinding,
} from "../capsule/internal-identifiers";

// — The capsule —

/** The Offer Capsule Projection Shape version this module produces (Phase 1.46D). */
export const OFFER_CAPSULE_SHAPE_VERSION = "3.0.0" as const;
/** The historical wholesale-priced shape (Phase 0M.2C). Validated, never produced. */
export const LEGACY_OFFER_CAPSULE_SHAPE_VERSION = "2.0.0" as const;
/** Every Offer capsule version a consumer of this module can read. */
export const READABLE_OFFER_CAPSULE_VERSIONS = [
  LEGACY_OFFER_CAPSULE_SHAPE_VERSION,
  OFFER_CAPSULE_SHAPE_VERSION,
] as const;

function refineNoInternalIdentifiers(capsule: unknown, ctx: z.RefinementCtx): void {
  for (const finding of findInternalIdentifiers(capsule)) {
    ctx.addIssue({
      code: "custom",
      path: finding.path.split(/[.[\]]+/).filter(Boolean),
      message: `Internal identifier (${finding.prefix}…) at ${finding.path} must never appear in a public capsule.`,
    });
  }
}

/** A capsule's data must be read under the shape its own version names. */
function pinVersion(version: string) {
  return (capsule: { metadata: { version: string } }, ctx: z.RefinementCtx): void => {
    if (capsule.metadata.version !== version) {
      ctx.addIssue({
        code: "custom",
        path: ["metadata", "version"],
        message: `this shape is Offer capsule ${version}; a capsule labelled ${capsule.metadata.version} is not it`,
      });
    }
  };
}

export const OfferCapsuleProjectionBase = z.strictObject({
  "@context": ContextValue,
  "@type": OfferType,
  metadata: OfferProjectionMetadata,
  data: OfferCapsuleDataBase,
});

/** 3.0.0 — the Seller-priced capsule. */
export const OfferCapsuleProjection = z
  .strictObject({
    "@context": ContextValue,
    "@type": OfferType,
    metadata: OfferProjectionMetadata,
    data: OfferCapsuleData,
  })
  .superRefine(pinVersion(OFFER_CAPSULE_SHAPE_VERSION))
  .superRefine(refineNoInternalIdentifiers);
export type OfferCapsuleProjection = z.infer<typeof OfferCapsuleProjection>;

/** 2.0.0 (historical) — the wholesale-priced capsule, readable as what it is. */
export const LegacyOfferCapsuleProjectionV2 = z
  .strictObject({
    "@context": ContextValue,
    "@type": OfferType,
    metadata: OfferProjectionMetadata,
    data: LegacyOfferCapsuleDataV2,
  })
  .superRefine(pinVersion(LEGACY_OFFER_CAPSULE_SHAPE_VERSION))
  .superRefine(refineNoInternalIdentifiers);
export type LegacyOfferCapsuleProjectionV2 = z.infer<typeof LegacyOfferCapsuleProjectionV2>;

export type AnyOfferCapsuleProjection = OfferCapsuleProjection | LegacyOfferCapsuleProjectionV2;

export interface OfferValidationResult {
  ok: boolean;
  /** The version the capsule was validated under, when it names a readable one. */
  version?: (typeof READABLE_OFFER_CAPSULE_VERSIONS)[number];
  capsule?: AnyOfferCapsuleProjection;
  errors?: string[];
}

/**
 * Validate an Offer capsule under the shape **its own `metadata.version`
 * names** — 3.0.0 or the historical 2.0.0 — and refuse any other version
 * explicitly. A capsule is never validated against a shape it does not claim,
 * so a 2.0.0 wholesale capsule cannot pass as 3.0.0 or the reverse, and an
 * unknown future version is rejected rather than read best-effort.
 */
export function validateOfferCapsuleProjection(value: unknown): OfferValidationResult {
  const version =
    typeof value === "object" && value !== null && typeof (value as { metadata?: { version?: unknown } }).metadata === "object"
      ? (value as { metadata: { version?: unknown } }).metadata.version
      : undefined;
  const schema =
    version === OFFER_CAPSULE_SHAPE_VERSION
      ? OfferCapsuleProjection
      : version === LEGACY_OFFER_CAPSULE_SHAPE_VERSION
        ? LegacyOfferCapsuleProjectionV2
        : null;
  if (schema === null) {
    return {
      ok: false,
      errors: [
        `metadata.version: unsupported Offer capsule version ${JSON.stringify(version ?? null)}; readable versions are ${READABLE_OFFER_CAPSULE_VERSIONS.join(", ")}`,
      ],
    };
  }
  const result = schema.safeParse(value);
  if (result.success) return { ok: true, version: version as OfferValidationResult["version"], capsule: result.data };
  return {
    ok: false,
    errors: result.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`),
  };
}
