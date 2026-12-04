# Retail Commerce and Settlement Architecture (Governance G1)

> **Authority status.** **Governing detail**
> ([`DOCUMENT_AUTHORITY.md`](DOCUMENT_AUTHORITY.md) §3) for: the retailer
> pillars and their evidence; Seller-defined versus final retail price; title and
> control; customer care; shipping and fulfillment economics; sales-tax
> accounting; commercial payables; the settlement ledger; holds, reserves, and
> release; payee records; check and ACH disbursement; recovery; reconciliation;
> and Stripe Connect retirement. Where it conflicts with
> [`MONACADO_PROJECT_CONTRACT.md`](MONACADO_PROJECT_CONTRACT.md), **the Contract
> controls.** Per-sale wholesale-acquisition and promoted economics remain
> governed by [`MONACADO_MOR_BUSINESS_MODEL.md`](MONACADO_MOR_BUSINESS_MODEL.md);
> this document refers to them and does not restate them as a second authority.
>
> **Installed:** Governance G1, against local `8a7ccf4` (Production `affd0fb`);
> amended by G1-D1 (Promoter pricing authority), against local `48019a2`; by
> G1-C (cart commitment), against `056b8b4`; and by G1-M (multi-item commerce,
> one destination, commission basis, US / USD market), against `02fb8d0`; and by
> G1-S (Seller shipping profiles, automatic fulfillment bundles; resolves D22),
> against `d8b560f`, corrected against `e9da75e` (physical shipments versus
> shipping-fee pricing groups).
> Documentation only: no code, schema, migration, or Production change.

This document states **architecture and rules**. It does not claim that any of
it is built; [`G1_IMPLEMENTATION_TRACEABILITY.md`](G1_IMPLEMENTATION_TRACEABILITY.md)
records what exists. It asserts **no** legal, regulatory, licensing, banking,
card-network, processor, tax, or accounting approval (Contract §32). Open
decisions are cited by their Contract Appendix numbers and are never resolved
here.

---

## 1. The retailer model

Monacado buys inventory from Sellers and sells it to Buyers. It is **not** an
intermediary that collects payments for Sellers and redistributes them
(Contract §17, G1-2). The four pillars (Contract §17.1) are operating
requirements, each of which needs a contract, an operation, and a record:

| Pillar | Contract that must establish it | Operation | Authoritative record (future unless noted) |
| --- | --- | --- | --- |
| 1. Retail pricing authority | Seller Wholesale Purchase Agreement; Promoter Agreement; Buyer Terms | Monacado sets the final price; adopts the Seller-defined price by default; Promoters set none | Seller price source version (seller-direct Listing exists; Offer-version price is future), final price and adjustment act (§2) |
| 2. JIT acquisition and title | Seller Wholesale Purchase Agreement | A wholesale purchase per sale, before transfer to the Buyer | Wholesale purchase record and title / rights event (§3) |
| 3. Retail risk | Buyer Terms; Wholesale Agreement (warranties, indemnities, recovery) | Monacado refunds, answers disputes, absorbs pricing losses | Refund, dispute, reversal records (exist, TEST); separate recovery records (§10) |
| 4. Customer care | Buyer Terms; Fulfillment Terms (delegated support) | Monacado is the Buyer's counterparty and escalation point | Support and complaint records (none yet) |

The **Retailer Authority Audit** (Contract §17.6) is a read over these records
per sale. It must be answerable from records alone; a declaration in a policy
document is not evidence.

---

## 2. Seller-defined price, final price, and wholesale acquisition

### 2.1 Two prices, two authorities (G1-1, G1-D1)

| Price | Set by | Drives |
| --- | --- | --- |
| **Seller-defined price** | The Seller only — the normal price or an authorized promotional price. For a promoted sale, bound by the exact governing Offer version (Contract §15, §16); the seller-direct locus is open (D2) | Wholesale acquisition, Seller net proceeds, Promoter commission |
| **Final retail price** | Monacado only (Contract §15, §17.1) — by default equal to the Seller-defined price | What the Buyer is charged; Monacado's spread; tax basis together with shipping |

**Promoters set no price** (G1-D1). A promoted Listing carries no price and
inherits price and economics from the governing Offer version. A Monacado
adjustment is a governed, attributable act bound to the Order; it never edits a
source version and never changes Seller or Promoter compensation. Monacado never
automatically changes a Seller-defined price. No adjustment may be made until
D3 defines who may make one, within what limits, and with what disclosure.

### 2.2 Wholesale acquisition (Contract §17.2)

Under the current standard policy, with `P` the Seller-defined applicable price
in minor units:

```
retained(P) = ⌊(P × 750 + 5000) / 10000⌋ + 100      (7.5%, half-up, + $1.00)
WHOLESALE   = P − retained(P)                       (= P × 0.925 − $1.00)
```

The rate, fixed amount, and rounding are the bound commercial-policy version
(`CommercialPolicy`, exact version on the snapshot). A price with a negative
wholesale amount is refused (`NEGATIVE_ACQUISITION_AMOUNT` today). Under the
current policy the lowest valid price is $1.08 (wholesale $0.00); $1.07 is
refused. That threshold is derived from the policy, never a constant.

| Seller-defined `P` | Retained | Wholesale |
| --- | --- | --- |
| $100.00 | $8.50 | $91.50 |
| $10.01 | $1.75 (75.075¢ → 75¢) | $8.26 |
| $1.08 | $1.08 | $0.00 |
| $1.07 | $1.08 | refused |

### 2.3 Seller-direct and promoted allocation (Contract §17.3, G1-D1)

| | Seller-direct | Promoted (`C` Seller-authorized commission) |
| --- | --- | --- |
| Wholesale acquisition `W` | `P − retained(P)` | `P − retained(P)`, `P` from the governing Offer version |
| Seller net | `W` | `W − C` |
| Promoter compensation | — | `C`: fixed, or a percentage of the reference wholesale `W_ref` recorded on the Offer version (D18, resolved 2026-12-04); frozen per Offer version; `≤ W` at commitment |
| Monacado spread | `F − W` | `F − W` |
| Identity | Seller + Monacado = `F` | Seller + Promoter + Monacado = `F` |

Worked example — promoted, `P` $100.00, commission 10% on `W_ref`, the wholesale under the policy in force when the Offer version was authored ($91.50, so `C` = $9.15; D18 as ruled, implemented locally in Phase 1.46C):

| | `F` = $100.00 | `F` = $95.00 | `F` = $105.00 |
| --- | --- | --- | --- |
| Wholesale `W` | $91.50 | $91.50 | $91.50 |
| Seller net | $82.35 | $82.35 | $82.35 |
| Promoter compensation | $9.15 | $9.15 | $9.15 |
| Monacado spread | $8.50 | $3.50 | $13.50 |

The commission is inside `W`; nothing is charged twice, Monacado's retention is
taken once, and promotion never reduces Monacado's spread. The pre-G1-D1
Promoter retail-spread model (`(A − W) + C`) is superseded.

### 2.4 When the economics are fixed (Contract §20.2–§20.9, G1-C, G1-M)

Price and wholesale are fixed **per cart commitment lot** when Monacado accepts
units into a cart — not per Offer version, and not at payment. The commission is
fixed by the Offer version itself (G1-M):

- `P` comes from the exact Offer version (promoted) or the Seller's price
  (seller-direct) in force at that instant; `W` from the wholesale agreement in
  force (Seller-specific, else platform default); `C` from the accepted Offer
  version, independent of `W` (Contract §18). A wholesale change never changes
  `C`.
- **Quantities are lots.** Units added later are a new lot at the terms then in
  force; earlier units are never repriced; removals are recorded reductions.
- **Many lines, one payment.** A checkout may combine Products, Sellers,
  Promoters, and seller-direct and promoted items; each Order line carries its
  own economics and obligations, and the identity holds per line. One payment
  completes all lines atomically.
- The commitment is immutable; the cart lives exactly 60 minutes; checkout and
  the transaction snapshot consume the frozen amounts and never recompute them
  from newer terms.
- A prospective wholesale change affects only later commitments. If it makes
  `C > W` (for any commission method, since `C` no longer follows `W`; or if `W`
  would be negative), the Listing is unavailable for new carts until the Seller
  issues a new Offer version and every other condition passes; existing lots
  stand.
- Sales tax and destination-dependent shipping are never frozen at the cart;
  they are bound at the checkout commitment, attributed per Order line, from the
  checkout's **one** shipping destination.

The ledger (§7) posts from the snapshot, which carries the commitment's frozen
amounts, so ledger, snapshot, and cart agree by construction.

## 3. Title and control

- Listing publication and Product activation transfer nothing.
- On a **bona fide sale** — an instant the Seller Wholesale Purchase Agreement
  defines (D7) — Monacado acquires title, or the applicable transferable resale
  rights, from the Seller, then transfers them to the Buyer under the Buyer
  Terms.
- The agreement fixes the sequence: wholesale purchase → Monacado title /
  rights → risk of loss → Buyer title, with digital-rights and fulfillment terms
  and the consequence of a reversal at each step.
- Physical custody is separate from title (MoR model §F): Monacado need not
  possess the goods, but its control must be genuine (pricing authority,
  fulfillment instructions, Buyer remedies, return disposition).
- Record requirement: each sale carries a wholesale purchase record bound to the
  Order and snapshot, naming the agreement version in force.

---

## 4. Customer care

Monacado is the Buyer's counterparty for purchase support, returns, refunds,
complaints, disputes, remedies, and escalation. A Seller may perform fulfillment
and product-specific support **on Monacado's behalf** under the Fulfillment
Terms; Buyer communications identify Monacado as the seller of record. Existing
foundations: purchase evidence and support-contact evidence frozen on the Order
(Contract §20), Monacado-owned dispute responses (§23). Required later: a
support and complaint record per Order with escalation ownership.

---

## 5. Shipping and fulfillment (Contract §20.1)

### 5.1 Facts and authority

| Fact | Owner | Where |
| --- | --- | --- |
| Shipping rule, ship-from, served destinations, handling, transit, restrictions (G1-S) | Seller | Versioned Seller shipping profile, Storefront overrides (today: per-Product FREE / FIXED only, superseded) |
| Physical fulfillment and fee treatment (independent), Product rate, handling surcharge, unit weight, ship-from override | Seller | Product source version |
| Shipping pricing groups, planned shipments, unit allocations | Monacado (deterministic) | Bound final shipping quote on the Order |
| Seller-defined shipping charge and its components | Seller fee policy | Pricing group |
| Final Buyer shipping charge | Monacado (= Seller charge until D23) | Pricing group (today: one `quotedShippingAmountMinorUnits`, snapshot `shippingAmountMinorUnits`) |
| Fulfillment method (Model A / B) | Monacado under the Fulfillment Terms | Order / pricing group |
| Seller shipping compensation | Model A: the Seller-defined charge (G1-S; D6 narrowed) | Pricing group, then obligation and ledger |
| Label expense | Monacado (Model B) | Label record, ledger |

### 5.2 Label models

- **Model A — Seller-procured (initial default).** The Seller buys the label,
  packages, ships, and supplies tracking. Monacado owes the shipping
  compensation the Seller's fee policy produced for the pricing group — never the Seller's
  actual label cost, with no true-up either way, unless an exception is
  governed (G1-S; Contract §20.13).
- **Model B — Monacado-provided.** Monacado buys the label and pays the
  provider. **Invariant:** an Order with a Monacado-paid label carries **no**
  label reimbursement payable. Packaging / handling compensation, if agreed, is a
  separate payable line.
- **Provider-neutral port** (future): quote, label purchase, label void / refund,
  tracking events, and provider invoice reconciliation. Not required for launch.

### 5.3 Shipping accounting

Separate records for: Seller-defined charge; final Buyer charge; Seller
reimbursement; label expense; packaging / handling compensation; adjustments;
shipping tax. Monacado keeps a positive difference between the Buyer charge and
its fulfillment obligation and bears a negative one. Changes after the Order
are adjustment records, never edits.

### 5.4 One destination, many origins (Contract §20.1, §20.9, G1-M)

- A checkout has exactly one physical destination; a line can never carry its
  own. Digital lines need none but remain US-Buyer-only (Contract §8.1).
- **Charge and fulfillment are grouped separately** (G1-S, corrected; Contract
  §20.11–§20.12). A **shipping pricing group** is one Seller fee rule applied
  once; a **planned shipment** is one ship-from location's physical units
  going to the one destination. Each Product states its physical requirement
  (ships with others / separately) and its fee treatment (Seller policy,
  oversized policy, or its own rate) independently. Every physical unit belongs
  to exactly one group and one shipment; a group may cover several shipments
  and a shipment may carry several groups' units. No one-to-one relationship,
  and no one-to-one with packages, is assumed.
- Shipping records (§5.3) are kept **per pricing group**, with computation
  components (base, per-unit, per-line, tier, handling). Per-unit and per-line
  components and unit allocations are preserved as evidence, but **no
  shipping charge is allocated to a subset of units** without a governed rule
  (D26). Multiple origins are charged per origin unless the Seller elects one
  combined fee; each lot keeps its own policy version (D24, D25 resolved). Each Seller's fees are independent
  of every other Seller's (D22 resolved).
- Origins and destinations must be authorized US locations (Contract §8.1).

---

## 6. Sales tax (Contract §21–§21.2)

- Monacado determines, collects, reports, and remits. Stripe Tax calculates.
  Calculation is not filing; Monacado stays accountable. Filing partners may be
  evaluated; no third-party merchant-of-record product may be substituted.
- Collected tax is a **liability account**, never revenue or a participant
  payable. Its records carry jurisdiction, taxable basis, product
  classification, shipping treatment, calculation reference, amount, refund
  adjustments, filing period, and filing / remittance evidence.
- **Tax funds are not subject to participant holds or reserves.** Remittance
  follows the filing calendar, and its funding is reconciled independently.
- Shipping taxability follows the jurisdiction; the actual Buyer shipping charge
  is the relevant amount.
- **Per-line tax (G1-M).** Tax is calculated at checkout on the actual taxable
  lines and shipping, from the one destination, and attributed per Order line;
  it is never frozen at Add to Cart. Every tax amount is USD (Contract §8.1).
- Wholesale purchases are distinct transactions. Resale certificates or
  equivalent documentation are kept where appropriate, including interstate,
  drop-ship, and digital cases. No universal exemption is assumed.
- Existing: Stripe Tax calculation and transaction recording, tax reversal on
  refund, the private tax capsule, and `TAX_FILING_BOUNDARY` (Monacado files
  nothing today) — [`PRODUCTION_TAX_INTEGRATION.md`](PRODUCTION_TAX_INTEGRATION.md).
- No live filing or remittance is authorized by this document.

---

## 7. Commercial payables and the ledger (Contract §17.5, §31.2)

### 7.1 Authoritative records

The **transaction economic snapshot** stays the immutable source of every
amount, and **`ProceedsObligation`** stays the per-party claim. The ledger
records what happens to those amounts; it never recomputes them.

Minimal model (future, T2a):

| Record | Purpose |
| --- | --- |
| `LedgerAccount` | One account: owner (Monacado or a participant), purpose, bucket, currency. Unique per combination |
| `LedgerJournal` | One balanced event: kind, source record (unique with kind, for idempotency), bound policy versions, effective time, actor, environment (`TEST` / `LIVE`) |
| `LedgerEntry` | Signed integer minor-unit amount per account per journal; each journal sums to zero |

Append-only; corrections are new journals. Balances are derived; any cached
balance is checked against entries.

### 7.2 Accounts

**Monacado:** processor pending; processor available; bank settlement cash (one
per real bank account); checks outstanding; ACH in transit (later); gross retail
revenue; shipping revenue; refunds and chargebacks (contra-revenue); cost of
goods (wholesale purchases); marketing expense (Promoter compensation);
shipping expense (reimbursements and labels); processor fee expense; dispute fee
expense; taxes payable (per jurisdiction); recoveries; write-offs; unclaimed
property payable.

**Per participant:** wholesale payable / commission payable / shipping payable,
each with buckets `HELD`, `RESERVE`, `HOLDBACK`, `AVAILABLE`, `DISBURSING`; and a
participant `RECEIVABLE` for recoveries owed to Monacado.

The ledger records gross components, so either revenue presentation can be
reported. **Gross-versus-net and principal-versus-agent are decided by
accounting review (Contract §17.5, §32), not by the ledger.**

### 7.3 Ledger buckets are not bank accounts

| Ledger concept | What it is | What it is not |
| --- | --- | --- |
| Participant `HELD` / `AVAILABLE` / `RESERVE` | Monacado's obligation to a payee, in a state | Money in a segregated account in the payee's name |
| Bank settlement cash | Monacado's book balance of a real bank account | The bank's statement — reconciled against it (§11) |
| Processor pending / available | Monacado's book view of its Stripe balance | Stripe's balance — reconciled against balance transactions |

Whether any bank account is custodial, FBO, trust, or segregated is a banking
and legal decision (Contract §32). The ledger supports any of those outcomes and
asserts none.

### 7.4 Posting patterns

| Event | Journal (debit → credit) |
| --- | --- |
| Sale (payment confirmed) | processor pending ← Buyer total; → retail revenue `F`, shipping revenue, taxes payable. Cost: cost of goods → Seller wholesale payable `HELD`; marketing expense → Promoter commission payable `HELD`; shipping expense → Seller shipping payable `HELD` (Model A) |
| Processor fee | processor fee expense → processor pending |
| Funds available at processor | processor available → processor pending |
| Processor payout to bank | bank settlement cash → processor available |
| Release (§8) | participant `HELD` → `AVAILABLE` and `RESERVE` |
| Holdback placed / lifted | `AVAILABLE` or `HELD` ↔ `HOLDBACK` |
| Check issued | participant `AVAILABLE` → `DISBURSING`; and the payable → checks outstanding |
| Check cleared | checks outstanding → bank settlement cash; `DISBURSING` closed; obligation `PAID` |
| Check voided / stopped / returned / stale | reverse of issue, back to `AVAILABLE` (address or payee flagged where applicable) |
| Unclaimed after the legal period | `AVAILABLE` → unclaimed property payable (rules: Contract §32) |
| Refund to Buyer | refunds contra-revenue, taxes payable → processor. **Participant payables unchanged** (Contract §22) |
| Chargeback | chargebacks contra-revenue → processor; dispute fee expense → processor. **Participant payables unchanged** (Contract §25.1) |
| Dispute won | reverse of the chargeback journal |
| Contractual recovery (D4) | participant payable bucket where the amount sits → recoveries; if already paid, participant `RECEIVABLE` → recoveries |
| Offset | participant `AVAILABLE` → participant `RECEIVABLE` |
| Write-off | write-off expense → participant `RECEIVABLE` |

A test-mode environment journals only test events. **No journal ever records
bank custody, a mailed check, or a cleared check that did not happen** (Contract
§31.5).

---

## 8. Holds, reserves, holdbacks, and release (Contract §31.3)

### 8.1 Settlement Policy

A versioned **Settlement Policy** (DRAFT → ACTIVE → RETIRED, one active
version, entitlement-governed — the `CommercialPolicy` / `RiskPolicy` pattern):

| Field | Meaning |
| --- | --- |
| `holdPeriod` | Duration from payment capture confirmation |
| `reserveBasisPoints`, `reservePeriod` | Share of each payable withheld, and its own release time |
| `releaseConditions` | The closed set required (below) |
| `minimumDisbursementMinorUnits` | Smallest check |
| `staleCheckPeriod` | When an uncashed check is stale |
| `payoutMethodPolicy` | Reference to the payout-method policy version (§9.2) |

Values are not set by G1 (D5).

### 8.2 Binding

When a payable is created, the active Settlement Policy version is bound to it
with a frozen schedule (`holdUntil`, reserve portion, reserve release time). A
later policy version applies only to later payables. Changing an existing
schedule is a governed, attributable act, never an edit.

### 8.3 Release conditions

Evaluated from authoritative records at release time; all must hold:

- the hold period has elapsed;
- processor funds for the sale are available (reconciled, §11);
- no open dispute on the sale (existing rule);
- no unresolved refund request or return on the sale;
- no active `payout:receive` restriction or participant suspension (existing
  rule);
- no fraud or risk hold;
- no unresolved reconciliation finding on the sale;
- the reserve has been applied.

**Hold expiry alone never releases.** Release is computed and recorded as a
journal; it moves no money. It is invoked by an operator or a bounded job, and
is never an autonomous disbursement.

### 8.4 Holdbacks

A holdback is a separately authorized act: amount, payee, reason, authority,
effective period, release conditions, evidence, and a lift act. It never changes
historical retail or wholesale economics.

---

## 9. Payee records and disbursement (Contract §31.4–§31.5)

### 9.1 Payee record

A restricted-access record per participant: legal payee name; entity type;
taxpayer identification status (W-9 received, TIN-match result, backup
withholding); mailing-address versions with an approval act each; sanctions
screening result and date; verification evidence. Address changes are new
versions and may carry a policy cooling-off period. **A delivered or cashed
check is never evidence that the address or identity is valid.**

This collides with the privacy rule of
[`PAYMENT_PROVIDER_ONBOARDING_AND_ACTIVATION.md`](PAYMENT_PROVIDER_ONBOARDING_AND_ACTIVATION.md)
§5, which forbade storing legal names, addresses, tax IDs, and bank details
because Stripe held them. That rule is superseded for payee records (G1-14); the
required controls are in
[`CONTRACT_REQUIREMENTS_REGISTER.md`](CONTRACT_REQUIREMENTS_REGISTER.md) §F.

### 9.2 Check lifecycle

```
PROPOSED → APPROVED → ISSUED → MAILED → CLEARED (= PAID)
             │          │        ├→ RETURNED_UNDELIVERABLE → back to AVAILABLE; address flagged
             │          │        ├→ STOP_REQUESTED → STOPPED → back to AVAILABLE
             │          │        ├→ STALE (policy period) → back to AVAILABLE / unclaimed property
             │          │        └→ REPORTED_LOST → STOPPED → replacement (new check, linked)
             │          └→ VOIDED → back to AVAILABLE
             └→ REJECTED
```

- **Proposed** from `AVAILABLE` balances at or above the minimum, with payee
  record complete and no blocking restriction.
- **Approved** by an entitled operator; preparer and approver should be
  different people (the existing separation-of-duties pattern), as policy sets.
- **Issued** records the check number, amount, drawing bank account, and a
  snapshot of payee and address.
- **Mailed** is an operator assertion of an act; it proves nothing about the
  recipient.
- **Cleared** only from bank evidence (§11). Only then is the
  `ProceedsObligation` `PAID`.
- A replacement is issued only after the original is stopped or voided.

### 9.3 ACH qualification lifecycle (later; not in launch)

```
NOT_ELIGIBLE → APPLIED → VERIFYING → QUALIFIED → SUSPENDED ⇄ QUALIFIED
                                          └→ REVOKED
```

Qualification requires every criterion in the bound payout-method policy
version (for example tenure, cleared-check history, bank-ownership verification,
risk standing) **and** an operator act. A bank-account change forces
re-verification and may carry a cooling-off period. ACH returns, notifications of
change, and settlement come from authoritative provider evidence. Checks remain
the fallback.

---

## 10. Refunds, disputes, and recovery (Contract §22–§27)

- Monacado refunds the Buyer and answers disputes. The retail, tax, processor,
  and accounting consequences are recorded against the snapshot.
- **Participant payables are not erased by a refund or chargeback.** A reduction
  is a separate **recovery event** with a contractual basis (D4), recorded as
  its own journal with the agreement clause, actor, and evidence.
- An open dispute may hold the affected payables (existing rule); a hold is not
  a recovery.
- Partial refunds and partial disputes are required future capability; today
  only full reversals exist.
- The processor dispute fee is a Monacado expense (Contract §27) and must be
  journaled; today it is read and dropped.
- The Monacado Chargeback Fee (Contract §25.2) is unchanged; its compatibility
  with pillar 3 is for legal review (D9).
- **Divergence of existing code:** `recordFullReversalInTx` reverses Seller and
  Promoter obligations automatically on every full refund and chargeback
  (superseded Contract §25.1 text). It runs only in Stripe TEST and has never
  affected a real obligation. Its replacement waits on D4 (Contract §34).

---

## 11. Reconciliation (Contract §31.6)

| Leg | Compares | Evidence needed (future) |
| --- | --- | --- |
| 1 | Stripe charges, fees, refunds, disputes ↔ processor accounts | Stripe balance transactions captured per event |
| 2 | Stripe payouts ↔ bank deposits | Stripe payout objects; bank statement lines |
| 3 | Ledger obligations ↔ snapshots and `ProceedsObligation` | Internal |
| 4 | Checks issued ↔ checks cleared | Bank cleared-items or positive-pay file |
| 5 | ACH ↔ bank / provider settlement (later) | Provider settlement and return files |
| 6 | Tax payable ↔ remittance | Filing and payment confirmations |

Each run records findings (matched, missing, mismatched, unexpected) with a
governed resolution. The existing local reconciliation services (refund,
dispute, tax) follow this pattern and are reused.

---

## 12. Stripe Connect retirement (Contract §31.7)

| Component | Disposition | Phase |
| --- | --- | --- |
| Buyer Checkout, Stripe Tax, refund adapter, dispute intake, webhook, `STRIPE_MODES = ["TEST"]` | **Keep** | — |
| Payment-readiness gate in activation approval (`evaluateActivationApproval`) | Replace with Monacado underwriting / commerce approval | 1.46B |
| Product activation readiness (`PAYMENT_NOT_READY`) and `ProductActivation.basisPaymentEnabledSince` (NOT NULL) | Replace basis; new migration | 1.46B |
| Offer, Storefront, promoted-Listing (`PROMOTER_READINESS_BLOCKERS`), and capability evaluators reading payment readiness | Remove the payment term | 1.46B |
| `RiskPolicy.requireSellerPaymentReadiness`; bootstrap sets it `true` | Retire the flag (new policy version or schema change) | 1.46B |
| Phase 1.46A `operator:payment-register` / `-onboarding-link` / `-sync`, `participant:payment-account`, `PAYMENT_*` readiness acts, `/account` payment step | Remove from the unpushed 1.46A work | 1.46A Revision |
| `stripe-connect-account-adapter.ts`, `participant-payment-onboarding-service.ts`, `payment-account-service.ts`, `payment-account.ts` contracts | Remove | 1.46B |
| `ParticipantPaymentAccount`, `ParticipantPaymentRequirementRow` tables | Remove after verifying zero rows and no dependency; needs `DROP` (D11) | 1.46B or later |
| `ParticipantProfile.payoutConfigurationComplete` (self-asserted section) | Re-scope to payee-record readiness or remove | 1.46B / T3a |
| Test fixtures seeding readiness (`seller-commerce-fixture.ts` and ~15 suites) | Rewrite | 1.46B |

Applied migration files are never edited.

---

## 13. Test mode

The first promoted sale stays in Stripe test mode. It proves checkout, payment
confirmation, snapshot, and obligation recording. Obligations stay `PENDING` (or
`HELD` once a ledger exists). **No bank custody, check issuance, mailing,
clearing, or ACH event is simulated as completed**, and no test journal is
described as a settled or disbursed transaction (Contract §32).

---

## 14. What this document does not decide

The open decisions of the Contract Appendix (D1 is resolved by G1-D1, D12 by
G1-C, D13, D14, D16 by G1-M, and D18 by the 2026-12-04 ruling): the seller-direct price locus; final-price
adjustment governance; recovery grounds; capsule availability (D15); the TEST
sale ordering (D17); territories and
military addresses (D19); Risk Policy content (D20); risk-evidence retention and
vendor (D21); Buyer-facing shipping adjustment authority (D23); mixed profile
shipping allocation on partial refunds (D26; D24 and D25 resolved by G1-S
final rulings); Settlement Policy values; the
Model B packaging / handling compensation basis (D6 residual; D22 resolved by
G1-S); the bona fide sale
instant; Buyer return-policy authority; the Chargeback Fee under pillar 3; the
underwriting process; and the removal path for Connect tables.
