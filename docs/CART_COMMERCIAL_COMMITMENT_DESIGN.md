# Cart Commercial Commitment — Design (Governance G1-C)

> **Authority status.** **Implementation spec — design, not implemented**
> ([`DOCUMENT_AUTHORITY.md`](DOCUMENT_AUTHORITY.md) §4). Authoritative for
> **how** the cart and commitment mechanism is to be built; the rules are
> [`MONACADO_PROJECT_CONTRACT.md`](MONACADO_PROJECT_CONTRACT.md) §20.2–§20.7
> (G1-C). **Nothing in this document exists in code.** Discovery is against
> local `056b8b4`; Production `affd0fb`.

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
| Risk / standing | Evaluated at placement only; the decision is not persisted | `transaction-risk-service.ts:132-220` |

**Reuse, not a parallel system.** The Order already is a single-use commitment
bound to exact immutable versions, and the snapshot already reproduces economics
from bound rows. The design moves the **commercial** half of that freeze earlier
(to the cart item commitment), keeps the Order as the **checkout commitment**,
and has the snapshot read the commitment.

## 2. Model

```
Cart (60 min, immutable expiry)
 └─ CartItemCommitment (immutable; supersede to revise)   ← commercial freeze (§20.3)
       └─ Order = checkout commitment (single-use, bounded window)   ← §20.5
             └─ TransactionEconomicSnapshot (copies the commitment's amounts)
```

### 2.1 Schema (new migrations; every table has a primary key; no `DROP`)

**`Cart`** — `id` (`mon:cart:`), `buyerKind` (ACCOUNT | GUEST),
`buyerAccountId?`, `guestTokenDigest?` (UNIQUE; SHA-256 of a 256-bit token),
`createdAt`, `expiresAt` (= `createdAt` + 60 min, written once), `checkedOutAt?`.
No state column for expiry: a cart is expired iff `now ≥ expiresAt` (derived; no
sweeper needed).

**`CartItemCommitment`** — `id` (`mon:ccmt:`), `cartId`,
`supersedesCommitmentId?` (UNIQUE), `status` (ACTIVE | SUPERSEDED | REMOVED |
CONSUMED; transitions one-way), `idempotencyKey` (UNIQUE), and the frozen
record of Contract §20.3:

| Group | Columns |
| --- | --- |
| Identity | `internalListingId`, `listingSourceRecordId/Version`, `internalProductId`, `sellerParticipantId`, `promoterParticipantId?`, `listingType` |
| Authority | `offerSourceRecordId/Version?`, `promotionAuthorizationId?`, `promotionOfferAcceptanceId?` |
| Wholesale terms | `wholesaleAgreementKind` (PLATFORM_DEFAULT \| SELLER_SPECIFIC), `wholesaleAgreementId?`, `policyId`, `policyVersion` |
| Amounts (BIGINT minor units) | `sellerDefinedPrice`, `finalRetailPrice`, `wholesaleAcquisition`, `sellerNetProceeds`, `promoterCommission?`, `commissionMethod?`, `commissionBasisPoints?`, `fixedCommission?`, `currency`, `quantity` (= 1 initially) |
| Shipping terms | `sellerShippingMethod` (FREE \| FIXED), `sellerShippingCharge?`, `fulfillmentMethod` (SELLER_LABEL initially), `frozenShippingCharge?` (destination-independent only) |
| Provenance | `economicsModel` (`SELLER_TERMS_D1`), `createdAt`, `cartExpiresAt` (copied) |

CHECKs: `wholesaleAcquisition ≥ 0`; `0 ≤ promoterCommission ≤ wholesaleAcquisition`;
`sellerNetProceeds = wholesaleAcquisition − COALESCE(promoterCommission, 0)`.

**`Order`** (additive) — `cartId?`, `cartItemCommitmentId?` (**UNIQUE**:
a commitment is consumed by at most one Order — the replay guard),
`checkoutExpiresAt?` (the Stripe session `expires_at`). Legacy rows stay NULL.

**`TransactionEconomicSnapshot`** (additive) — `cartItemCommitmentId?`
(UNIQUE), `economicsModel` (existing rows `PROMOTER_SPREAD_V0`, see the G1-D1
analysis in [`G1_IMPLEMENTATION_TRACEABILITY.md`](G1_IMPLEMENTATION_TRACEABILITY.md)),
`sellerDefinedPriceMinorUnits?`.

**`OrderPaymentException`** — `id`, `orderId`, `provider`,
`providerTransactionRef` (UNIQUE), `kind` (PAYMENT_OUTSIDE_CHECKOUT_WINDOW |
PAYMENT_FOR_CANCELLED_ORDER | PAYMENT_FOR_FAILED_ORDER), `amountMinorUnits`,
`observedAt`, `resolution?` (REFUNDED | REVIEWED_*), `resolvedAt?`, actor.

**`SellerWholesaleAgreement`** — later phase (not needed for the first sale);
the resolver has the hook from day one and returns PLATFORM_DEFAULT.

### 2.2 Deterministic services

| Service | Responsibility | Clock |
| --- | --- | --- |
| `resolveWholesaleTerms(sellerId, at)` | Seller-specific agreement effective at `at`, else the effective platform Commercial Policy version | supplied `at` |
| `priceCommitment(input)` (pure) | `P`, `W`, `C`, Seller net, `F = P`; refuses `W < 0`, `C > W` (`WHOLESALE_COMMISSION_CONFLICT`) | none |
| `evaluateItemCommercialEligibility(listing, at)` | Existing `requirePurchasable` + promoted gate (purpose CART_COMMITMENT) + `priceCommitment` | supplied `at` |
| `addCartItem(cart, listing, now)` | One transaction: cart owned and unexpired → eligibility → insert commitment. Not added unless it commits | supplied `now` |
| `beginCheckout(cart, buyer, now)` | Cart owned, unexpired, ACTIVE commitments intact → **non-commercial** checks only (risk, standing, lifecycle, restrictions, policy, support contact, refund policy, delivery mode, destination, tax) → Order bound to commitment (status CONSUMED in the same transaction) → Stripe session with `expires_at` | supplied `now` |
| `recordCompletedSale` | Unchanged entry; snapshot amounts **copied from the commitment**, then re-derived from the commitment's frozen inputs as an integrity check (never from current terms) | event time |

`prepareCheckout`'s commercial half moves into `evaluateItemCommercialEligibility`;
the second, in-transaction `prepareCheckout` call in `placeOrder` is replaced by
a commitment-integrity check, so checkout can never re-read a newer Listing
version.

## 3. Guest cart identity and replay protection

- **Token.** On first cart creation the server mints 32 random bytes, stores only
  the SHA-256 digest (`Cart.guestTokenDigest`), and sets cookie
  `monacado_cart=<token>`; `HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=3600`.
  A signed-in Buyer's cart binds to `buyerAccountId`; a guest cart may be
  claimed on sign-in (later).
- **No client cart ids.** Routes resolve the cart from the cookie or session
  only; a body naming a cart is refused (strict schemas, as today).
- **Origin.** Same origin check as checkout; recommended hardening for cart
  writes: require a present `Origin` (today a missing Origin is allowed).
- **Replay.** `CartItemCommitment.idempotencyKey` = digest(cart, listing
  version, client request nonce) makes a retried add idempotent;
  `Order.cartItemCommitmentId` UNIQUE makes a commitment single-use;
  `CONSUMED` is terminal; the Stripe session idempotency key stays the Order id;
  webhook replay keeps the existing PAID / provider-ref rules.
- **Rate limit.** Per token and per IP on cart writes (none exists today;
  required before public launch, not for the TEST sale).

## 4. Checkout window and late payment

- **Window.** Stripe requires `expires_at` between 30 minutes and 24 hours after
  session creation. Set `expires_at = createdAt + 30 min` (the minimum) and
  store it as `Order.checkoutExpiresAt`. Checkout may start only while the cart
  is unexpired; the 30-minute payment window may run past cart expiry, which
  Contract §20.5 permits for an already-initiated payment. One session per
  Order; no renewal: a new attempt after expiry needs an unexpired cart and a
  new commitment.
- **Payment methods.** Restrict the session to synchronous card payment so that
  completion cannot arrive days later (`async_payment_succeeded`); async methods
  stay out until the window rule covers them.
- **Timeliness test.** Authority is judged by the provider's completion time
  for the session / PaymentIntent, not by webhook arrival, so a delayed webhook
  for a timely payment still completes the sale.
- **Outside the window, or for a `CANCELLED` / `PAYMENT_FAILED` Order:** do not
  create `PAID`. Record an `OrderPaymentException`, answer the webhook 200 so
  Stripe stops retrying (today it is 409 forever), notify an operator, and
  refund the payment through a governed provider refund keyed to the
  exception. Whether the refund is automatic or follows review is D16
  (recommended: automatic full refund, recorded).
- **Phase 1.1 conflict.** The Phase 1.1 spec and a test assert that the payment
  path has no `expiresAt`. Contract §20.5 now requires a bounded window, so
  that spec section is superseded and the test must be revised in the same
  phase.

## 5. Shipping and tax boundaries

| Item | When | Notes |
| --- | --- | --- |
| Seller shipping method and charge (FREE / FIXED), fulfillment method | **Frozen at commitment** | From the Product version |
| Monacado's destination-independent shipping charge | **Frozen at commitment** | Defaults to the Seller's charge (Monacado authority, §20.1) |
| Destination eligibility and restrictions | **Checkout** | Non-commercial check |
| Destination-dependent shipping charge | **Checkout** | None exists yet |
| Sales tax | **Checkout only**, from the Buyer's ship-to, bound to the Order (`OrderTaxEvidence`) | Never at cart |
| Seller shipping reimbursement payable | Needs D6 | Not required for the TEST sale |

Today checkout charges shipping 0. For the first TEST sale, use a Product whose
Seller shipping policy is FREE (or a digital Product) so that no reimbursement
basis (D6) is needed; charging a FIXED amount is part of the cart subphase.

## 6. Unavailable presentation and machine-readable state

- Buyer page: always render the Listing (identity, URL, content); when not
  purchasable show **"Unavailable"** and a **disabled** Add to Cart button.
- Public reason codes stay an allowlist; `WHOLESALE_COMMISSION_CONFLICT` and
  every party- or economics-disclosing reason map to the neutral public
  `UNAVAILABLE`. Each block keeps its **own private reason** for Seller,
  Promoter, and operator surfaces (Contract §20.7).
- Seller: a notice obligation (`NotificationObligation`, existing) per
  (Offer version, wholesale terms) conflict, explaining the revision needed;
  raised when a wholesale change is activated and evaluated over affected
  Offers, and derived on read. Promoter: "Seller action required" on its panel.
- Machine-readable: the buyer read model exposes `purchasable: false` with the
  neutral reason; any structured data must not assert an in-stock offer.
  Capsules do not carry live availability today (only purchasable Listings
  project); whether AgentNet should carry a coarse availability fact is D15.

## 7. Routes and UI

- New: `POST /api/cart/items` (Listing ref; creates the cart if none),
  `DELETE /api/cart/items/{commitmentRef}`, `GET /api/cart` (items, frozen
  prices, `expiresAt`), cart page with a display-only countdown.
- Changed: `POST /api/checkout` takes the cart (from cookie / session), never a
  Listing id. The direct Listing → checkout path is **removed**, so no older
  path can bypass the commitment. "Buy now" = add to cart then checkout.
- Changed: Listing page "Add to cart" (disabled when unavailable).

## 8. Tests and acceptance criteria

- Cart: `expiresAt = createdAt + 60 min` exactly; unchanged by add / remove /
  revisit; item added at 10:59 expires at 11:00; expired cart refuses add and
  checkout (server clock); guest token digest only; foreign cart unreachable.
- Commitment: not created unless eligibility and pricing pass; frozen fields
  complete; client price keys refused; supersession instead of mutation;
  idempotent retry.
- Wholesale change: commitments before the effective time keep `W`; after it
  get the new `W`; commission agreement unchanged; fixed `C > W` → add refused
  with `WHOLESALE_COMMISSION_CONFLICT`, page "Unavailable", existing
  commitments still check out, Seller notice raised once.
- Checkout: uses frozen amounts after a policy change; refuses expired cart,
  consumed commitment (replay), currency mismatch; still refuses on risk,
  restriction, suspension, delivery-mode, tax unavailability.
- Window: session `expires_at` = +30 min; payment completing after cart expiry
  but inside the window → PAID with frozen terms; success outside the window or
  on a CANCELLED Order → exception recorded, 200, no PAID, refund per D16.
- Snapshot: equals the commitment's amounts; identity holds; references the
  commitment; pre-existing snapshots unchanged.
- Removed: the Listing-id checkout path refuses; Phase 1.1's "no expiresAt" test
  replaced.
