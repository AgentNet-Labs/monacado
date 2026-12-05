# Phase 1.46C — Seller-defined price and the commission basis

> **Status: deployed.** Committed as `5601295` (parent `d71bdd8`) and deployed
> to Production at `6cc55d6` on 2026-12-04, its migration applied to Production
> first. Production remains unpublished (no DNS; Vercel Authentication on).
> §8.1 (the capsule refusal) was resolved by Phase 1.46D.
>
> **Authority.** [`MONACADO_PROJECT_CONTRACT.md`](MONACADO_PROJECT_CONTRACT.md)
> §15, §17–§18, §19, §20.4; the **G1-D1** ruling (Promoter pricing authority);
> the **D18** ruling of 2026-12-04 (Appendix D18-1 … D18-5); and the owner's
> confirmation of §20.4 / D12 given with the phase instruction: *the Commercial
> Policy version recorded on the Offer is provenance for the D18
> reference-wholesale calculation; it does not freeze the policy governing
> actual wholesale at transaction commitment.* Where this brief and the Contract
> disagree, the Contract controls.

## 1. What changed, in one paragraph

The Seller now states the **price `P`** on every Offer version. Seller-entered
wholesale is not accepted at any boundary. When a version is authored, Monacado derives a
**reference wholesale `W_ref`** from `P` under the Commercial Policy version in
force. It computes a percentage commission on `W_ref`, half-up, and **freezes `C`** on the
version. The version records `P`, `W_ref`, the policy identity and version, the rate, the
rounding basis and `C`. A Promoter has **no pricing authority**: no field,
route, service, public artifact or calculation accepts or uses a Promoter
price. Price inputs are refused, not ignored.

At every promoted commitment, the
actual `W` is derived again under the policy **then** in force (D12). The frozen `C` is
compared with it. If `C > W`, the promotion is unavailable and the Seller is owed a
notice; `C` is never adjusted. Historical wholesale-priced versions stay
readable and reconstructable, but cannot become newly promotable.

## 2. Formulas and rounding (exact integer arithmetic, no floats)

All amounts are integer minor units (USD cents). Percentages are basis points.
Every division is the shared half-up integer rounding, `⌊(x·bp + 5000) / 10000⌋`, carried in
`BigInt` by the existing calculators (`roundHalfUpBasisPoints`).

```
At Offer-version authoring (policy version v_a in force):
  retained_a = halfUp(P × bp_a) + fixed_a
  W_ref      = P − retained_a                         (refused if < 0 → terms.price)
  C          = halfUp(W_ref × commissionBp)           percentage
             | fixedCommission                        fixed
  refused if C > W_ref                                (→ terms.commission)
  recorded:  P, currency, W_ref, policyId, policyVersion v_a,
             roundingBasis HALF_UP_TO_MINOR_UNIT, method + rate, C, W_ref − C,
             commissionCalculationPolicyVersion REFERENCE_WHOLESALE_COMMISSION_V1

At promoted commitment (policy version v_c in force, D12):
  F          = P                                       (no Monacado adjustment; D3)
  W          = P − (halfUp(P × bp_c) + fixed_c)
  refused if W < 0 (WHOLESALE_NEGATIVE) or C > W (COMMISSION_EXCEEDS_WHOLESALE)
  Seller     = W − C     Promoter = C     Monacado = F − W     spread = 0
  identity   Seller + Promoter + Monacado = F           (asserted by the reconciler)
```

Worked example (the test fixtures, policy 7.5% + $1.00):
`P` $45.00 → retained `round(337.5) + 100 = 438` → `W_ref` $40.62 → 10% →
`406.2` → **`C` $4.06**. If the policy changes to 20% + $1.00 before the sale, `W` = $35.00
at commitment. `C` stays $4.06, the Seller receives $30.94 and Monacado $10.00.

## 3. Boundaries (G1-D1)

| Boundary | Before | Phase 1.46C |
| --- | --- | --- |
| Seller Offer API | `terms.wholesalePrice` | `terms.price` (strict; `wholesalePrice` → 400); promotions `price` |
| Offer disclosure / confirmation | commission, proceeds | + `referenceWholesaleMinorUnits`, `referencePolicyVersion` (echo informational; amounts bind) |
| Promoter draft (service and route) | optional `retail` | any price-shaped key → `PROMOTER_PRICING_NOT_PERMITTED` (409); never stripped |
| `POST /api/promoted-listings/{ref}/price` | sets retail | retired: origin + session checked, then always 409 `PROMOTER_PRICING_NOT_PERMITTED` |
| Promoter UI | price inputs, retail economics | no price control; shows the Seller's price and the Promoter's commission |
| Promoted commerce gate | Promoter retail vs. Offer wholesale | `evaluatePromotedPrice`: governing version's `P` and frozen `C` under the policy in force |
| Checkout quote | `placement.retail` | `P` of the governing Offer version |
| Snapshot | spread model | `promotedPricingModel = SELLER_DEFINED_PRICE`; spread 0; offerWholesale = `W`; Promoter = `C` |
| Public Listing capsule | promoted capsule carried the Promoter retail | **no promoted capsule is projected** (refused before any price is mapped) |
| Offer capsule | published wholesale | a `SELLER_DEFINED` version is refused (`UNSUPPORTED_PRICE_MODEL`); legacy unchanged |
| `getEffectivePrice` (Listing service) | Promoter retail | refused for promoted Listings (`PROMOTED_PRICE_IS_SELLER_DEFINED`) |
| Legacy promoted placements | priced and recordable | readable history; **RECORD refused** (`PROMOTER_PRICING_NOT_PERMITTED`); RECONSTRUCT unchanged |

## 4. D12 separation (§20.4)

- `W_ref` and its policy version are **provenance** for computing `C` (D18-2).
  Nothing at commitment reads them.
- The commitment derives `W` under the effective policy at that instant. This happens in the
  promoted gate, the checkout preparation and the snapshot, as before. `C` is compared with it, never recomputed.
- `C > W`: the gate refuses with `COMMISSION_EXCEEDS_WHOLESALE` and reports the
  exact Offer version as a `commissionConflict`. A **commitment** records one
  `OFFER_COMMERCIAL_CONFLICT` notification obligation to the Seller, written
  in its own transaction after the refusal rolls back. That covers order placement,
  `beginCheckout` and promoted-Listing activation. The obligation is idempotent per
  (Seller, Offer version, code). A buyer merely viewing a Listing records nothing. The
  obligation carries no amounts.
- Nothing rewrites `C`. Resolution is a new Seller version (Contract §20.4).

## 5. Historical records (D18-5, G1-D1)

- Existing `PAID` versions keep every recorded value, and the migration back-fills nothing.
  `wholesalePrice` is never reinterpreted as `P`. A legacy version maps to
  `referencePricing: null` and keeps `WHOLESALE_COMMISSION_V1`.
- Legacy versions are readable. The Seller sees "Legacy terms … revise with your
  price to go live". Activation, resumption and promotion minting refuse
  with `OFFER_PRICING_PROVENANCE_MISSING`. They are excluded from the promotable catalog
  and from package acceptance, and a promoted sale on one is refused. A Seller
  revision with `P` makes the Offer compliant; the old version stays as history.
- This covers legacy **fixed-commission** versions as well as percentage ones. Without
  `P`, G1-D1 gives them no price to sell at (F = P), so they are equally
  non-promotable. That is G1-D1's consequence, not an extension of D18-5.
- Legacy promoted snapshots reconstruct exactly under the spread model they
  were recorded under. No such Production rows exist.

## 6. Schema and migration

`20261205120000_offer_seller_price_and_commission_basis`. It is ALTER-only and
non-destructive: no helper table, no `DROP`, no backfill, and nothing created without a primary key.
It needs only ALTER, INDEX and REFERENCES.

- `OfferSourceRecordVersionRow`:
  - `priceType` widened from `VARCHAR(8)` to `VARCHAR(16)`;
  - six nullable columns `sellerPriceMinorUnits`, `sellerPriceCurrency`,
    `referenceWholesaleMinorUnits`, `referencePolicyId`, `referencePolicyVersion` and `commissionRoundingBasis`;
  - a composite **RESTRICT** foreign key onto `CommercialPolicyVersionRow (policyId, policyVersion)` and its index;
  - an all-or-nothing **CHECK**: a `SELLER_DEFINED` row carries all of them, and any other row carries none.

  All of this is one atomic `ALTER`. Identifiers are kept within 64 characters.
- `TransactionEconomicSnapshot.promotedPricingModel VARCHAR(32) NULL`.

Validated on a disposable MySQL 8.4 with `--sql-require-primary-key=ON`, applied
as a user holding exactly the Production migration privileges. The full migration history was applied there, and
`prisma migrate diff` showed no drift. It was then applied to the persistent
local database (`migrate status`: up to date).

## 7. Tests

- New: `test/offer-seller-pricing.integration.test.ts` (12) covers:
  - recorded provenance, including an audit with `verifyOfferReferencePricing`;
  - half-up rounding on `W_ref` and `C`;
  - fixed commissions;
  - `C > W_ref` and a too-low `P` refused by field;
  - a Seller wholesale refused at the route;
  - no policy giving 503;
  - freezing across a policy change, and a stale disclosure refused after a policy change;
  - legacy readable but not activatable, not promotable, and absent from the catalog;
  - the CHECK and the FK.
- Rewritten:
  - `promoted-listing.integration.test.ts` (34): no price on drafts, price injection refused, a legacy row's retail never read, D12 moving `W` with `C` unchanged, and `C > W` refusing with exactly one Seller notice;
  - `promoted-sale.integration.test.ts` (11): a sale at `P`, a sale after a policy change, and a `C > W` commitment refused with one notice and none for a buyer view;
  - `promoted-listing-contract.test.ts`: the economics sweep reconciles exactly;
  - `transaction-accounting.integration.test.ts`: legacy RECORD refused, legacy history reconstructs.
- Adapted: Offer, catalog, acceptance, go-live, projection and UI suites (field `price`, D18 amounts). Every Offer suite now authors under a governed, ACTIVE fixture policy. The fixture owns it and deletes it after the Offer versions, because the FK is RESTRICT.

## 8. Known limits (fix later, not in scope)

1. ~~**No public promoted Listing capsule** and no Offer capsule for a
   Seller-defined version until a governed **Capsule Projection Shape**
   revision binds the Seller price.~~ **Resolved by Phase 1.46D** (Offer
   capsule `3.0.0`, Listing capsule `2.0.0`;
   [`PHASE_1_46D_GOVERNED_CAPSULE_PROJECTION.md`](PHASE_1_46D_GOVERNED_CAPSULE_PROJECTION.md)).
2. ~~**No "Unavailable" Listing state.**~~ **Delivered by Phase 1.46E**: a
   durable, idempotent commercial unavailability recorded with the Seller's
   notice ([`PHASE_1_46E_DURABLE_PROMOTED_LISTING_AVAILABILITY.md`](PHASE_1_46E_DURABLE_PROMOTED_LISTING_AVAILABILITY.md)).
3. The obligation is the notice. There is **no email delivery** for
   `OFFER_COMMERCIAL_CONFLICT` yet, as for other categories without a delivery producer.
4. The policy "applicable at authoring" is the **ACTIVE** version of the
   configured platform policy identity (`MONACADO_CHECKOUT_POLICY_ID`). There is
   no Seller-specific wholesale agreement (Contract §17.2). It arrives with the agreement model.
5. The retired price route is kept as an explicit refusal, so stale clients get a
   bounded answer rather than a 404.

## 9. Owner rulings at review (2026-12-04)

Phase 1.46C was approved for local commit with these rulings:

1. Legacy **fixed-commission** Offer versions without an authoritative Seller
   price `P` remain readable but non-promotable (§5 confirmed).
2. Using the **ACTIVE** Monacado Commercial Policy at Offer authoring is
   approved as the interim implementation; future support for Seller-specific
   policy overrides must be preserved (§8.4).
3. The retired Promoter `/price` endpoint is retained as an **unconditional 409**
   refusal (§8.5).
4. The capsule-publication refusal (§8.1) is acceptable temporarily but **must be
   resolved before launch**.
5. **D3 remains open.** `F = P` is the interim baseline; no Monacado price
   adjustment is implemented without a separate ruling.
6. The **durable Unavailable state** and idempotent commercial-conflict handling
   must be completed **before CART-1 depends on promoted Listing availability**
   (§8.2).
