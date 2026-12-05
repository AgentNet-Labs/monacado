# Phase 1.46D — Governed Capsule Projection

> **Status: deployed** — committed as `78abc5b` (parent `6cc55d6`) and
> deployed to Production on 2026-12-04. **No migration.**
> Production remains unpublished: no DNS, Vercel Authentication on, outbound
> email held.
>
> **Authority.** [`MONACADO_PROJECT_CONTRACT.md`](MONACADO_PROJECT_CONTRACT.md)
> §15, §18, §30 (*private economics are not public AgentNet truth*); G1-D1;
> D18-1 … D18-5; D15 interim; the 1.46C review rulings 4 (capsule refusal must
> be resolved before launch) and 5 (D3 open, `F = P`);
> [`TRANSACTIONAL_TRUTH_AND_CAPSULE_PROJECTION_ADR.md`](TRANSACTIONAL_TRUTH_AND_CAPSULE_PROJECTION_ADR.md).
> Where this brief and the Contract disagree, the Contract controls.

## 1. What changed

Phase 1.46C made every Offer version Seller-priced (`P`). It made both capsule
projections refuse, because the Offer capsule shape could only publish a
wholesale price and the promoted Listing capsule could only publish a Promoter
retail. Phase 1.46D revises both **Capsule Projection Shapes** so they publish
the authoritative Seller price again:

| Capsule | Version | Price | New relationships |
| --- | --- | --- | --- |
| Offer | `3.0.0` (was `2.0.0`) | `{ priceType: "SELLER_DEFINED", sellerPriceMinorUnits, sellerPriceCurrency }` | — |
| Listing, seller-direct | `2.0.0` (was `1.0.0`) | unchanged | — |
| Listing, promoted | `2.0.0` | `{ basePrice, priceCurrency, priceBasis: "SELLER_DEFINED_OFFER_PRICE", governingOfferVersion }` | `pricedByOffer`, `sellerAuthority` |

Projection stays one way: authoritative record → source version → mapping →
capsule. Both mappers stay pure. There is still **no publication pipeline**
for Offer or Listing capsules (only Product capsules have one); "restoring
publication" means the projection contracts produce conforming, verifiable
capsules again.

Specifications:
- [`OFFER_CAPSULE_PROJECTION_SHAPE.md`](OFFER_CAPSULE_PROJECTION_SHAPE.md) §6b;
- [`LISTING_CAPSULE_PROJECTION.md`](LISTING_CAPSULE_PROJECTION.md) §15.

## 2. Seller price provenance

- **Offer capsule.** `P` is the projected source version's own recorded
  `sellerPriceMinorUnits`. `metadata.provenance` names the exact
  `offerSourceRecordId` and `sourceRecordVersion`, and `generatorVersion` is
  `offer-projection/3.0.0`.
- **Promoted Listing capsule.** `P` comes from the **governing Offer version**
  as resolved by the existing server commerce gate. That is
  `readPromotedListingCommerceIn`, purpose `TRANSACTION`, at the projection
  instant. It covers authorization, acceptance, Offer and Product state, the
  policy in force, and `C ≤ W`. The new
  `readPromotedListingProjectionInputIn` wraps the gate. It returns
  `{governingOfferVersion, sellerPriceMinorUnits, sellerPriceCurrency,
  internalOfferId, sellerParticipantId}` only when the gate reports the Listing
  eligible, and otherwise `null`. It records nothing: a projection is not a
  commitment, so no `OFFER_COMMERCIAL_CONFLICT` notice is written. The caller
  binds Nodes and passes the result as the mapper's `promotedCommerce`
  context.
- The capsule states its basis (`priceBasis`) and the governing Offer version.
  A running scheduled promotion publishes its own version and `P`.

## 3. Promoter pricing exclusion

- The promoted mapper never reads `placement.retail`. A legacy Promoter retail
  on the row, any value or none, yields the identical capsule and hash. This is
  proved in unit tests and against the real database.
- The retired `/price` route still returns 409, and the capsule is unchanged
  after it.
- A legacy 0M.7 promoted placement, bound to a wholesale Offer version with no
  `P`, **never projects**.

## 4. Private economics (Contract §30)

Neither capsule carries any of the following: `W_ref`, `W`, `C`, the commission
method or rate, the policy identity or version, the rounding basis, Seller
proceeds, the Monacado retained amount or spread, or any Promoter price. The
schemas refuse them.

The Offer capsule **dropped its `commission` member**. With `P` public, a rate
and an amount would let any reader recover `W_ref`. `promotable` stays.
Promoters read their commission on the authenticated Offer package, which is
not a projection.

This is also why the 0M.4B ruling that a promoted capsule must not name its
Offer could be lifted, through the change path it names. The spread is zero,
and the Offer capsule publishes only the same `P`, so combining the two
capsules discloses nothing.

## 5. Eligibility (fail closed)

- **Offer.** These checks still apply: lifecycle eligibility, bindings, and
  version pins. New in this phase: a version without compliant Seller pricing
  (legacy `PAID` or `FREE`) gives `UNSUPPORTED_PRICE_MODEL`. Wholesale is never
  reinterpreted as `P`, and nothing is converted.
- **Promoted Listing.** With no `promotedCommerce` it gives
  `NOT_PROJECTION_ELIGIBLE`. That covers the gate refusing for any reason:
  revoked or cancelled authorization, terms not accepted, resale withdrawn,
  suspended Product, inactive Offer, no policy, `C > W`, or a withdrawn
  Listing. `promotedCommerce` on a seller-direct Listing, or a Seller who
  operates the Listing, gives `PROMOTED_COMMERCE_BINDING_MISMATCH`. Every
  existing upstream block still applies.
- **There is no durable Unavailable state.** An ineligible Listing does not
  project; that is Phase 1.46E.

## 6. Versioning and consumers

- **Version pins.** The mappers emit exactly the new versions. The Offer mapper
  treats `< 3` as stale, including `2.0.0`, and everything else as unsupported.
  The Listing mapper accepts only `2.0.0` and `listing-projection/2.0.0`.
- **Historical capsules.** `validateOfferCapsuleProjection` and
  `validateListingCapsuleProjection` dispatch on `metadata.version`:
  - current → the current schema;
  - historical (`2.0.0` and `1.0.0` respectively) → the preserved historical
    schema, reported as such;
  - **anything else → explicit rejection.**

  A capsule is never read under a shape it does not claim.
- **Effective price.** `effectivePublicListingPrice` reads both promoted price
  forms.
- **Nothing to republish.** No Offer or Listing capsule was ever published.
- **Ontology.** `sellerPriceMinorUnits`, `sellerPriceCurrency`, `priceBasis`,
  `governingOfferVersion`, `pricedByOffer` and `sellerAuthority` were added.
  The historical terms are kept.

## 7. Tests

- **`offer-capsule-projection.test.ts` (82).** The fixture is now a compliant
  Seller-priced version. It covers:
  - the price is exact, in minor units;
  - nothing derived from it appears;
  - no commission appears, and commission-only differences give the same hash;
  - legacy `PAID` and `FREE` are refused;
  - the version rules;
  - historical 2.0.0 stays readable;
  - unknown versions are rejected.
- **`listing-capsule-projection.test.ts` (74).**
  - Promoted capsules conform and carry the Seller price, Offer and Seller.
  - Planted retail has no effect.
  - A legacy placement is refused, and so is a Listing without the gate.
  - Binding mismatches are caught.
  - Upstream blocks are enforced.
  - No economics appear, including through the context.
  - Historical 1.0.0 stays readable; unknown versions are rejected.
  - Projection is deterministic and verifies.
- **`promoted-listing.integration.test.ts` (+7, real DB and gate).**
  - The capsule price equals the Offer row's `P`.
  - The planted retail and the retired route have no effect.
  - A promotion window publishes its own version.
  - `C > W` and no policy give null with no notice; the authoring policy
    publishes again.
  - Revocation, resale withdrawal, Product suspension and Listing withdrawal
    each give null.
  - Projection writes no rows.
- **Persistence suites.**
  - `offer-persistence` test 26: a persisted Seller-defined version projects to
    3.0.0 with provenance and no private amounts.
  - `listing-persistence` test 46: a legacy promoted version stays refused.
- **`contracts:validate`.** Both Listing types conform. The promoted capsule
  carries the Offer's `P`, not the planted 12500. A promoted Listing without
  the gate, and a legacy one, are refused.

## 8. Deferred — Phase 1.46E and later

1. ~~A **durable Unavailable Listing state**, and idempotent commercial-conflict
   handling (1.46C ruling 6).~~ **Delivered by Phase 1.46E**
   ([`PHASE_1_46E_DURABLE_PROMOTED_LISTING_AVAILABILITY.md`](PHASE_1_46E_DURABLE_PROMOTED_LISTING_AVAILABILITY.md)).
2. A **publication pipeline** (outbox, Registrar Nodes, supersession) for Offer
   and Listing capsules. Publication callers must use
   `readPromotedListingProjectionInputIn`, and must decide what an ineligible
   Listing's already-published capsule becomes. That decision belongs to the
   Publication Lifecycle and ties to D15.
3. **D3** (a Monacado final-price adjustment) stays open. If it is ruled, the
   promoted price basis needs a new enum member and a capsule version.
