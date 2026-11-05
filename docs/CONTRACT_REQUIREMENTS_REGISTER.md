# Contract Requirements Register (Governance G1)

> **Authority status.** **Governing detail**
> ([`DOCUMENT_AUTHORITY.md`](DOCUMENT_AUTHORITY.md) §3) for **what Monacado's
> external agreements must establish** before live launch. It creates **no
> business rule of its own**: every requirement traces to
> [`MONACADO_PROJECT_CONTRACT.md`](MONACADO_PROJECT_CONTRACT.md) or a governing
> detail document, and where they conflict, they control.
>
> Amended by **G1-D1** (Promoter pricing authority) and **G1-C** (cart
> lifetime and commercial commitment).
>
> **This is a requirements specification, not a contract.** It is the brief for
> drafting and legal review. Nothing here is legal advice, and nothing here
> states that any agreement has been drafted, reviewed, approved, or signed, or
> that Monacado holds any license, registration, exemption, or approval.

## How to read this register

**Status** of each requirement:

| Status | Meaning |
| --- | --- |
| **APPROVED** | An owner-approved business term (Contract, G1). Drafting must express it; legal review may still change its form or reveal that it cannot be expressed lawfully, which returns it for a ruling |
| **LEGAL** | The business intent is approved, but the term's content, enforceability, or form needs legal review |
| **OPEN** | Needs a business decision first (D1–D11, Contract Appendix) |
| **EXTERNAL** | Needs a bank, processor, accountant, tax adviser, or regulator |

**Control** names the application or ledger control that will enforce or evidence
the term: *exists* (built; Stripe TEST only), *1.46A-R / 1.46B / T2a / T2b /
T2c / T3a / T3b / T3c / SHIP / TAX* (planned phase, see
[`G1_IMPLEMENTATION_TRACEABILITY.md`](G1_IMPLEMENTATION_TRACEABILITY.md)), or
*ops* (operational procedure, no software).

Agreements: **A** Seller Wholesale Purchase Agreement · **B** Promoter Agreement
· **C** Buyer Terms of Sale · **D** Seller Fulfillment and Shipping Terms ·
**E** Participant Payment and Reserve Terms · **F** Privacy, Identity, and Tax
Disclosures · **G** Banking, Processor, and Regulatory Review Materials.
The existing **Marketplace Policy** (versioned, accepted at onboarding,
Contract §28) is the vehicle that binds participants today; whether A, B, D, and
E become parts of it or separate instruments is a drafting choice (LEGAL).

---

## A. Seller Wholesale Purchase Agreement

Responsible party: Monacado (buyer) and Seller (supplier).

| ID | Requirement | Rule | Status | Control | Validation / audit | Dependencies |
| --- | --- | --- | --- | --- | --- | --- |
| A1 | Monacado is an independent retailer purchasing for resale, not the Seller's agent or payment collector | §17, §17.1 | APPROVED | — | Retailer Authority Audit | G1 accounting review |
| A2 | The Seller alone sets the normal and authorized promotional prices; they form the wholesale basis; for promoted sales the governing Offer version binds them | §15, §16, §17.2 | APPROVED (G1-D1) | seller-direct: exists (Listing source versions); promoted: D1 implementation | Snapshot binds exact version | D2 (seller-direct locus) |
| A3 | Monacado has final Buyer-price authority; adjustments never change the Seller's wholesale price | §15, §17.1 | APPROVED | 1.46B+ (adjustment act) | Snapshot: Seller-defined vs final | D3 |
| A4 | Wholesale = applicable Seller-defined price × 0.925 − $1.00, half-up to the cent, versioned and changeable prospectively; excludes shipping and tax; negative wholesale not sold | §17.2 | APPROVED | exists (`CommercialPolicy`, snapshot) | Snapshot policy version | — |
| A5 | Just-in-time purchase on a defined bona fide sale; no transfer on listing or activation | §17.1 | APPROVED (intent) / LEGAL (definition) | T2a (purchase record) | Wholesale purchase record per Order | D7 |
| A6 | Sequence of title / resale rights, control, and risk of loss, Seller → Monacado → Buyer; genuine control | §17.1 | LEGAL | T2a | Audit: title event per sale | D7; UCC / digital-rights review |
| A7 | Product representations and warranties (conformity, legality, IP, safety, accurate content) | §17.1 (pillar 3) | LEGAL | — | — | Product-category rules |
| A8 | Seller fulfillment obligations on Monacado's behalf; service standards | §20.1, §17.1 (pillar 4) | APPROVED (intent) / LEGAL | SHIP | Tracking / delivery evidence | Agreement D |
| A9 | Shipping compensation per Agreement D; no duplicate reimbursement when Monacado supplies the label | §20.1 | APPROVED | SHIP | Ledger invariant | D6 |
| A10 | Promotional compensation: the Seller sets the commission `C` (percentage of `W` or fixed ≤ `W`) and funds it out of the wholesale acquisition price `W`; Seller net `W − C`; Promotion Authorization and Promoter acceptance govern; no Promoter pricing | §15–§16.3, §17.3, §18 | APPROVED (G1-D1) | authorization and acceptance exist; D1 economics: implementation phase | Snapshot: Offer version, authorization, acceptance; cart commitment | — |
| A11 | Returns, defects, recalls, and supplier remedies; Monacado bears the Buyer remedy, and recovery from the Seller requires a stated contractual ground | §17.1 (pillar 3), §22, §25.1 | OPEN / LEGAL | T3c (recovery events) | Recovery journal cites the clause | D4, D8 |
| A12 | Chargeback recovery and indemnity, if any, as separate contractual events; never automatic | §25.1 | OPEN / LEGAL | T3c | — | D4, D9 |
| A13 | Monacado Chargeback Fee, if retained | §25.2, §26 | LEGAL | exists (assessment, TEST) | Fee policy version | D9 |
| A14 | Payment terms: payables, holds, reserves, holdbacks, release, offset — by reference to Agreement E | §31.3–§31.5 | APPROVED (structure) | T2b, T3a | — | D5 |
| A15 | Wholesale tax: resale certificates or equivalent; Seller's own tax obligations on its wholesale sale | §21.2 | LEGAL / EXTERNAL | TAX | Certificate on file per jurisdiction | Tax adviser |
| A16 | Digital products: rights granted to Monacado, sublicense to Buyers, delivery entitlement | §17.1, §31 (digital delivery) | LEGAL | Digital delivery (open) | — | D7 |
| A17 | Seller's Buyer-facing refund policy: adopted by Monacado or replaced by Monacado's policy | §22 | OPEN | exists (`SellerRefundPolicy`) | Policy version bound at purchase | D8 |
| A18 | Underwriting, commerce approval, restrictions, suspension, termination, and their effect on payables (held, never erased) | §5, §8, §31 | APPROVED (rules) / LEGAL | 1.46B, T2b | Restriction records | D10 |
| A19 | Wholesale terms: Monacado may change the platform-default formula or a Seller-specific wholesale agreement **prospectively**; changes apply only to new cart commitments; an existing commitment keeps its terms | §20.4 | APPROVED (G1-C) / LEGAL (notice period) | Cart commitment subphase (platform default); Seller-specific agreements later | Commitment freezes agreement and policy version | D13 |
| A20 | Wholesale / commission conflict (`C > W`): the Listing becomes unavailable for new carts, not removed; the Seller is told why and what revision is needed; only the Seller revises commission | §20.4 | APPROVED (G1-C) | Cart commitment subphase | Notice record; distinct reason code | — |

## B. Promoter Agreement

Responsible party: Monacado and Promoter.

| ID | Requirement | Rule | Status | Control | Validation / audit | Dependencies |
| --- | --- | --- | --- | --- | --- | --- |
| B1 | Promoter is an independent marketer, not an employee, agent of the Buyer, or seller of record | §17, §18 | LEGAL | — | — | Worker-classification review |
| B2 | Promotion requires Seller Promotion Authorization `APPROVED` and acceptance of the exact Offer package | §16–§16.3, §19 | APPROVED | exists | Snapshot: authorization and acceptance ids | — |
| B3 | Compensation is exactly the Seller-authorized commission `C`, computed on `W`, never on retail; no retail spread | §17.3, §18 | APPROVED (G1-D1) | D1 implementation (today's code still computes a spread) | Snapshot identity Seller + Promoter + Monacado = `F` | D13 |
| B4 | Monacado final-price adjustments never change Promoter compensation | §15, §17.3 | APPROVED | 1.46B+ | Snapshot Seller-defined vs final | D3 |
| B4a | **The Promoter has no pricing authority**: it may not set, change, or propose a binding price, create an unauthorized discount, alter wholesale or commission, create a spread, or override Monacado's price; it may present and market the Product | §15 | APPROVED (G1-D1) | D1 implementation (remove Promoter price fields and route) | No writable Promoter price field | — |
| B5 | Commission payment terms, holds, reserves, restrictions — by reference to Agreement E | §31.3–§31.5 | APPROVED (structure) | T2b, T3a | — | D5 |
| B6 | Prohibited marketing conduct (deceptive claims, spam, trademark misuse, price misrepresentation, self-dealing) | §14, §8 | LEGAL | exists (restrictions); later enforcement | Restriction records | — |
| B7 | Required advertising and affiliate disclosures | — | LEGAL / EXTERNAL | — | — | Advertising-law review |
| B8 | Commission treatment on refunds, returns, and chargebacks: not erased automatically; any reduction on a stated ground | §22, §25.1 | OPEN | T3c | Recovery journal | D4 |
| B9 | Self-promotion and common-principal prohibition | §14 | APPROVED | exists (partial) | Authorization refusal | Principal linkage (§34) |
| B10 | Tax reporting (payee documentation, information returns) and termination consequences | §31.4 | LEGAL / EXTERNAL | T3a | Payee record | Agreement F |
| B11 | A wholesale change never changes the commission agreement; a percentage commission's amount follows `W` per commitment; the Promoter is told when Seller action is required to restore availability | §20.4 | APPROVED (G1-C) / OPEN (notice of amount changes) | Cart commitment subphase | Promoter-facing status | D13 |

## C. Buyer Terms of Sale

Responsible party: Monacado (seller of record) and Buyer.

| ID | Requirement | Rule | Status | Control | Validation / audit | Dependencies |
| --- | --- | --- | --- | --- | --- | --- |
| C1 | Monacado is the retailer and seller of record | §17 | APPROVED | exists (checkout presentation, receipts) | Receipt contract | — |
| C2 | Final retail price, shipping charge, and applicable sales tax are Monacado's, shown before payment | §15, §20, §20.1, §21 | APPROVED | exists (quote); final-price act later | Order quote evidence | D3 |
| C3 | Payment, order confirmation, and when the contract forms | §20 | LEGAL | exists (PAID) | Purchase evidence | — |
| C4 | Title and risk transfer to the Buyer | §17.1 | LEGAL | T2a | Title event | D7 |
| C5 | Fulfillment and delivery; delivery by a Seller on Monacado's behalf | §17.1, §20.1 | APPROVED (intent) / LEGAL | SHIP | Tracking evidence | Agreement D |
| C6 | Customer support with Monacado as primary counterparty | §17.1 (pillar 4) | APPROVED | Support records (future) | — | Ops staffing |
| C7 | Returns and refunds policy, as bound at purchase | §20, §22 | APPROVED (binding) / OPEN (whose policy) | exists | Policy version on Order | D8 |
| C8 | Product warranties and remedies offered by Monacado | §17.1 (pillar 3) | LEGAL | — | — | Consumer-law review |
| C9 | Disputes and complaints process; Monacado responds to card disputes | §23 | APPROVED | exists (TEST) | Dispute ledger | — |
| C10 | Digital product licensing | §31 | LEGAL | Digital delivery (open) | Entitlement records | A16 |
| C11 | Cart terms: a cart lasts exactly 60 minutes from creation and is never extended by activity; prices are held for items in an unexpired cart and for a checkout begun before expiry within its payment window; tax and destination-dependent shipping are determined at checkout | §20.2–§20.6 | APPROVED (G1-C) / LEGAL (disclosure wording) | Cart commitment subphase | Cart and commitment records | D16 |
| C12 | A payment completed outside an authorized checkout commitment does not form a sale; the Buyer is refunded or the case reviewed | §20.5 | APPROVED (G1-C) / OPEN (default handling) | Cart commitment subphase | Late-payment exception record | D16 |
| C13 | Unavailable items are shown as "Unavailable" without confidential wholesale or commission details | §20.4, §20.7 | APPROVED (G1-C) | 1.46B / Cart commitment subphase | Public reason allowlist | — |

## D. Seller Fulfillment and Shipping Terms

| ID | Requirement | Rule | Status | Control | Validation / audit | Dependencies |
| --- | --- | --- | --- | --- | --- | --- |
| D-1 | Model A (Seller-procured, default) and Model B (Monacado label) | §20.1 | APPROVED | SHIP | Fulfillment method on Order | — |
| D-2 | Seller-defined shipping charge and fulfillment facts in the Product profile | §20.1 | APPROVED | exists (FREE / FIXED only); SHIP | Product source version | — |
| D-3 | Monacado shipping-price authority; Seller compensation unaffected | §20.1 | APPROVED | SHIP | Order shipping records | — |
| D-4 | Model A reimbursement amount and basis | §20.1 | OPEN | SHIP | Shipping payable | D6 |
| D-5 | Carrier selection rules, origin, package data accuracy | §20.1 | LEGAL / ops | SHIP | — | — |
| D-6 | Label costs and Monacado volume discounts belong to Monacado; no duplicate reimbursement | §20.1 | APPROVED | SHIP | Ledger invariant | — |
| D-7 | Tracking and proof of delivery obligations | §20.1 | APPROVED | SHIP | Tracking events | — |
| D-8 | Loss, damage, delay, and carrier claims allocation | §17.1 (pillar 3), §20.1 | LEGAL | SHIP | Claim records | D4 |
| D-9 | Returns and reverse logistics; return-to-Seller and its credit, if any | §22 | OPEN / LEGAL | SHIP, T3c | — | D4, D8 |
| D-10 | Fulfillment service standards (handling time, cancellation) | §17.1 (pillar 4) | LEGAL / ops | — | — | — |

## E. Participant Payment and Reserve Terms

| ID | Requirement | Rule | Status | Control | Validation / audit | Dependencies |
| --- | --- | --- | --- | --- | --- | --- |
| E1 | Wholesale, commission, and shipping payables are Monacado's own obligations | §17.5 | APPROVED | T2a | Ledger | Accounting review |
| E2 | Hold period starts at payment capture confirmation; length by versioned policy | §31.3 | APPROVED (rule) / OPEN (value) | T2b | Bound policy version | D5 |
| E3 | Hold expiry alone does not release; release conditions listed | §31.3 | APPROVED | T2b | Release journal | — |
| E4 | Reserve calculation and period; case-specific holdbacks with reason and authority | §31.3 | APPROVED (rule) / OPEN (values) | T2b | Holdback records | D5 |
| E5 | Policy changes apply prospectively; no silent rewrite | §31.3 | APPROVED | T2b | Frozen schedule | — |
| E6 | Payout eligibility independent of activation; requirements listed | §31.4 | APPROVED | T3a | Payee record | — |
| E7 | Mailed check first; minimum amount; replacement; stop and void | §31.5 | APPROVED (rule) / OPEN (minimum) | T3a | Check records | D5 |
| E8 | `PAID` only on clearing; mailing proves nothing about identity or address | §31.5 | APPROVED | T3a | Bank reconciliation | — |
| E9 | ACH only after governed qualification; terms for returns and account changes | §31.5 | APPROVED (rule) / LEGAL | T3b | Provider evidence | Bank / ACH agreement |
| E10 | Offset of recoveries against future payables; receivables; write-off | §25.1, §31.2 | LEGAL / OPEN | T3c | Offset journals | D4 |
| E11 | Unclaimed funds and stale checks | §31.5, §32 | EXTERNAL | T3a | Unclaimed-property records | State unclaimed-property law |
| E12 | Suspension and termination: payables held, not erased | §8, §31 | APPROVED | exists (restrictions), T2b | — | — |

## F. Privacy, Identity, and Tax Disclosures

| ID | Requirement | Rule | Status | Control | Validation / audit | Dependencies |
| --- | --- | --- | --- | --- | --- | --- |
| F1 | Participant identity and business verification process for underwriting | §5 | EXTERNAL / OPEN | 1.46B (decision of record), later vendor | Underwriting decision record | D10 |
| F2 | Tax documentation (W-9 or equivalent), TIN matching, backup withholding | §31.4 | EXTERNAL | T3a | Payee record | Tax adviser |
| F3 | Mailing-address records: versions, approvals, change controls | §31.4, §31.5 | APPROVED (rule) | T3a | Address versions | — |
| F4 | Future bank-account data: collection, verification, storage | §31.5 | EXTERNAL / LEGAL | T3b | — | ACH provider |
| F5 | Fraud and sanctions screening | §32 | EXTERNAL | 1.46B / T3a | Screening record | Screening provider |
| F6 | Restricted access to sensitive payee data; never in capsules or public projections | §3, §30 | APPROVED | T3a | Access audit | Security review |
| F7 | Retention and deletion obligations | §32 | LEGAL | — | — | Privacy review |
| F8 | Applicable information reporting (forms and thresholds) | §32 | EXTERNAL | T3a | Filing evidence | Tax adviser |
| F9 | Supersede the "never persist legal name, address, tax ID, bank data" rule of `PAYMENT_PROVIDER_ONBOARDING_AND_ACTIVATION.md` §5 for payee records, with replacement controls | §31.7 | APPROVED (supersession) | T3a | — | F6, F7 |

## G. Banking, Processor, and Regulatory Review Materials

Evidence packages Monacado must be able to produce. Each is a set of records and
documents, not an assertion.

| ID | Package must demonstrate | Rule | Status | Source records / documents |
| --- | --- | --- | --- | --- |
| G1 | The four retailer pillars | §17.1, §17.6 | EXTERNAL | Agreements A–D; Retailer Authority Audit |
| G2 | Wholesale acquisition and title transfer | §17.1, §17.2 | EXTERNAL | Agreement A; wholesale purchase records |
| G3 | Monacado's Buyer-facing financial liability | §17.1, §22–§27 | EXTERNAL | Agreement C; refund and dispute records |
| G4 | Seller and Promoter commercial payables | §17.5 | EXTERNAL | Ledger; Agreements A, B, E |
| G5 | Shipping and fulfillment arrangements | §20.1 | EXTERNAL | Agreement D; shipping records |
| G6 | Sales-tax obligations | §21–§21.2 | EXTERNAL | Tax-payable records; registrations |
| G7 | Settlement and reserve controls | §31.2–§31.3 | EXTERNAL | Settlement Policy versions; ledger |
| G8 | Refund and chargeback responsibility | §22–§27 | EXTERNAL | Agreement C; dispute ledger |
| G9 | Payment-processor compatibility of the actual model | §31.1, §32 | EXTERNAL | Stripe account review |
| G10 | Licensing / exemption analysis (money transmission and related) | §32 | EXTERNAL | Counsel's analysis — **not asserted here** |

---

## Coverage check

Every G1 decision maps to at least one requirement: pricing (A2–A4, B3–B4a, C2),
title (A5–A6, C4), risk (A11–A13, B8, C8), care (C6, D-10), shipping (A9,
D-1–D-9), tax (A15, F2, F8, G6), payables and settlement (A14, B5, E1–E12),
identity and privacy (F1–F9), external review (G1–G10).
