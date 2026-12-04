# Contract Requirements Register (Governance G1)

> **Authority status.** **Governing detail**
> ([`DOCUMENT_AUTHORITY.md`](DOCUMENT_AUTHORITY.md) §3) for **what Monacado's
> external agreements must establish** before live launch. It creates **no
> business rule of its own**: every requirement traces to
> [`MONACADO_PROJECT_CONTRACT.md`](MONACADO_PROJECT_CONTRACT.md) or a governing
> detail document, and where they conflict, they control.
>
> Amended by **G1-D1** (Promoter pricing authority), **G1-C** (cart
> lifetime and commercial commitment), **G1-M** (multi-item commerce, US /
> USD market eligibility, network-origin risk, commission basis), and **G1-S**
> (Seller shipping profiles and automatic fulfillment bundling; resolves D22,
> narrows D6; corrected 2026-11-09 to separate physical shipments from
> shipping-fee aggregation; finalized 2026-11-11: origin default, Product-line
> semantics, D24 and D25 resolved), and the **D18 ruling** (2026-12-04:
> percentage commissions use reference wholesale).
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
| **OPEN** | Needs a business decision first (open D-numbers, Contract Appendix) |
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
| A9 | Shipping compensation per Agreement D: under Model A, the Seller-defined charge the Seller's governing fee policy produces for each shipping pricing group, independent of wholesale and commission; no true-up for actual label cost in either direction; no duplicate reimbursement when Monacado supplies the label | §20.1, §20.13 | APPROVED (G1-S) | CART-1 (record), SHIP (payable) | Pricing-group compensation column; ledger invariant | D6 (Model B residual) |
| A10 | Promotional compensation: the Seller sets the commission `C` (fixed, or a percentage of reference wholesale `W_ref` derived from `P` under the Commercial Policy version applicable at Offer-version authoring) and funds it out of the wholesale acquisition price `W`; the Offer version records `P`, `W_ref`, policy version, rate, rounding basis, and `C`; `C` is frozen for the version and never changes with final price, wholesale terms, or policy; `C ≤ W` at commitment, else promotion is suspended and the Seller notified, with no automatic adjustment; historical percentage versions lacking that evidence cannot become newly promotable; Seller net `W − C`; Promotion Authorization and Promoter acceptance govern; no Promoter pricing | §15–§16.3, §17.3, §18, §20.4 | APPROVED (G1-D1, G1-M, D18) | authorization and acceptance exist; D1 economics and D18 basis: 1.46C; `C > W` availability: CART-1 | Offer version: `P`, `W_ref`, policy version, rate, rounding basis, `C`; snapshot: Offer version, authorization, acceptance; cart commitment lot | — (D18 resolved 2026-12-04) |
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
| A21 | Seller must be US-based and ship only from authorized US origins; USD only | §8.1 | APPROVED (G1-M) | Market / risk phase | Participant country; origin on Product version | D19 |

## B. Promoter Agreement

Responsible party: Monacado and Promoter.

| ID | Requirement | Rule | Status | Control | Validation / audit | Dependencies |
| --- | --- | --- | --- | --- | --- | --- |
| B1 | Promoter is an independent marketer, not an employee, agent of the Buyer, or seller of record | §17, §18 | LEGAL | — | — | Worker-classification review |
| B2 | Promotion requires Seller Promotion Authorization `APPROVED` and acceptance of the exact Offer package | §16–§16.3, §19 | APPROVED | exists | Snapshot: authorization and acceptance ids | — |
| B3 | Compensation is exactly the Seller-authorized commission `C` frozen on the Offer version — fixed, or a percentage of reference wholesale `W_ref` at authoring — never on Monacado's retail price; no retail spread | §17.3, §18 | APPROVED (G1-D1, G1-M, D18) | 1.46C (today's code still computes a spread) | Snapshot identity Seller + Promoter + Monacado = `F` | — (D18 resolved 2026-12-04) |
| B4 | Monacado final-price adjustments never change Promoter compensation | §15, §17.3 | APPROVED | 1.46B+ | Snapshot Seller-defined vs final | D3 |
| B4a | **The Promoter has no pricing authority**: it may not set, change, or propose a binding price, create an unauthorized discount, alter wholesale or commission, create a spread, or override Monacado's price; it may present and market the Product | §15 | APPROVED (G1-D1) | D1 implementation (remove Promoter price fields and route) | No writable Promoter price field | — |
| B5 | Commission payment terms, holds, reserves, restrictions — by reference to Agreement E | §31.3–§31.5 | APPROVED (structure) | T2b, T3a | — | D5 |
| B6 | Prohibited marketing conduct (deceptive claims, spam, trademark misuse, price misrepresentation, self-dealing) | §14, §8 | LEGAL | exists (restrictions); later enforcement | Restriction records | — |
| B7 | Required advertising and affiliate disclosures | — | LEGAL / EXTERNAL | — | — | Advertising-law review |
| B8 | Commission treatment on refunds, returns, and chargebacks: not erased automatically; any reduction on a stated ground | §22, §25.1 | OPEN | T3c | Recovery journal | D4 |
| B9 | Self-promotion and common-principal prohibition | §14 | APPROVED | exists (partial) | Authorization refusal | Principal linkage (§34) |
| B10 | Tax reporting (payee documentation, information returns) and termination consequences | §31.4 | LEGAL / EXTERNAL | T3a | Payee record | Agreement F |
| B11 | A wholesale change never changes the commission — neither its agreement nor its amount; only the Seller revises it through a new Offer version with notice and acceptance; the Promoter is told when Seller action is required to restore availability | §18, §19, §20.4 | APPROVED (G1-C, G1-M) | CART-1 | Promoter-facing status | — |
| B12 | Promoter must be US-based; no cross-border activity | §8.1 | APPROVED (G1-M) | Market / risk phase | Participant country | — |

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
| C11 | Cart terms: a cart lasts exactly 60 minutes from creation and is never extended by activity; it may hold many Products, Sellers, and quantities; prices are held for units in an unexpired cart and for a checkout begun before expiry within its 30-minute payment window; tax and destination-dependent shipping are determined at checkout | §20.2–§20.8 | APPROVED (G1-C, G1-M) / LEGAL (disclosure wording) | CART-1 | Cart and commitment-lot records | — |
| C12 | A payment completed outside an authorized checkout commitment does not form a sale; the Buyer is refunded automatically | §20.5 | APPROVED (G1-C, G1-M) | CART-1 | Payment exception and refund records | — |
| C13 | Unavailable items are shown as "Unavailable" without confidential wholesale or commission details | §20.4, §20.7 | APPROVED (G1-C) | 1.46B / Cart commitment subphase | Public reason allowlist | — |
| C14 | One checkout ships to exactly one Buyer-designated destination; several Sellers may ship separately to it; a Buyer needing several destinations checks out separately | §20.9 | APPROVED (G1-M) | CART-1 | Order destination snapshot | — |
| C15 | Sales are to US Buyers only, in USD only, to authorized US destinations; territories and military addresses only as policy states | §8.1 | APPROVED (G1-M) / LEGAL (wording) | Market / risk phase | Market Eligibility Policy version on the decision. Policy model, governed record/activation under `marketplace-policy:govern` (SEC-1C-1), deterministic evaluator, and floor precedence (SEC-1C-2) built (branch `g1m/market-eligibility-policy`); US-only 1.0.0 is operator input, not yet in force; checkout not yet wired (its shipping allow-list still defaults to six countries) | D19 |
| C16 | Network and risk evidence (IP address, network signals, any disclosed secondary probe) is collected for fraud prevention and eligibility; a refusal may follow when required evidence is unavailable | §8.2–§8.4 | APPROVED (G1-M) / LEGAL (privacy notice) | Market / risk phase | Risk decision record | D20, D21 |
| C17 | Basket invoice: per Seller pricing group, the covered Products and quantities, ships-from city and state of each shipment origin, the shipping fee (stated as covering several shipments where it does), and per-shipment delivery estimates or "Delivery estimate unavailable"; estimates are not guarantees; each fee counted once; the final total is shown before payment | §20.13, §20.14 | APPROVED (G1-S) / LEGAL (wording) | CART-1 | Bound final shipping quote on the Order | — |

## D. Seller Fulfillment and Shipping Terms

| ID | Requirement | Rule | Status | Control | Validation / audit | Dependencies |
| --- | --- | --- | --- | --- | --- | --- |
| D-1 | Model A (Seller-procured, default) and Model B (Monacado label) | §20.1 | APPROVED | SHIP | Fulfillment method on Order | — |
| D-2 | Seller shipping rules in one versioned Seller shipping profile (ship-from, served US destinations, rule, handling, transit, restrictions, per-origin or across-origin fee assessment), optional Storefront overrides for Seller-owned Storefronts, and optional Product overrides on two independent dimensions — physical fulfillment (ships with others / separately) and fee treatment (Seller policy / oversized policy / the Product's own per-unit, per-line, base-plus-additional, or free rate) — plus handling surcharge, weight, ship-from; the Seller never defines combinations | §9, §20.1, §20.10, §20.11 | APPROVED (G1-S, corrected) | CART-1a (the Phase 1.38 per-Product FREE / FIXED policy is superseded) | Profile version and Product source version frozen on each lot | — |
| D-3 | Monacado final Buyer-facing shipping authority; Seller compensation unaffected; differences are Monacado's; no automated repricing | §20.1, §20.13 | APPROVED (rule) / OPEN (adjustment authority) | CART-1 (separate columns); adjustment later | Five distinct per-pricing-group shipping facts | D23 |
| D-4 | Model A compensation basis: the fee policy's charge for each pricing group (G1-S). Still open: Model B packaging / handling compensation and any Seller-specific exception | §20.1, §20.13 | APPROVED (Model A) / OPEN (Model B, exceptions) | CART-1 (obligation record), SHIP-1 / T2a (payable) | Shipping-compensation obligation per pricing group | D6 |
| D-5 | Carrier selection rules, origin, package data accuracy | §20.1 | LEGAL / ops | SHIP | — | — |
| D-6 | Label costs and Monacado volume discounts belong to Monacado; no duplicate reimbursement | §20.1 | APPROVED | SHIP | Ledger invariant | — |
| D-7 | Tracking and proof of delivery obligations | §20.1 | APPROVED | SHIP | Tracking events | — |
| D-8 | Loss, damage, delay, and carrier claims allocation | §17.1 (pillar 3), §20.1 | LEGAL | SHIP | Claim records | D4 |
| D-9 | Returns and reverse logistics; return-to-Seller and its credit, if any | §22 | OPEN / LEGAL | SHIP, T3c | — | D4, D8 |
| D-10 | Fulfillment service standards (handling time, cancellation) | §17.1 (pillar 4) | LEGAL / ops | — | — | — |
| D-11 | Multi-origin shipments to one destination; shipment grouping; no assumption of one shipment per unit | §20.1, §20.9 | APPROVED (G1-M) | CART-1 (grouping), SHIP | Shipment group on Order line | — |
| D-12 | How the Seller's rules apply across units, lines, and shipments: Monacado builds **shipping pricing groups** (unit of charge) and **planned shipments** (unit of fulfillment) independently, linked per unit; actual packages / labels are a third identity; **multiple origins are charged per origin unless the Seller explicitly elects one combined fee**; per-line rates count logical Product lines, never lots; independently priced Products never count toward shared-policy tiers; each lot keeps its own policy version (compatible versions share a group, incompatible split or refuse); combined fees charged once across shipments; independent fees never suppressed; rules `FREE`, `FLAT_PER_SELLER_ORDER`, `FLAT_PER_LINE`, `FIXED_PER_UNIT`, `BASE_PLUS_ADDITIONAL_UNIT`, `ORDER_VALUE_TIERS`, `WEIGHT_TIERS`; no guessed quote | §20.10–§20.12 | APPROVED (G1-S final; resolves D22, D24, D25) | CART-1 | Pricing group (with covered versions), planned shipment, and unit-allocation records | — |
| D-13 | Seller's fulfillment duties under Model A: buy labels, package, honor each Product's physical shipping requirement, ship every shipment to the one destination, supply tracking with unit membership where applicable, meet handling commitments stated in its profile | §20.1, §20.12, §20.13 | APPROVED (G1-S) / LEGAL (wording) | SHIP-1 | Seller shipment record with unit membership | D-7, D-10 |
| D-14 | Seller's handling and transit statements are estimates shown to Buyers; never guarantees unless a guarantee is governed | §20.14 | APPROVED (G1-S) / LEGAL (wording) | CART-1 | Estimate inputs digest per planned shipment | — |
| D-15 | Shipping refunds on partial refunds or returns: no allocation rule exists; a refund of every unit of a pricing group follows the bound refund policy; no partial shipping refund is computed; components, versions, and unit allocations preserved as evidence | §20.6, §20.13, §22 | OPEN | T3c / refunds | Recorded charge components and allocations | D26 |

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
| F10 | Network-origin and risk evidence: what is collected, why, who may access it, how long it is kept; disclosure of any secondary probe; no undisclosed fingerprinting | §8.2–§8.4 | APPROVED (rule) / LEGAL / OPEN (risk-evidence periods; auth security events: see F12) | Market / risk phase | Access audit; retention jobs | D21; privacy review |
| F11 | Market eligibility evidence for participants (residence, business location) | §8.1, §8.2 | APPROVED (rule) / EXTERNAL (verification) | Market / risk phase, 1.46B (decision of record) | Participant eligibility record | D10 |
| F12 | Authentication security evidence (interim, SEC-1-D21, 2026-11-30): keyed network pseudonym under a dedicated secret, no raw IP stored; source, country, anonymizer flags, confidence, policy version; 90-day automatic audited purge; operator-only audited read-only access; ephemeral counters TTL ≤ 1 h; treated as potentially personal data; privacy disclosure before activation | Appendix (SEC-1 interim D21), §8.4 | APPROVED (interim) / LEGAL (privacy notice) | SEC-1 | `SecurityEvent`, `SecurityEventAudit` (PURGE / READ); disclosure `/privacy/security` linked from every auth form, scoped to the security record (SEC-1, SEC-1B-6) | D21; legal review of the full privacy notice |
| F13 | Authentication network security control (SEC-1B-3): deny detected VPN / proxy / Tor; fail closed on missing evidence; separate from §8.1 market eligibility and D20; not enabled until its evidence source is operational and tested; a mandatory floor no D20 policy may override (SEC-1C-2) | Appendix (SEC-1B), §8.2 | APPROVED (rule) / OPEN (evidence source, D21 vendor) | SEC-1B | `network-security-policy.ts` (`SEC-1B-NS.v1`, OFF); refusal reason in `SecurityEvent` | D21 vendor selection |
| F14 | Mandatory audit evidence (SEC-1C): password reset, entitlement changes, and policy governance acts commit only with their durable evidence; security-event purges audit each batch atomically; SecurityEvent and counters are best-effort telemetry | Appendix (SEC-1C), §8.4 | APPROVED | SEC-1C | Reset challenge CONSUMED; `AccountEntitlementAct`; policy version provenance; `SecurityEventAudit` PURGE per batch | — |
| F15 | Outbound email dispatch fails closed: sent only when explicitly `OPEN` (SEC-1C-6) | Appendix (SEC-1C), §29 | APPROVED | SEC-1C | `MONACADO_EMAIL_DISPATCH_MODE` | — |
| F16 | **Backlog (SEC-1D).** Marketplace Policy retirement states its own actor: `MarketplacePolicyVersionRow` gains `retiredByAccountId`, written in the activation transaction that retires the incumbent (as Commercial, Risk, and Market Eligibility versions already do). Today it is only inferable from the successor's `activatedByAccountId` | §28 | APPROVED (backlog) / OPEN | Policy governance phase | Additive column; activation sets it; test that retirement records actor and instant | — |
| F17 | **Backlog (SEC-1D).** Marketplace Policy operations enforce `marketplace-policy:govern` inside the service (record and activate), checked before any read or write, instead of relying on the bootstrap caller | §28 | APPROVED (backlog) / OPEN | Policy governance phase | Service-level check; test that an ungoverned activation retires nothing | — |
| F18 | **Backlog (SEC-1D, prelaunch security).** Bot challenge: evaluate and implement Cloudflare Turnstile with mandatory server-side validation on protected routes (sign-up, reset request, sign-in after repeated failures, any unauthenticated email-sending route); fail closed; vendor approval and privacy disclosure (D21) before activation; no production vendor dependency until the evaluation is accepted | §8.2, D21, SEC-1 | OPEN | Prelaunch security | SEC-1 doc §19 PSB-1; challenge seam accepts only `OFF` until then | D21 vendor approval |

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
identity and privacy (F1–F12), external review (G1–G10). G1-C and G1-M:
cart and checkout (A19–A20, B11, C11–C14, D-11–D-12), market eligibility
(A21, B12, C15, F11), network risk and privacy (C16, F10). G1-S: shipping
profiles, pricing groups and planned shipments, compensation, estimates, and
shipping refunds (A9, C17, D-2–D-4, D-12–D-15). SEC-1 interim D21:
authentication security evidence (F12). SEC-1B: authentication network
security control (F13); market eligibility rulings recorded against C15.
SEC-1C: audit durability (F14) and fail-closed email dispatch (F15).
SEC-1D backlog: Marketplace Policy retirement provenance (F16) and
service-level authorization (F17); bot challenge (F18).
