# Monacado Merchant-of-Record Business Model

> **G1-S (2026-11-06, corrected 2026-11-09).** §H is refined by Contract
> §20.10–§20.14: Sellers set shipping rules in a versioned profile, with
> independent Product choices for how an item ships and how its shipping is
> charged; Monacado builds pricing groups and planned shipments; the Seller's
> Model A compensation is its fee policy's charge, not its label cost;
> Monacado's Buyer-facing charge is distinct and any difference is Monacado's.
> Shipping stays outside the wholesale and commission bases.

> **Authority status (Documentation Governance 2B).** Remains **governing
> detail** for the Merchant-of-Record commercial model and transaction economics
> ([`DOCUMENT_AUTHORITY.md`](DOCUMENT_AUTHORITY.md) §3). Where it conflicts with
> [`MONACADO_PROJECT_CONTRACT.md`](MONACADO_PROJECT_CONTRACT.md), **the Contract
> controls.** Known superseded topic: **§I (returns, refunds, and chargebacks —
> "not designed here")** is now governed by Contract §22–§27. The §B retention
> figure is current **versioned** commercial policy (Contract §17). The body
> below is not yet reconciled.
>
> **Governance G1.** Updated under §L for changes to settlement architecture,
> tax treatment, shipping treatment, and fulfillment responsibility. Monacado
> is an independent retailer with four pillars (Contract §17.1). The
> "applicable commercial retail price" below is the **Seller-defined** price set
> under Contract §15; Monacado's final Buyer price never changes the acquisition
> amount or any participant's economics (§17.2–§17.3, G1-1). Shipping (§H), tax
> (§G), fulfillment (§F), and settlement (§D "Deferred") are elaborated by
> Contract §20.1, §21–§21.2, §31 and
> [`RETAIL_COMMERCE_AND_SETTLEMENT_ARCHITECTURE.md`](RETAIL_COMMERCE_AND_SETTLEMENT_ARCHITECTURE.md).
> **G1-D1 (2026-11-05):** Promoters have no pricing authority; the
> "applicable commercial retail price" is the **Seller-defined** price, and §D
> is rewritten accordingly (Seller `W − C`, Promoter `C`, Monacado `F − W`).

**Status:** authoritative commercial and operational architecture reference.

This document is not developer documentation. It is the governing description of
how Monacado transacts commercially, written to be read by regulatory, tax,
audit, investor-diligence, payment-processor underwriting, card-network review,
legal, and engineering audiences.

It describes **Monacado's own commercial architecture**. Where a comparable
industry model exists, it is noted as commercial precedent only. **No claim of
legal or regulatory equivalence to any other operator is made or implied.** The
formal architecture is the **Monacado MoR wholesale-acquisition model**.

---

## A. Monacado's role

Monacado operates as:

- **the retailer** in the buyer-facing transaction;
- **the Merchant of Record (MoR)** for that transaction;
- **the buyer's commercial counterparty** — the buyer purchases from Monacado;
- **the operator of the wholesale-acquisition model** described below.

Monacado is not modelled as an agent collecting a fee on someone else's sale. It
acquires the item and resells it. That distinction drives everything that
follows, and it is why there is no separate "platform fee" anywhere in the
economics.

This document describes commercial architecture. It does not constitute legal,
tax, or regulatory advice, and it makes no guarantee about how any authority will
characterise the arrangement.

---

## B. Current wholesale-acquisition policy

The current standard policy:

> **Monacado standard wholesale acquisition amount = 92.5% of the applicable
> commercial retail price − $1.00**

Stated as retained economics — the same arrangement seen from the other side:

> **Monacado retained amount = 7.5% of the applicable commercial retail price
> + $1.00**

Worked example:

| | Amount |
| --- | --- |
| Commercial retail price | $100.00 |
| Monacado retained amount (7.5% + $1.00) | $8.50 |
| **Wholesale acquisition amount** | **$91.50** |

**This is the current standard policy, not a permanent rule.** It is:

- **versioned** — every calculation records the `policyId` and `policyVersion`
  it was produced under, so a historical transaction remains reproducible after
  the policy changes;
- **supplied to calculations**, never embedded in them — no rate or fixed amount
  is compiled into the Listing source model, and an automated test enforces that;
- **changeable by Monacado** as a commercial decision;
- **replaceable per transaction** by a different or risk-adjusted policy through
  `0M.R` (§J).

Arithmetic is integer minor units with deterministic half-up rounding to the
minor unit. No floating-point money is used anywhere.

---

## C. Seller-direct transaction

A seller places their own product in their own storefront and sets the price.

```
buyer pays commercial retail price          R
Monacado retains                            retained(R)
Monacado acquires the item for              A = R − retained(R)
seller receives                             A
```

At the current standard policy and $100.00: Monacado retains $8.50 and the
seller receives $91.50.

### Seller-only temporary sales

A seller may schedule a temporary sale on their own direct listing: a lower
price, a start instant, and an end instant. During that window the **sale price
becomes the commercial retail basis**; outside it, the ordinary price does. The
ordinary price is never overwritten — it is what the listing returns to.

Timing is UTC, with the start **inclusive** and the end **exclusive**, so two
consecutive sales cannot both be active for the instant they touch.

A seller's sale is **isolated**. It does not change any wholesale term, does not
create a new Offer version, does not alter any promoted listing's economics, and
creates no acknowledgement, review, or notification obligation toward a promoter.

---

## D. Promoted transaction

> **Rewritten by Governance G1-D1 (2026-11-05).** The earlier text of this
> section — a Promoter-controlled retail price, a "promoter retail spread"
> (`acquisition − offer wholesale`), two-component Promoter compensation
> described as a "settled commercial ruling", and two differently named
> "wholesale" amounts — is **superseded** and is historical only (commit history
> before `G1-D1`; Contract Appendix). It is no longer a rule.

A Promoter markets another party's Product under the Seller's Offer. **The
Promoter has no pricing authority** (Contract §15).

**Roles**

| Party | Role |
| --- | --- |
| Buyer | purchases from Monacado |
| Monacado | retailer and Merchant of Record; sets the final retail price; acquires at the moment of sale |
| Seller (creator) | sets the normal and authorized promotional price and the Offer terms, including the commission; supplies the Product |
| Promoter | presents and markets the Product under an `APPROVED` Promotion Authorization and an accepted Offer package; earns the commission |

**Economics** — `P` the Seller-defined applicable price bound by the governing
Offer version, `F` Monacado's final retail price (`F = P` unless Monacado acts):

```
W  = P − retained(P)              wholesale acquisition price (§B)
C  = commission(Offer version)    fixed, or a percentage of W_ref recorded on the
                                  Offer version (D18, resolved 2026-12-04);
                                  frozen per version; ≤ W at commitment

sellerNetProceeds    = W − C
promoterCompensation = C
monacadoGrossSpread  = F − W
```

The identity holds exactly:

```
sellerNetProceeds + promoterCompensation + monacadoGrossSpread = F
```

Worked example — Seller-defined price $100.00, commission 10% on `W_ref`, the
wholesale amount when the Offer version was authored ($91.50; D18 as ruled),
current standard policy:

| | `F` = $100.00 | `F` = $95.00 (Monacado discount) |
| --- | --- | --- |
| Wholesale acquisition `W` | $91.50 | $91.50 |
| Commission `C` (10% of `W`) | $9.15 | $9.15 |
| Seller net (`W − C`) | $82.35 | $82.35 |
| Promoter compensation | $9.15 | $9.15 |
| Monacado spread (`F − W`) | $8.50 | $3.50 |
| **Total** | **$100.00** | **$95.00** |

### One wholesale amount

There is one wholesale figure: the **wholesale acquisition price `W`**, derived
from the Seller-defined price under the versioned commercial policy. The Seller
does not enter a separate wholesale price; it sets the price and the
commission. Under G1-C (Contract §20.4) `W` is resolved
when an item is committed to a cart, from the wholesale agreement then in force
(platform default or Seller-specific), and frozen on that commitment; the Offer
version does not freeze it.

### Promoter compensation

- Promoter compensation **is** the Seller-authorized commission `C`, fixed by
  the governing Offer version on the basis it states — never from Monacado's
  retail price, never from any Promoter act, and **never changed by a wholesale
  change** (G1-M, Contract §18, §20.4).
- The Seller funds it out of `W`. It is not a second cost on top of `W`, and
  Monacado's retention is taken once: promotion does not change Monacado's
  spread.
- Monacado's final-price adjustment changes only Monacado's spread.

### Constraints

- `W ≥ 0` and `0 ≤ C ≤ W`. Both are checked when the Seller authors the Offer
  terms; there is no Promoter-side price viability.
- A promoted Listing binds to **one exact Offer version** through the accepted
  package. A material change (price, wholesale, or commission) is uncovered
  until the Promoter **explicitly accepts** the new version. Acknowledgement
  alone never reactivates.

### Deferred

Settlement mechanics — *when* and *how* each party is actually paid, in what
order, on what schedule, and against what ledger — were not established by the
pre-G1 contracts. **Governance G1** now governs them: Contract §31.1–§31.7 and
[`RETAIL_COMMERCE_AND_SETTLEMENT_ARCHITECTURE.md`](RETAIL_COMMERCE_AND_SETTLEMENT_ARCHITECTURE.md)
(Monacado's own Stripe account, a double-entry ledger, versioned holds and
reserves, mailed checks first, ACH later; none of it built). This document
still describes what each party is economically entitled to per sale, not the
payment operation.

---

## E. Digital goods

Under the MoR relationship, digital products are acquired by Monacado at the
moment of sale on the same terms and delivered to the buyer under Monacado's
retail relationship. Delivery mechanics, entitlement, licensing, and access
control are not designed or implemented in the current phase.

---

## F. Physical goods — JIT Monacado Inventory

For eligible shipped physical goods, Monacado uses **JIT Monacado Inventory**:

> **Just-In-Time economic inventory acquisition with direct supplier
> fulfillment.**

```
buyer purchases from Monacado
  → Monacado acts as retailer and Merchant of Record
  → Monacado economically acquires the product at the time of sale under the
    applicable wholesale-acquisition policy
  → the seller / manufacturer / supplier fulfills directly to the buyer on
    Monacado's behalf
```

Key clarifications:

- Monacado **need not warehouse** the product.
- Monacado **need not take physical possession** of it.
- **Commercial acquisition and physical custody are distinct concepts.**
  Acquisition is an economic event at the moment of sale; custody is a logistics
  arrangement. JIT inventory means the former, never the latter.
- The seller or manufacturer remains the **fulfillment party** unless a different
  fulfillment arrangement is defined later.
- **Shipping is not part of the wholesale-acquisition basis** (§G/§H).

The **same standard policy** applies to eligible physical goods — 92.5% − $1.00
unless a different versioned policy is supplied. There is deliberately **no
separate physical-goods rate**, and the source model has no product-kind or
fulfillment-type input through which one could be selected.

No inventory, fulfillment, shipping, tracking, or warehouse system is implemented
in the current phase.

---

## G. Taxes

Acting as Merchant of Record creates transaction-tax responsibilities that sit
with Monacado rather than with the seller. Those responsibilities will be
discharged by a later tax and compliance architecture (`0M.T`); no tax engine
exists today.

Recorded now as binding architectural boundaries:

- Applicable tax is **added or included at checkout**, per the eventual tax
  architecture.
- Tax is **outside** the wholesale-acquisition basis. It does not increase
  Monacado's retained percentage or fixed economics.
- Tax is **outside** commission and promoter-margin bases.
- Customer tax and location evidence is **private operational data**. It does not
  become public capsule content.

---

## H. Shipping

- Shipping may be charged separately from the commercial price.
- Actual shipping cost may depend on fulfillment details known only at
  fulfillment time.
- Shipping is **outside** the wholesale-acquisition basis and outside commission
  and promoter-margin bases.
- A future Order and fulfillment architecture will snapshot the shipping charged
  and the fulfillment evidence for each transaction.

The checkout decomposition, for the avoidance of doubt:

```
checkout total = commercial price + applicable tax + shipping + permitted pass-through
```

Only **commercial price** is the economic base for retention, acquisition,
commission, and margin.

---

## I. Returns, refunds, and chargebacks

As Merchant of Record, Monacado is the party to the buyer's payment
relationship, and therefore the party to returns, refunds, and chargebacks.

These require a transaction-accounting policy covering at minimum: reversal of
retained amounts, recovery from seller and promoter economics, partial refunds,
post-fulfillment returns of physical goods, and chargeback representment
evidence.

**That policy is not designed here.** It belongs to `0M.T`.

---

## J. Risk

**0M.R — Risk Management and Commercial Controls** is the phase that owns
risk-adjusted commercial controls.

0M.R may supply a **higher, lower, or otherwise different effective
wholesale-acquisition policy** for a given transaction, participant, or product
class, through the same versioned policy input the economics already consume. It
may also add controls beyond pricing.

Nothing beyond that relationship is designed or enumerated here. Risk
classifications and the evidence behind them are **private operational data** and
must never become public capsule facts.

---

## K. Authority and privacy

- **Authoritative database records are transactional truth.** Every commercial
  fact above lives in a governed relational record.
- **Capsules are one-way semantic projections.** A capsule never supplies,
  repairs, or overrides a transactional record, and never writes back.
- **Private payment, risk, tax, underwriting, profile, and fulfillment-contract
  data does not become public capsule content.**
- **This document is operational and commercial governance documentation. It is
  not a capsule** and is not published as marketplace semantics.

---

## L. Governance

**Material changes to any of the following require a corresponding update to this
document — and to the applicable architecture decisions — before or together with
implementation:**

- the Merchant-of-Record role;
- the wholesale-acquisition formula;
- the fee or retention basis;
- seller or promoter economic responsibility;
- the JIT Monacado Inventory model;
- tax treatment;
- shipping treatment;
- fulfillment responsibility;
- settlement architecture;
- risk-policy application.

A change to any of these that reaches code without reaching this document is a
defect, not an implementation detail. This is the record that regulatory, tax,
audit, underwriting, and diligence review will be conducted against.

---

## Reference

- [`LISTING_SOURCE_MODEL.md`](LISTING_SOURCE_MODEL.md) — where these economics are encoded
- [`AUTHORITATIVE_OFFER_SOURCE_MODEL.md`](AUTHORITATIVE_OFFER_SOURCE_MODEL.md) — Offer wholesale price and seller-funded commission
- [`AUTHORITATIVE_STOREFRONT_SOURCE_MODEL.md`](AUTHORITATIVE_STOREFRONT_SOURCE_MODEL.md)
- [`TRANSACTIONAL_TRUTH_AND_CAPSULE_PROJECTION_ADR.md`](TRANSACTIONAL_TRUTH_AND_CAPSULE_PROJECTION_ADR.md)
- [`CDD_ARCHITECTURE_DECISIONS.md`](CDD_ARCHITECTURE_DECISIONS.md) — binding ADR
- [`POST_0E7_MARKETPLACE_ROADMAP.md`](POST_0E7_MARKETPLACE_ROADMAP.md) — `0M.R`, `0M.T`
