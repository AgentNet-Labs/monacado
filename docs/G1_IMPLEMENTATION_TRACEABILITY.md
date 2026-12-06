# G1 Implementation Traceability

> **Authority status.** **Roadmap / status**
> ([`DOCUMENT_AUTHORITY.md`](DOCUMENT_AUTHORITY.md) §5). Records sequencing and
> implementation state only; **creates no business authority** (Contract §33).
> Rules live in [`MONACADO_PROJECT_CONTRACT.md`](MONACADO_PROJECT_CONTRACT.md)
> (G1 rulings, Appendix) and
> [`RETAIL_COMMERCE_AND_SETTLEMENT_ARCHITECTURE.md`](RETAIL_COMMERCE_AND_SETTLEMENT_ARCHITECTURE.md).
>
> **State as of:** local `HEAD` `8a7ccf4` plus the G1 documentation commit
> (G1-D1, G1-C, G1-M, and G1-S sections against `48019a2`, `056b8b4`,
> `02fb8d0`, `d8b560f`, the G1-S correction against `e9da75e`, and the G1-S final rulings against
> `817fad6`);
> Production `affd0fb` (deployment `dpl_6M8b8CexscbV6GdibdXHJ9ey2H4s`, 52
> migrations). Stripe is TEST only (`STRIPE_MODES = ["TEST"]`).
>
> **Deployment update (2026-12-04).** The accumulated backlog — 1.46A / 1.46A-R,
> 1.46B, 1.46C, SEC-1, and the Market Eligibility Policy — was deployed to
> Production at `6cc55d6` (57 migrations; the five new ones applied first). Rows
> below still marked **LOCAL** for those phases are deployed (VERIFIED in the
> sense of this table: deployed, not exercised). **Phase 1.46D** (governed
> capsule projection) was deployed at `78abc5b` (no migration). **Phase
> 1.46E** (durable promoted Listing availability) was deployed at `95c7002`,
> its one additive migration applied to Production first. **Phase 1.46F**
> (capsule publication lifecycle) is **blocked** before implementation. **Phase 1.46G**
> (Commercial Policy activation reconciliation) was deployed at `2e3be46`, its
> one additive migration applied to Production first; **Phase 1.46G-1**
> scheduled it (every five minutes) and made checkout-policy configuration
> errors permanent and recoverable, with no migration. **Ruling R2** (retry
> policy revision) reduced automatic retry to one, for transient communication
> failures only, with one CHECK-only migration applied to Production first.
> Its **final closure** removed recurring alerts, showed Seller conflicts in the
> account, and added an on-demand operator report (no migration). Phase 1.46F: see
> [`PHASE_1_46F_CAPSULE_PUBLICATION_LIFECYCLE_BLOCKERS.md`](PHASE_1_46F_CAPSULE_PUBLICATION_LIFECYCLE_BLOCKERS.md). Production remains
> unpublished (no DNS; Vercel Authentication on).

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
| Promoted allocation inside the acquisition amount; reconciliation identity | §17.3, §18 | **LOCAL** (Phase 1.46C): the G1-D1 identity — spread 0, Promoter = `C`, Seller = `W − C` — asserted by the reconciler; the spread model is legacy reconstruction only | `calculateSellerPricedPromotedEconomics`; snapshot `promotedPricingModel` | 1.46C |
| Immutable snapshot with policy, Offer, authorization, acceptance binding | §17.4 | **VERIFIED** | `TransactionEconomicSnapshot` (Phase 1.46) | — |
| Snapshot: Seller-defined vs final price, adjustment, shipping components, economics-model marker | §17.4 | **LOCAL** for the model marker and the Offer-version price (Phase 1.46C: `promotedPricingModel`, retail = `P`); APPROVED for adjustment and shipping components | One retail and one shipping amount | 1.46C (model marker) / T2a |
| Monacado final-price adjustment act | §15, §17.1 | EXTERNAL (D3) → APPROVED after ruling | — | after D3 |
| **G1-D1:** no Promoter pricing; promoted Listings inherit price from the governing Offer version; Promoter = `C`, Seller = `W − C`, Monacado = `F − W` | §15–§18 | **VERIFIED** (Phase 1.46C, deployed `6cc55d6`) | Seller `P` on the Offer version; Promoter price refused at UI, route, service, and snapshot; since 1.46D promoted capsules project at the governing Offer version's `P` (Listing capsule 2.0.0) | 1.46C / 1.46D |
| **D18:** percentage commission on `W_ref` derived from `P` at authoring; `P`, `W_ref`, policy version, rate, rounding, `C` recorded; `C` frozen; fixed commissions kept; legacy not newly promotable | §18, §19, §20.4; D18-1 … D18-5 | **VERIFIED** (Phase 1.46C, deployed `6cc55d6`) | `deriveOfferReferencePricing`; version columns with CHECK + RESTRICT FK; `OFFER_PRICING_PROVENANCE_MISSING` | 1.46C |
| **§20.4 / D12:** actual `W` at commitment under the policy then in force; `C > W` → unavailable + Seller notice; `C` never adjusted | §20.4 | **LOCAL** (Phase 1.46C) for single-line commitments (order placement, `beginCheckout`, promoted-Listing activation); the cart-line commitment is CART-1 | `evaluatePromotedPrice`; `OFFER_COMMERCIAL_CONFLICT` obligation | 1.46C / CART-1 |
| **§20.4 durable unavailability:** the Listing stays, shows "Unavailable", Add to Cart / checkout refused, Seller notified, Promoter sees "Seller action required", Buyer sees no economics; restored only through the Seller's new governed version and the full gate | §20.4 | **VERIFIED** (Phase 1.46E, deployed `95c7002`). Ruling R1 (2026-12-04): no policy- or operator-driven restoration. Policy-activation reconciliation: **LOCAL** (Phase 1.46G). Open: no scheduler runs the reconciliation worker; unexpired cart commitments are CART-1 | `PromotedListingCommercialUnavailability`; `COMMERCIALLY_UNAVAILABLE`; `evaluatePromotedListingAvailability` | 1.46E / CART-1 |
| **Governed capsule projection** (1.46C ruling 4: resolve before launch): Offer and promoted Listing capsules carry the Seller price, never Promoter pricing or private economics (§30); legacy versions never publish; ineligible Listings do not project | §15, §18, §30; D15; D18-5 | **VERIFIED** (Phase 1.46D, deployed `78abc5b`) | Offer capsule `3.0.0`; Listing capsule `2.0.0` priced via `readPromotedListingProjectionInputIn`; historical 2.0.0 / 1.0.0 capsules readable, unknown versions rejected. No publication pipeline for Offer or Listing capsules yet | 1.46D |
| Seller price locus (Product profile vs Listing) | §15 | EXTERNAL (D2) | Listing | — |
| Per-party payables recorded at sale | §17.5 | **VERIFIED** (TEST) | `ProceedsObligation` per party, `PENDING` | — |
| Participant activation prerequisites reachable in Production | §5, §7 | **LOCAL** | 1.46A routes, `/account` steps 1–4, `operator:activation-decide`, `ParticipantReadinessAct`; policy acceptance and verification request made atomic by 1.46A-R | 1.46A-R keeps |
| Monacado underwriting / commerce approval replaces Stripe readiness | §5, §11 | APPROVED (rule); EXTERNAL (D10 process) | `ParticipantCommerceApproval` exists | 1.46B |
| Remove payment-readiness gates (activation, Product, Offer, Storefront, promoted Listing, risk flag) | §31.7 | APPROVED; **LOCAL** | Activation gate removed by Phase 1.46A completion; Product, Offer, Storefront, promoted Listing gates and the risk flag removed by Phase 1.46B (deployed `6cc55d6`); payout refused for all until §31.4 eligibility exists | 1.46A completion (activation) / 1.46B (rest) |
| Remove 1.46A payment commands, capability, acts, UI step | §31.7 | **LOCAL** | Removed by the 1.46A-R commit (deployed `6cc55d6`); DB integration suite re-run before deployment | 1.46A-R |
| Remove Connect adapter, services, contracts, fixtures | §31.7 | APPROVED; **LOCAL** | Removed by Phase 1.46B (deployed `6cc55d6`); `PaymentProvider` retained for buyer checkout; legacy tables inert (D11) | 1.46B |
| Drop `ParticipantPaymentAccount*` tables | §31.7 | EXTERNAL (D11) | Production had 0 participants at the Phase 1.46 deployment check, so no rows; re-verify row counts and dependencies before removal | 1.46B or later |
| Double-entry ledger, accounts, sale / refund / dispute postings | §31.2 | APPROVED | None | T2a |
| Tax-payable accounts and records | §21.1 | APPROVED | Tax transaction records exist (TEST) | T2a |
| Shipping records per shipping pricing group: Seller-defined charge, Seller compensation, Buyer charge, label expense, shipping tax, method (G1-S) | §20.1, §20.13 | APPROVED | Per-Product FREE / FIXED policy (superseded); one shipping amount | CART-1 (pricing-group records), T2a (postings), SHIP-1 (shipment / tracking) |
| Model A compensation basis | §20.1, §20.13 | APPROVED (G1-S: the fee policy's charge per pricing group); EXTERNAL (D6 residual: Model B, exceptions) | — | CART-1 (obligation), SHIP-1 |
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
G1, G1-D1, G1-C, G1-M (docs)
 └→ 1.46A Revision ──→ 1.46B ──→ CART-1 ──→ [first Stripe TEST promoted sale]
                         │         └→ MER-1b (network risk) ──→ [LIVE gate]
                         └→ T2a ──→ T2b ──→ T2c ──→ T3a ──→ T3b
                                     └────────────────→ T3c (needs D4)
```

Superseded in this diagram (G1-M): 1.46B → first sale directly. See
[G1-M](#g1-m--multi-item-commerce-market-eligibility-and-network-risk) for
CART-1 and MER-1.

| Phase | Scope | Needs | Production effect |
| --- | --- | --- | --- |
| **G1** | Contract amendment, governing detail, register, this matrix | — | none |
| **1.46A Revision** | Strip payment registration / sync / onboarding-link commands, `participant:payment-account`, `PAYMENT_*` readiness acts, and the `/account` payment step from the unpushed 1.46A work; keep the rest; update its spec | G1 | none until pushed; migration `20261103120000_add_participant_readiness_act` still applied first |
| **1.46B** | **G1-D1 pricing** (Promoter price removal, Offer-version Seller price and derived `W`, D1 economics, snapshot model marker); commerce eligibility without provider readiness: activation approval, Product activation basis (new migration for `basisPaymentEnabledSince`), Offer, Storefront, promoted Listing, risk flag; remove Connect adapter and services; rewrite fixtures; snapshot listed-vs-final fields if D3 is ruled | G1, 1.46A-R; D10 for live; D11 for table removal | migration first |
| **1.46C** | **G1-D1 pricing and D18** (as executed — the pricing part 1.46B did not take): Seller `P` on the Offer version, `W_ref` and frozen `C` with policy provenance, Promoter price removed at every boundary, Seller-priced promoted economics and snapshot model marker, `C > W` Seller notice, legacy versions readable but not newly promotable. Brief: [`PHASE_1_46C_SELLER_PRICE_AND_COMMISSION_BASIS.md`](PHASE_1_46C_SELLER_PRICE_AND_COMMISSION_BASIS.md) | 1.46B; D18 ruling | additive migration `20261205120000_offer_seller_price_and_commission_basis` — **apply to Production before pushing** |
| **1.46D** | **Governed capsule projection**: Offer capsule `3.0.0` (Seller price, no commission), Listing capsule `2.0.0` (promoted priced by the governing Offer version via the server gate; names Offer and Seller); historical shapes readable. Brief: [`PHASE_1_46D_GOVERNED_CAPSULE_PROJECTION.md`](PHASE_1_46D_GOVERNED_CAPSULE_PROJECTION.md) | 1.46C | none (no migration) |
| **1.46E** | Durable promoted Listing commercial unavailability (§20.4): `PromotedListingCommercialUnavailability` recorded with the Seller's notice in one transaction, idempotent and concurrency-safe; gate blocker `COMMERCIALLY_UNAVAILABLE`; cleared only when the Offer version is superseded; public "Unavailable", Promoter and catalog "seller action required". Brief: [`PHASE_1_46E_DURABLE_PROMOTED_LISTING_AVAILABILITY.md`](PHASE_1_46E_DURABLE_PROMOTED_LISTING_AVAILABILITY.md) | 1.46C, 1.46D; ruling R1 resolved 2026-12-04 | additive migration `20261206120000_promoted_listing_commercial_unavailability` — applied to Production; deployed `95c7002` |
| **1.46F** | Governed Offer / promoted Listing capsule publication, supersession, withdrawal. **BLOCKED at discovery (2026-12-04)**: Registrar protocol is REGISTER-only for Product capsules; no Offer, Listing, Storefront, or Seller/Promoter authority Node exists; Node and withdrawal governance undecided. Record: [`PHASE_1_46F_CAPSULE_PUBLICATION_LIFECYCLE_BLOCKERS.md`](PHASE_1_46F_CAPSULE_PUBLICATION_LIFECYCLE_BLOCKERS.md) | 1.46D, 1.46E; Registrar protocol extension; Node governance; Contract §30 readiness | none |
| **1.46G** | Commercial Policy activation reconciliation (§20.4, R1): activation writes a `CommercialPolicyReconciliation` intent in its own transaction; a bounded leased worker re-runs the 1.46E evaluation (the gate) for every promoted Listing; bounded retry, `FAILED`, governed operator recovery (`commercial-policy:reconcile`). **1.46G-1:** CRON_SECRET-gated `/api/internal/operations/commercial-policy/reconcile` dispatches recorded events every five minutes; configuration errors FAILED at once, recoverable. **R2 (retry policy revision):** one automatic retry, transient communication failures only; every other failure terminal at once; CHECK migration `20261208120000_commercial_policy_reconciliation_rejected_codes`. **Final closure:** no recurring alert (a failure is announced once; ticks return 200), the Seller's Offer panel shows an unresolved conflict until revision, and `commercial-policy:reconcile --action=report` is the governed on-demand operator report. Brief: [`PHASE_1_46G_COMMERCIAL_POLICY_ACTIVATION_RECONCILIATION.md`](PHASE_1_46G_COMMERCIAL_POLICY_ACTIVATION_RECONCILIATION.md) | 1.46E | additive migration `20261207120000_commercial_policy_reconciliation`, applied to Production first (deployed `2e3be46`); 1.46G-1 has no migration |
| **First TEST promoted sale** | Production Stripe TEST configuration; operator runbook | 1.46B, 1.46C, CART-1 deployed | test data only |
| **T2a** | Ledger, accounts, sale / refund / dispute / tax / shipping postings, backfill from snapshots, wholesale purchase record | G1 | additive migration |
| **T2b** | Settlement Policy, frozen schedules, release evaluator, reserves, holdbacks | T2a; D5 values before live | additive |
| **T2c** | Stripe balance transactions, fees, payouts; bank deposit reconciliation; dispute-fee posting | T2a; bank arrangement for the bank leg | additive |
| **T3a** | Payee record, check lifecycle, two-person approval, clearing reconciliation | T2b, T2c; banking, tax-documentation, sanctions, privacy approvals | gated; refuses `LIVE` until approved |
| **T3b** | ACH qualification and origination | T3a; ODFI / provider agreement | gated |
| **T3c** | Contractual recovery, offset, receivables, write-off; retire automatic reversal | T2a; D4 | gated |
| **SHIP-1 / SHIP-2** | Seller actual-shipment and tracking records with unit membership, shipping-compensation postings (with T2a); later a provider-neutral label port (Model B) | CART-1 pricing groups and planned shipments; D6 residual only for Model B | additive |
| **TAX-1 / TAX-2** | Tax-payable records (with T2a); later filing / remittance integration | Tax adviser; filing-partner evaluation | gated |

**The first Stripe TEST promoted sale needs 1.46A Revision and 1.46B only** —
1.46B now including the G1-D1 pricing work, since the deployed promoted path
still prices from a Promoter-entered Listing price. **Superseded by G1-C:** the
first TEST promoted sale also needs **CART-1** (cart commercial commitment),
because Contract §20.3–§20.5 now fix the commercial terms at cart acceptance and
forbid any older path from bypassing that authority (see
[G1-C below](#g1-c--cart-commercial-commitment) and D17).
It does not wait for T2, shipping, or tax filing work.

> **Phase 1.46B as executed (local, 2026-12-04).** The phase brief limited 1.46B
> to go-live eligibility and **barred checkout-economics changes**, so it
> delivered the provider-readiness removal, the Connect retirement, the Product
> activation basis migration, and the 1.46A rulings (REOPEN; submission before
> support verification) — and **not** the G1-D1 pricing work, the commission
> basis (D18), or the US-eligibility facts (which belong to the separate Market
> Eligibility branch). Those remain open; the first TEST promoted sale still
> needs G1-D1. See `PARTICIPANT_AND_PAYMENT_READINESS.md` §6.
>
> **Phase 1.46C (deployed at `6cc55d6`, 2026-12-04)** delivered the G1-D1 pricing
> work and D18. See
> [`PHASE_1_46C_SELLER_PRICE_AND_COMMISSION_BASIS.md`](PHASE_1_46C_SELLER_PRICE_AND_COMMISSION_BASIS.md).
> The US-eligibility facts remain with the Market Eligibility branch.
>
> **Phase 1.46D** resolved 1.46C's temporary capsule refusal (ruling 4). See
> [`PHASE_1_46D_GOVERNED_CAPSULE_PROJECTION.md`](PHASE_1_46D_GOVERNED_CAPSULE_PROJECTION.md). It proves checkout,
payment confirmation, the snapshot, and `PENDING` obligations. It is **not** a
reconciled, released, or disbursed transaction (Contract §32), and no custody,
check, or clearing event is simulated.

---

## G1-D1 implementation impact (Promoter pricing authority)

Discovery against `48019a2`. **Implemented by Phase 1.46C** (deployed `6cc55d6`; see its
brief) — read the rest of this section as the discovery record. Two points
differ from it as executed: the Offer records `W_ref` and its policy version as
**provenance for `C`** (D18, ruled after this discovery) while `W` itself is
still derived at commitment (G1-C / D12); and the existing-version blocker is
`OFFER_PRICING_PROVENANCE_MISSING`. Originally the scope for the D1 part of
Phase 1.46B (with the 1.46A Revision). Production holds no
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
C  = ⌊(B × commissionBp + 5000) / 10000⌋  or  fixedCommission   B = basis amount
     stated by the Offer version — D18 (resolved 2026-12-04): B = W_ref, derived
     from P under the policy version in force at Offer-version authoring and
     recorded with it; G1-M: C is frozen per Offer version and never follows the
     commitment's W (Phase 1.46C)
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
| `C > W` → Listing "Unavailable", existing commitments stand, Seller notice | §20.4, §20.7 | **Partly (1.46E, deployed `95c7002`)** — durable Unavailable state, Seller notice; existing cart commitments need the cart model | CART-1 |
| Checkout consumes commitments; non-commercial re-checks only | §20.5 | **No** — `prepareCheckout` re-reads current versions twice | CART-1 |
| Bounded, single-use checkout window; no renewal | §20.5 | **No** — no `expires_at`; Phase 1.1 forbids `expiresAt` | CART-1 |
| Payment outside the window never forms a sale; recorded and automatically refunded (G1-M) | §20.5 | **No** — 409 loop, no exception record | CART-1 |
| Shipping frozen at commitment; tax at checkout | §20.6 | Tax yes (pre-Order); shipping hard-coded 0 | CART-1 (G1-S profiles, pricing groups, and planned shipments: profile version frozen on the lot, quote bound at checkout) |

**Sequence.** 1.46A Revision → 1.46B (Connect removal + G1-D1 pricing) →
**CART-1** (cart, commitment, checkout from cart, window, late-payment handling,
unavailable presentation; ~~one item per cart per D14~~ — **superseded by G1-M:
multi-item, multi-quantity from launch**) → first Stripe TEST
promoted sale → T2a … . CART-1 depends on 1.46B because the commitment freezes
the D1 economics (Offer-version `P`, derived `W`, `C`). The label CART-1 is
provisional.

**The cart commitment must precede the first promoted sale.** Running the sale
through the current Listing → Order path would exercise exactly the older path
§20.5 forbids, freeze terms at the wrong moment, and leave late payments in the
409 loop; the evidence would not prove the governed flow. A recorded TEST-only
exception is possible only by owner ruling (D17).

---

## G1-M — Multi-item commerce, market eligibility, and network risk

Contract §8.1–§8.4, §15, §17.1, §17.3, §18–§20.9, §28 (G1-M, 2026-11-05).
**Approved architecture; nothing implemented.** Cart and Order design:
[`CART_COMMERCIAL_COMMITMENT_DESIGN.md`](CART_COMMERCIAL_COMMITMENT_DESIGN.md)
(revised for G1-M). Findings below verified against `02fb8d0`.

### Requirement matrix

| Requirement | Contract | Implemented today | Phase |
| --- | --- | --- | --- |
| Commission fixed per Offer version, never follows `W` | §18, §20.4 | **Yes (1.46C, deployed `6cc55d6`)** — `C` frozen on the version, computed on `W_ref` (D18) | 1.46C |
| `C > W` resolved only by a new Offer version; no restore over unrelated blocks | §20.4 | **Yes (1.46E, deployed `95c7002`; ruling R1)** — cleared only when the Offer version is superseded or its promotion ends; the full gate must pass again | 1.46E |
| Multi-item, multi-Seller, multi-Promoter, multi-quantity cart; one payment | §20.8 | **No** — Order binds one Listing; Stripe sends one `quantity: 1` line named "Monacado order" (`stripe-buyer-payment-adapter.ts:94, 261-271`) | CART-1 |
| Commitment lots; LIFO reductions | §20.3 | **No** | CART-1 |
| Multi-line Order; atomic completion; no partial `PAID` | §20.5, §20.8 | **No** — snapshot, PurchaseEvidence, OrderBuyerSnapshot, OrderTaxEvidence, OrderTaxTransaction, OrderRefund, OrderTaxReversal each `orderId` UNIQUE | CART-1 |
| One destination per checkout; multi-origin shipment groups (pricing groups and planned shipments, G1-S) | §20.1, §20.9 | Partly — one ship-to per Order exists; no shipment, origin, weight, or dimension model | CART-1 (destination, grouping); SHIP |
| 30-minute window; automatic refund; recoverable refund failures | §20.5 | **No** | CART-1 |
| Per-line shipping and tax | §20.6 | **No** — one tax line item, `quantity: 1` (`stripe-tax-adapter.ts:235-247`) | CART-1 |
| USD only, explicit ISO 4217 | §8.1 | **Yes in substance** — `SUPPORTED_RETAIL_CURRENCIES = ["USD"]`, `OFFER_SUPPORTED_CURRENCIES = ["USD"]`, currency columns everywhere, no FX; but `"USD"` is hard-coded at several call sites (`checkout-route-handler.ts:419`, `listing-checkout-view.ts:73`, `commercial-policy.ts:301`, `chargeback-fee.ts:91`) | CART-1 (cart / checkout sites); MER-1a (policy) |
| US-only destinations | §8.1 | **No** — Stripe shipping allow-list defaults to `US, CA, GB, IE, AU, NZ` (`stripe-runtime-config.ts:41`, env-overridable); billing country unrestricted | **CART-1** (must ship US-only) |
| US-based Sellers and Promoters; US origins | §8.1 | **No** — no participant, Product, or origin country field | 1.46B (eligibility basis) / MER-1a |
| Territories and military addresses explicit | §8.1 | **No** handling | MER-1a (D19) |
| Market Eligibility Policy (versioned) | §8.1, §28 | **No** | MER-1a |
| Trusted client IP capture | §8.2 | **No** — nothing reads a client address; `x-forwarded-*` only in an outbound denylist (`registrar-transport.ts:90-108`); IP appears only in "never on this record" lists (`order.ts:466-474`) | MER-1b |
| Geolocation, anonymizer detection, secondary probe | §8.2 | **No** | MER-1b (vendor: D21) |
| Action-specific Risk Policies `ALLOW` / `VERIFY` / `REVIEW` / `DENY` | §8.3 | Partly — versioned `RiskPolicy` exists (`schema.prisma:4580-4659`) for **checkout only**, outcomes `ALLOW` / `DENY` (`transaction-risk.ts:109`), fails closed; activation consults none | MER-1b (D20) |
| Risk decision evidence persisted; retention governed | §8.4 | **No** — decisions are not persisted (`transaction-risk-service.ts:14-18`) | MER-1b (D21) |

### Impact analysis

**1.46B (expanded).**
- Commission: *delivered by Phase 1.46C, not 1.46B.* The Offer version records
  `P`, `W_ref`, the policy version, rate, rounding basis, and the frozen `C`;
  percentage commissions are computed on `W_ref` (D18 resolved 2026-12-04), so
  no interim fixed-only restriction was needed. Existing Offers carry no Seller
  price and are non-promotable until revised (`OFFER_PRICING_PROVENANCE_MISSING`).
- Participant eligibility: Monacado-governed eligibility gains a US-residence /
  US-business fact for Sellers and Promoters, and a US origin on the Product
  version. Its verification is part of underwriting (D10).
- The commercial-policy and checkout code that applies the rate to the sale's
  `W` (`computeEconomics` promoted branch, `calculatePromotedEconomics`) changes
  in the same phase.

**CART-1 (expanded; migration-bearing, multi-step).**
- **Schema:** Cart, CartLine, CartCommitmentLot, CartLotReduction, OrderLine,
  OrderLineLot, and OrderPaymentException. Order gains a cart reference, the
  window, and the destination. The snapshot becomes per line (`orderLineId`).
  Per-Order evidence tables stay per Order with line-level children, which
  avoids changing any unique index. Each table has a primary key and no `DROP`
  is needed; validate against the emulated Production user (CLAUDE.md).
- **Services:**
  - lot pricing;
  - LIFO reduction;
  - destination enforcement;
  - fulfillment bundling and shipping pricing (G1-S section below);
  - per-line tax (one Stripe Tax calculation with N line items);
  - multi-line Stripe session, whose total must equal the Order total;
  - atomic multi-line completion;
  - exception and refund worker.
- **Must also ship:**
  - the Stripe shipping allow-list restricted to `US`;
  - a US billing country check;
  - a refusal of non-USD;
  - the Listing → checkout path removed.

  These ensure no international checkout can succeed before MER-1a's policy
  exists.
- **Refunds and disputes:** full-Order refund only, so partial-line refunds stay
  refused. Disputes resolve to the Order and are then attributed to lines by
  amount.
- **Ordering inside CART-1:** it is large enough to split into CART-1a (schema,
  cart, lots, add / remove, unavailable state) and CART-1b (multi-line Order,
  checkout, Stripe, tax, completion, late payment). Both must land before the
  first TEST promoted sale.

**MER-1a — market eligibility policy (deterministic).**
- What it covers:
  - the versioned Market Eligibility Policy (countries, participant types,
    origins, destinations, currencies);
  - territory and military treatment (D19);
  - replacement of the hard-coded `"USD"` and the env-configured shipping
    countries as authority.
- Sequence: with or immediately after CART-1. CART-1's hard US / USD gates hold
  until it lands.

**MER-1b — network-origin risk.**
- What it covers:
  - trusted-proxy configuration (Vercel: use the platform-set client address, never a raw `X-Forwarded-For` chain);
  - the IP observation record;
  - a provider-neutral IP-intelligence port;
  - anonymizer signals;
  - optional disclosed STUN probe;
  - Risk Policy outcomes extended to `VERIFY` / `REVIEW`;
  - per-action evaluation;
  - a persisted, retention-governed decision record;
  - verification and review workflows.
- Interaction with existing code:
  - IP stays off the Order (the existing `NEVER_ON_ORDER` rule stands);
  - evidence lives in a separate, access-controlled risk record;
  - the existing "tax never from IP" rule stands (Contract §8.2).
- Needs: vendor selection (D21, external), Risk Policy content (D20), and
  privacy review (Register F10).
- Sequence: before LIVE commerce and public launch, **not** before the first
  Stripe TEST sale.

**UDP / STUN feasibility.**
- **What a browser can do:**
  - a page can open an `RTCPeerConnection` to a Monacado-operated STUN server and collect the server-reflexive candidate (the public address seen over UDP);
  - if that differs from the HTTP-observed address, the HTTP path is likely a proxy or VPN that doesn't carry UDP.
- **Limitations:**
  - modern browsers hide host candidates behind mDNS;
  - enterprise networks and many VPNs block UDP, so a probe fails;
  - a full-tunnel VPN reports its own exit address on both paths;
  - users can disable WebRTC.
- **Conclusion:** a probe yields corroboration, never location. Its failure is a suspect signal (Contract §8.2), never proof. It must be disclosed, and it must not use any fingerprinting surface beyond the candidate exchange.

### Conflicts requiring later correction (existing code / schema)

1. **Stripe shipping allow-list:** `DEFAULT_SHIPPING_COUNTRIES` includes CA, GB, IE, AU and NZ, which contradicts §8.1. Fix in CART-1. This is code-only and non-migration, but it changes Production behavior when pushed.
2. **Billing country:** it is unrestricted. A US billing check is needed (CART-1).
3. **Commission basis:** commission is computed on the per-sale `W`. That conflicts with §18 as amended. **Resolved by Phase 1.46C** (frozen `C` on `W_ref`, D18), deployed at `6cc55d6`.
4. **One-row-per-Order uniques:** the single-line Order, the snapshot and the evidence uniques conflict with §20.8 (CART-1).
5. **Single Stripe line:** the single "Monacado order" Stripe line and the single tax line conflict with per-line attribution (CART-1).
6. **Risk outcomes:** `RISK_DECISIONS = ["ALLOW","DENY"]` lacks `VERIFY` / `REVIEW`, and decisions are not persisted (MER-1b).
7. **No-IP stance:** `sign-in-abuse-protection.ts:44-52` and `PRE_LIVE_COMMERCE_CONTROLS.md` hold that the repository has no trustworthy network identity. That stays true until MER-1b adds trusted capture. Their rule against using an untrusted header stands; the "never from an IP" rule for tax stands.
8. **Phase 1.1's "no `expiresAt`" test:** carried over from G1-C (CART-1).

### Tests and acceptance criteria (in addition to the design doc §8)

- **Market eligibility:**
  - USD-only, with a non-USD amount refused at every boundary;
  - Seller, Promoter, origin and destination must be US, with each non-US case refused under its own reason;
  - an international checkout is refused before a Stripe session exists;
  - a territory or military address is refused until D19.
- **Network evidence:**
  - a trusted platform address is captured, and a forged `X-Forwarded-For` / `X-Real-IP` is ignored;
  - geolocation is recorded with confidence and provider version;
  - VPN, proxy, Tor and hosting signals are recorded with their source.
- **Probes:**
  - each outcome yields its own reason code: success, timeout, blocked, refused, unsupported, inconsistent;
  - a failure raises risk and never reads as `ALLOW` by default.
- **Risk decisions:**
  - action-specific `ALLOW` / `VERIFY` / `REVIEW` / `DENY` per policy version;
  - the same signal is allowed for browsing and denied for checkout under a policy that says so;
  - a risk refusal at checkout leaves every lot, `C`, `W` and the cart expiry unchanged.
- **Evidence and privacy:**
  - the decision record holds the §8.4 fields;
  - retention expiry removes it;
  - access is limited to its role;
  - no IP appears on the Order, in capsules or in public projections.

---

## G1-S — Seller shipping profiles, pricing groups, and planned shipments (resolves D22)

Rules: Contract §20.10–§20.14 (G1-S1–G1-S21; G1-S13–S16 are the 2026-11-09
correction separating physical shipments from fee aggregation; G1-S17–S21 the
2026-11-11 final rulings). Design:
[`CART_COMMERCIAL_COMMITMENT_DESIGN.md`](CART_COMMERCIAL_COMMITMENT_DESIGN.md) §5.

### Requirement matrix

| Requirement | Contract | Status | Current code (`e9da75e`) | Phase |
| --- | --- | --- | --- | --- |
| Seller default shipping profile, versioned; Storefront overrides; per-origin / across-origin fee scope | §20.10 | APPROVED | None; per-Product `shippingPolicyMethod` FREE / FIXED (`schema.prisma:598-613`) | CART-1a |
| Seven deterministic rules; Seller-subtotal and weight bases; tier boundaries | §20.11 | APPROVED | None | CART-1a (pure engine) |
| Two independent Product dimensions (physical fulfillment; fee treatment with Product rate); handling surcharge; weight; ship-from override | §20.11 | APPROVED | `deliveryMode` only | CART-1a |
| Missing weight or rule → incomplete / no quote; no fallback | §20.11, §9.1 | APPROVED | Completeness requires the FREE / FIXED policy (`product-completeness-service.ts:34-44`) | CART-1a |
| Pricing groups and planned shipments, linked per unit; no one-to-one assumption; no duplicate, no suppression | §20.12 | APPROVED | None | CART-1a (preview), CART-1b (bound) |
| Independently priced units outside policy tiers | §20.11 | APPROVED (D25 resolved, G1-S19) | — | CART-1a |
| Each lot keeps its own policy version; compatible share, incompatible split or refuse | §20.12 | APPROVED (D24 resolved, G1-S20) | — | CART-1a |
| Multiple origins: fee per origin by default; combined only by explicit election | §20.10, §20.12 | APPROVED (G1-S17) | — | CART-1a |
| Per-line rates count logical Product lines, never lots | §20.11 | APPROVED (G1-S18) | — | CART-1a |
| Five distinct shipping facts per pricing group, with components; Buyer charge = Seller charge until D23 | §20.13 | APPROVED (rule); EXTERNAL (D23) | One `shippingAmountMinorUnits` per Order (`schema.prisma:3287`) | CART-1b |
| Model A compensation = fee policy's charge; no true-up; no duplicate; independent of wholesale and commission | §20.13 | APPROVED | None | CART-1b (obligation), T2a (posting) |
| Basket invoice: per group, ships-from per origin, collective fee labeled, each fee once, estimates per shipment, final total | §20.13, §20.14 | APPROVED | None | CART-1a (preview), CART-1b (final) |
| Final quote bound at checkout, immutable during payment | §20.6, §20.13 | APPROVED | Shipping hard-coded 0 (`checkout-route-handler.ts:417`) | CART-1b |
| No shipping allocation by rule; components, versions, allocations preserved | §20.6 | APPROVED (rule); EXTERNAL (D26 allocation) | `SHIPPING_ALLOCATION_SEAM` refuses proration (`seller-refund-policy.ts:427`) — consistent | CART-1b, refunds |
| Shipping tax per pricing group on its Buyer charge | §20.6, §21 | APPROVED | Tax call has no shipping | CART-1b (verification item) |
| Seller-procured labels; actual shipments with unit membership and tracking | §20.1, §20.12 | APPROVED | None | SHIP-1 |

### Implementation plan (CART-1)

**CART-1a — cart, lots, shipping profiles, preview** (migration-bearing):
1. Seller ship-from locations and shipping profiles with versions, tiers,
   zones, regions, and fee scope; authoring validation.
2. Storefront overrides (Seller-owned Storefronts only), resolved into an
   effective rule set with both version ids recorded.
3. Product source-version columns: `physicalFulfillment`, `feeTreatment`,
   Product rate and amounts, handling surcharge, unit weight, ship-from
   override; completeness rewritten to require the facts the governing rule
   needs (replaces the FREE / FIXED requirement).
4. Lots freeze the profile version; the Product source version is already
   pinned.
5. Pure services: `groupForShipping`, `pricePricingGroup`, `estimateDelivery`
   (versioned business-day calendar), and the read-only `quoteCartShipping`
   preview on `GET /api/cart`.
6. Seller shipping UI (two separate Product fields) and basket-invoice preview.

**CART-1b — checkout, Stripe, tax, completion** (migration-bearing):
7. `CheckoutShippingQuote`, `ShippingPricingGroup`, `PlannedShipment`,
   `ShippingUnitAllocation`, bound in the `beginCheckout` transaction; cart
   mutation refused while the checkout commitment is active.
8. Shipping tax: verify the per-pricing-group Stripe Tax calculation design
   (design doc §5.6) in test mode; tax evidence per calculation.
9. Stripe session with per-line and per-pricing-group shipping line items;
   total equals the bound quote plus tax.
10. `recordCompletedSale` writes per-pricing-group `SHIPPING_COMPENSATION`
    obligations atomically with the lines.
11. Final basket invoice before payment.

**SHIP-1 (after CART-1, with T2a):** `SellerShipmentRecord` +
`SellerShipmentUnit` (actual packages with unit membership), Seller tracking
entry, shipping-compensation postings, reported label cost as evidence.

No carrier integration, label purchase, autonomous agent, or repricing engine
is in scope. Every engine is a pure, versioned function (`SHIP_RULES_G1S_V2`)
with its inputs recorded, so a quote is reproducible.

### Conflicts requiring later correction (existing code / schema)

1. **Per-Product `FREE` / `FIXED` policy** (`shippingPolicyMethod`,
   `shippingFixed*`, Phase 1.38) is superseded as the governing Seller shipping
   term. The columns stay (no `DROP`), become inert, and completeness stops
   requiring them (CART-1a). `FIXED` maps to no G1-S rule; no automatic
   conversion (Production has no participants).
2. **Product completeness** (`PRODUCT_COMPLETENESS_PROFILE.md` §4.2, §5.1;
   `product-completeness-service.ts`) requires the per-Product policy; rewrite
   to the governing-profile test (CART-1a).
3. **One shipping amount per Order** (`quotedShippingAmountMinorUnits`,
   snapshot `shippingAmountMinorUnits`): kept as a derived total for legacy
   readers; pricing groups become authoritative (CART-1b).
4. **Refund shipping refundability** (`shippingRefundability`, refund lines)
   is per Order. Pricing-group components and unit allocations are preserved
   as evidence; every partial shipping refund waits on D26;
   partial-line refunds remain out of scope (§34).
5. **Original G1-S design** (single exception class, a fee bundle per
   separately shipped unit, per-origin application) — corrected in this commit
   (G1-S13–S16).

### Tests and acceptance criteria

The shipping list in the design doc §8 covers both G1-S briefs: single and
multiple Sellers, Products, and quantities; every rule with boundary values;
every combination of physical requirement and fee treatment, including one
combined fee over several separate shipments and independent fees inside one
shared box; per-origin and across-origin assessment; allocation integrity;
mixed digital and physical; one destination and refused destinations; quantity
changes with frozen Product economics; Seller-subtotal isolation; missing
weight and attributes; conflicting rules; compensation versus Buyer charge;
shipping tax; ships-from presentation and collective-fee labeling; per-shipment
estimates and "unavailable"; quote immutability; Seller label responsibility;
no duplicate reimbursement; and component-based partial shipping refunds.
