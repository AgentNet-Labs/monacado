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
| Promoted allocation inside the acquisition amount; reconciliation identity | §17.3, §18 | **VERIFIED** | `calculatePromotedListingEconomics`; snapshot | — |
| Immutable snapshot with policy, Offer, authorization, acceptance binding | §17.4 | **VERIFIED** | `TransactionEconomicSnapshot` (Phase 1.46) | — |
| Snapshot: listed vs final price, adjustment, shipping components | §17.4 | APPROVED | One retail and one shipping amount today | 1.46B+ / T2a |
| Monacado final-price adjustment act | §15, §17.1 | EXTERNAL (D3) → APPROVED after ruling | — | after D3 |
| Promoted listed-price authority and spread under G1 | §15, §18 | EXTERNAL (D1) | Current model kept | — |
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
| **1.46B** | Commerce eligibility without provider readiness: activation approval, Product activation basis (new migration for `basisPaymentEnabledSince`), Offer, Storefront, promoted Listing, risk flag; remove Connect adapter and services; rewrite fixtures; snapshot listed-vs-final fields if D3 is ruled | G1, 1.46A-R; D10 for live; D11 for table removal | migration first |
| **First TEST promoted sale** | Production Stripe TEST configuration; operator runbook | 1.46B deployed | test data only |
| **T2a** | Ledger, accounts, sale / refund / dispute / tax / shipping postings, backfill from snapshots, wholesale purchase record | G1 | additive migration |
| **T2b** | Settlement Policy, frozen schedules, release evaluator, reserves, holdbacks | T2a; D5 values before live | additive |
| **T2c** | Stripe balance transactions, fees, payouts; bank deposit reconciliation; dispute-fee posting | T2a; bank arrangement for the bank leg | additive |
| **T3a** | Payee record, check lifecycle, two-person approval, clearing reconciliation | T2b, T2c; banking, tax-documentation, sanctions, privacy approvals | gated; refuses `LIVE` until approved |
| **T3b** | ACH qualification and origination | T3a; ODFI / provider agreement | gated |
| **T3c** | Contractual recovery, offset, receivables, write-off; retire automatic reversal | T2a; D4 | gated |
| **SHIP-1 / SHIP-2** | Shipping records and reimbursement (with T2a); later a provider-neutral label port | D6 for SHIP-1 payables | additive |
| **TAX-1 / TAX-2** | Tax-payable records (with T2a); later filing / remittance integration | Tax adviser; filing-partner evaluation | gated |

**The first Stripe TEST promoted sale needs 1.46A Revision and 1.46B only.**
It does not wait for T2, shipping, or tax filing work. It proves checkout,
payment confirmation, the snapshot, and `PENDING` obligations. It is **not** a
reconciled, released, or disbursed transaction (Contract §32), and no custody,
check, or clearing event is simulated.
