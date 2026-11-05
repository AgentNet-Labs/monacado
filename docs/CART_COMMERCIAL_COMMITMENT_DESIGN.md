# Cart Commercial Commitment — Design (Governance G1-C, G1-M)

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
| Unit amounts (BIGINT minor units) | `sellerDefinedPrice`, `finalRetailPrice`, `wholesaleAcquisition`, `sellerNetProceeds`, `promoterCommission?`, `commissionMethod?`, `commissionBasisPoints?`, `commissionBasisAmount?` (D18), `fixedCommission?`, `currency` |
| Shipping terms | `sellerShippingMethod` (FREE \| FIXED), `sellerShippingCharge?`, `fulfillmentMethod`, `shippingOriginRef?` |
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
net, Monacado spread), `shippingAmount`, `taxAmount`, `taxCode?`,
`shipmentGroupRef?`.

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
| `beginCheckout(cart, buyer, destination, now)` | Cart owned, unexpired, not checked out; one destination for all physical lines; **non-commercial** checks per line (risk §8.3, standing, lifecycle, restrictions, delivery mode, destination eligibility, inventory) and tax per line → Order + lines + lot links (lots CONSUMED) in one transaction → one Stripe session | supplied `now` |
| `recordCompletedSale(order)` | One transaction for the whole Order: per-line snapshots (amounts copied from lots, then re-derived from the lots' frozen inputs as an integrity check), per-line obligations, purchase evidence; all or nothing | event time |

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

## 5. Shipping, destination, and tax

| Item | When | Notes |
| --- | --- | --- |
| Seller shipping method and charge (FREE / FIXED), fulfillment method, origin | **Frozen on the lot** | From the Product version |
| One destination | **Checkout** | One `OrderBuyerSnapshot` ship-to for the whole Order; every physical line uses it; a request naming a per-line destination is refused |
| Destination eligibility (US-only, territories per D19) | **Checkout** (and at add when a destination is already known) | Market Eligibility Policy |
| Shipment grouping | **Checkout** | Group physical lines by Seller and origin; one group may hold many units and lines |
| Shipping charge across units / lines | **Checkout** | Needs D22; until ruled only FREE and digital items are purchasable through the cart |
| Sales tax | **Checkout only**, per line, from the one ship-to | One Stripe Tax calculation with one line item per Order line (and shipping), bound to the Order; `OrderTaxEvidence` per Order with per-line children |
| Seller shipping reimbursement payable | Needs D6 | Not required for the TEST sale |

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
- Removed: the Listing-id checkout path refuses; Phase 1.1's "no `expiresAt`"
  test replaced. No test-only bypass of commercial authority.
