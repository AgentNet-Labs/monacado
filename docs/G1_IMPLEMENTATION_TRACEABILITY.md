# G1 Implementation Traceability

> **Authority status.** **Roadmap / status**
> ([`DOCUMENT_AUTHORITY.md`](DOCUMENT_AUTHORITY.md) §5). Records sequencing and
> implementation state only; **creates no business authority** (Contract §33).
> Rules live in [`MONACADO_PROJECT_CONTRACT.md`](MONACADO_PROJECT_CONTRACT.md)
> (G1 rulings, Appendix) and
> [`RETAIL_COMMERCE_AND_SETTLEMENT_ARCHITECTURE.md`](RETAIL_COMMERCE_AND_SETTLEMENT_ARCHITECTURE.md).
>
> **State as of:** local `HEAD` `8a7ccf4` plus the G1 documentation commit;
> Production `affd0fb` (deployment `dpl_6M8b8CexscbV6GdibdXHJ9ey2H4s`, 52
> migrations). Stripe is TEST only (`STRIPE_MODES = ["TEST"]`).

## Classification

| Code | Meaning |
| --- | --- |
| **VERIFIED** | Implemented, tested, and deployed to Production — in Stripe TEST where money is involved. Deployed is not the same as exercised: no Production sale has run |
| **LOCAL** | Implemented and committed locally, not deployed (`8a7ccf4`) |
| **APPROVED** | Approved by G1 for implementation; not built |
| **EXTERNAL** | Requires an external decision or approval, or an open owner decision (D1–D11) |
| **LATER** | Planned for a later named phase; not approved to start |

A requirement may need more than one code (for example APPROVED for the record,
EXTERNAL for the values). Nothing below is described as built unless it is
VERIFIED or LOCAL.

## Matrix

| G1 requirement | Contract | State | Existing mechanism | Phase |
| --- | --- | --- | --- | --- |
| Buyer pays Monacado's own Stripe account; no Connect transfer | §31.1 | **VERIFIED** (TEST) | Plain Checkout charge, no `transfer_data` (asserted by test) | — |
| Webhook, refund adapter, dispute intake, Stripe Tax | §31.1, §21 | **VERIFIED** (TEST) | Phases 1.0–1.12 | — |
| Wholesale formula 7.5% + $1.00, half-up, versioned, negative refused | §17.2 | **VERIFIED** | `CommercialPolicy`, `calculateMorWholesaleAcquisition` | — |
| Promoted allocation inside the acquisition amount; reconciliation identity | §17.3, §18 | **VERIFIED** for the superseded spread model only; the G1-D1 identity is APPROVED, not built | `calculatePromotedListingEconomics`; snapshot | 1.46B (D1) |
| Immutable snapshot with policy, Offer, authorization, acceptance binding | §17.4 | **VERIFIED** | `TransactionEconomicSnapshot` (Phase 1.46) | — |
| Snapshot: Seller-defined vs final price, adjustment, shipping components, economics-model marker | §17.4 | APPROVED | One retail and one shipping amount today | 1.46B (D1: model marker, Offer-version price) / T2a |
| Monacado final-price adjustment act | §15, §17.1 | EXTERNAL (D3) → APPROVED after ruling | — | after D3 |
| **G1-D1:** no Promoter pricing; promoted Listings inherit price from the governing Offer version; Promoter = `C`, Seller = `W − C`, Monacado = `F − W` | §15–§18 | APPROVED (rule; policy binding by G1-C) | Promoter-set Listing price and spread model still implemented (deployed in Production, never exercised) | 1.46B (D1) |
| Seller price locus (Product profile vs Listing) | §15 | EXTERNAL (D2) | Listing | — |
| Per-party payables recorded at sale | §17.5 | **VERIFIED** (TEST) | `ProceedsObligation` per party, `PENDING` | — |
| Participant activation prerequisites reachable in Production | §5, §7 | **LOCAL** | 1.46A routes, `/account` steps 1–3 and 5, `operator:activation-decide`, `ParticipantReadinessAct` | 1.46A-R keeps |
| Monacado underwriting / commerce approval replaces Stripe readiness | §5, §11 | APPROVED (rule); EXTERNAL (D10 process) | `ParticipantCommerceApproval` exists | 1.46B |
| Remove payment-readiness gates (activation, Product, Offer, Storefront, promoted Listing, risk flag) | §31.7 | APPROVED | Gates exist | 1.46B |
| Remove 1.46A payment commands, capability, acts, UI step | §31.7 | APPROVED | In `8a7ccf4` | 1.46A-R |
| Remove Connect adapter, services, contracts, fixtures | §31.7 | APPROVED | Exist | 1.46B |
| Drop `ParticipantPaymentAccount*` tables | §31.7 | EXTERNAL (D11) | Production had 0 participants at the Phase 1.46 deployment check, so no rows; re-verify row counts and dependencies before removal | 1.46B or later |
| Double-entry ledger, accounts, sale / refund / dispute postings | §31.2 | APPROVED | None | T2a |
| Tax-payable accounts and records | §21.1 | APPROVED | Tax transaction records exist (TEST) | T2a |
| Shipping records: Seller charge, final charge, reimbursement, method on Order | §20.1 | APPROVED | FREE / FIXED Seller policy; one shipping amount | T2a (records), SHIP-1 |
| Model A reimbursement basis | §20.1 | EXTERNAL (D6) | — | SHIP-1 |
| Shipping provider integration (labels, tracking) | §20.1 | LATER | — | SHIP-2 (not launch) |
| Settlement Policy, frozen schedules, release evaluator, reserves, holdbacks | §31.3 | APPROVED (structure); EXTERNAL (D5 values) | `advanceProceedsObligation` holds; no caller | T2b |
| Stripe fee and balance-transaction capture; dispute fee journaled | §31.6, §27 | APPROVED | Fee read and dropped | T2c |
| Processor payout ↔ bank deposit reconciliation | §31.6 | APPROVED; EXTERNAL (bank) | — | T2c |
| Payee record (legal name, address versions, TIN status, screening) | §31.4 | APPROVED (rule); EXTERNAL (processes) | Forbidden by superseded §5 of the provider doc | T3a |
| Check disbursement, `PAID` on clearing | §31.5 | APPROVED (rule); EXTERNAL (bank) | — | T3a |
| ACH qualification and origination | §31.5 | LATER; EXTERNAL | — | T3b |
| Contractual recovery, offset, receivables, write-off | §25.1, §31.2 | EXTERNAL (D4) | `ProceedsRecoveryException` records only | T3c |
| Replace automatic participant reversal on refund / chargeback | §22, §25.1 | EXTERNAL (D4) | `recordFullReversalInTx` (TEST) | T3c (interim: 1.46B may leave as-is, TEST only) |
| Partial refunds and partial disputes | §22 | LATER | Full only | later |
| Tax filing / remittance integration | §21.1 | EXTERNAL; LATER | `TAX_FILING_BOUNDARY` | TAX-2 |
| Wholesale resale documentation | §21.2 | EXTERNAL | — | TAX-1 / ops |
| Retailer Authority Audit read model; title event | §17.6 | APPROVED (record); EXTERNAL (D7) | — | AUDIT-1 after T2a |
| Customer-care records | §17.1 | LATER | Purchase and support-contact evidence on Order | later |
| External approval gates | §32 | EXTERNAL | — | before any live operation |

## Phase sequence and dependencies

```
G1 (docs)
 └→ 1.46A Revision ──→ 1.46B ──→ [first Stripe TEST promoted sale]
                         └→ T2a ──→ T2b ──→ T2c ──→ T3a ──→ T3b
                                     └────────────────→ T3c (needs D4)
```

| Phase | Scope | Needs | Production effect |
| --- | --- | --- | --- |
| **G1** | Contract amendment, governing detail, register, this matrix | — | none |
| **1.46A Revision** | Strip payment registration / sync / onboarding-link commands, `participant:payment-account`, `PAYMENT_*` readiness acts, and the `/account` payment step from the unpushed 1.46A work; keep the rest; update its spec | G1 | none until pushed; migration `20261103120000_add_participant_readiness_act` still applied first |
| **1.46B** | **G1-D1 pricing** (Promoter price removal, Offer-version Seller price and derived `W`, D1 economics, snapshot model marker); commerce eligibility without provider readiness: activation approval, Product activation basis (new migration for `basisPaymentEnabledSince`), Offer, Storefront, promoted Listing, risk flag; remove Connect adapter and services; rewrite fixtures; snapshot listed-vs-final fields if D3 is ruled | G1, 1.46A-R; D10 for live; D11 for table removal | migration first |
| **First TEST promoted sale** | Production Stripe TEST configuration; operator runbook | 1.46B deployed | test data only |
| **T2a** | Ledger, accounts, sale / refund / dispute / tax / shipping postings, backfill from snapshots, wholesale purchase record | G1 | additive migration |
| **T2b** | Settlement Policy, frozen schedules, release evaluator, reserves, holdbacks | T2a; D5 values before live | additive |
| **T2c** | Stripe balance transactions, fees, payouts; bank deposit reconciliation; dispute-fee posting | T2a; bank arrangement for the bank leg | additive |
| **T3a** | Payee record, check lifecycle, two-person approval, clearing reconciliation | T2b, T2c; banking, tax-documentation, sanctions, privacy approvals | gated; refuses `LIVE` until approved |
| **T3b** | ACH qualification and origination | T3a; ODFI / provider agreement | gated |
| **T3c** | Contractual recovery, offset, receivables, write-off; retire automatic reversal | T2a; D4 | gated |
| **SHIP-1 / SHIP-2** | Shipping records and reimbursement (with T2a); later a provider-neutral label port | D6 for SHIP-1 payables | additive |
| **TAX-1 / TAX-2** | Tax-payable records (with T2a); later filing / remittance integration | Tax adviser; filing-partner evaluation | gated |

**The first Stripe TEST promoted sale needs 1.46A Revision and 1.46B only** —
1.46B now including the G1-D1 pricing work, since the deployed promoted path
still prices from a Promoter-entered Listing price. **Superseded by G1-C:** the
first TEST promoted sale also needs **CART-1** (cart commercial commitment),
because Contract §20.3–§20.5 now fix the commercial terms at cart acceptance and
forbid any older path from bypassing that authority (see
[G1-C below](#g1-c--cart-commercial-commitment) and D17).
It does not wait for T2, shipping, or tax filing work. It proves checkout,
payment confirmation, the snapshot, and `PENDING` obligations. It is **not** a
reconciled, released, or disbursed transaction (Contract §32), and no custody,
check, or clearing event is simulated.

---

## G1-D1 implementation impact (Promoter pricing authority)

Discovery against `48019a2`. Nothing below is implemented; it is the scope for
the D1 part of Phase 1.46B (with the 1.46A Revision). Production holds no
participants, Offers, Listings, Orders, or snapshots, so no Production data
migrates; local and test databases do.

### Alignment check (ruling §3)

| D1 element | Existing contract | Aligned? |
| --- | --- | --- |
| `C` on `W`, percentage (1–10000 bp, half-up) or fixed | `calculateOfferEconomics` (`offer-source.ts:469`) | **Yes** |
| Seller net `W − C` | `calculatedCreatorGrossProceedsMinorUnits`; snapshot `sellerProceeds` | **Yes** |
| Authorization and exact-package acceptance govern | Phases 1.41 and 1.44, frozen on the Order (1.46) | **Yes**, unchanged |
| Price, `W`, `C` material | `MATERIAL_OFFER_FIELDS` (`price`, `promotion`, `commission`) | **Yes** once `price` becomes the Seller price |
| `W` = 92.5% of the Seller-defined price − $1.00 | The Offer stores a **Seller-entered** `wholesalePriceMinorUnits`; no Seller retail price exists anywhere | **No** — the Offer needs a Seller price; `W` becomes derived |
| Promoter compensation = `C` | `promoterNet = (A − W) + C` | **No** — spread removed |
| Price inherited from the Offer | Checkout quotes `placement.retail` (Promoter's price, `checkout-service.ts:437`) | **No** |
| Policy binding of `W` | Snapshot binds the policy at the quote; the Offer binds none | **No** — G1-C: frozen on the cart item commitment, not the Offer (resolves D12) |

### Replacement formulas

```
P  = Seller-defined price from the governing Offer version
     (standing: normal price; promotional version: promotional price)
W  = P − (⌊(P × bp + 5000) / 10000⌋ + fixed)      wholesale terms frozen on the cart item commitment (G1-C)
C  = ⌊(W × commissionBp + 5000) / 10000⌋  or  fixedCommission (≤ W)
F  = P   (no Monacado adjustment until D3)

sellerNet = W − C      promoterCompensation = C      monacadoSpread = F − W
identity:  sellerNet + promoterCompensation + monacadoSpread = F
validity:  W ≥ 0, 0 ≤ C ≤ W   (checked at Offer authoring and at every cart commitment; G1-C)
```

Equivalently, the existing promoted calculation with the Offer wholesale fixed
to the acquisition amount: spread `A − W` is identically zero, which the
reconciler must assert rather than merely compute.

### Schema (new migrations; applied files never edited)

- `OfferSourceRecordVersionRow`: add the Seller-defined price (minor units,
  currency); `W` is **not** frozen on the Offer (G1-C): it is derived at
  each cart commitment under the wholesale terms then in force, so
  `wholesalePriceMinorUnits` becomes a non-authoritative authoring preview (or
  is retired) and no policy id is added to the Offer. Existing versions without a price are
  **not** back-filled by inverting the formula (that would invent a Seller
  term); they become non-promotable (`OFFER_PRICE_MISSING`) until the Seller
  revises.
- `ListingSourceRecordVersionRow`: package-promoted rows must carry no price —
  a CHECK (`promotedTermsBasis = 'PROMOTION_PACKAGE'` ⇒ retail NULL), added
  ALTER-only (no `DROP`). Existing rows' prices stay as history, never read.
- `TransactionEconomicSnapshot`: add an economics-model marker (existing rows
  `PROMOTER_SPREAD_V0`, new `SELLER_TERMS_D1`), so pre-D1 rows are never
  reinterpreted; D1 rows carry spread NULL (or 0, asserted),
  `promoterNetProceeds = C`, `offerWholesale = morWholesaleAcquisition`. The
  Seller-defined vs final price split (G1-1) lands here when D3 is ruled.
- `ProceedsObligation`, `TransactionReversal`: no schema change; PROMOTER
  amount becomes `C` by derivation.

### Application

- Contracts: `promoted-listing.ts` (drop `retail` inputs, `SetPromotedListingPriceInput`, the `RETAIL_ECONOMICS_BLOCKERS`; add `OFFER_PRICE_MISSING`); `listing-source.ts` (`PackagePromotedPlacement` without `retail`; retire `calculatePromotedListingEconomics` spread terms, `minimumViablePromotedRetailPrice`, margin rate, `NEGATIVE_PROMOTER_PROCEEDS`; add a D1 calculator); `offer-source.ts` (`PaidOfferPrice` → Seller price + derived `W`; `calculateOfferEconomics` from the price); `transaction-accounting.ts` and mapper (model marker, D1 identity); `proceeds-obligation.ts` (PROMOTER = `C`); `listing.capsule.ts` / `listing.projection.ts` (promoted price projected from the governing Offer version — the price Monacado offers — never a Promoter price); `offer.capsule.ts` (drop "retail set by the Promoter"); `storefront-source.ts` (`canSetPromotedListingPrice` → permanently refused).
- Services: `promoted-listing-service.ts` (remove `setPromotedListingPrice`, draft price, viability, `promoterEconomicsView`; panel shows Seller terms and `C`); `checkout-service.ts` (promoted quote = Offer-version `P`); `transaction-accounting-service.ts` (`computeEconomics` package-promoted branch from the cart item commitment (G1-C)); `listing-service.ts:getEffectivePrice` for promoted; `offer-service.ts` (author price, derive `W`, refuse `C > W`); `promotable-catalog-read-service.ts` (show price, `W`, `C`).
- Legacy (pre-1.45) promoted path stays refused; its fixtures keep a price only as legacy history.

### UI and API

- Remove `POST /api/promoted-listings/{listingRef}/price` and its route handler and submission helper; draft creation body loses `retail` (unknown key → 400).
- `/promote/[productRef]` panel: remove the price form, "Lowest viable price", "You net" spread figures; show the Seller's price, commission, and that Monacado sets the final price. `promote-copy.ts` `ACCEPTANCE_NOTE` ("You set your own retail price…") is replaced.
- `/account` Offer forms (`offer-seller-controls.tsx`, `offer-submission.ts`) and the create / revise / promotions routes: the Seller enters the normal price (standing) or promotional price (promotion) and the commission; derived `W`, `C`, and Seller net are shown before confirmation (existing exact-disclosure rule).
- `offer-package-acceptance.tsx`: acceptance shows the Seller price, `W`, and `C` of the exact package.
- No Promoter price-proposal mechanism; no Monacado pricing UI.

### Tests

Revise: `promoted-listing-contract`, `promoted-listing.integration` (price
describe and route cases removed; refusal of a body price added),
`promoted-sale.integration` (expected snapshot: Promoter = `C`),
`promote-page`, `listing-source-model` (spread / margin / minimum suites →
D1 identity), `transaction-accounting-contracts` and `.integration`,
`commercial-policy-and-restriction-contracts`, `buyer-checkout-contracts`,
`pre-live-commerce-controls`, `listing-record`, `listing-persistence.integration`,
`listing-capsule-projection`, `storefront-source-model` (four doc-text strings
now struck through as superseded — re-point to the D1 rule), offer contract and
service tests (price → derived `W`), `scripts/contracts-validate.ts` synthetic
promoted listing. Add: no writable Promoter price anywhere (route absent, body
key refused, schema CHECK); checkout quotes the Offer price; snapshot identity
under D1 with spread zero; percentage and fixed `C`; `C > W` refused at
authoring; pre-D1 snapshots read under their marker unchanged; Offer version
without a price is not promotable.

---

## G1-C — Cart commercial commitment

Contract §20.2–§20.7 (G1-C, 2026-11-05). Design and verified current-state
findings: [`CART_COMMERCIAL_COMMITMENT_DESIGN.md`](CART_COMMERCIAL_COMMITMENT_DESIGN.md).
**Approved architecture; nothing implemented.**

| Requirement | Contract | Implemented today | Phase |
| --- | --- | --- | --- |
| 60-minute cart, immutable server timestamps, secure guest identity | §20.2 | **No** — no cart exists | CART-1 |
| Atomic item commitment freezing eligibility, authority, wholesale terms, amounts | §20.3 | **No** — terms are frozen at Order placement | CART-1 |
| Wholesale terms prospective; Seller-specific agreements | §20.4 | Partly — policy versions are prospective; no Seller-specific agreement | CART-1 (resolver hook); agreements later |
| `C > W` → Listing "Unavailable", existing commitments stand, Seller notice | §20.4, §20.7 | **No** | CART-1 |
| Checkout consumes commitments; non-commercial re-checks only | §20.5 | **No** — `prepareCheckout` re-reads current versions twice | CART-1 |
| Bounded, single-use checkout window; no renewal | §20.5 | **No** — no `expires_at`; Phase 1.1 forbids `expiresAt` | CART-1 |
| Payment outside the window never forms a sale; recorded and refunded / reviewed | §20.5 | **No** — 409 loop, no exception record | CART-1 (D16) |
| Shipping frozen at commitment; tax at checkout | §20.6 | Tax yes (pre-Order); shipping hard-coded 0 | CART-1 (FREE / FIXED); D6 for reimbursement |

**Sequence.** 1.46A Revision → 1.46B (Connect removal + G1-D1 pricing) →
**CART-1** (cart, commitment, checkout from cart, window, late-payment handling,
unavailable presentation; one item per cart per D14) → first Stripe TEST
promoted sale → T2a … . CART-1 depends on 1.46B because the commitment freezes
the D1 economics (Offer-version `P`, derived `W`, `C`). The label CART-1 is
provisional.

**The cart commitment must precede the first promoted sale.** Running the sale
through the current Listing → Order path would exercise exactly the older path
§20.5 forbids, freeze terms at the wrong moment, and leave late payments in the
409 loop; the evidence would not prove the governed flow. A recorded TEST-only
exception is possible only by owner ruling (D17).

