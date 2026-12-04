# Cart Commercial Commitment — Design (Governance G1-C, G1-M, G1-S)

> **Authority status.** **Implementation spec — design, not implemented**
> ([`DOCUMENT_AUTHORITY.md`](DOCUMENT_AUTHORITY.md) §4). Authoritative for
> **how** the cart and commitment mechanism is to be built; the rules are
> [`MONACADO_PROJECT_CONTRACT.md`](MONACADO_PROJECT_CONTRACT.md) §20–§20.9
> (G1-C, amended by G1-M). **Nothing in this document exists in code.**
> Discovery is against local `056b8b4` (G1-C) and `02fb8d0` (G1-M); Production
> `affd0fb`.
>
> **G1-M revision (2026-11-05).** The single-item, quantity-one first cut
> recommended under D14 is **rejected**: the cart, checkout, and Order are
> multi-item, multi-Seller, multi-Promoter, and multi-quantity from launch, with
> one payment and one shipping destination. Quantities are held as commitment
> lots. The commission is fixed by the Offer version (Contract §18), so a
> wholesale change never alters it. The late-payment default is an automatic
> refund (D16 resolved).
>
> **G1-S revision (2026-11-06; resolves D22).** Shipping is governed by
> versioned **Seller shipping profiles** and **automatic shipping grouping**
> (Contract §20.10–§20.14). The D22 interim restricting the cart to `FREE` and
> digital items is lifted; §5 is the shipping design. Discovery against local
> `d8b560f`.
>
> **G1-S correction (2026-11-09).** Physical shipping requirements and
> shipping-fee treatment are separate Product dimensions; the single
> "fulfillment bundle" is replaced by **shipping pricing groups** (the unit of
> charge) and **planned shipments** (the unit of physical fulfillment), linked
> per unit and never assumed one-to-one (Contract §20.11–§20.12, G1-S13–S16).
>
> **G1-S final (2026-11-11).** Multiple origins default to a fee per origin
> (combined only by explicit Seller election); per-line rates count logical
> Product lines, never lots; D25 and D24 resolved (each lot keeps its own
> version; compatible versions share, incompatible split or refuse); D26 stays
> open with evidence preserved (G1-S17–S21).

## 1. What exists today (verified)

| Area | Current behavior | Source |
| --- | --- | --- |
| Cart | **None.** No cart, basket, line, or quantity entity; an Order binds exactly one Listing; the Stripe line item is `quantity: 1` | `schema.prisma` Order 3470–3474; `stripe-buyer-payment-adapter.ts:263` |
| Checkout entry | `POST /api/checkout` with one `internalListingId` (strict body; amounts refused) → `beginCheckout` → `placeOrder` → Stripe Checkout Session → 303 | `checkout-route-handler.ts`, `executable-checkout-service.ts:126-549` |
| Commercial freeze | At **Order placement**: the Order binds the exact Listing version, the exact Commercial Policy version, and (promoted) the authorization, acceptance, and Offer version. `prepareCheckout` runs twice (route, then inside `placeOrder`) | `checkout-service.ts:390-511`; `order-service.ts:244` |
| Snapshot | At payment, recomputed from the Order's bound immutable rows at `placedAt`; must equal the quote (`requireQuoteMatchesSnapshot`). A policy change after placement has no effect. Nothing is re-gated at payment | `transaction-accounting-service.ts:573-636`; `order-service.ts:607-790` |
| Payment window | **None set.** No `expires_at` on the Checkout Session, no Order expiry column, no sweeper; Stripe's `checkout.session.expired` → `CANCELLED`. Phase 1.1 asserts by test that no `expiresAt` exists in the payment path | `ORDER_EXPIRY_AND_BUYER_NOTIFICATION_DELIVERY.md:21-23` |
| Late success | A success for a `CANCELLED` / `PAYMENT_FAILED` Order throws `InvalidOrderTransitionError` → webhook **409**, retried by Stripe indefinitely; no exception record, no refund | `order-service.ts:615-617`; `stripe-webhook-route-handler.ts:409-419` |
| Guest identity | No cart identity. Guest Orders get a claim code (digest stored; cookie `monacado_guest_claim`, `Path=/checkout`, `HttpOnly`, `SameSite=Lax`, 1 h). Status by Order id possession. Origin check (missing Origin allowed); no CSRF token; no rate limit | `order-service.ts:252-257`; `checkout-route-handler.ts:264-289` |
| Tax | Stripe Tax Calculations API **before** the Order, from the Buyer-entered ship-to; amount baked into the single `unit_amount`; evidence in `OrderTaxEvidence`; no recalculation at payment | `executable-checkout-service.ts:429-433`; `stripe-tax-adapter.ts` |
| Shipping | **Hard-coded 0**; the Product FREE / FIXED shipping policy is not read by checkout | `checkout-route-handler.ts:417`; `product-shipping-policy.ts:10-13` |
| Unavailable Listing | Buyer page renders no form and a list of public-safe reasons; only purchasable Listings project to a capsule (no availability field) | `app/listings/[internalListingId]/page.tsx`; `LISTING_CAPSULE_PROJECTION.md:239-255` |
| Risk / standing | Evaluated at placement only (`ALLOW` / `DENY`); the decision is not persisted | `transaction-risk-service.ts:132-220` |
| One-per-Order records | `orderId` UNIQUE on the snapshot, PurchaseEvidence, OrderBuyerSnapshot, OrderTaxEvidence, OrderTaxTransaction, OrderRefund, OrderTaxReversal; ProceedsObligation UNIQUE (`snapshotId`, `party`); refunds full-only; disputes bind one snapshot | `schema.prisma` 3314, 3739, 4142, 4234, 4353, 4961, 5130; `order-refund-service.ts:518-523` |
| Shipping countries | Stripe Checkout shipping allow-list defaults to `US, CA, GB, IE, AU, NZ` | `stripe-runtime-config.ts:41` |

**Reuse, not a parallel system.** The Order already is a single-use commitment
bound to exact immutable versions, and the snapshot already reproduces economics
from bound rows. The design moves the **commercial** half of that freeze earlier
(to the cart commitment lots), keeps the Order as the **checkout commitment**
(now a header with lines), and moves the per-Listing economics, obligations,
and evidence from the Order to the **Order line**.

## 2. Model

```
Cart (60 min, immutable expiry; one Buyer identity)
 └─ CartLine (one per Listing in the cart)
      └─ CartCommitmentLot (immutable; own quantity and frozen economics)  ← §20.3
           └─ CartLotReduction (append-only; removals)                     ← §20.3
Order = checkout commitment (header: Buyer, one destination, one payment, window)  ← §20.5, §20.9
 └─ OrderLine (one per CartLine with units; consumes lots)                 ← §20.8
      └─ TransactionEconomicSnapshot (per line; amounts copied from lots)
           └─ ProceedsObligation (per line, per party)
```

### 2.1 Schema (new migrations; every table has a primary key; no `DROP`)

**`Cart`** — `id` (`mon:cart:`), `buyerKind` (ACCOUNT | GUEST),
`buyerAccountId?`, `guestTokenDigest?` (UNIQUE; SHA-256 of a 256-bit token),
`createdAt`, `expiresAt` (= `createdAt` + 60 min, written once), `currency`
(`USD`, explicit), `checkedOutAt?`. Expired iff `now ≥ expiresAt` (derived; no
sweeper needed).

**`CartLine`** — `id`, `cartId`, `internalListingId` (UNIQUE with `cartId`),
`createdAt`. Carries no amounts.

**`CartCommitmentLot`** — `id` (`mon:clot:`), `cartLineId`, `quantity` (> 0),
`idempotencyKey` (UNIQUE), `status` (ACTIVE | CONSUMED; one-way), and the
frozen record of Contract §20.3, **per unit**:

| Group | Columns |
| --- | --- |
| Identity | `listingSourceRecordId/Version`, `internalProductId`, `productSourceVersion`, `sellerParticipantId`, `promoterParticipantId?`, `listingType`, `deliveryMode` |
| Authority | `offerSourceRecordId/Version?`, `promotionAuthorizationId?`, `promotionOfferAcceptanceId?` |
| Wholesale terms | `wholesaleAgreementKind` (PLATFORM_DEFAULT \| SELLER_SPECIFIC), `wholesaleAgreementId?`, `policyId`, `policyVersion` |
| Unit amounts (BIGINT minor units) | `sellerDefinedPrice`, `finalRetailPrice`, `wholesaleAcquisition`, `sellerNetProceeds`, `promoterCommission?`, `commissionMethod?`, `commissionBasisPoints?`, `commissionBasisAmount?` (D18 resolved: the Offer version's recorded `W_ref`, copied as provenance — never re-derived; Phase 1.46C), `fixedCommission?`, `currency` |
| Shipping terms (G1-S, §5) | `shippingProfileVersionId?` (NULL for digital), `physicalFulfillment`, `feeTreatment`, `productRateMethod?` and its amounts, `handlingSurcharge?`, `unitShippingWeight?`, `shipFromLocationVersionId?`, `fulfillmentMethod` (MODEL_A). **No shipping amount** |
| Provenance | `economicsModel` (`SELLER_TERMS_D1`), `createdAt`, `cartExpiresAt` (copied) |

CHECKs: `wholesaleAcquisition ≥ 0`; `0 ≤ promoterCommission ≤ wholesaleAcquisition`;
`sellerNetProceeds = wholesaleAcquisition − COALESCE(promoterCommission, 0)`;
`currency = 'USD'` is **not** a CHECK (the Market Eligibility Policy enforces
it; Contract §8.1).

**`CartLotReduction`** — `id`, `cartCommitmentLotId`, `quantity` (> 0),
`createdAt`, `idempotencyKey` (UNIQUE). A lot's available units =
`quantity − Σ reductions` (≥ 0, enforced in the service under a row lock).

**`Order`** (additive) — `cartId?` (**UNIQUE**: a cart is checked out at most
once), `checkoutExpiresAt?`, `shippingDestinationSnapshotId?` (the one
destination), `lineCount?`. Legacy single-Listing columns stay and are NULL for
cart Orders; legacy Orders get no lines (read paths branch on `cartId`).

**`OrderLine`** — `id` (`mon:oline:`), `orderId`, `lineNumber` (UNIQUE with
`orderId`), `cartLineId` (UNIQUE), the identity and authority columns copied
from its lots, `quantity`, line totals (retail, wholesale, commission, Seller
net, Monacado spread), `taxAmount`, `taxCode?`. **No shipping amount on a
line** — shipping lives on pricing groups, linked per unit (§5), and a combined
charge is never prorated.

**`OrderLineLot`** — (`orderLineId`, `cartCommitmentLotId` UNIQUE), `quantity`:
which units of which lot the line consumed. A lot is consumed by at most one
line — the replay guard.

**`TransactionEconomicSnapshot`** (additive) — `orderLineId?` (UNIQUE),
`economicsModel`, `sellerDefinedPriceMinorUnits?`, `quantity?`. The existing
`orderId @unique` is the obstacle: a per-line snapshot needs that uniqueness
moved to (`orderId`, `orderLineId`). That is an index change that the Production
migration user can make (`INDEX` / `ALTER`), but **dropping a unique index needs
care**: verify it does not require `DROP` privilege on MySQL (it requires
`INDEX`), and validate on the emulated Production user. The same applies to
PurchaseEvidence, OrderTaxEvidence, and OrderTaxTransaction where they become
per-line; alternatively keep them per Order with line-level child rows (the
recommended option, which needs no unique-index change).

**`ProceedsObligation`** — per line: add `orderLineId?`; uniqueness
(`snapshotId`, `party`) is unchanged when snapshots are per line.

**`OrderPaymentException`** — `id`, `orderId`, `provider`,
`providerTransactionRef` (UNIQUE), `kind` (PAYMENT_OUTSIDE_CHECKOUT_WINDOW |
PAYMENT_FOR_CANCELLED_ORDER | PAYMENT_FOR_FAILED_ORDER), `amountMinorUnits`,
`currency`, `observedAt`, `refundStatus` (PENDING | SUBMITTED | SUCCEEDED |
FAILED), `refundAttempts`, `lastRefundError?`, `resolvedAt?`.

**`SellerWholesaleAgreement`** — later phase; the resolver has the hook from
day one and returns PLATFORM_DEFAULT.

### 2.2 Quantity allocation and cancellation (deterministic)

- **Add units.** Adding *n* units to a line creates **one new lot** of *n* under
  terms in force now. Existing lots are untouched, even if their terms are
  identical (identity of terms is not merged — evidence stays per act).
- **Remove units (LIFO).** Removing *n* units reduces the **most recently
  created** ACTIVE lots first (newest `createdAt`, then highest `id`), recording
  one `CartLotReduction` per lot touched. Rationale: undoing the latest act
  first, and keeping the oldest (earliest-committed) terms, is the least
  surprising rule and is deterministic. *(Design choice — reviewable; the
  Contract requires only determinism.)*
- **Remove line.** Reduces every lot to zero; nothing is deleted.
- **Set quantity to *q*.** Equivalent to add (*q* − current) or remove
  (current − *q*).
- **Checkout.** Each line consumes all its lots' available units; the line's
  amounts are the sum over lots of `available × unit amount`. Lots with zero
  available units are not linked.
- **Unit-level caps.** A per-line maximum quantity and a per-cart maximum line
  count are policy values (anti-abuse), not commercial terms.

### 2.3 Deterministic services

| Service | Responsibility | Clock |
| --- | --- | --- |
| `resolveWholesaleTerms(sellerId, at)` | Seller-specific agreement effective at `at`, else the effective platform Commercial Policy version | supplied `at` |
| `priceUnit(input)` (pure) | `P`, `W`, `C` (from the Offer version only, §18), Seller net, `F = P`; refuses `W < 0`, `C > W` (`WHOLESALE_COMMISSION_CONFLICT`) | none |
| `evaluateItemCommercialEligibility(listing, at)` | Existing `requirePurchasable` + promoted gate (purpose CART_COMMITMENT) + `priceUnit` | supplied `at` |
| `evaluateMarketEligibility(action, subject, at)` | Market Eligibility Policy: currency, participant countries, origin, destination (§8.1) | supplied `at` |
| `addCartUnits(cart, listing, n, now)` | One transaction: cart owned and unexpired → market + commercial eligibility → line (if new) → lot. Not added unless it commits | supplied `now` |
| `removeCartUnits(cart, line, n, now)` | LIFO reductions (§2.2) | supplied `now` |
| `quoteCartShipping(cart, destination?, now)` | Read-only preview: `groupForShipping` → `pricePricingGroup` per pricing group → `estimateDelivery` per planned shipment (§5). Never persisted, never frozen | supplied `now` |
| `beginCheckout(cart, buyer, destination, now)` | Cart owned, unexpired, not checked out; one destination for all physical lines; **non-commercial** checks per line (risk §8.3, standing, lifecycle, restrictions, delivery mode, destination eligibility, inventory); **final shipping quote** bound (§5.6); tax per line and per pricing-group shipping → Order + lines + lot links (lots CONSUMED) + pricing groups, planned shipments, and unit allocations in one transaction → one Stripe session | supplied `now` |
| `recordCompletedSale(order)` | One transaction for the whole Order: per-line snapshots (amounts copied from lots, then re-derived from the lots' frozen inputs as an integrity check), per-line obligations, per-pricing-group Seller shipping-compensation obligations (§5.7), purchase evidence; all or nothing | event time |

`prepareCheckout`'s commercial half moves into `evaluateItemCommercialEligibility`;
the second, in-transaction `prepareCheckout` call in `placeOrder` is replaced by
lot-integrity checks, so checkout can never re-read a newer Listing version.

## 3. Guest cart identity and replay protection

- **Token.** On first cart creation the server mints 32 random bytes, stores only
  the SHA-256 digest (`Cart.guestTokenDigest`), and sets cookie
  `monacado_cart=<token>`; `HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=3600`.
  A signed-in Buyer's cart binds to `buyerAccountId`.
- **No client cart ids or amounts.** Routes resolve the cart from the cookie or
  session only; strict request schemas refuse any cart id, price, or amount key.
- **Origin.** Cart and checkout writes require a present, matching `Origin`
  (today a missing Origin is allowed on checkout — tighten in CART-1).
- **Replay.** Lot and reduction `idempotencyKey`s make retried writes idempotent;
  `OrderLineLot.cartCommitmentLotId` UNIQUE and `Order.cartId` UNIQUE make lots
  and carts single-use; the Stripe session idempotency key stays the Order id;
  webhook replay keeps the existing provider-ref rules.
- **Rate limits.** Per cart token and per account on cart writes and checkout
  (Contract requires "appropriate rate limits"). Network-keyed limits need the
  trusted client IP of the market/risk phase (Contract §8.2); until then limits
  key on the cart token and account only — **never on a raw forwarded header**
  (`sign-in-abuse-protection.ts:44-52` explains why).

## 4. Checkout window and late payment

- **Window.** Stripe requires `expires_at` between 30 minutes and 24 hours after
  session creation; Contract §20.5 sets **30 minutes**. Stored as
  `Order.checkoutExpiresAt`. Checkout may start only while the cart is
  unexpired; the window may run past cart expiry. One session per Order; no
  renewal.
- **One payment, many lines.** One session; `line_items` one per Order line
  (product amount × quantity), plus shipping and tax as separate line items or
  `shipping_options` / tax amounts — the total must equal the Order total
  exactly. No more "Monacado order" single line.
- **Payment methods.** Synchronous card only, so completion cannot arrive days
  later (`async_payment_succeeded`).
- **Timeliness test.** Judged by the provider's completion time, not webhook
  arrival.
- **Outside the window / `CANCELLED` / `PAYMENT_FAILED`:** never `PAID`. Record
  an `OrderPaymentException` (idempotent on the provider ref), answer 200, and
  enqueue an **automatic full refund** (D16 resolved) through a leased worker
  (existing lease/outbox pattern). A failed refund stays `FAILED` with the error,
  is retried with backoff, and is listed on an operator surface until it
  succeeds — visible and recoverable.
- **Phase 1.1 conflict.** Phase 1.1's spec and test asserting no `expiresAt` in
  the payment path are superseded; revise the test in CART-1.

## 5. Shipping, destination, and tax (G1-S)

The rules are Contract §20.10–§20.14. **Sellers define rules; Monacado builds
the pricing groups and planned shipments.** No carrier integration is a
prerequisite.

### 5.1 What exists today (verified at `d8b560f`)

| Area | Today | Source |
| --- | --- | --- |
| Seller shipping fact | Per-Product `shippingPolicyMethod` `FREE` \| `FIXED` (+ `shippingFixedChargeMinorUnits`, `shippingFixedChargeCurrency`) on the Product source version; required for completeness of a `PHYSICAL` Product; not projected into the capsule | `schema.prisma:598-613`; `persistence-mapper.ts:32-40`; `product-completeness-service.ts:34-44` |
| Checkout shipping | Hard-coded 0; `quotedShippingAmountMinorUnits` on Order, `shippingAmountMinorUnits` on the snapshot (one amount per Order) | `checkout-route-handler.ts:417`; `schema.prisma:3287, 3565` |
| Refund | Shipping is never apportioned across part of an Order; refund lines carry no shipping | `seller-refund-policy.ts:427` (`SHIPPING_ALLOCATION_SEAM`); `schema.prisma:5518` |
| Seller location, weight, pricing group, shipment, tracking | **None** | — |

### 5.2 Schema (new tables; every table has a primary key; no `DROP`)

**`SellerShipFromLocation`** + **`SellerShipFromLocationVersion`** (immutable) —
`sellerParticipantId`, `city`, `region` (US state code), `postalCode`,
`countryCode` (`US`; Market Eligibility Policy, §8.1), `ianaTimeZone`,
`createdAt`. Only city and state are Buyer-visible.

**`SellerShippingProfile`** — `id` (`mon:shipprof:`), `sellerParticipantId`,
`scope` (SELLER_DEFAULT \| STOREFRONT), `storefrontId?` (owned by the same
Seller; UNIQUE with `scope`, `sellerParticipantId`). At most one
SELLER_DEFAULT per Seller.

**`SellerShippingProfileVersion`** (immutable; one row per version) —
`profileId`, `version`, `effectiveFrom`, `authoredByParticipantId`,
`inheritsDefaultVersionId?` (STOREFRONT overrides store only differences; the
resolver materializes the effective rule set and records both version ids),
`shipFromLocationVersionId`, `rateMethod`, method parameters as typed columns
(`flatCharge?`, `perUnitCharge?`, `baseCharge?`, `additionalUnitCharge?`),
`oversizedRateMethod?` + typed parameters, `combinedFeeAcrossOrigins`
(boolean, default `false` = a fee per origin; `true` only by explicit Seller
election), `handlingBusinessDaysMin/Max`,
`shipWeekdaysMask`, `dailyCutoffLocalTime`, `restrictionCodes?`,
`businessCalendarVersion`, `currency`, `validatedAt`.

**`SellerShippingRateTier`** — (`profileVersionId`, `rateKind` STANDARD \|
OVERSIZED, `seq`) PK; `lowerBound`, `upperBound?` (NULL = open), `charge`.
Value tiers `[lower, upper)`; weight tiers `(lower, upper]`.

**`SellerShippingDestinationZone`** — (`profileVersionId`, `zoneCode`) PK;
`transitBusinessDaysMin?/Max?` (NULL ⇒ estimate unavailable), and
**`SellerShippingZoneRegion`** — (`profileVersionId`, `zoneCode`, `region`)
PK; a region in no zone is **not served**.

**Product source version (additive columns)** — two independent dimensions
(Contract §20.11): `physicalFulfillment` (SHIPS_WITH_OTHERS \| SHIPS_SEPARATELY;
default SHIPS_WITH_OTHERS) and `feeTreatment` (SELLER_POLICY \|
SELLER_OVERSIZED_POLICY \| PRODUCT_RATE; default SELLER_POLICY); for
PRODUCT_RATE, `productRateMethod` (FREE \| FIXED_PER_UNIT \| FLAT_PER_LINE \|
BASE_PLUS_ADDITIONAL_UNIT) with `productPerUnitCharge?`,
`productPerLineCharge?`, `productBaseCharge?`, `productAdditionalUnitCharge?`;
`handlingSurcharge?` (per unit); `unitShippingWeight?` (integer, canonical unit
fixed in CART-1, e.g. hundredths of an ounce; no floats);
`shipFromLocationRef?`. NULL for digital (`DIGITAL` derives from
`deliveryMode`). Legacy `shippingPolicyMethod` / `shippingFixed*` are retained,
written NULL for new versions, and read by nothing (no `DROP`). These live on
the Product source version, so the lot's `productSourceVersion` already pins
the override version.

**Lot (§2.1)** — the shipping-terms group above. No amount.

**`CheckoutShippingQuote`** — `id`, `orderId` (UNIQUE), `destinationDigest`,
`engineVersion` (`SHIP_RULES_G1S_V2`), `calculatedAt`, totals. Immutable.

**`ShippingPricingGroup`** — `id` (`mon:shipgrp:`), `quoteId`, `groupNumber`
(UNIQUE with `quoteId`), `sellerParticipantId`, `groupKind` (SELLER_POLICY \|
SELLER_OVERSIZED_POLICY \| PRODUCT_RATE), `pricingTermsDigest` (the
compatibility key: a digest of every charge-affecting term), `orderLineId?`
(PRODUCT_RATE only), `shipFromLocationVersionId?` (NULL only under a combined
election), `rateMethod`, `units`,
`lineCount`, `sellerSubtotal`, `aggregateWeight?`, `matchedTierSeq?`,
computation components (`baseComponent`, `perUnitComponent`,
`perLineComponent`, `tierComponent`, `handlingComponent`),
**`sellerDefinedShippingCharge`** (= Σ components),
**`sellerShippingCompensation`**, **`buyerShippingCharge`**,
`shippingAdjustmentRef?` (D23; always NULL now), `shippingTaxAmount`,
`fulfillmentMethod` (MODEL_A), `plannedShipmentCount`. CHECKs: amounts ≥ 0;
`sellerShippingCompensation = sellerDefinedShippingCharge` under MODEL_A.

**`ShippingPricingGroupVersion`** — (`pricingGroupId`, `profileVersionId`,
`productSourceVersion?`) PK: every frozen version the group covers (D24
resolved — no lot's version is applied to another lot's units).

**`PlannedShipment`** — `id` (`mon:pship:`), `quoteId`, `shipmentNumber`
(UNIQUE with `quoteId`), `sellerParticipantId`, `shipFromLocationVersionId`,
`kind` (SHARED \| SEPARATE_UNIT), `estimateStatus` (ESTIMATED \| UNAVAILABLE;
GUARANTEED reserved, never written), `estimatedDeliveryFrom?`,
`estimatedDeliveryTo?`, `estimateInputsDigest`. **No amount**: a shipment
carries no charge.

**`ShippingUnitAllocation`** — (`quoteId`, `orderLineId`,
`cartCommitmentLotId`, `pricingGroupId`, `plannedShipmentId`) PK, `units`.
**The join between charge and fulfillment.** Every physical unit appears in
exactly one row: a line's physical units sum exactly over its rows; a pricing
group's `units` and a shipment's membership are sums over rows. Many-to-many
between pricing groups and shipments, with unambiguous unit-level attribution.

**`SellerShipmentRecord`** (SHIP-1, not CART-1) — its own identity
(`mon:pkg:`), never merged with a pricing group or planned shipment;
append-only actual packages / labels: carrier, service, tracking, shipped / delivered evidence, optional
reported label cost (evidence only, never a payable), and
`SellerShipmentUnit` rows (`orderLineId`, `units`, `plannedShipmentId`) — so an
actual package is traceable to Products, quantities, and the plan; a variance
from the plan changes no charge.

### 5.3 Grouping (`groupForShipping`, pure)

Input: the cart's ACTIVE lots with available units, and the destination region.

1. Digital lots → no group, no shipment.
2. For each physical lot resolve: Seller; ship-from (`shipFromLocationRef`
   else the profile's); effective profile version (frozen on the lot); the
   Product's two dimensions.
3. **Pricing group key** — SELLER_POLICY / SELLER_OVERSIZED_POLICY: (Seller,
   profile id, group kind, ship-from — omitted only when the lot's version
   elects `combinedFeeAcrossOrigins`, **default per origin**,
   `pricingTermsDigest`); PRODUCT_RATE: (logical Product line,
   `pricingTermsDigest`). A logical line is the cart / Order line, never a lot.
4. **Planned shipment key** — SHIPS_WITH_OTHERS: (Seller, ship-from), across
   all fee treatments; SHIPS_SEPARATELY: one shipment per unit.
5. Emit one `ShippingUnitAllocation` per (line, lot, group, shipment).
6. **Versions (D24).** Each lot is keyed by its own frozen versions'
   `pricingTermsDigest`, so compatible versions share a group and incompatible
   versions fall into distinct groups. If that would place one logical
   Product line's units into two PRODUCT_RATE groups whose method has a
   per-line or base component, the quote is refused
   (`SHIPPING_TERMS_INCOMPATIBLE`); the Buyer removes and re-adds the units
   (LIFO removal, new lot at current terms).
7. Groups and shipments are numbered by stable keys (Seller id, kind,
   ship-from id, line number, earliest lot), so the same cart always gives the
   same result.

### 5.4 Pricing (`pricePricingGroup`, pure)

| Method | Components |
| --- | --- |
| `FREE` | none |
| `FLAT_PER_SELLER_ORDER` | `base = flatCharge` — once per group, however many shipments |
| `FLAT_PER_LINE` (Product rate) | `perLine = perLineCharge` — once per logical Product line, however many lots (a PRODUCT_RATE group has one line) |
| `FIXED_PER_UNIT` | `perUnit = perUnitCharge × units` |
| `BASE_PLUS_ADDITIONAL_UNIT` | `base = baseCharge`, `perUnit = additionalUnitCharge × (units − 1)` |
| `ORDER_VALUE_TIERS` (profile) | `tier` with `lower ≤ sellerSubtotal < upper` |
| `WEIGHT_TIERS` (profile) | `tier` with `lower < aggregateWeight ≤ upper` (first lower bound 0 inclusive) |

Then `handling = Σ handlingSurcharge × units`. `sellerSubtotal` and weight
cover the group's units only (D25 resolved: PRODUCT_RATE units never count
toward the Seller's policy tiers). Refusal codes (no quote, checkout refused,
reason recorded): `SHIPPING_PROFILE_MISSING`, `SHIPPING_RULE_INVALID`,
`SHIPPING_WEIGHT_MISSING`, `SHIPPING_TIER_NOT_FOUND`, `OVERSIZED_RATE_MISSING`,
`PRODUCT_RATE_INVALID`, `SHIPPING_TERMS_INCOMPATIBLE`,
`SHIPPING_DESTINATION_NOT_SERVED`, `SHIPPING_RESTRICTED`. Buyer-facing:
`buyerShippingCharge = sellerDefinedShippingCharge` (D23: no adjustment);
compensation = `sellerDefinedShippingCharge` (Model A).

**Worked examples** (one Seller, flat policy $8, ships from Boise, ID):

| Cart | Groups | Shipments | Shipping |
| --- | --- | --- | --- |
| 3 candles + 1 vase, all default | 1 policy group | 1 shared | $8 |
| 2 lamps `SHIPS_SEPARATELY` + `SELLER_POLICY`, + 1 candle | 1 policy group | 3 (2 separate, 1 shared) | **$8 once**, "covers 3 shipments" |
| 2 lamps `SHIPS_SEPARATELY` + `PRODUCT_RATE` $12/unit, + 1 candle | lamps group, policy group | 3 | $24 + $8 = $32 |
| 1 print `SHIPS_WITH_OTHERS` + `PRODUCT_RATE` $3/line, + 1 candle | print group, policy group | 1 shared | $3 + $8 = $11 (same box, two fees, neither suppressed) |
| 4 mugs `PRODUCT_RATE` base $6 + $1 additional | mug group | 1 shared | $6 + 3 × $1 = $9 |
| Second origin (Austin, TX) 1 shirt, default | 2 policy groups | 2 | $8 + $8 (per origin) |
| Same, Seller elected a combined fee | 1 policy group | 2 | $8, "covers 2 shipments", ships from Boise, ID and Austin, TX |
| 2 prints at $3/line added in two separate adds (two lots) | print group | 1 | $3 once (one logical line) |

### 5.5 Delivery estimate (`estimateDelivery`, pure, per planned shipment)

From the checkout instant in the ship-from time zone: the first ship day at or
after it (after cutoff → next ship day; non-ship weekdays and calendar holidays
skipped); ship window = + `handlingBusinessDaysMin..Max` ship days; delivery
window = ship window + zone `transitBusinessDaysMin..Max` business days. Any
missing input → UNAVAILABLE ("Delivery estimate unavailable"). Never computed
from distance. Shown as an estimate, never a guarantee. A pricing group shows
each of its shipments' estimates, or their overall range.

### 5.6 Cart, preview, and the bound quote

| Item | When | Notes |
| --- | --- | --- |
| Profile version and Product source version (both dimensions, rate, weight, surcharge, ship-from) | **Frozen on the lot** | Product economics are frozen too; no shipping amount |
| Pricing groups, shipments, allocations, charges, estimates | **Recomputed on every cart read** (`quoteCartShipping`) | Contents, quantities, destination, or zone changes; frozen Product economics untouched |
| One destination | **Checkout** | One `OrderBuyerSnapshot` ship-to; every planned shipment uses it; per-line destinations refused |
| Destination eligibility | **Checkout** (and preview when known) | Market Eligibility Policy (§8.1, D19) then the profile's served zones |
| **Final shipping quote** | **`beginCheckout`, in the Order transaction** | `CheckoutShippingQuote` + groups + shipments + allocations; Stripe amounts derive from it. While the checkout commitment is active the cart refuses mutation; the Buyer may abandon the checkout (session expired at Stripe, Order `CANCELLED`) and re-checkout while the cart lives |
| Sales tax | **Checkout only** | Per line from the one ship-to; shipping taxed per pricing group (below) |

**Shipping tax (verification item for CART-1b).** Shipping taxability can
depend on the taxability of the goods it covers. The candidate is **one Stripe
Tax calculation per pricing group** — the units it covers (from the
allocations) + `shipping_cost` = the group's Buyer-facing charge — plus one for
lines with no shipping, all from the one destination. A Product line split
across groups is sent once per group with its allocated units. CART-1b must
verify against Stripe Tax documentation and test-mode results that this yields
correct apportionment, including where a jurisdiction looks at shipment
contents rather than fee coverage; until verified, checkout refuses rather than
assume shipping is taxable or exempt (Contract §21). `OrderTaxEvidence` and
`OrderTaxTransaction` stay per Order with per-calculation children.

**Stripe Checkout.** One line item per Order line and one per pricing group
("Shipping — {Seller}" with its origins); no Stripe-computed shipping options;
`shipping_address_collection` allow-list `US` only (G1-M).

### 5.7 Compensation, payables, refunds, and evidence

- `recordCompletedSale` writes, per pricing group, a Seller
  **shipping-compensation obligation** (`ProceedsObligation`, new `kind`
  SHIPPING_COMPENSATION, keyed by `shippingPricingGroupId`) =
  `sellerShippingCompensation` — independent of the lines' wholesale and
  commission obligations. Not payable live (Contract §32, D5).
- Model B (future) writes `sellerShippingCompensation = 0` for a
  Monacado-paid label and records the label expense — the no-duplicate
  invariant is a CHECK plus a ledger test.
- The snapshot keeps its single `shippingAmountMinorUnits` = Σ group Buyer
  charges for legacy readers; the groups are authoritative.
- **Partial refund evidence (D26 open).** The group's components, covered
  versions, and unit allocations are preserved so a future ruling can
  attribute shipping to refunded units. **No allocation rule is implemented**:
  a refund covering every unit of a group follows the bound refund policy; no
  partial shipping refund is computed. This keeps `SHIPPING_ALLOCATION_SEAM`.
- A reported label cost never creates or changes a payable.

### 5.8 Basket invoice (Buyer)

Per Seller, per pricing group: covered Products and quantities; **"Ships
from: {City}, {ST}"** for each origin among its shipments; the fee (`FREE` or
amount); when the group covers more than one shipment, **"One shipping fee
covers these {n} shipments"**; estimate per shipment ("Estimated delivery:
{range} business days" or "Delivery estimate unavailable"). A shipment
carrying units of several groups is listed under each group for its units, and
its fee is never shown twice. Digital items listed separately ("Digital
delivery"). Then Product subtotal, shipping total (Σ group fees, each once),
estimated tax (final after the destination is bound), and the **final total
shown before the Buyer proceeds to payment**. Never shown: wholesale, Seller
compensation, commission, profile internals.

### 5.9 Seller configuration (UI, CART-1a)

One shipping screen: ship-from location(s); the default rule (FREE / flat /
per-unit / base + additional / value tiers / weight tiers) with a live worked
example; served states (default: every authorized state); handling days, ship
days, cutoff; transit days per zone; optional oversized rule; and, only once a
second ship-from location is in use, an opt-in "charge one shipping fee across
my locations" (off by default: a fee per origin). Per-Product, optional and defaulted: **"How does it
ship?"** (with other items / separately) and **"How is its shipping
charged?"** (my shipping policy / my oversized rate / its own rate: per unit,
per line, base + additional, or free) as two separate fields; handling
surcharge; weight (asked only when a weight rule governs it); ship-from
override. No combinations are ever entered. Completeness (Product): a physical
Product is complete for shipping only when a default profile exists and every
fact its governing rule needs is present.

## 6. Unavailable presentation and machine-readable state

- Buyer page: always render the Listing; when not purchasable show
  **"Unavailable"** and a **disabled** Add to Cart button.
- Public reason codes stay an allowlist; `WHOLESALE_COMMISSION_CONFLICT`,
  `MARKET_NOT_ELIGIBLE`, `RISK_*`, and every party- or economics-disclosing
  reason map to the neutral public `UNAVAILABLE`. Each block keeps its own
  private reason (Contract §20.7).
- Seller: a notice obligation (`NotificationObligation`) per (Offer version,
  wholesale terms) conflict, raised when a wholesale change is activated and
  derived on read. Promoter: "Seller action required". Resolution only via a new
  Offer version; eligibility is then re-evaluated in full — an unrelated
  restriction keeps the Listing unavailable.
- Machine-readable: the buyer read model exposes `purchasable: false` with the
  neutral reason. Capsule availability remains D15.

## 7. Routes and UI

- New: `POST /api/cart/lines` (Listing ref, quantity; creates the cart if none),
  `PATCH /api/cart/lines/{lineRef}` (quantity), `DELETE /api/cart/lines/{lineRef}`,
  `GET /api/cart` (lines, lots' frozen unit prices, totals, `expiresAt`); cart
  page with a display-only countdown and lines grouped by Seller.
- Changed: `POST /api/checkout` takes the cart (cookie / session) and the one
  destination, never a Listing id. **The direct Listing → checkout path is
  removed.** "Buy now" = add to cart then checkout.
- Changed: buyer status page and receipts list lines; refunds and disputes
  resolve to lines (partial-line refunds remain out of scope; a full refund
  covers all lines).

## 8. Tests and acceptance criteria

- Cart: `expiresAt = createdAt + 60 min` exactly; unchanged by add / remove /
  quantity change / revisit; item added at 10:59 expires at 11:00; expired cart
  refuses add and checkout; guest token digest only; foreign cart unreachable;
  forged cart id / amount keys refused.
- Multi-item: several Products, Sellers, and Promoters, seller-direct and
  promoted together, in one cart and one Order; one Stripe session; totals
  exact.
- Lots: add 2 → policy change → add 1 gives two lots with different `W`; the
  first two units keep the old `W`; remove 1 reduces the newest lot (LIFO);
  reductions never edit a lot; idempotent retries.
- Commission: a wholesale change leaves `C` unchanged for fixed and percentage
  commissions; `C > W` → add refused (`WHOLESALE_COMMISSION_CONFLICT`), page
  "Unavailable", existing lots still check out, Seller notice raised once,
  Promoter sees "Seller action required"; a new Offer version restores
  eligibility only if nothing else blocks.
- Destination: one destination for all physical lines; a second destination
  refused; digital + physical mixed; multiple origins grouped.
- Checkout: frozen amounts after a policy change; refuses expired cart,
  consumed lot (replay), already-checked-out cart; still refuses on risk,
  restriction, suspension, market, delivery-mode, tax unavailability, without
  changing any lot or the cart expiry.
- Payment: one success creates every line's snapshot and obligations atomically
  (fault injection mid-transaction leaves none); replay is a no-op; payment
  inside the window after cart expiry → `PAID`; outside the window or on a
  `CANCELLED` Order → exception, 200, no `PAID`, automatic refund; refund
  failure visible and retried; duplicate webhooks create one exception and one
  refund.
- Tax: per-line tax from the one ship-to; never at add.
- **Shipping (G1-S, corrected)** — deterministic unit tests of
  `groupForShipping` / `pricePricingGroup` / `estimateDelivery` plus integration
  tests through `beginCheckout` and `recordCompletedSale`:
  - one Seller, one Product; one Seller, several Products → one policy group,
    one shared shipment; multiple quantities;
  - several Sellers with different rules → independent groups; changing Seller
    B's prices, quantities, rule, or origin leaves Seller A's charge identical;
  - `FLAT_PER_SELLER_ORDER` $8 for 1, 3, and 5 units → $8; never per line or
    per shipment;
  - `FIXED_PER_UNIT` $3 × 4 → $12; `BASE_PLUS_ADDITIONAL_UNIT` $8 + 3 × $2 →
    $14; base charged once per group;
  - `ORDER_VALUE_TIERS` at $49.99 / $50.00 / $99.99 / $100.00 → $8 / $5 / $5 /
    FREE, group subtotal only (another Seller's $500, and the same Seller's
    PRODUCT_RATE units, change nothing — D25);
  - `WEIGHT_TIERS` boundaries; missing weight → `SHIPPING_WEIGHT_MISSING`,
    Product incomplete, no fallback; `FREE`;
  - **every §5.4 worked example exactly**, including: separately shipped
    units under one combined fee (one fee, N shipments, never duplicated);
    separately shipped units with their own per-unit fee; a PRODUCT_RATE unit
    sharing a box with policy units (both fees charged, none suppressed);
    product per-line and base-plus-additional rates;
  - two origins: default → two fees (per origin); explicit combined election →
    one fee over two shipments;
  - per-line rate: one logical line held in two lots → one per-line charge;
    two Listings of the same Product → two lines, two charges;
  - oversized group and rule; missing oversized rule refused; handling
    surcharge per unit in whichever group prices the unit;
  - allocation integrity: every physical unit in exactly one (group, shipment)
    row; line, group, and shipment unit totals reconcile;
  - mixed physical and digital → digital has no group or shipment and changes
    no charge;
  - one US destination for every planned shipment; a second destination
    refused; a destination outside a profile's zones, a territory, or a foreign
    country refused with its reason;
  - quantity change regroups and reprices shipping; lots' Product amounts
    byte-identical before and after;
  - D24: two lots with compatible versions → one group recording both
    versions; incompatible policy versions → two groups each under its own
    version; incompatible per-line Product-rate versions on one line →
    `SHIPPING_TERMS_INCOMPATIBLE`; no lot ever priced under another lot's
    version; invalid tiers or Product rates refused at authoring;
  - Buyer charge = Seller-defined charge = compensation (D23, Model A),
    distinct columns; components sum to the charge;
  - shipping tax per pricing group on its Buyer charge; never assumed
    taxable or exempt;
  - basket invoice: ships-from origin per shipment (never ship-to), covered
    Products and quantities, "covers N shipments" when collective, each fee
    counted once in the total; never wholesale, compensation, or commission;
  - estimates per shipment: cutoff, weekend, holiday; missing transit →
    "Delivery estimate unavailable"; never labeled guaranteed;
  - bound quote immutable: cart mutation during an active checkout refused;
    a Stripe amount mismatch refused; destination change needs a new checkout;
  - payment completion writes one shipping-compensation obligation per pricing
    group, atomically with the lines; replay writes none; a reported label cost
    creates no payable; a Model B label forces compensation 0;
  - D26: a partial shipping refund is never computed; components, versions,
    and allocations are present and reconcile for every bound quote; a refund
    of every unit of a group follows the bound refund policy;
  - identities: pricing group, planned shipment, and actual package ids are
    distinct and never reused across the three.
- Removed: the Listing-id checkout path refuses; Phase 1.1's "no `expiresAt`"
  test replaced. No test-only bypass of commercial authority.
