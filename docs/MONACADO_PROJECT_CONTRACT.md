# Monacado Project Contract

**Status:** canonical. The highest-authority statement of Monacado's business,
economic, authority, lifecycle, and compliance rules.
**Installed:** Documentation Governance 2A, against `main` at `e717985`
(Phase 1.36 accepted in Production).
**Amended:** Governance G1 — authoritative retail commerce, settlement, and
disbursement (owner product decision of 2026-11-04), against local `8a7ccf4`
with Production at `affd0fb`; Governance G1-D1 — final Promoter pricing
authority (owner ruling of 2026-11-05), against local `48019a2`; and Governance
G1-C — cart lifetime and commercial commitment, resolving D12 (owner ruling of
2026-11-05), against local `056b8b4`; and Governance G1-M — consolidated
multi-item commerce, geographic and currency eligibility, network-origin risk,
and commercial authority, resolving D13, D14, and D16 (owner ruling of
2026-11-05), against local `02fb8d0`; and Governance G1-S — Seller shipping
profiles and automatic fulfillment bundling, resolving D22 and narrowing D6
(owner ruling of 2026-11-06), against local `d8b560f`, corrected to separate
physical shipments from shipping-fee aggregation (owner ruling of 2026-11-09),
against local `e9da75e`, and finalized (owner ruling of 2026-11-11: origin
default, Product-line semantics, D24 and D25 resolved), against local
`817fad6`; and the D18 ruling — percentage-commission basis is reference
wholesale (owner ruling of 2026-12-04), against local `d71bdd8`. Rulings and
the sections they amend are listed in the Appendix.
**Companion:** [`DOCUMENT_AUTHORITY.md`](DOCUMENT_AUTHORITY.md) classifies every
other document under this Contract.

This Contract states **rules**. It does not describe implementation, and it does
not claim that any rule is already enforced. Where a rule is not yet built, it is
recorded in §34 as a gap — never as a softer rule.

Section references below (`§n`) are to this Contract unless another document is
named. "Versioned commercial policy" means a governed, versioned, database-backed
policy record (see §28), never a constant compiled into code or written here.

---

## Part I — Authority

### §1 Document authority

Authority, highest first:

1. **This Contract** — `MONACADO_PROJECT_CONTRACT.md`.
2. **Binding architecture ADRs** —
   [`CDD_ARCHITECTURE_DECISIONS.md`](CDD_ARCHITECTURE_DECISIONS.md) and
   [`TRANSACTIONAL_TRUTH_AND_CAPSULE_PROJECTION_ADR.md`](TRANSACTIONAL_TRUTH_AND_CAPSULE_PROJECTION_ADR.md).
3. **Governing domain documents explicitly incorporated by this Contract** — the
   documents classified GOVERNING DETAIL in
   [`DOCUMENT_AUTHORITY.md`](DOCUMENT_AUTHORITY.md), each for its named domain
   only.
4. **Implementation specs and executable contracts** — phase specs, and the
   typed contracts, schema, and tests that encode them.
5. **Roadmap and status** —
   [`POST_0E7_MARKETPLACE_ROADMAP.md`](POST_0E7_MARKETPLACE_ROADMAP.md) and track
   status records.
6. **Historical phase records and commit history.**
7. **Original Thesis and CDD source documents** —
   `Monacado_New_Thesis_and_Initial_Site_Map.docx` and
   `Capsule_Driven_Development_Intro_Cover.docx` — product-origin and conceptual
   history, authoritative only where a higher level explicitly incorporates them.

Rules of authority:

- **Recency alone confers no authority.** A newer document at a lower level does
  not override an older one at a higher level.
- **Code and database prove implementation state, not policy authority.** That the
  system does something does not make it the rule; that it does not yet do
  something does not repeal the rule.
- **A lower level may refine a higher level but never contradict it.** A
  contradiction in a lower document is a defect in that document.
- **An unresolved conflict between documents at the same level is a STOP.** It is
  surfaced for an explicit ruling and is not resolved by the implementer.
- **The Thesis is no longer the current governing commercial model.** Where the
  Thesis and this Contract differ, this Contract governs. The binding ADRs remain
  binding on their own authority; their historical citations of the Thesis do not
  restore it as commercial authority.
- **The CDD Intro is conceptual history** wherever the ADRs or this Contract
  scope or supersede it (in particular, capsule canonicality is scoped by ADR §12
  and §2 below).

### §2 Contract amendment

- A change to any consequential **business, economic, authority, lifecycle, or
  compliance** rule requires reconciliation of this Contract, or of the
  incorporated governing detail document for that domain, before or together with
  the implementation that relies on it.
- **Code changes alone never amend policy.** A rule that reaches code without
  reaching the governing documents is a defect.
- **Incomplete implementation never silently amends this Contract.** An unbuilt
  rule remains a rule; it is recorded as a gap (§34).
- Code is **not** changed merely to match a lower-authority document that is
  stale against this Contract. The stale document is reconciled instead.

---

## Part II — Architecture

### §3 Transactional truth and capsule projection

- **The database is the sole source of transactional and business truth** —
  every business fact, authority, lifecycle state, immutable source version,
  audit record, and publication obligation.
- **Capsules are deterministic one-way projections** of selected authoritative
  truth: authoritative record → source version → mapping → capsule projection →
  publication.
- **Capsules never write back, never create authority, and never create
  provenance.** A capsule never supplies, repairs, or overrides a transactional
  record.
- **Product, Storefront, Listing, and Offer are separate concepts** with separate
  records and separate authorities. None may be collapsed into another. Product
  lifecycle (§9.1), Seller-controlled resale availability (§9.3), and Promotion
  Authorization (§16.1) are likewise separate from each other and from these.
- **Internal IDs, application refs, and AgentNet IDs are separate identities.**
  An internal ID is never an application ref; neither is ever an AgentNet
  identity.
- **Publication failure never reverses a marketplace transaction.** A completed
  sale, refund, or other transactional fact is unaffected by whether any capsule
  about it was published.

---

## Part III — Identity and participants

### §4 Private marketplace identity

**Private marketplace identity** consists of:

- an authenticated **Monacado Account**;
- a **verified email address** on that Account;
- a declared **first name**;
- a declared **last name**;
- the corresponding stable **MarketplaceParticipant** identity.

**Only the email address is verified.** The declared name is **not**
KYC-verified, and private marketplace identity implies **no KYC and no
independent identity verification** of any kind.

**Declared names are private.** The declared first and last names, the Account
name, the email address, and internal identifiers are **never shown to another
participant**. Wherever one participant is identified to another, it is
identified by its **mName** (§5.1) only.

Private marketplace identity is **sufficient for governed private drafting.**

An eligible **Seller** may, under private marketplace identity:

- create private Products;
- create draft Offers;
- create one included private Storefront, if desired (§11);
- create and manage other permitted draft marketplace state.

An eligible **Promoter** may, under private marketplace identity:

- create one included private Storefront, if desired (§11);
- prepare permitted private promoter state.

Private drafting **does not require** Monacado underwriting and commerce
approval (§5), payout eligibility (§31.4), or public AgentNet identity.

### §5 Public marketplace identity

**Public marketplace identity** requires:

1. private marketplace identity (§4);
2. successful **Monacado underwriting and commerce approval** — a governed,
   attributable Monacado decision (G1-14). Seller and Promoter Stripe accounts,
   Stripe underwriting, and provider payment readiness are **not** required
   (§31.7). The identity, business-verification, and sanctions-screening
   process behind the decision is an external dependency (§32);
3. the applicable Monacado activation and readiness gates.

**Payout eligibility is independent of commerce activation** (§31.4). An
activated participant that cannot yet be paid accrues payables that are held,
never erased (§31).

For a **Seller**, public marketplace identity permits binding to a governed
public **Creator** identity where appropriate. For a **Promoter**, it permits
binding to a governed public **Promoter** identity.

Public marketplace identity is required before:

- public commercial activation;
- active promotional Offer availability;
- public AgentNet identity publication;
- creation of more than one Storefront (§11);
- any other governed public or commercial exposure that requires underwriting.

#### §5.1 mName

The **mName** is the **Monacado-assigned marketplace name** of a
MarketplaceParticipant — the only identity one participant sees of another.

- **Assigned, never chosen.** Monacado issues it; a participant does not select,
  propose, or edit it. There is no self-service rename.
- **Non-personal.** It is drawn at random and is never derived from a declared
  name, Account name, email address, or internal identifier.
- **Globally unique and immutable.** One mName per participant, held by no
  other participant, case-insensitively. No participant self-service or
  ordinary operation changes, clears, or reassigns it.
- **Issued atomically when the MarketplaceParticipant is first created** — in
  the same transaction, so every newly created participant receives exactly one
  mName and none exists without one. It is marketplace identity, not commerce
  readiness: it is not issued or gated by activation, Monacado underwriting, or
  payout eligibility, which remain independent, so preparatory acts that may
  precede commerce readiness (§16.1) can identify the participant.
- **A missing mName is an invariant violation** for any participant created
  under this rule. The refusal for a missing mName (§16.1) is a defensive
  integrity check for participants created before this rule or for abnormal
  data — never a step a participant completes. There is no participant
  self-service path to create, choose, or change an mName.
- **One per participant, across roles and Storefronts.** A participant holding
  both roles has one mName; a participant's Storefronts (§11) do not each carry
  their own.
- It is **not** a verified identity and implies no KYC (§4).

### §6 Automated and bot participants

- Bot-operated Sellers and Promoters use **the same participant model** as
  human-operated participants.
- **Automation creates no separate authority class.**
- A bot does **not** bypass verified-email identity, Monacado underwriting and
  commerce approval, payout eligibility, Storefront rules, publication rules, or
  commercial policy.
- **A bot acts through an accountable MarketplaceParticipant**, which bears every
  obligation the participant would bear if it acted directly.

### §7 Activation, email, and support contacts

- **Drafting is more permissive than live commerce.** Private marketplace identity
  allows private drafting; public or commercial exposure requires the applicable
  activation and readiness gates.
- **Account email verification and support-contact verification are distinct
  facts** with distinct subjects: the first proves control of the login address,
  the second proves a participant's buyer-facing support address.
- Only email control is verified; the declared name is not KYC (§4).
- The older participant-profile email-verification marker
  (`ParticipantProfile.emailVerifiedAt`) is a **legacy / deprecation candidate**
  unless a distinct purpose for it is found and recorded.
- **Products, Listings, and Offers do not create redundant verification facts.**
  Verification lives on the Account and on the support contact, once each.

### §8 Restrictions, suspension, and closure

- **Restrictions are capability-specific.** A restriction removes a named
  capability and nothing else.
- **Suspension is broader** than any single restriction.
- **Participant `CLOSED` is owner-initiated.**
- **Monacado enforces through restriction and suspension**, not closure.
- Future **administrative termination** requires a separate, explicit design.
- Reconsideration and reversal of any restriction or suspension must remain
  **governed and auditable**.

#### §8.1 Authorized markets and currency (G1-M)

- **The initial authorized market is the United States.** At launch only
  US-based Sellers, US-based Promoters, US Buyer transactions, authorized US
  shipping origins, and authorized US shipping destinations are permitted. There
  are **no international retail sales and no cross-border participant
  activity.**
- **Digital Products remain subject to US Buyer eligibility** even when no
  shipping address is needed.
- **US territories, possessions, and military addresses (APO / FPO / DPO) are
  not implicitly authorized.** Each requires explicit policy treatment (D19);
  until ruled, none is authorized.
- **USD is the only authorized currency.** Every retail price, wholesale amount,
  commission, shipping charge, tax, Order, settlement obligation, and
  disbursement is in USD. **No currency conversion is authorized.**
- Currency is always **explicit**: an ISO 4217 code with integer minor units on
  every monetary record. Code must not assume that every future transaction is
  USD; USD-only is enforced as policy, not as an implicit default.
- Eligibility is governed by a versioned, database-backed **Market Eligibility
  Policy** that names the permitted countries, participant types, shipping
  origins, destinations, and currencies (§28). No value is compiled into code
  as the authority.
- **Expansion** to another market or currency requires an explicit owner ruling
  and documented readiness in legal and regulatory compliance, tax, payment
  processing, participant identity and underwriting, shipping and fulfillment,
  customer care, fraud prevention, financial settlement, and, where needed,
  foreign-exchange operations. **A provider's support for a country or currency
  never by itself authorizes it.** No international capability is built now.
- Geographic eligibility is evaluated so that **no unauthorized international
  transaction can reach a successful checkout** (§20.5).

#### §8.2 Network-origin evidence (G1-M)

- Monacado captures and evaluates the **public client IP address visible to its
  trusted application infrastructure**, using trusted-proxy and forwarded-header
  configuration. **An arbitrary client-supplied IP header is never trusted.** The
  observation and its source are preserved as evidence.
- **IP geolocation** (provider-neutral) assesses the likely country of network
  origin, interpreted with its confidence and provenance. **A US-geolocated IP
  does not prove that a person is in the United States**, and an IP address is
  never the tax jurisdiction (§21).
- Available indicators of **commercial VPNs, public and residential proxies,
  Tor exit nodes, hosting / datacenter networks, and other anonymizing
  services** are evaluated, preserving signal type, source, confidence, and
  observation time.
- Where network-origin evidence is obscured or insufficient, Monacado may
  require **supplementary network-origin verification**, such as a
  browser-supported UDP / STUN technique or another technically appropriate
  method. A probe is **disclosed**, uses only authorized browser capabilities,
  never circumvents browser privacy protections, and is never undisclosed device
  fingerprinting. **A probe result never conclusively establishes physical
  location.**
- **A failed or unavailable secondary probe is a suspect risk signal** —
  timeout, network blocking, client refusal, unsupported functionality,
  technical failure, or inconsistent results, each distinguished where it can be
  determined reliably. It may raise assessed risk and lead to verification,
  review, or denial. It is **not** proof of fraud or of foreign location.
  **Monacado is not obliged to authorize a sensitive action when evidence its
  policy requires cannot be obtained.** No rule treats unavailable probe evidence
  as automatically neutral.
- Network evidence is evaluated **together with** billing country, shipping
  destination, participant residence or business eligibility, identity
  verification, payment-risk information, account history, and other compliance
  evidence. **A US-issued card alone does not establish US eligibility.**

#### §8.3 Action-specific Risk Policies (G1-M)

- Risk decisions are made by **deterministic, versioned Risk Policies** (§28)
  for the specific requested action. The outcomes are **`ALLOW`, `VERIFY`,
  `REVIEW`, and `DENY`**.
- Policies may differ by action: browsing, account registration, cart creation,
  Add to Cart, checkout, Seller activation, Promoter activation, sensitive
  profile changes, mailing-address changes, and financial disbursement
  operations. **The same signal may suffice for browsing and not for checkout or
  activation.** A secondary probe is not a prerequisite for browsing unless the
  governing policy says so.
- **Cart interaction.** Commercial terms are frozen at Add to Cart (§20.3).
  Network-risk eligibility may be re-evaluated at checkout; a later refusal may
  prevent checkout but **never changes the frozen wholesale amount, Seller
  compensation, Promoter commission, or Monacado margin**, and never changes the
  cart's expiration (§20.2).
- Confidential fraud rules and private commercial information are **never
  disclosed to Buyers**; refusals are neutral in public and specific in the
  record (§20.7).

#### §8.4 Risk evidence, privacy, and retention (G1-M)

Every material risk decision preserves, as applicable: the requested action;
the observed public IP and its trusted source; the geolocation result; the
anonymizer signals; the secondary probe outcome; the intelligence provider and
version; observation timestamps; confidence and reason codes; the effective
Risk Policy version; the decision; and the required verification or review
outcome. Personal and network data are protected by least-privilege access,
governed retention, privacy disclosure, and appropriate security controls.
**Sensitive evidence is not retained indefinitely**; retention periods are
governed policy (D21). No risk vendor is selected by this Contract.

---

## Part IV — Catalog, placement, and offers

### §9 Products

A **Product** represents the item being sold — its identity and semantic content,
under its creator's authority.

**Product semantic truth does not own:**

- buyer-facing retail price — the final price is Monacado's, and the
  Seller-defined price is a Seller commercial term, not semantic content (§15);
- promoter commission (§16);
- payment data;
- Storefront placement (§13);
- transaction economics (§17–§19).

For a Seller-shipped Product, the Seller's shipping rules live in the Seller's
versioned **shipping profile** (§20.10, G1-S), not in each Product. The Product
carries only its **shipping attributes** — unit shipping weight where a rule
needs it, its shipping exception class (§20.11), and any ship-from override —
which are Seller-authored fulfillment facts. Neither the profile nor the
Product owns the **transaction-specific shipping amount**, which is transaction
economics calculated per shipping pricing group at checkout and frozen on the Order
/ transaction snapshot (§20.12–§20.13). Detail:
[`PRODUCT_COMPLETENESS_PROFILE.md`](PRODUCT_COMPLETENESS_PROFILE.md) §5.1.

**Seller KYC and underwriting are gates on activation, not Product content.**
Underwriting is Monacado's (§5), never a payment provider's.

#### §9.1 Product lifecycle

| State | Meaning |
| --- | --- |
| `INCOMPLETE` | The Product is under construction: one or more required Product elements are missing. It **cannot participate in commerce.** |
| `COMPLETE` | The required Product definition is complete, but the Product is **not yet commercially eligible** because one or more external readiness gates remain unsatisfied — for example Seller underwriting / approval or another applicable commerce-readiness gate. |
| `ACTIVE` | The Product is complete and **commercially eligible to participate in commerce.** |
| `SUSPENDED` | A **Monacado-controlled administrative commerce block.** |

`ACTIVE` does **not** mean:

- that the Product is currently merchandised in a Storefront;
- that a promotional Offer currently exists;
- that the Product is currently being sold or promoted.

Because `INCOMPLETE` and `COMPLETE` Products cannot participate in commerce,
**any commerce in a Product — seller-direct or promoted — requires Product
lifecycle `ACTIVE`.**

`SUSPENDED`:

- is imposed by Monacado for governed reasons, including fraud, excessive refunds
  or chargebacks, regulatory or compliance review, safety concerns, or other
  governed enforcement;
- **blocks commerce in the Product**;
- **does not rewrite historical Product state or historical transactions**;
- is **reversible through governed administrative action.**

**Product completeness is derived, never declared.** Whether a Product is
`INCOMPLETE` or content-complete is determined from its **authoritative Product
facts** against the applicable **governed, versioned Product-completeness
requirements**. It is not a Seller-set boolean or a manual declaration, and a
Product **cannot become `COMPLETE` merely because a user requests it** while
required Product facts are missing. The exact required elements may be defined in
governing Product detail and may evolve through governed, versioned rules. They
are defined in [`PRODUCT_COMPLETENESS_PROFILE.md`](PRODUCT_COMPLETENESS_PROFILE.md),
incorporated here as governing detail for Product completeness (initial profile
`PRODUCT_COMPLETENESS_V1`).

**Lifecycle transitions driven by changed facts:**

| Change | Transition | Effect |
| --- | --- | --- |
| Required Product content becomes incomplete | `ACTIVE` or `COMPLETE` → `INCOMPLETE` | **Commerce must stop.** |
| Product content stays complete, but Seller / public-marketplace readiness is lost | `ACTIVE` → `COMPLETE` | **Commerce must stop.** |
| Readiness is later restored on a `COMPLETE` Product | **none** — stays `COMPLETE` | Activation becomes **permissible**; the Seller must **explicitly activate** again (§9.2). |
| Monacado lifts a suspension — itself a **governed administrative action** | `SUSPENDED` → **re-evaluated** against current facts, never blindly restored | see **Suspension reinstatement** below |

**Historical Product source versions remain unchanged** by every transition.

**Suspension reinstatement.** Lifting a Monacado Product suspension **must not
create `ACTIVE` authority that did not exist before the suspension.**

| Facts at reinstatement | Result |
| --- | --- |
| Current Product content is incomplete | `INCOMPLETE` |
| Content complete, but the Product was **not `ACTIVE` immediately before suspension** | `COMPLETE` |
| Content complete, but **current readiness is not satisfied** | `COMPLETE` |
| The Product was **`ACTIVE` immediately before suspension**, current content is complete, **and** all current activation / readiness requirements are satisfied | `ACTIVE` |

- A Product that was `COMPLETE` before suspension **remains `COMPLETE`** after
  the suspension is lifted, even if readiness is now satisfied. It still requires
  the explicit Seller activation act (§9.2) before becoming `ACTIVE`.
- **Seller activation may create `ACTIVE` commercial authority. Monacado
  suspension reinstatement may restore previously existing `ACTIVE` authority,
  but may never create it for the first time.**

#### §9.2 Product activation

Product activation is the **upstream commercial-readiness transition** to
`ACTIVE`. A Product may become `ACTIVE` only when:

1. its **Product completeness requirements** are satisfied;
2. the Seller has the applicable **public marketplace identity and readiness**
   (§5);
3. any **Product-specific readiness gates** are satisfied.

**Activation is an explicit act.** Meeting these requirements makes activation
**permissible**; it never silently activates the Product.

- **Initial `COMPLETE` → `ACTIVE` requires an explicit, governed Seller
  activation act.**
- An `ACTIVE` Product that fell to `COMPLETE` because Seller / public-marketplace
  readiness was lost **does not return to `ACTIVE` when readiness is restored.**
  The Seller must explicitly activate it again.
- Lifting a Monacado suspension follows §9.1's governed reinstatement rule
  instead, which may restore `ACTIVE` only where it existed immediately before
  the suspension.

**Storefront ownership and Storefront state are not prerequisites** for Product
activation (§11).

#### §9.3 Seller-controlled resale availability

A Product carries a **Seller-controlled resale-availability state** for the
third-party promotion / resale channel, separate from its lifecycle:

| State | Meaning |
| --- | --- |
| `NOT_OFFERED` | The Seller has not made the Product available for third-party resale. |
| `AVAILABLE` | The Seller currently permits the Product to participate in the third-party promotion / resale channel, **subject to Offer and Promotion Authorization rules** (§16). |
| `PAUSED` | The Seller has **temporarily** stopped third-party resale availability. Existing Promotion Authorizations may remain recorded; **no new promoted commerce may occur while paused.** Resuming may make still-valid approvals effective again without reapplication, unless another governing rule requires it. |
| `WITHDRAWN` | The Seller has **intentionally ended** resale availability indefinitely or permanently. Historical Offers, approvals, Listings, and Orders remain preserved. Re-opening a withdrawn Product requires governed future handling and is not defined here. |

- **`resaleAvailability = AVAILABLE` is the authoritative Seller-controlled fact
  that the Product is open to third-party resale.** It **supersedes the Product
  `promotable` fact**, which is **retired** as a governing requirement; existing
  implementation use of `promotable` is a legacy gap (§34).
- **A Seller may set `resaleAvailability = AVAILABLE` only when Product lifecycle
  = `ACTIVE`** (§9.1). Offers may be drafted before Product activation; third-party
  resale availability may not become `AVAILABLE` until the Product itself is
  `ACTIVE`.
- **Product lifecycle and resale availability are independent state axes.** A
  lifecycle change — to `COMPLETE`, `INCOMPLETE`, or `SUSPENDED`, or back to
  `ACTIVE` — **never automatically rewrites `resaleAvailability`.** The Seller's
  recorded choice (`NOT_OFFERED`, `AVAILABLE`, `PAUSED`, or `WITHDRAWN`) is
  preserved unless the Seller changes it or a separate governed rule does.
  - While the Product is not `ACTIVE`, commerce stops because of the lifecycle
    gate (§9.1), whatever `resaleAvailability` says.
  - When the Product becomes `ACTIVE` again, the preserved resale-availability
    state becomes effective again, subject to every other commerce gate.
  - The `ACTIVE`-only rule above governs the Seller **setting** `AVAILABLE`; it
    does not reset a preserved `AVAILABLE` when the lifecycle later moves.
- **Product-level resale availability does not authorize any particular
  Promoter** (§16.1).
- Seller-controlled `PAUSED` and `WITHDRAWN` are **distinct from**
  Monacado-controlled Product `SUSPENDED` (§9.1). Neither is used as, or recorded
  as, the other.

### §10 Product library capacity

Seller Product libraries are **capacity-controlled.** This **replaces** the
earlier rule that a Seller may hold an unlimited number of Products.

| Tier | Product library capacity |
| --- | --- |
| **FREE** | up to **100** Products |
| **POWER SELLER** | up to **250** Products |
| **ENTERPRISE** | **251+** Products |

Rules:

- **The thresholds above are governing marketplace rules.**
- **Prices and rates are not part of this Contract.** Power Seller and Enterprise
  pricing is governed by versioned commercial policy.
- Monacado may change pricing **prospectively** as market, infrastructure,
  support, or commercial conditions change.
- Monacado may use **negotiated, discounted, promotional, category-specific,
  volume-based, or seller-specific pricing** at its discretion. **Seller-specific
  rates are permitted.**
- **Historical obligations are never silently rewritten** by a later pricing
  change.
- A Seller **may not exceed** the capacity of its effective tier without a
  higher-capacity entitlement or an Enterprise arrangement.
- **Each Product aggregate counts once**, regardless of how many source versions
  it has. Immutable Product versions do not consume additional Product slots.
- Counting of terminal or purged Products may be governed later by explicit
  policy. **No additional exclusion is defined now.**
- Product library capacity is **separate** from Storefront entitlement (§11),
  wholesale catalog capacity (§12), and Listing capacity (§13).

### §11 Storefronts

- A Storefront is **optional for a Seller.** Product authority and Offer
  authority do **not** depend on Storefront ownership. A Seller may operate
  wholesale-only with no Storefront (§12).
- **Storefront independence.** None of the following requires a Storefront:
  - Product activation (§9.2);
  - Seller-controlled resale availability (§9.3);
  - Offer activation (§16);
  - Promotion Authorization (§16.1).

  **Storefront merchandising is downstream and optional.**
- **One private Storefront is included** for an eligible participant under private
  marketplace identity. The first Storefront is an **entitlement, not an
  automatically created object.**
- **More than one Storefront requires all of:**
  1. public marketplace identity (§5);
  2. the applicable **paid additional-Storefront entitlement**.

  Provider payment readiness is no longer a prerequisite (G1-14, §31.7).
- Storefront entitlement is **separate** from Product library capacity (§10) and
  **separate** from Listing capacity (§13).

### §12 Wholesale-only Sellers and wholesale catalog capacity

**Seller modes.** A Seller may operate as **retail-only, wholesale-only, or
hybrid.**

- A wholesale-only Seller does **not** need a Storefront.
- Private marketplace identity is sufficient to create Products and draft Offers.
- An Offer may **not** become actively available for third-party promotion until
  the Seller has public marketplace identity (§5) and satisfies the applicable
  readiness gates.
- Wholesale participation that can generate commercial obligations **requires
  successful underwriting**.

**Wholesale catalog capacity** is a commercial control **separate** from Product
library capacity. Three entitlement systems exist, and none implies another:

| Control | Governs |
| --- | --- |
| **Product library capacity** (§10) | how many Products a Seller may maintain |
| **Wholesale catalog capacity** | how many Products / Offers may be **actively exposed for third-party promotion** |
| **Storefront Listing capacity** (§13) | how many **ACTIVE** Listings a Storefront may contain |

- The wholesale catalog pricing and allowance schedule is **versioned commercial
  policy**. **This Contract defines no quantity and no price for it.**
- An **ACTIVE promotional Offer** is treated as the commercial trigger for
  consuming wholesale catalog capacity, unless later governing policy refines that
  rule.

### §13 Listings and Storefront Listing capacity

- A **Listing** is the placement of **one Product in one Storefront.**
- A Product may appear in **multiple Storefronts.**
- **At most one current Listing** exists per Product + Storefront pair.
- **Five ACTIVE Listings are included per Storefront.**
- **DRAFT Listings consume zero** active Listing capacity.
- **Seller-direct and promoted ACTIVE Listings count equally.**
- Additional ACTIVE Listing capacity is a **separate future paid entitlement.**
- Product library tier does **not** increase Listing capacity.
- A paid Storefront entitlement does **not** increase Listing capacity unless
  future policy explicitly bundles them.

### §14 Seller-direct versus promoted; promoted Listing eligibility

**Classification is by economic principal, not role label.** A Listing is
seller-direct when the Product creator's economic principal is the Storefront
owner's economic principal, and promoted otherwise.

- A Seller **cannot earn promoter economics on its own Product** through another
  role, another account, or another Storefront.
- **Economic-principal resolution across accounts is required before promoter
  self-service is launch-ready.**

A **promoted Listing** may transact only when **promoted-commerce eligibility
(§16.3)** holds in full.

**Product lifecycle, Seller resale availability, Offer eligibility, and
Promotion Authorization are separate requirements.** None implies another.

### §15 Price authority

**Final ruling D1 (G1-D1).** Promoters have **no pricing authority** and promote
Products only under the Seller's established commercial terms. Monacado holds
**exclusive** final retail pricing authority as retailer and Merchant of Record.
This supersedes every earlier rule that let a Promoter establish or change a
retail price (Governance 2A ruling M as to promoted prices; §18 before G1-D1;
[`MONACADO_MOR_BUSINESS_MODEL.md`](MONACADO_MOR_BUSINESS_MODEL.md) §D before
G1-D1; [`LISTING_SOURCE_MODEL.md`](LISTING_SOURCE_MODEL.md) §5, §6, §8).

**The Seller** establishes, in its authoritative Product and Offer records:

- the **normal price**;
- any **authorized promotional price**;
- the applicable **Offer terms**, including **Promoter compensation**;
- the other contractual conditions of promotion.

Together the normal or authorized promotional price is the **Seller-defined
price** — the basis of the wholesale acquisition price (§17.2).

- **Seller-direct.** The Seller sets the price of its own placement. A private
  seller-direct **draft may be unpriced**; an unpriced seller-direct Listing
  **cannot become commercially `ACTIVE`**. Whether that price lives on the
  Product record or the seller-direct Listing is open (D2, narrowed).
- **Promoted.** A promoted Listing **carries no price**. It **inherits** the
  Seller-defined price and all commercial economics from the **exact governing
  Offer version** (§16): the standing version binds the normal price, and a
  promotional version binds the authorized promotional price. Price, wholesale
  acquisition price, and commission are therefore one accepted package (§16,
  §19).

**The Promoter** may discover eligible Products, request and hold Promotion
Authorization (§16.1), accept the Offer package (§16), create promotional
presentation and marketing content, publish approved promoted Listings, and earn
the compensation the Seller's terms establish. **The Promoter may not:**

- set a retail price, or change the Seller's price;
- propose a different price as a binding commercial term;
- create a discount the Seller has not authorized;
- modify wholesale economics or commission terms;
- establish any additional pricing spread;
- override Monacado's final retail price.

No Promoter price-proposal mechanism exists or is to be built.

**Monacado** alone has final authority over the retail price offered to Buyers
(§17.1):

- Monacado ordinarily adopts the Seller-defined normal or promotional price as
  the **final retail price**.
- Monacado may independently raise or lower the final retail price. **Any
  resulting margin increase or decrease belongs entirely to Monacado.**
- A Monacado adjustment is a **governed, attributable Monacado act bound to the
  Order**. It never rewrites the Seller-defined price, never changes a source
  version, and **never changes Seller or Promoter compensation** (§17.3).
- Monacado never automatically changes a Seller-defined price.
- **No autonomous retail repricing engine is authorized** (G1-M).

Still open (§34, Appendix): **D2** — the seller-direct price locus; **D3** — who
may make a final-price adjustment, within what limits, and with what
disclosure (none may be made until ruled). **D12 is resolved by G1-C:** the
cart item commitment, not the Offer version, freezes the wholesale agreement and
Commercial Policy version (§20.4).

### §16 Offer authority

- An **Offer** is the **Seller-controlled upstream commercial terms** for a
  Product.
- **The Seller-defined price for promoted commerce, availability, commission,
  and Offer lifecycle belong to the Offer** (G1-D1). The Seller sets the price
  and the commission. The wholesale acquisition price is **not** an Offer term:
  it is derived from the Offer's price under the wholesale agreement in force
  when an item is committed to a cart (§17.2, §20.4; G1-C), and is never a
  separately entered Seller figure.
- A promoted Listing **binds an accepted Offer version** — one exact immutable
  version, not "the current Offer".
- **A Promoter accepts the Offer's commercial package, all or nothing**
  (Phase 1.44): the exact current standing version **{S}** when no promotion is
  scheduled or running, or **{S, P}** — S together with the exact promotional
  version P built on it — while P is scheduled or running. There is no act that
  accepts S alone while a promotion is pending, and none that accepts P without
  S; accepting {S, P} includes accepting S. **Approval (§16.1) is permission,
  never acceptance.** New acceptance requires the Promoter's current
  authorization `APPROVED`, Product `ACTIVE`, resale `AVAILABLE` or `PAUSED`
  (a pause blocks commerce, not assent), and the Offer `ACTIVE`. Monacado
  presents the exact terms and never characterizes promotional terms relative
  to the standard ones.
- The Offer answers: **"What commercial terms govern permitted third-party resale
  of this Product?"** It contains the Seller-defined price, the derived wholesale
  acquisition price, the commission, lifecycle / availability terms, and other
  governed promotional economics. **A promoted Listing takes all of them from the
  Offer and supplies none** (§15). The wholesale acquisition price is resolved
  at the cart commitment (§20.4).
- **An Offer does not by itself authorize any particular Promoter.** Offer
  availability does not authorize every Promoter.
- **Product resale availability and Offer lifecycle / availability are separate.**
  Product `resaleAvailability` (§9.3) is the Seller's **Product-wide
  third-party-resale switch**; Offer lifecycle / availability governs **whether a
  particular set of resale commercial terms is currently usable.** Promoted
  commerce requires **both** — `resaleAvailability = AVAILABLE` **and** an eligible
  `ACTIVE` promotional Offer (§16.3). **Neither substitutes for the other.**

#### §16.1 Promotion Authorization

**Promotion Authorization** is a first-class governed relationship among one
**Seller**, one **Product**, and one **Promoter**. It records whether that
Seller permits that Promoter to promote / resell that Product.

| State | Meaning |
| --- | --- |
| `REQUESTED` | The Promoter has requested permission to promote / resell the Product. |
| `APPROVED` | The Seller has **explicitly approved** that Promoter for the Product. |
| `DENIED` | The Seller rejected the request. |
| `REVOKED` | The Seller previously approved the Promoter and later withdrew approval. |
| `CANCELLED` | The Promoter withdrew its own request or participation. |

- **Only `APPROVED` authorizes promoted commerce.**
- Authorization is **Promoter-specific**. Product `SUSPENDED` (§9.1) is **never**
  a substitute for revoking one Promoter, and Product-wide `PAUSED` / `WITHDRAWN`
  (§9.3) is never a substitute for it either.
- Promotion Authorization does **not** require a Storefront (§11).

**Who may act:**

| Act | Requires |
| --- | --- |
| **Request** (→ `REQUESTED`) | an authenticated Promoter with **private marketplace identity** (§4), an **mName** (§5.1), and the **PROMOTER role** |
| **Approve, deny, revoke** (→ `APPROVED` / `DENIED` / `REVOKED`) | **Seller authority over the Product** |

- **Promotion Authorization may precede commerce readiness.** It is preparatory
  Seller permission, not permission to transact. A Seller with authority over the
  Product may `APPROVE` or `DENY` a valid request — and any party may `REQUEST`,
  `CANCEL`, or `REVOKE` within its own authority — **while the Product is not
  `ACTIVE` or not `AVAILABLE`**, unless another existing authority rule
  independently requires otherwise. For example, Promoters may request and
  receive approval for a `COMPLETE` Product before launch, and approvals may
  remain, or new governed approvals be established, while the Product is `PAUSED`.
- The Seller sees a requesting or approved Promoter **by its mName only** (§4,
  §5.1).
- A Promoter does **not** need full public-marketplace readiness merely to request
  or receive Seller approval. **Actual promoted commerce still requires** the
  Promoter to satisfy the public / commercial eligibility gates of §16.3.

**Re-requesting.** After `DENIED`, `CANCELLED`, or `REVOKED`, a **later new
`REQUESTED` authorization is permitted.**

- **History is preserved**; the earlier authorization record is not rewritten.
- The old authorization is **never silently restored.**
- The Seller must **explicitly `APPROVE` the new request.**
- Future policy may rate-limit or otherwise constrain repeated requests.

#### §16.2 Seller control

The Seller must be able to:

- see **pending Promoter requests** for a Product;
- **approve** a Promoter;
- **deny** a Promoter;
- know **which Promoters are currently approved** for the Product;
- **revoke one Promoter** without affecting unrelated Promoters;
- **pause or withdraw** Product-wide resale availability (§9.3) independently of
  Promoter-specific approvals.

#### §16.3 Promoted-commerce eligibility

A promoted transaction requires, **at minimum, all of**:

1. Product lifecycle = **`ACTIVE`** (§9.1);
2. Seller-controlled resale availability = **`AVAILABLE`** (§9.3);
3. an **eligible `ACTIVE` promotional Offer** (§16);
4. Promotion Authorization = **`APPROVED`** for the **specific Promoter** (§16.1);
5. the **Promoter itself commercially eligible**;
6. Seller and Promoter are **distinct governed economic principals** (§14);
7. the Promoter has **accepted the material Offer terms** (§19) — under its
   current authorization, an acceptance covering exactly the terms in force:
   the standing version S in force is covered by any accepted package naming S;
   a promotional version P in force only by an accepted {S, P};
8. **all other applicable readiness gates.**

A promoted transaction is priced **only** from the governing Offer version
(and any Monacado final-price act, §15). **A Promoter-entered price is never a
commercial input** to checkout, the Order, or the transaction snapshot
(G1-D1).

**Product-level resale availability does not automatically authorize every
Promoter, and neither does Offer availability.**

#### §16.4 Revocation and pause effects

**Revoking one Promoter** (`APPROVED → REVOKED`):

- historical Orders remain unchanged;
- historical Listing and source versions remain preserved;
- that Promoter may **not create new sellable configurations** for the Product;
- any **currently sellable promoted commerce that depends on that authorization
  must stop transacting**;
- **other approved Promoters are unaffected.**

**Pausing resale availability** (`AVAILABLE → PAUSED`):

- **promoted commerce for that Product must stop transacting**;
- Promotion Authorization records **may remain `APPROVED`**;
- historical Orders and versions remain unchanged;
- resuming availability may make still-valid approvals effective again.

---

## Part V — Economics

### §17 Merchant of Record and independent retailer

- **Monacado is the retailer and Merchant of Record.** The Buyer purchases from
  Monacado.
- **Monacado is an independent retailer** that purchases inventory from Sellers
  and sells it to Buyers. It is **not** an intermediary that collects payments
  on behalf of Sellers and redistributes them (G1-2). Every governing document
  and implementation must support that commercial substance.
- **Seller and Promoter amounts are commercial obligations of Monacado**, not
  pass-through Buyer funds (§17.5).
- The **current standard retention model is 7.5% + $1.00 of the Seller-defined price**
  (§15, §17.2). This is **versioned commercial policy**, not an immutable
  Contract constant; future policy may change it **prospectively**.
- **Tax and shipping are excluded** from fee and commission bases unless future
  policy explicitly changes that.
- **Retailer status must be supported by actual contracts and operations**, not
  by declaration. Nothing in this repository asserts that Monacado's retailer
  status, accounting treatment, licensing position, or processor arrangement has
  been approved by any external party (§32).

Detail: [`MONACADO_MOR_BUSINESS_MODEL.md`](MONACADO_MOR_BUSINESS_MODEL.md)
(wholesale-acquisition and per-sale economics) and
[`RETAIL_COMMERCE_AND_SETTLEMENT_ARCHITECTURE.md`](RETAIL_COMMERCE_AND_SETTLEMENT_ARCHITECTURE.md)
(retailer pillars, shipping, tax accounting, payables, settlement, and
disbursement). Contractual requirements:
[`CONTRACT_REQUIREMENTS_REGISTER.md`](CONTRACT_REQUIREMENTS_REGISTER.md).

#### §17.1 The four retailer pillars

1. **Independent retail pricing authority.** Monacado has final authority over
   the price charged to the Buyer (§15). It keeps any margin it creates and bears
   any loss it accepts. Its adjustment changes neither Seller nor Promoter
   contractual economics.
2. **Just-in-time inventory acquisition and title transfer.** Monacado purchases
   Products from Sellers on a just-in-time wholesale basis. **Listing publication
   and Product activation transfer no ownership.** On a contractually defined
   bona fide sale, Monacado acquires title, or the applicable transferable resale
   rights, from the Seller before transferring them to the Buyer. The wholesale
   agreement establishes the actual sequence of title and control transfers,
   including risk of loss, digital rights, fulfillment, and reversal
   consequences. **The transfer must reflect genuine commercial control**, never
   nominal title used to support a legal characterization.
3. **Assumption of retail transaction risk.** Monacado is primarily responsible
   to Buyers and the payment ecosystem for refunds and returns, chargebacks and
   payment disputes, retail pricing losses, applicable product and delivery
   remedies, and customer-facing financial obligations. Ordinary contractual
   warranties, indemnities, and recovery rights against Sellers are permitted;
   they must not be structured or exercised so that this assumption of risk is
   merely nominal (§22, §25.1).
4. **Customer care.** Monacado is the Buyer's primary customer-service and
   commercial counterparty: purchase support, returns and refunds, complaint and
   dispute resolution, customer remedies, escalation, and service
   accountability. Sellers may perform fulfillment and specialized product
   support on Monacado's behalf; **delegation never relieves Monacado** of its
   primary Buyer obligations.

Each pillar must be **independently demonstrable** to Sellers, Promoters,
Buyers, acquiring banks, card networks and payment processors, regulators, and
auditors, from contracts, application controls, transaction records, and audit
evidence (§17.6). **Retailer status is never represented as established by a
contractual label alone** (G1-M).

#### §17.2 Wholesale acquisition

- The **applicable price** of a transaction is the **Seller-defined price**
  (§15) in force for it — the normal price, or the authorized promotional price
  where one governs — fixed by the exact source version bound to the cart item
  commitment (the governing Offer version for a promoted sale; §20.3). **No Promoter-selected price is
  ever the applicable price** (G1-D1). Later changes never modify completed
  transaction economics.
- Under the current standard policy:

  ```
  WHOLESALE = applicable price − retained(applicable price)
  retained  = round_half_up(applicable price × 7.5%) + $1.00
  ```

  that is, `WHOLESALE = (applicable price × 0.925) − $1.00`, with the percentage
  component rounded half-up to the minor unit. Arithmetic is integer minor units.
  The rate, the fixed amount, and the rounding rule are **versioned commercial
  policy** (or a governed Seller-specific wholesale agreement, §20.4), resolved
  when an item is committed to a cart and frozen on that commitment (§20.3);
  this Contract fixes none of them.
- **Shipping and collected tax are excluded** from the applicable price.
- **Monacado's final retail price never enters the formula** (§15).
- **Minimum price.** A price at which the wholesale amount would be negative is
  refused under that policy — never clamped, never sold at a negative wholesale
  amount. Zero is not negative.
- The formula is not changed by G1 or G1-D1; it is restated on the
  Seller-defined price. On a promoted sale it is the governed wholesale
  acquisition price `W` of §17.3.

#### §17.3 Promoter compensation and the promoted identity

**Amended by G1-D1.** The G1 text of this section preserved the Promoter
retail-spread model (Promoter compensation `(A − W) + C`, with the Promoter's
listed price as the basis). That model is **superseded**; no Promoter-created
spread exists.

- Promoter compensation derives **exclusively** from the Seller-authorized
  Offer and the accepted package under a current `APPROVED` Promotion
  Authorization (§16–§16.3, §19).
- Let `P` be the Seller-defined applicable price, `W = P − retained(P)` the
  governed wholesale acquisition price under the wholesale agreement frozen on
  the cart item commitment (§17.2, §20.4), `C` the Seller-authorized
  commission fixed by the governing Offer version under its commission method
  (§18; never by the wholesale agreement, §20.4), and
  `F` Monacado's final retail price (`F = P` unless a Monacado act sets
  otherwise, §15):

  | Figure | Seller-direct | Promoted |
  | --- | --- | --- |
  | Wholesale acquisition cost | `W` | `W` |
  | Seller net proceeds | `W` | `W − C` |
  | Promoter compensation | — | `C` |
  | Monacado gross retail spread | `F − W` | `F − W` |
  | Identity | Seller + Monacado = `F` | Seller + Promoter + Monacado = `F` |

- **The commission is funded by the Seller out of `W`.** It is never also
  charged as a cost outside `W`, and Monacado's retained amount is taken once.
  Promotion does not reduce Monacado's spread; when `F = P`, Monacado's spread
  equals `retained(P)` on both kinds of sale.
- **Validity.** `W ≥ 0` (§17.2) and `0 ≤ C ≤ W`; therefore Seller net
  proceeds and Promoter compensation are never negative. Validity is checked
  when the Seller authors the Offer terms (under the wholesale terms then in
  force) **and again at every cart commitment** (§20.3), because a prospective
  wholesale change can create a conflict; a conflict makes the Listing
  unavailable, never repriced (§20.4). There is no Promoter-side price
  viability.
- **A Monacado final-price adjustment changes only `F − W`.** `W`, `C`, and
  Seller net proceeds are unchanged.
- Four figures stay distinct and are never conflated: wholesale acquisition
  cost, Seller net proceeds, Promoter compensation, and Monacado's spread.

#### §17.4 Immutable transaction economics

Every qualifying transaction preserves, immutably: the Seller-defined price and
its governing source version (normal or promotional; the exact Offer version on
a promoted sale); the final Monacado retail
price; the economics model under which the snapshot was written (so pre-G1-D1
evidence is never reinterpreted); any Monacado price adjustment and its authority; the wholesale
acquisition amount; Seller net proceeds; Promoter compensation; the Buyer
shipping charge and Seller shipping compensation per shipping pricing group
(§20.13); provider label costs, if any;
applicable sales tax; Monacado's gross margin and its accounting components; and
the governing contracts, policies, and authorization references; and the cart
item commitments whose frozen amounts it records (§20.3, §20.5). Actual Buyer
consideration is reconciled against contractual obligations and Monacado's
resulting position. **Existing Promotion Authorization and snapshot integrity
checks are never weakened.**

#### §17.5 Commercial payables

- Monacado's obligations to Sellers and Promoters arise from **its own**
  wholesale purchase, marketing, and fulfillment agreements. They are **not**
  distributions of funds that belonged to Sellers at checkout.
- Wholesale payables, Promoter commission payables, shipping payables, taxes,
  and processor expenses are accounted for separately (§31.2).
- **Gross-versus-net revenue presentation and principal-versus-agent treatment
  are subject to professional accounting review** (§32). This Contract does not
  decide them.

#### §17.6 Retailer Authority Audit

Transaction records must support a **Retailer Authority Audit** of each sale:
the pricing decision (Seller-defined price and its source version, final price, adjustment and actor); title
acquisition (the wholesale purchase and the title or rights event the agreement
defines); the economic obligations created; the financial risk Monacado bore and
any separate recovery; and the customer-care record. The audit reads
authoritative records; it never relies on declarations.

### §18 Promoter economics

**Amended by G1-D1.** The pre-G1-D1 rules that the Promoter sets the promoted
retail price, that Promoter benefit is `acquisition − wholesale + commission`,
and that the Promoter earns a retail spread are **superseded** and are kept only
as historical provenance (Appendix).

- **Promoter compensation is the Seller-authorized commission `C`** and nothing
  else (§17.3).
- **The commission uses the compensation basis explicitly agreed in the Seller's
  Offer** (G1-M): a fixed amount, or a percentage of a basis amount stated by the
  governing Offer version. **The commission amount of an Offer version is
  determined by that Offer version alone.** It is never computed on Monacado's
  final retail price, and **it never fluctuates because Monacado changes a
  wholesale formula or agreement** (§20.4). This supersedes the G1-D1 reading
  that a percentage applies to the `W` of each sale.
- **A percentage commission is calculated on reference wholesale `W_ref`**
  (D18 resolved, 2026-12-04). `W_ref` is derived from the Offer version's
  Seller-defined price `P` under the versioned Commercial Policy applicable when
  the Seller authors that Offer version (§17.2, §28). The Offer version records
  `P`, `W_ref`, the Commercial Policy version, the commission rate, the rounding
  basis, and the calculated commission `C`.
- **`C` is frozen for the Offer version.** A later change to Monacado's final
  retail price, a later wholesale calculation, or a later Commercial Policy
  version never silently changes it. The recorded `W_ref` and policy version
  are evidence of how `C` was derived. They never govern the `W` of a cart
  commitment, which §20.4 resolves independently (D12).
- **Fixed-amount commissions remain supported.** The fixed amount is `C`.
- **Historical percentage Offer versions** that lack sufficient authoritative
  pricing evidence (`P`, `W_ref`, policy version, rounding basis, `C`) stay
  readable as history. They **cannot become newly promotable** until the Seller
  replaces them with a compliant Offer version (§19).
- A **commission cannot exceed `W`** at commitment (§20.4); a percentage cannot
  exceed 100%. At each transaction commitment the frozen `C` is compared with
  the actual applicable `W`. If `C > W`, promotion is suspended and the Seller
  notified under §20.4. **`C` is never adjusted automatically.**
- **Promoters have no pricing authority** (§15). There is no Promoter price,
  spread, margin rate, or minimum viable promoted price.
- There is **no general MAP, minimum resale price, or suggested-price
  requirement** on Monacado's final price.
- Neither a Monacado final-price adjustment nor any Promoter act changes `C`.
- **All commercial arithmetic uses integer minor units.**

### §19 Material Offer changes

- **Seller-defined price and commission changes are material** (G1-D1). A
  change to Monacado's wholesale agreement is **not** an Offer change and
  requires no Promoter reacceptance and never changes the commission (§18); it
  applies only to new cart commitments and can make a Listing unavailable
  (§20.4). Only the Seller initiates a commission change, through a new Offer
  version with the required notice and acceptance (D13 resolved by G1-M).
- A material change to Offer economics **invalidates prior Promoter acceptance.**
- The affected promoted Listing **stops selling until explicit reacceptance.**
  Acknowledgement alone never reactivates it.
- **Non-material** Offer version changes do **not** automatically invalidate
  Listings.
- The exact set of material fields must remain **explicit and testable** — an
  enumerated set, never an inferred one.
- **Coverage is per exact version** (Phase 1.44). Every new standing version
  and every new or replacement promotional version needs a new acceptance. A
  running promotion that was not accepted is **not** covered — there is no
  fallback to the standing terms during the Seller's promotional window. When a
  promotion expires or is ended early, the unchanged standing version resumes
  and an earlier {S} or {S, P} acceptance covers it with no new act. An
  acceptance belongs to one authorization cycle; a new cycle inherits none.

---

## Part VI — Transactions and post-sale

### §20 Checkout and Orders

- **Guest checkout is first-class.**
- **The Buyer never supplies authoritative economics.** Every price and amount is
  quoted from authoritative state.
- **Billing and ship-to addresses are required on every Order, including digital
  Orders.** The **ship-to address is the tax destination.**
- A purchase **preserves the applicable policy, refund policy, and effective
  support-contact evidence** in force at the time of purchase.
- **`PAID` is never rewritten.** Later refunds and disputes are separate records.
- **Commercial terms are committed when an item enters the cart** (§20.2–§20.3);
  checkout consumes those frozen terms and re-verifies only non-commercial
  requirements (§20.5). An Order and its transaction snapshot reference the cart
  item commitments that governed them (G1-C).
- **One checkout may hold many items** — multiple Products, Sellers, Promoters,
  and quantities, seller-direct and promoted together — paid by **one Buyer
  payment** (§20.8, G1-M).
- **One checkout has exactly one Buyer-designated physical shipping
  destination** (§20.9, G1-M).

#### §20.1 Shipping and fulfillment

- **Seller-defined shipping (G1-S).** **Sellers define shipping rules, not
  shipping bundles; Monacado constructs the pricing groups and planned
  shipments.** The Seller sets its shipping rules once, in a versioned
  **Seller shipping profile** (§20.10), with optional Storefront overrides and
  simple Product overrides (§20.11), choosing physical shipping requirements and fee treatment
  independently. The Seller supplies the fulfillment facts — ship-from location,
  served destinations, handling and transit times, Product weight where a rule
  needs it, and restrictions. The charge the Seller's rule produces for a
  shipping pricing group is the starting point for the Buyer's shipping charge.
  **The Seller's shipping profile, with the Product's shipping attributes, is
  the authoritative source of the Seller's shipping terms** (§9). This
  supersedes the per-Product shipping charge as the Seller's default.
- **Monacado shipping authority.** Monacado has final authority over the
  shipping charged to the Buyer. It may adopt, raise, lower, waive, or subsidize
  the Seller-defined amount, keeps any positive difference, and bears any
  negative difference against its agreed fulfillment obligations. **Its
  adjustment never silently modifies the Seller's contractual compensation.**
- **Two label models.**
  - **Model A — Seller-procured labels** (the initial operational default). The
    Seller procures and pays for its labels, packages and fulfills the
    Products, supplies shipment and tracking information where applicable, and
    meets its fulfillment commitments. Monacado owes the Seller's **shipping
    compensation** under §20.13. The Seller's actual label cost never modifies
    it in either direction unless an exception is governed explicitly.
  - **Model B — Monacado-provided labels.** Monacado buys the label through an
    integrated provider and pays the provider directly; the Seller ships with it.
    **The Seller receives no reimbursement for a label Monacado paid for.**
    Separately agreed packaging, handling, or other fulfillment compensation
    remains payable.
- **Shipping integrations are provider-neutral** and are not required for the
  initial launch. The architecture must accommodate rate quotes, origin and
  destination, weight and dimensional pricing, label purchase and generation,
  label cancellation and refund, tracking and delivery events, and carrier and
  provider reconciliation.
- **Separate authoritative records** are kept for: the Seller-defined shipping
  charge; the final Buyer shipping charge; the Seller shipping reimbursement;
  Monacado label expense; packaging / handling compensation; shipping
  adjustments; and shipping-related tax. **Duplicate compensation is prevented
  when Monacado provides the label.**
- **The fulfillment method and the contractual shipping economics are bound to
  the Order.** A later change is an auditable adjustment, never a rewrite.
- Under Model A the Seller's shipping compensation is the Seller-defined
  shipping charge its governing rule produces for the pricing group (§20.13; G1-S
  narrows D6).
- **Multi-origin shipping (G1-M).** Several Sellers may ship from different
  authorized US origins to the checkout's single destination (§20.9). The
  shipping model supports fulfillment grouping, origin-specific charges, weight,
  and fulfillment responsibility per shipment. **A multi-quantity cart is never
  assumed to need one shipment per unit.** How a Seller's rule applies across
  units and lines is set by §20.11–§20.12 (G1-S; resolves D22).

#### §20.2 Cart lifetime (G1-C)

- A **cart** has a fixed lifetime of **exactly sixty minutes** from its first
  successful instantiation. The authoritative server sets `createdAt` and
  `expiresAt = createdAt + 60 minutes`. This is a Contract rule, not a tunable
  setting.
- **Neither timestamp changes through Buyer activity.** Adding, removing, or
  re-quantifying items, revisiting the cart, or starting a new page session
  never restarts the clock.
- **Every item shares its cart's expiration.** A cart created at 10:00 expires
  at 11:00, including an item added at 10:59.
- **Expiration is enforced by the server**, against the server clock. An
  expired cart accepts no item and starts no checkout; the Buyer starts a new
  cart, with a new clock.
- **Anonymous Buyers are supported** through a guest cart identity that the
  server issues and binds securely to the Buyer's session. A cart is never
  identified by a client-chosen identifier, and one Buyer's cart is never
  reachable by another.

#### §20.3 Cart item commercial commitment (G1-C)

**Commercial eligibility is decided when Monacado authoritatively accepts an
item into the cart.** In one atomic act, the server:

1. resolves the current Seller-authored Product and Offer terms;
2. resolves the applicable wholesale agreement (§20.4) and its Commercial
   Policy version;
3. resolves the applicable Promotion Authorization and the accepted commission
   terms (promoted items);
4. verifies the Product / Listing is eligible for purchase (§16.3 for promoted
   items);
5. calculates and validates the wholesale and Promoter economics (§17.2–§17.3);
6. refuses commercially invalid terms, including `C > W` (§20.4);
7. creates an authoritative **item commercial commitment**;
8. freezes the versions, calculation inputs, and resulting amounts.

**The item is not in the cart until this act commits.** No client-supplied
price, amount, or eligibility assertion is ever an input (§20).

A commitment preserves: cart and commitment identities; Product, Seller,
Promoter, and Listing identities where applicable; the exact Seller Offer
version; the Promotion Authorization and acceptance references; the wholesale
agreement (platform default or Seller-specific) and its Commercial Policy
version; the Seller-defined price; Monacado's final retail price; the wholesale
acquisition amount; Seller net proceeds; Promoter commission; quantity and
currency; the governing Seller shipping profile version, the Product's shipping
attributes, and the governing fulfillment method where applicable (§20.6,
G1-S); its authoritative creation time and the parent cart's
expiration; and the economics model version and provenance.

**A commitment is immutable.** Any item-level commercial revision is a new
commitment; historical economics are never mutated.

**Quantities and commitment lots (G1-M; resolves D14).** Every unit in a cart is
covered by authoritative commitment evidence. A cart line may hold several
**commitment lots**, each with its own quantity and frozen economic basis:

- adding units creates a new lot evaluated under the commercial terms in force
  when those units are added; **units already committed are never repriced**;
- removing units never deletes or rewrites a lot: a removal is a recorded act
  that reduces the units eligible for purchase, applied by a deterministic
  allocation rule defined in the implementation design;
- a lot's commercial terms are unchanged while it remains valid by any later
  change to the wholesale policy, a Seller-specific wholesale agreement, the
  Seller's Offer, the Promoter commission, or Promotion Authorization
  commercial terms. New additions use newly effective terms;
- every lot expires with its parent cart unless a valid bounded checkout
  commitment already binds it (§20.5).

#### §20.4 Wholesale agreements and commission independence (G1-C; resolves D12)

- The wholesale acquisition price of a new commitment is resolved from the
  **wholesale agreement in force at the commitment instant**: a governed
  **Seller-specific wholesale agreement** where one is effective, otherwise the
  **platform-default Commercial Policy** version (§17.2, §28).
- Monacado may change the platform default or a Seller-specific agreement
  **prospectively**. A change applies only to commitments created after its
  effective time. **An existing valid commitment keeps the wholesale terms that
  governed its creation.** An Offer version therefore does **not** freeze a
  Commercial Policy version; the cart item commitment does (D12 resolved).
- **Wholesale terms and Seller–Promoter commission terms are resolved
  independently.** A wholesale change never changes a commission agreement —
  its method, rate, or fixed amount. Only the Seller initiates a revision of its
  commission terms, through the governed Offer revision process with the
  required notice and acceptance (§16, §19).
- **The commission does not follow the wholesale terms** (G1-M). Its amount is
  fixed by the governing Offer version (§18), so a wholesale change alters
  neither a fixed nor a percentage commission. This supersedes the G1-C rule
  that a percentage commission's amount follows each commitment's `W`, and
  makes D13 moot. A wholesale change never requires invalidating an unexpired
  cart commitment.
- **Wholesale / commission conflict.** If, under the wholesale terms that would
  govern a new commitment, the current commission exceeds the wholesale
  acquisition amount (`C > W`) — or the wholesale amount would be negative
  (§17.2) — the affected promoted Listing is **commercially unavailable for new
  cart additions**:
  - the Listing stays in the Promoter's Storefront, with its identity, URL,
    content, and historical authority intact; it is never overwritten or
    discarded for this reason;
  - its public presentation shows **"Unavailable"**, Add to Cart is disabled,
    and the server refuses a cart addition;
  - a new checkout without an existing valid commitment is refused;
  - **existing unexpired commitments remain valid under their frozen terms**;
  - the Seller receives a notice explaining the conflict and the commission
    revision required; the Promoter sees that Seller action is required;
  - the Buyer never sees wholesale or commission details;
  - other independently eligible Products and Listings are unaffected.

  The Seller resolves the conflict only through a new governed Offer version,
  with the required notice and acceptance (§19); eligibility is then
  re-evaluated. Purchasing eligibility returns only when every required
  authorization, notice, acceptance, commerce, compliance, and risk condition
  passes again — **a resolved conflict never restores eligibility that an
  unrelated restriction still blocks.**

  **Ruling R1 (2026-12-04).** Neither a later Commercial Policy version, a
  Seller-specific wholesale agreement, nor an operator action restores a
  commercially unavailable promoted Listing. Restoration requires a new
  compliant Seller Offer version, the required Promoter acceptance, and
  successful evaluation of every governing eligibility condition.

#### §20.5 Checkout boundary (G1-C)

- **Checkout consumes the frozen commitments.** It never recalculates the
  wholesale price or the Promoter commission from newly effective terms, and
  never silently replaces frozen Seller or Promoter terms.
- Checkout verifies: cart identity and the Buyer's authority over it; the
  integrity of each commitment; that the cart has not expired before the
  authoritative checkout commitment; quantity and currency consistency; that no
  commitment is duplicated or replayed; and every applicable non-commercial
  restriction (§20.7).
- **Checkout commitment.** A checkout commitment created authoritatively
  **before** the cart expires binds the exact cart and item commitments and has
  a **bounded payment-session validity period**. It is single-use, protected
  against replay, and never renewed. If payment completes after the cart's
  expiration but inside that authorized window, the frozen terms govern the
  sale. **An expired cart never starts a new checkout**, and there is no other
  grace period.
- **The payment window is 30 minutes** (G1-M; resolves D16), set as the payment
  session's provider expiry and recorded on the checkout commitment, subject to
  the provider's actual limits. A session is never renewed.
- **A payment that succeeds outside an authorized checkout commitment never
  silently completes a sale** — after the payment window, or against a
  cancelled or failed Order. It becomes a **durable payment exception** and
  triggers **controlled automatic refund processing** (G1-M; resolves D16). It
  never creates `PAID`. Webhook processing is idempotent; the provider is not
  left retrying indefinitely; **a refund failure remains visible and
  recoverable** until resolved.
- **Payment completion is atomic across the checkout** (§20.8): it establishes
  every Order line's financial records together, or none. There is no partially
  recorded paid Order and no orphaned participant obligation. Idempotency and
  replay protection hold per checkout and per line.
- The Order and its immutable transaction economic snapshot reference the
  governing cart item commitments, and the snapshot's amounts are those
  commitments' frozen amounts (§17.4).

#### §20.6 Shipping and tax at cart and checkout (G1-C)

- **Frozen at the commitment:** the governing Seller shipping profile version,
  the Product's shipping attributes, and the governing fulfillment method
  (§20.1). **No multi-item shipping amount is frozen at cart addition** (G1-S):
  a pricing group's charge depends on the whole cart and the destination.
- **Recalculated, never frozen, while the cart lives:** pricing groups, planned
  shipments, and
  their shipping charges, whenever contents, quantities, the destination,
  grouping, or a destination-dependent condition change (§20.12). Recalculation
  never changes frozen Product economics (price, wholesale, commission).
- **Determined and bound at checkout,** once the Buyer supplies the
  destination: destination eligibility and restrictions, the **final shipping
  quote** (§20.13), and **all sales tax** (§21). The bound quote never changes
  silently during an active payment attempt. A tax
  estimate is **never frozen at cart addition**; tax is calculated from the
  legally applicable taxable amounts, jurisdiction, and rules and is bound at
  the checkout commitment.
- A destination-dependent change at checkout never alters the frozen product
  economics (price, wholesale, commission).
- **Sales tax is attributed per Order line, and shipping per fulfillment
  pricing group** (G1-M as amended by G1-S): each physical unit of an Order
  line belongs to exactly one pricing group and one planned shipment, and a
  group's shipping charge, its components, compensation, and shipping tax are
  recorded on the group. **No shipping charge or component is allocated to
  a subset of units** without a governed allocation rule (none exists; D26). Tax is
  calculated on the actual taxable transaction, destination, and rules. Collected
  tax is a liability, never Seller or Promoter proceeds, and is separate from
  wholesale, shipping reimbursement, commission, and reserves (§21.1).

#### §20.7 Commercial versus non-commercial restrictions (G1-C)

- Frozen commercial terms **never bypass** a legal prohibition, a fraud or risk
  restriction, a compliance suspension, a product-safety restriction, confirmed
  inventory unavailability, a payment authorization or capture failure, or any
  other governing non-commercial control. These are re-checked at checkout and,
  where applicable, at payment.
- **Each block keeps its own reason.** A commercial-terms conflict, a
  non-commercial restriction, and a cart expiration are distinct, recorded
  reasons — never collapsed into one generic "unavailable" that loses the
  evidence of why purchase was blocked. Public presentation may show one
  neutral word; the records do not.

#### §20.8 Multi-item cart and multi-line Orders (G1-M)

- **From initial launch** a cart and a checkout support multiple Products,
  multiple Sellers, multiple Promoters, multiple quantities, and seller-direct
  and promoted items together, in **one combined Buyer checkout** and **one
  payment**. The one-item, quantity-one restriction recommended under D14 is
  **rejected**; multi-item capability is not a later enhancement.
- An Order may have **many lines**. Each line preserves its Seller, Product,
  Listing, Promoter (if any), quantity, frozen retail price, wholesale
  acquisition amount, commission, Seller net proceeds, shipping and tax
  attribution, governing commercial versions, and the cart commitment lots it
  consumes (§20.3).
- **Commercial commitments and financial obligations are line-level and
  independent.** Each line's Seller and Promoter obligations arise from that
  line alone; the identity of §17.3 holds per line.

#### §20.9 One shipping destination per checkout (G1-M)

- A checkout has **exactly one Buyer-designated physical shipping
  destination.** Multiple Sellers, origins, and fulfillment shipments are
  permitted; every physical shipment goes to that destination.
- **No Product, Order line, Seller, or Promoter may assign another destination**
  within the checkout. A Buyer who needs several destinations completes separate
  checkouts.
- Digital Products may be in the same checkout without a physical shipment;
  they remain subject to US Buyer eligibility (§8.1).
- Any earlier reading permitting several destinations in one checkout is
  superseded.

#### §20.10 Seller shipping profiles (G1-S)

- **A Seller configures shipping once.** Each Seller has one **default shipping
  profile** that applies to every Seller-shipped Product it offers, through
  every channel, unless an exception below applies. A Seller may add
  **Storefront overrides** for sales through a Storefront it owns; an override
  states only what differs and inherits the rest of the default. A Promoter's
  Storefront never selects or overrides a Seller's shipping profile.
- A profile states: the **ship-from location** (a Seller location with US city,
  state, postal code, and time zone); the **served US destinations**, as
  destination zones of US states (§8.1; territories and military addresses per
  D19); the **shipping-pricing rule** (§20.11); estimated **handling time** and
  shipping days and cutoff; estimated **transit time** per destination zone;
  optional **shipment restrictions**; where any Product uses
  `SELLER_OVERSIZED_POLICY`, an **alternate oversized rule**; and, optionally,
  an explicit election to assess its policy fee **once across eligible
  origins** (§20.12). Without that election, fees are assessed **per origin**.
- **Profiles are versioned and governed.** A profile version is immutable; a
  change creates a new version effective prospectively. A version is validated
  when authored: a rule that is incomplete, non-contiguous, or ambiguous is
  refused then, not at checkout.
- **Simple stays simple.** A Seller whose needs are met by free or flat
  shipping configures nothing more. No Seller is required to enumerate Product
  combinations, build bundles, compute charges for combinations, decide
  packaging in advance, or coordinate with other Sellers. **Any requirement to
  the contrary is superseded.**

#### §20.11 Shipping-pricing rules and Product shipping overrides (G1-S, corrected 2026-11-09)

**Rules.** All amounts are integer minor units of the Order currency; every rule
is deterministic. A rule prices one **shipping pricing group** (§20.12).

| Rule | Charge for one pricing group |
| --- | --- |
| `FREE` | Zero |
| `FLAT_PER_SELLER_ORDER` | One fixed amount, once per pricing group, regardless of units, lines, or shipments |
| `FLAT_PER_LINE` | One fixed amount per **logical Product line** in the group (Product rate only) |
| `FIXED_PER_UNIT` | A fixed amount × physical units in the group |
| `BASE_PLUS_ADDITIONAL_UNIT` | A base amount once per group + an additional amount × (units − 1) |
| `ORDER_VALUE_TIERS` | The tier matched by the group's **Seller subtotal** (profile rule only) |
| `WEIGHT_TIERS` | The tier matched by the group's aggregate shipping weight (profile rule only) |

- **Seller subtotal** is Σ (Seller-defined unit price × units) over the
  group's committed lots, at their frozen amounts (§20.3). It includes the
  Seller's promotional price where that was the governing Seller-defined price;
  it excludes tax, shipping, any Monacado retail adjustment, other Sellers'
  Products, and units outside the group — including, in the interim, the
  Seller's own independently priced (`PRODUCT_RATE`) Products, unless a future
  explicitly governed rule provides otherwise (D25 resolved). Value tiers are
  **lower-bound inclusive** ("$50 through $99.99" is `[5000, 10000)`).
- **Aggregate weight** is Σ (the Product's authoritative unit shipping weight ×
  units) over the group, in one integer canonical unit. Weight tiers are
  **upper-bound inclusive**. **A missing weight is never invented:** a Product
  governed by a weight rule without a weight is incomplete for sale (§9.1) and
  no quote is produced. No fallback weight or rate is authorized.
- A **logical Product line** is one cart line / Order line — one Listing in
  the cart — however many commitment lots hold its units (§20.3). Per-line
  charges count logical lines, **never lots**; adding units to a line never
  adds a per-line charge. The same Product reached through two Listings is two
  logical lines.
- Tiers start at zero, are contiguous, and either end in an open tier or make a
  value beyond the last tier unquotable; the authoring check enforces this.

**Two independent Product dimensions.** **Physical shipping requirements and
shipping-fee treatment are separate, independently governed fields.** Neither
implies the other. Each physical Product states both; the defaults need no
Seller action.

| Dimension | Values |
| --- | --- |
| **Physical fulfillment** (how it must ship) | `SHIPS_WITH_OTHERS` (default: may share a shipment with the Seller's compatible units from the same origin) · `SHIPS_SEPARATELY` (each unit is its own physical shipment) |
| **Fee treatment** (how its shipping is charged) | `SELLER_POLICY` (default: combined into the Seller's policy pricing group under the profile rule) · `SELLER_OVERSIZED_POLICY` (combined into the Seller's oversized group under the profile's oversized rule) · `PRODUCT_RATE` (the Product's own independent rate: `FREE`, `FIXED_PER_UNIT`, `FLAT_PER_LINE`, or `BASE_PLUS_ADDITIONAL_UNIT`, with Seller-set amounts) |
| **Handling surcharge** (optional) | A Seller-set amount per unit, added to whichever group prices the unit (the former `ADDITIONAL_HANDLING`) |

- `DIGITAL` is not a choice: it follows the Product's digital delivery mode;
  such a Product has no shipment, no group, and no shipping charge.
- A Product may also name a ship-from location other than the profile's.
- The supported combinations include: separately shipped units each charged
  (`SHIPS_SEPARATELY` + `PRODUCT_RATE` per unit); separately shipped units under
  one combined fee (`SHIPS_SEPARATELY` + `SELLER_POLICY`); Products shipped
  together under one combined fee (`SHIPS_WITH_OTHERS` + `SELLER_POLICY`);
  Product-specific per-unit, per-line, or base-plus-additional pricing
  (`PRODUCT_RATE`), whether or not the Product ships with others; and several
  independently priced groups per Seller and per cart.
- **No conflict is guessed.** Where the governing rules for a group are
  missing, conflicting, or yield no tier, Monacado **refuses to produce a final
  quote** and records why; checkout is refused for that cart until corrected.
- **Superseded (2026-11-09):** the single-valued exception class of the
  original G1-S, and its rule that each `SHIPS_SEPARATELY` unit forms its own
  fee bundle. Separate shipment never by itself creates a separate fee.

#### §20.12 Shipping pricing groups and planned shipments (G1-S, corrected 2026-11-09)

Monacado constructs, deterministically and automatically, two **distinct**
groupings of the cart's physical units. **Neither is assumed to correspond
one-to-one with the other, or with a package or label.**

- A **shipping pricing group** is the unit of charge: one Seller rule applied
  once, producing one Seller-defined shipping charge.
  - `SELLER_POLICY` units form one group per Seller, governing profile (default
    or Storefront override), and **ship-from location**. **Multiple origins
    default to independent charges per origin.** Only where the Seller's
    profile explicitly elects a combined fee are the units of all eligible
    origins (authorized US origins served under that same profile) priced as
    one group, charged once.
  - `SELLER_OVERSIZED_POLICY` units form the Seller's oversized group on the
    same keys.
  - `PRODUCT_RATE` units form one group per logical Product line.
  - **Policy versions (D24 resolved).** Every commitment lot keeps its own
    frozen shipping-profile version (and Product source version); no version is
    applied to another lot's units. Lots whose versions are **compatible** —
    identical in every term that affects the group's charge — may share a
    pricing group, which records each version it covers. Lots whose versions are
    **incompatible** form **distinct pricing groups**, each charged under its own
    version; where distinct groups would apply one logical Product line's own
    per-line or base charge more than once, Monacado instead **refuses the
    quote** (`SHIPPING_TERMS_INCOMPATIBLE`) until the cart is corrected.
- A **planned shipment** is the unit of physical fulfillment obligation: a set
  of units with one ship-from location going to the checkout's one destination.
  `SHIPS_WITH_OTHERS` units of one Seller and origin share one planned shipment,
  **whatever their fee treatment**; each `SHIPS_SEPARATELY` unit is its own.
- **Every physical unit belongs to exactly one pricing group and exactly one
  planned shipment**, recorded per Order line and commitment lot. A pricing
  group may cover several shipments, and a shipment may carry units of several
  pricing groups. Every charge is therefore attributable to its Products,
  quantities, lines, and shipments.
- **No duplication, no suppression.** A combined fee is charged once however
  many shipments it covers; an independently priced fee is charged even when
  its units share an origin or a shipment with other units.
- **Seller independence.** A group's charge depends only on that Seller's rule
  and that group's units. No Seller's charge depends on another Seller's
  prices, quantities, rules, origins, or discounts; subtotals are never combined
  across Sellers. **Every physical shipment goes to the checkout's one US
  destination** (§20.9).
- **Three separate identities.** A pricing group, a planned shipment, and an
  **actual package / label** each have their own identity and are never
  merged. Actual packages, labels, and tracking are the Seller's, recorded
  later with traceable unit membership and a link to the planned shipment;
  they may differ from the plan without changing any charge.
- **Digital lines form no group or shipment** and never change a physical
  charge. They remain subject to US Buyer eligibility (§8.1).
- If the destination is outside a profile's served destinations, the affected
  units are unquotable; checkout is refused with that reason until the Buyer
  changes the destination or removes them.

#### §20.13 Shipping compensation, Buyer charge, and the basket invoice (G1-S)

Five distinct financial facts, recorded **per pricing group** and never
interchanged:

1. the **Seller-defined shipping charge** — what the Seller's rule produces,
   with its computation components (base, per-unit, per-line, tier, handling);
2. the **Seller shipping compensation** payable — under Model A, the
   Seller-defined shipping charge (G1-S narrows D6);
3. the **Monacado Buyer-facing shipping charge** — Monacado's final shipping
   price; it equals the Seller-defined charge unless a governed Monacado
   shipping adjustment applies (D23; none is authorized);
4. **actual Seller label expenditure**, where reported per actual shipment —
   evidence only, never a payable;
5. **shipping tax** on the Buyer-facing charge (§21).

- **The Seller is compensated by its fee policy, not by its labels.** A higher
  actual label cost is not reimbursed by Monacado, and a lower one is not
  repaid by the Seller, unless an exception is governed explicitly. Shipping
  compensation is paid once per pricing group, is independent of wholesale
  economics and Promoter commission, and is never paid for a
  Monacado-provided label (Model B, §20.1).
- **Monacado's final authority never silently changes Seller compensation.**
  Any positive or negative difference between the Buyer-facing charge and the
  Seller's compensation is Monacado's. Monacado's adjustment authority, limits,
  and evidence are reserved for a governed ruling (D23); **no autonomous or
  dynamic shipping repricing engine is permitted.**
- **Basket invoice.** Before payment the Buyer sees, per Seller, each pricing
  group with: the Seller or fulfillment party; the covered Products and
  quantities; **"Ships from" city and state** for each origin of its shipments
  (the origin, never the destination); the Buyer-facing fee; and delivery
  estimates (§20.14). **A fee that covers several shipments is labeled as
  applying collectively** to them. The summary consolidates the Product
  subtotal, the shipping total (each fee counted once), and estimated or final
  tax, and **shows the final total before payment authorization**. It never
  shows wholesale amounts, Seller compensation, or Promoter commission.
- **Final quote.** The checkout commitment binds an authoritative **final
  shipping quote** — the pricing groups, planned shipments, unit memberships,
  and all amounts — computed from the bound cart and the one destination. It
  never changes during an active payment attempt; a change of destination or
  contents needs a new checkout commitment, only while the cart lives (§20.5).

#### §20.14 Delivery estimates (G1-S)

- Each planned shipment has an **estimated delivery window** where
  authoritative information suffices: the Seller's handling time, shipping days
  and cutoff in the ship-from time zone, the profile's transit estimate for the
  destination's zone, the shipping service where known, and a governed,
  versioned business-day calendar. A pricing group covering several shipments
  shows each shipment's estimate, or their overall range.
- **Never inferred from distance alone**, and never presented as guaranteed.
  Estimated and guaranteed delivery are distinct states; no guarantee is
  offered until governed (future carrier quotes may supply one).
- Where evidence is insufficient the shipment shows **"Delivery estimate
  unavailable."** An unavailable estimate does not by itself block checkout.

### §21 Tax

- **Monacado is responsible** for determining, collecting, reporting, and
  remitting applicable retail sales taxes as the retailer (G1-9).
- **Stripe Tax** is the current provider and the preferred **calculation**
  service. Ordinary Stripe Tax calculation does **not** by itself make Stripe
  responsible for filing or remittance; Monacado remains accountable for every
  tax obligation. Stripe-supported filing and remittance services, including
  integrated filing partners, may be evaluated for eventual use.
- **No third-party merchant-of-record product** that would make a provider the
  retailer instead of Monacado may be substituted.
- Tax classification is **explicit**. There are **no silent defaults.**
- Monacado accepts **no buyer exemption certificates and no VAT IDs.**
- Where governing operating policy does not permit a sale to a destination, the
  destination / tax operation **fails closed.**
- **Monacado does not invent nexus obligations.** Nexus, registration, filing, and
  remittance posture are operator-governed facts, never inferred by software.

#### §21.1 Tax accounting and remittance

- **Collected sales tax is a liability** — never Seller proceeds, Promoter
  compensation, or Monacado retail revenue.
- Dedicated tax-payable records carry: jurisdiction; taxable basis; product
  classification; shipping tax treatment; the tax calculation reference; the
  amount collected; refund adjustments; the filing period; and filing and
  remittance evidence.
- **Seller and Promoter holds and reserves never govern tax remittance.** Tax
  obligations remain **independently funded and reconcilable** (§31.6).
- **Shipping taxation follows the jurisdiction.** The actual Buyer-facing
  shipping charge of each shipping pricing group (§20.13) is the relevant charge, subject to the jurisdiction's rules on
  taxable shipping and handling. Shipping is **never assumed** taxable or
  exempt.
- Future filing / remittance integration must support registration status,
  jurisdictional filing obligations, returns and adjustments, remittance
  confirmation, reconciliation to collected funds, and audit evidence.
- **No live automatic tax filing or remittance is authorized** by documenting
  this architecture.

#### §21.2 Wholesale resale documentation

- Monacado's wholesale purchases and its retail sales are **distinct commercial
  transactions**.
- Where appropriate, Monacado maintains resale certificates or equivalent
  exemption documentation, with the evidence needed for interstate fulfillment,
  drop shipping, and digital products. **Universal wholesale tax exemption is
  never assumed.** This is separate from §21's refusal of **Buyer** exemption
  certificates.

### §22 Refunds

- Sellers maintain a **versioned refund policy.**
- **The policy in force at purchase governs** that purchase.
- A **Monacado, legal, or statutory override** is permitted.
- Under the current one-line Order model, refunds are **whole-line.** Partial
  refunds and partial disputes are explicit future requirements (§34).
- **Monacado bears the Buyer-facing refund** as retailer (§17.1). A refund
  generates the retail, tax, accounting, and recovery-assessment records against
  the transaction snapshot.
- **A Buyer refund never automatically erases a Seller or Promoter payable**
  (G1-12). A reduction of either is a **separate contractual recovery event**
  that requires a recovery basis in the governing agreement or the Seller's
  bound refund policy, and takes its amounts from the transaction snapshot. The
  grounds on which a payable is reduced are open (D4, §34).
- **Historical sale facts are not rewritten**; a refund is new evidence about a
  sale, not a correction of it.

### §23 Disputes

- As MoR, **Monacado owns the processor / network dispute relationship.**
- **Monacado always responds** where a response is available and appropriate.
- **Participants submit evidence to Monacado**, never directly to the card network.
- Each dispute **preserves**:
  - processor dispute ID;
  - processor / network reason code;
  - reason description, if available;
  - disputed amount and currency;
  - opened time;
  - response deadline;
  - Order;
  - Seller;
  - Promoter, where applicable;
  - evidence status;
  - dispute state.
- **The response deadline is operationally significant.**
- An open dispute **may hold affected proceeds** under policy.
- A **win releases** the hold.
- A **loss** that reverses the sale by chargeback triggers the **retail
  reversal and the separate participant recovery assessment** of §25.1 and,
  separately, **Monacado Chargeback Fee** policy (§25.2, §26).

### §24 Dispute reason classification

Internal responsibility categories:

| Category | Meaning |
| --- | --- |
| `SELLER_RESPONSIBILITY` | the dispute reason is attributable to the Seller |
| `PROMOTER_RESPONSIBILITY` | the dispute reason is attributable to the Promoter |
| `SHARED_COMMERCIAL_RESPONSIBILITY` | attributable to Seller and Promoter jointly |
| `MONACADO_PAYMENT_RISK` | attributable to Monacado's payment-risk position |
| `UNDETERMINED_REVIEW_REQUIRED` | not yet attributable; requires review |

Rules:

- **External provider / network reason codes are not Contract constants.**
- Monacado maintains a **versioned internal mapping** from authoritative processor
  / network reason codes to these categories. Mappings may be added later without
  amending this Contract.
- **Unmapped codes classify as `UNDETERMINED_REVIEW_REQUIRED`.**
- **Unknown or unmapped codes never automatically create Seller or Promoter
  responsibility, and never automatically allocate or assess the Monacado
  Chargeback Fee** (§25.2, §26) to the Seller or the Promoter. This rule governs
  **responsibility classification and the separate Monacado Chargeback Fee
  only.** It neither creates nor prevents a **contractual** recovery of Seller
  proceeds or Promoter compensation, which is governed separately by §25.1
  (G1-12).
- A reason code **guides review and evidence** but **does not by itself prove
  fault.**

### §25 Chargeback reversal and the Monacado Chargeback Fee

A chargeback has **three distinct financial consequences**. None determines,
substitutes for, or is netted into another.

| | Concept | What it is | What decides it |
| --- | --- | --- | --- |
| **A** | **Original transaction economic reversal / recovery** (§25.1) | Monacado's retail reversal of the sale, and any separate contractual recovery of Seller or Promoter economics | The retail reversal: the chargeback itself. A participant recovery: a contractual recovery basis (G1-12) — **not** the chargeback alone, and **not** responsibility classification alone |
| **B** | **Monacado Chargeback Fee** (§25.2, §26) | A separate, additional Monacado-imposed fee | Responsibility classification (§24) and versioned policy |
| **C** | **Provider / network dispute fee** (§27) | A separate processor / network expense charged to Monacado | Currently borne by Monacado unless future explicit policy changes that treatment |

#### §25.1 Original transaction economic reversal / recovery

**Amended by G1-12.** The Governance 2A text of this section required Monacado
to reverse or recover Seller proceeds and Promoter benefit on every chargeback,
regardless of responsibility, and stated that Monacado does not fund participant
economics on a chargeback-reversed sale. That rule made Monacado's assumption of
retail risk nominal (§17.1, pillar 3) and is **superseded**. It remains the
historical record of what Phases 1.2–1.12 implemented (§34).

If a dispute results in a chargeback that reverses the sale:

- **Monacado bears the chargeback** as retailer and records the retail, tax,
  processor, and accounting consequences.
- **A chargeback never automatically erases a Seller or Promoter payable.**
- Monacado may reduce or recover Seller proceeds or Promoter compensation only
  under a **valid contractual recovery or indemnity right** in the governing
  agreement ([`CONTRACT_REQUIREMENTS_REGISTER.md`](CONTRACT_REQUIREMENTS_REGISTER.md)).
  That recovery is a **separate, attributable contractual and accounting event**,
  never a side effect of the chargeback.
- Any recovered amount is taken from the **immutable transaction economic
  snapshot that governed the sale** and is **never recomputed** from current
  Product, Offer, Listing, or policy state.
- An open dispute may still **hold** affected payables under policy (§23,
  §31.3); a hold is not a recovery.
- **Responsibility classification alone never creates recovery liability.**
  §24's rule that an unknown code creates no automatic participant liability
  continues to govern, and the contractual recovery grounds are open (D4, §34).

#### §25.2 Monacado Chargeback Fee

- The **Monacado Chargeback Fee** (the Monacado-imposed Seller Chargeback Fee) is
  **separate** from:
  - the original transaction reversal (§25.1);
  - Seller proceeds recovery;
  - Promoter earnings recovery;
  - the processor / network dispute fee (§27).
- **Responsibility classification determines only who bears this fee.** It does
  not determine whether the original transaction economics are reversed.
- **Participant fee liability is never inferred merely from the fact that a
  chargeback occurred.**
- The fee amount is **versioned commercial policy.** No amount is a timeless
  Contract constant; a current or draft policy version may state $30.00, and
  future policy may change it **prospectively.**
- **There is no fallback fee.** If no applicable policy version exists, no fee is
  assessed.
- **No fee is assessed merely because a dispute opens.** The fee is assessed only
  according to governing policy and dispute outcome.

### §26 Monacado Chargeback Fee allocation

This section governs **only the Monacado Chargeback Fee** (§25.2). It never
alters reversal / recovery of the original transaction economics (§25.1).

**Seller-direct transaction:** the Seller bears the participant share, unless the
governing classification or policy assigns Monacado responsibility.

**Promoted transaction:** allocation follows the responsibility category (§24):

| Category | Allocation |
| --- | --- |
| `SELLER_RESPONSIBILITY` | policy may allocate all or substantially all of the participant fee to the Seller |
| `PROMOTER_RESPONSIBILITY` | policy may allocate all or substantially all of the participant fee to the Promoter |
| `SHARED_COMMERCIAL_RESPONSIBILITY` | **default pro-rata by frozen Seller and Promoter economic benefit** (below) |
| `MONACADO_PAYMENT_RISK` | policy may allocate the fee to Monacado |
| `UNDETERMINED_REVIEW_REQUIRED` | **no automatic participant fee allocation** (below) |

**`UNDETERMINED_REVIEW_REQUIRED`**, on every transaction, seller-direct included:

- the Monacado Chargeback Fee is **not automatically allocated** to the Seller or
  the Promoter;
- allocation requires review, a **governed responsibility determination**, or an
  **applicable versioned policy rule**;
- it neither creates nor prevents a contractual recovery of the original Seller
  or Promoter economics (§25.1).

**Economic benefit**, for allocation on a promoted transaction, is read from the
**same immutable transaction economic snapshot** that governed the sale — never
recomputed:

| Term | Definition | Normally, under the current model |
| --- | --- | --- |
| **Seller economic benefit** | the Seller proceeds obligation frozen in the snapshot | wholesale amount − commission |
| **Promoter economic benefit** | the Promoter benefit frozen in the snapshot | acquisition amount − wholesale amount + commission (§18) |

**`SHARED_COMMERCIAL_RESPONSIBILITY` denominator:**

```
denominator = frozen Seller economic benefit + frozen Promoter economic benefit
```

The denominator **excludes** Monacado's retained amount, tax, and shipping.

**Zero denominator.** If `SHARED_COMMERCIAL_RESPONSIBILITY` applies and the
denominator is **0**:

- automatic pro-rata allocation is **unavailable**;
- **no 50/50 or other fallback split** is invented;
- the Seller and the Promoter are **not automatically assessed**;
- allocation requires a **governed responsibility determination** or an
  **applicable versioned policy rule**;
- **if no such rule applies, Monacado bears the Monacado Chargeback Fee.**

The zero-denominator rule affects **only** the Monacado Chargeback Fee. It does
not alter reversal / recovery of the original transaction economics (§25.1).

Each allocation **preserves**:

- policy version;
- fee amount;
- Seller economic benefit;
- Promoter economic benefit;
- allocation basis;
- calculated shares;
- responsibility category;
- override reason and evidence, if any.

### §27 Provider / network dispute fee

- The processor / network dispute fee (§25, concept **C**) is **separate** from
  the original transaction reversal (§25.1) and from the Monacado Chargeback Fee
  (§25.2).
- It is **currently a Monacado operating expense**, borne by Monacado unless
  future explicit policy changes that treatment.
- **Participant liability is never inferred merely because the processor charged
  Monacado.**
- Future explicit policy may revise this treatment.

---

## Part VII — Platform governance

### §28 Policy versions

- **The Marketplace Policy is versioned.**
- **Draft text is not automatically active.** Activation is a separate governed
  act.
- Versions **1.1.0 and 1.2.0 are intermediate drafts.**
- The next intended **active** version is a **reconciled 1.3.0 or later.**
- An older version is **never activated merely to preserve sequence.**
- The **Market Eligibility Policy** (§8.1) and the action-specific **Risk
  Policies** (§8.3) are versioned, database-backed policies under the same
  discipline (G1-M).

### §29 Email transport

- **Google Workspace SMTP is the Production transport.**
- **Postmark references are historical.**
- Policy remains **provider-neutral**.
- **Bounce and complaint suppression is required before live commerce.**
- The current **SMTP-native bounce / complaint ingestion gap remains open** (§34).

### §30 AgentNet

- The **Publisher and Registrar are logically and credentially separated.**
  **Users receive neither credential.**
- **Public capsules contain governed public facts only.**
- **Private economics, Orders, payments, refunds, disputes, payouts, and Buyer
  data are not public AgentNet truth.**
- **Internal IDs and application refs are not AgentNet identities** (§3).
- **Publication receipts are evidence of a publication result**, not authority
  over marketplace truth.
- **Public Product publication requires** governed public marketplace identity
  (§5) **and** a governed public Creator identity.
- **No synthetic, placeholder, or unknown Creator Nodes.**

### §31 Digital delivery, settlement, and payouts

**Digital delivery**

- **Durable entitlement plus controlled short-lived access.** The entitlement is
  the right; an access token is transient.
- **No permanent secret URLs.**
- Current policy anticipates **five successful self-service downloads.**
- Digital delivery **remains incomplete** (§34).

**Payouts** (retained; elaborated by §31.1–§31.7, G1)

- **A payout obligation is not payout execution.**
- Payout **eligibility, holds, reserves, caps, and recovery** must be governed
  before real payouts.
- **Payout restrictions do not erase amounts owed.**

Detail:
[`RETAIL_COMMERCE_AND_SETTLEMENT_ARCHITECTURE.md`](RETAIL_COMMERCE_AND_SETTLEMENT_ARCHITECTURE.md).

#### §31.1 Payment collection

- **Stripe processes Buyer payments through Monacado's own merchant account.**
  Buyer checkout, payment confirmation, refunds, disputes, tax calculation,
  webhook handling, and the test-mode restriction are preserved.
- **Seller and Promoter Stripe Connect accounts are not required** (§31.7).
- Funds are held in a **Monacado-controlled settlement arrangement**, subject to
  legal and banking approval (§32). No custody, escrow, trust, or licensing
  characterization is asserted here.

#### §31.2 Authoritative ledger

- Settlement is governed by a future **append-only, double-entry ledger** in
  integer minor units. Every journal balances, is attributable to an
  authoritative event, and is idempotent. Balances are derived from entries.
- Independent accounts are kept for: processor balances; bank settlement cash;
  wholesale payables; Promoter commission payables; shipping payables; taxes
  payable; Monacado revenue and expenses; `HELD`, `AVAILABLE`, `RESERVE`, and
  `HOLDBACK` participant amounts; outstanding disbursements; and receivables and
  recoveries.
- **Participant buckets are ledger accounts, not bank accounts.** A bucket never
  asserts that funds sit in a separate bank account; bank and processor
  accounts are external facts reconciled against the ledger (§31.6).
- Postings take every amount from the immutable transaction snapshot (§17.4).

#### §31.3 Holds, reserves, holdbacks, and release

- **Payment capture confirmation starts the hold-period clock.**
- Hold periods, reserve rates and periods, release conditions, minimum
  disbursement amounts, and payout-method eligibility are **versioned Settlement
  Policy** (§28), bound by exact version to each payable when it is created.
  **A policy change never silently rewrites an existing obligation**; it applies
  prospectively.
- **Hold expiry alone never authorizes release.** Release requires the
  applicable refund, dispute, fraud, funding, reconciliation, reserve, and
  policy conditions.
- **Reserves** are policy-defined; **holdbacks** are separately authorized and
  case-specific. Each records its amount, reason, authority, effective period,
  release conditions, and evidence.
- Holds, reserves, and holdbacks **never change** historical retail or wholesale
  economics, and **never govern tax remittance** (§21.1).
- The policy values are not set by this Contract (D5, §34).

#### §31.4 Payout eligibility

- **Payout eligibility is independent of commerce activation** (§5).
- Disbursement requires: payee identity and applicable tax information; an
  approved mailing address (for checks); a sufficient `AVAILABLE` balance; no
  blocking restriction or suspension; reserve and holdback treatment applied;
  and a governed disbursement approval.

#### §31.5 Disbursement methods

- **Mailed check is the initial disbursement method.** Check issuance evidence,
  bank clearing reconciliation, and returned, voided, stopped, stale, lost, and
  replacement check handling are required.
- **A check is not `PAID` when issued or mailed. `PAID` requires confirmed
  clearing.**
- **Mailing a check is never conclusive proof of identity or address.**
- **ACH** becomes available only after governed qualification — which may
  include tenure, successful check history, bank-ownership verification, risk
  status, and other policy requirements. ACH settlement, returns, account
  changes, suspension, and reconciliation require authoritative provider
  evidence. **ACH is not part of the initial launch.**
- **No live disbursement** of any kind is authorized by this Contract alone
  (§32). A Stripe test-mode sale never simulates bank custody, check mailing, or
  clearing as completed events.

#### §31.6 Reconciliation

Reconciliation runs among: Stripe payment and balance transactions; processor
payouts and Monacado bank deposits; ledger obligations; check issuance and bank
clearing; future ACH transactions; and sales-tax remittance evidence.
**A discrepancy produces a finding and a governed resolution — never a silent
ledger rewrite.**

#### §31.7 Stripe Connect retirement

- The requirement for participant Stripe Connect underwriting, onboarding,
  payment-account registration, and provider payout readiness is **superseded**
  (G1-14).
- Obsolete Connect architecture is removed in later phases when verified
  Production data and dependencies show it is unused; it is not kept for
  backward compatibility alone. **Applied migration files are never rewritten**;
  obsolete Production schema is removed by new governed migrations after row
  counts and dependencies are verified.
- Buyer-facing Stripe processing, tax, refunds, disputes, and reconciliation
  evidence are preserved. Valid Phase 1.46A participant-activation work is
  preserved.

---

## Part VIII — Maturity, sequencing, and gaps

### §32 Maturity definitions

**Production deployment**

- Running on Production infrastructure and domain.
- **Does not imply real-money commerce.**

**Credible MVP**

- Controlled seed users can complete the core marketplace journey sufficiently to
  demonstrate the product.
- For the initial **Seller-direct MVP**: account / auth · Seller onboarding ·
  Product · Storefront · Listing · pricing · activation · public presentation /
  discovery · checkout / order · applicable fulfillment / delivery.
- **May use controlled or test payment rails.**
- **Promoter self-service is not required** for the earliest Seller-direct MVP
  unless explicitly added.

**Live commerce**

- **Real Buyer funds and real Seller / Promoter obligations are permitted.**
- Requires the applicable **payment, policy, tax, underwriting, capacity, payout,
  dispute, delivery, scheduling, monitoring, suppression, and compliance gates.**
- **External approval gates (G1-17).** Before the applicable live operation,
  each of the following must be verified or approved by the appropriate external
  party. **None is claimed as obtained.**
  - wholesale purchase and title-transfer agreements;
  - principal-versus-agent accounting treatment;
  - Stripe's acceptance of Monacado's actual retail business model;
  - acquiring-bank and card-network requirements;
  - money-transmission and other relevant regulatory analysis;
  - banking arrangements for settlement and check issuance;
  - sales-tax registration, reporting, and remittance;
  - supplier resale-exemption documentation;
  - identity, sanctions, and tax-reporting processes;
  - privacy and data-security controls;
  - customer-care and dispute operations;
  - operational risk, reserves, and financial reconciliation.

**Test-mode sale versus settled sale.** A successful Stripe test-mode retail
transaction proves checkout, payment confirmation, and the recording of
obligations. It is **not** a reconciled, released, or disbursed transaction, and
is never reported as one.

### §33 Roadmap and phase conventions

- The roadmap records **sequencing and status only.** **It creates no business
  authority.**
- A **phase number identifies a work unit**, not a one-to-one commit.
  **Multi-commit phases are valid.**
- **Corrective commits may remain unnumbered.**
- **Phase 1.26** is associated with commit `b9c40e1`.
- Commit `8433355` remains an **unnumbered account-identity correction.**

### §34 Recognized implementation gaps

Recorded as **gaps against this Contract, not as new policy.** Each rule it
names still binds.

| Gap | Governing section |
| --- | --- |
| Listing activation and five-ACTIVE enforcement. **Narrowed by Phase 1.45:** a promoted Listing becomes `ACTIVE` only through the Promoter's explicit activation act, gated on every §16.3 requirement the platform can evaluate and on a retail price (§15); the five-ACTIVE allowance is counted per Storefront across seller-direct and promoted Listings alike, under a Storefront row lock; `DRAFT` consumes none. **Still open:** seller-direct Listing activation | §13 |
| Paid Listing-capacity entitlement | §13 |
| Product-library paid entitlement implementation | §10 |
| Wholesale catalog entitlement implementation. **Phase 1.42 note:** Offers can now be activated (an `ACTIVE` promotional Offer is the §12 capacity trigger), but no wholesale catalog capacity is counted or enforced yet | §12 |
| Promoter self-service | §14 |
| Economic-principal resolution. **Narrowed by Phase 1.41:** Promotion Authorization refuses self-promotion when the requesting Promoter participant is the participant holding Seller authority over the Product, and re-checks it at approval — the strongest authoritative principal identity available today (one participant per account). **Still open:** a common economic principal across separate accounts remains unresolved until the repository has an authoritative principal-linkage model | §14 |
| Promoted-commerce eligibility enforcement (replaces "Product / Offer promotability enforcement"). **Narrowed by Phase 1.42:** the Offer half of §16.3(3) exists — Seller-authored promoted-resale Offers with derived lifecycle (`DRAFT` / `ACTIVE` / `PAUSED` / `WITHDRAWN` / `ENDED`), activation gated by the Seller's public marketplace identity (§5, §12), and the pure `effectiveOfferTerms` resolver. **Still open:** nothing aggregates §16.3(1)–(8); `effectiveOfferTerms` is wired into neither checkout nor Listings; Promoter acceptance of Offer terms (§16.3(7)) does not exist. **Narrowed by Phase 1.43:** Promoters can see the Offer terms in force (and a running or upcoming promotion's terms) in the Promotable Catalog; seeing terms is not accepting them. **Narrowed by Phase 1.44:** §16.3(7) exists as an append-only acceptance of an exact package ({S} or {S, P}) per Promotion Authorization cycle, and a server-only helper answers whether §16.3(1)–(4), the self-promotion part of (6), and (7) hold for the terms in force — returning the governing versions and acceptance evidence, and naming the gates it does not evaluate. **Still open:** the helper is wired into nothing; §16.3(5), the economic-principal part of (6), and (8) are not aggregated; no Listing, checkout, or Order consults acceptance. **Narrowed by Phase 1.45:** a server-only promoted-Listing helper (`readPromotedListingCommerceIn`) aggregates §16.3(1)–(5), the self-promotion part of (6), (7), Storefront authority, a Storefront not owned by the Seller, non-negative Promoter proceeds (§18) under the terms in force, and — for a transaction — the Seller's standing and Storefront exposure; it returns the exact governing versions, acceptance, and economics on a pass, and names what it does not evaluate. Promoted Listing activation consults it. **Still open:** checkout and Orders do not consult it — every promoted Listing is refused at checkout (`PROMOTED_COMMERCE_NOT_ENABLED`) until the transaction phase binds its result; the economic-principal part of (6). **Narrowed by Phase 1.46:** checkout consults it (purpose TRANSACTION, at the checkout instant, under the exact commercial policy the quote is priced with) for package-based promoted Listings, and refuses with every blocker it reports; the Order freezes the governing Promotion Authorization, acceptance, and exact Offer version at placement, and the transaction snapshot records the authorization and acceptance. Legacy promoted Listings remain refused (`PROMOTED_COMMERCE_NOT_ENABLED`). **Still open:** the economic-principal part of (6) | §14, §16.3 |
| **Declared first / last-name identity primitive — primitive exists, enforcement open.** `Account.firstName` and `Account.lastName` now exist as declared-name primitives (Phase 1.37), and public registration requires both. They are declarations only; no KYC or name verification is implied. Pre-1.37 accounts may still have NULL declared names. **Still open:** downstream private / public marketplace identity readiness checks must require the declared names where governed; a future account / profile flow is needed if pre-existing accounts must declare or update their names; and Promotion Authorization request implementation still depends on private marketplace identity enforcement. **Narrowed by Phase 1.39:** Product activation now requires nonblank declared first and last names (never `Account.name`). **Narrowed by Phase 1.41:** a Promotion Authorization request — and its approval, re-checked — requires private marketplace identity: a verified email and nonblank declared first and last names (never `Account.name`). **Narrowed by Phase 1.43:** declared names are no longer shown to any other participant; the Seller sees a Promoter by its mName (§5.1) only, and a request also requires an mName | §4, §5, §16.1 |
| Product lifecycle implementation (`INCOMPLETE` / `COMPLETE` / `ACTIVE` / `SUSPENDED`), including **deterministic completeness** derived from governed, versioned requirements, the fact-driven transitions, and suspension reinstatement — which requires preserving **enough suspension context to determine the Product's lifecycle state immediately before suspension**; today Products carry only an internal authoring `recordStatus`. **Narrowed by Phase 1.38:** deterministic `PRODUCT_COMPLETENESS_V1` evaluation from the current source version, Seller Product revision, and the Seller shipping-policy primitive now exist; the lifecycle states, transitions, and suspension reinstatement remain open. **Narrowed by Phase 1.39:** the four states are derived on read (nothing redundant is stored); a completeness loss derives `INCOMPLETE` and a readiness loss `COMPLETE`, permanently for that activation; governed Product suspension and reinstatement exist as a server primitive (`ProductSuspension`, recording the lifecycle and activation in effect immediately before suspension, on a new internal `product:suspend` grant). Product `taxClassification` is Monacado operator authority, assigned or changed only through the staff route `POST /api/internal/products/{productRef}/tax-classification` on a new internal `product:tax-classify` grant — never by the Seller; it is operational readiness, not Product completeness. **Still open:** an operator surface and a Seller notice for Product suspension | §9.1 |
| Product activation as an **explicit Seller act**, including explicit reactivation after lost readiness is restored. **Narrowed by Phase 1.39:** `POST /api/products/{productRef}/activate` is the only path to `ACTIVE`, gated by one readiness evaluator (completeness, Seller authority, verified email, declared names, `ACTIVE` participant and SELLER role, payment `ENABLED`, commerce approval `APPROVED`, no participant suspension, no `product:activate` restriction, tax classification); restored readiness never re-activates. The commerce gate on `ACTIVE` (row below) remains open. **Superseded in part by G1-14:** the payment `ENABLED` prerequisite, and the `basisPaymentEnabledSince` activation basis it feeds, now contradict §5 as amended; their replacement by Monacado underwriting and commerce approval is Phase 1.46B. **Narrowed by Phase 1.46B (local, not deployed):** the payment prerequisite is removed; `basisPaymentEnabledSince` is nullable and `NULL` on every new activation; a Stripe-era basis keeps comparing its recorded instant, so a historical lapse is never healed | §9.2 |
| **Legacy Product `promotable` fact** — retired as a governing requirement and superseded by `resaleAvailability`; implementation use to be migrated / removed. **Narrowed by Phase 1.40:** no resale logic reads it, and the Seller UI no longer asks for or shows it (the draft form sends `false`). **Still open:** the `factPromotable` source-version column, the required `promotable` field of the draft route and Product source-record contract, and the published Product capsule `promotable` field remain as compatibility storage; removing them is a later, publication-governed change | §9.3 |
| Product lifecycle gate on all commerce, seller-direct included | §9.1 |
| Seller-controlled resale availability, including the `ACTIVE`-only gate on setting `AVAILABLE` and **preservation of the recorded state across lifecycle changes**. **Narrowed by Phase 1.40:** the four states exist as a Seller-authoritative Product-wide record (`ProductResaleAvailabilityAct`, default `NOT_OFFERED`, history preserved), set only through `POST /api/products/{productRef}/resale-availability` under Product authority; `AVAILABLE` is refused unless the effective lifecycle is `ACTIVE`; no lifecycle change rewrites the recorded state; resale-effectiveness (`ACTIVE` and `AVAILABLE`) is derived, never stored. Implemented transitions: `NOT_OFFERED → AVAILABLE`, `AVAILABLE → PAUSED / WITHDRAWN`, `PAUSED → AVAILABLE / WITHDRAWN`. **Still open:** re-opening a `WITHDRAWN` Product (undefined by §9.3, refused); the effect of the state on promoted commerce (below) | §9.3 |
| Promotion Authorization request / approve / deny / revoke / cancel / re-request flow and Seller controls, **usable before the Product is `ACTIVE` or `AVAILABLE`**. **Narrowed by Phase 1.41:** implemented as an append-only, per-Product-per-Promoter record (`PromotionAuthorization` request cycles and `PromotionAuthorizationAct` acts; one current relationship per pair, history preserved; no stored authorization boolean; never on a Product source version or published). Request requires private marketplace identity and a PROMOTER role in a drafting status on a participant not suspended or closed — never payment readiness, commerce approval, Product `ACTIVE`, resale `AVAILABLE`, an Offer, a Storefront, or a Listing. Approve / deny / revoke require Seller authority over the Product only; approval re-checks the Promoter's request gate and fails closed. Cancel is Promoter-only, from `REQUESTED` (its request) or `APPROVED` (its participation). Re-request after `DENIED` / `REVOKED` / `CANCELLED` opens a new cycle; approval is never restored. Product lifecycle and resale changes never rewrite a relationship. Seller and Promoter controls are on `/account`. **Narrowed by Phase 1.43:** Promoters discover Products through the Promotable Catalog (`/promote`): Products that are `ACTIVE`, resale `AVAILABLE`, with an `ACTIVE` Offer, from an `ACTIVE` Seller with an mName, never the viewer's own; each card shows the Product name, the Seller's mName, a one-line description, wholesale, and commission as the Offer states it; a request is made from the catalog through the Phase 1.41 route. **Still open:** any future rate limit on repeated requests (§16.1) | §16.1, §16.2 |
| Enforcement of Promotion Authorization on promoted commerce. **Narrowed by Phase 1.41:** the consumable helper `isPromotionAuthorizationApprovedIn` (current cycle `APPROVED` for this Product + Promoter) exists; nothing commercial calls it yet, and it is never sufficient alone. **Narrowed by Phase 1.45:** a promoted Listing draft requires an `APPROVED` current cycle, and activation requires it with an acceptance of the terms in force; promoted checkout is closed (row above). **Narrowed by Phase 1.46:** checkout requires it at the checkout instant, and the Order and snapshot name the exact cycle | §16.3 |
| Pause, withdrawal, and revocation propagation to promoted commerce. **Narrowed by Phase 1.45:** a revocation, a cancellation, a resale pause or withdrawal, an Offer pause / withdrawal / end, and a new uncovered Offer version each make a promoted Listing ineffective by derivation — nothing rewrites the Listing's lifecycle or history — and a re-approval plus a new acceptance restores it without a new Listing (owner ruling D5). **Still open:** enforcement at checkout (closed until the transaction phase). **Narrowed by Phase 1.46:** enforced at checkout by the same derivation, at the checkout instant. A sale placed before such a change completes under the authority bound at placement; payment confirmation does not re-gate | §16.4 |
| **Unresolved architecture:** the broader Listing-versus-Storefront-placement model is not yet reconciled with §9–§16 Storefront independence. Listing / Storefront coupling: the current promoted path is authorized by the PROMOTER role, Storefront placement authority, and the Offer's `PROMOTABLE` terms, with no Promotion Authorization, Product lifecycle, or resale-availability gate. **Narrowed by Phase 1.45:** that Offer-copying promoted path is retired and refuses; promoted Listings are written only through the package-based path (Product + Storefront + Promoter + retail price, naming no Offer), gated as above. **Still open:** the broader Listing-versus-placement reconciliation | §11, §16.3 |
| Offer-change propagation to promoted Listings. **Narrowed by Phase 1.42:** wholesale and commission changes mint a new immutable, server-labelled Offer version and are classified by an enumerated material-field set; pausing or resuming an Offer mints no version; a promoted Listing stops being buyer-active while its Offer's current derived lifecycle is not `ACTIVE`. **Owner ruling (Phase 1.42):** a scheduled promotion's wholesale override is material; Promoter acceptance binds the exact promotional version and may be given after scheduling and before `effectiveFrom`; no new acceptance is needed when `effectiveFrom` arrives, nor when the promotion ends and the exact prior standing version — already accepted and unchanged — resumes. **Still open:** persisting Promoter acceptance, invalidating it, and requiring explicit reacceptance on a material change. **Narrowed by Phase 1.44:** Promoter acceptance is persisted per exact version package and per cycle; a new standing or promotional version is uncovered until explicitly accepted (invalidation is derived, never a stored flag). **Still open:** a promoted Listing stopping on an uncovered version, and the legacy Listing `accepted*` fields (Phase 1.45). **Narrowed by Phase 1.45:** a promoted Listing names no Offer and stores no acceptance; an uncovered version makes it ineffective by derivation until re-accepted, and a Seller revision that makes its price non-viable is reported, never repriced. The legacy `accepted*` columns are retained as history, never written or read for authority; the schema refuses all but their three foreign-key members on the new kind, and the write and read paths refuse those. **Still open:** a Promoter notice of an uncovered version, and retirement of the legacy columns | §19 |
| Public Storefront / browse / search. **Narrowed by Phase 1.46:** an owner can take a Storefront `ACTIVE` and `PUBLIC` (`POST /api/storefronts/{publicHandle}/go-live`, all go-live gates unchanged), and a buyer reaches a Listing by its direct URL. **Still open:** public Storefront pages, browse, and search | §11, §32 |
| **mName issuance for pre-1.43 participants.** Phase 1.43 issues an mName at participant creation; participants created earlier — including any created by the previous release after the column is added and before Phase 1.43 is deployed — have none, and there is no governed issuance path for them. Until one exists, they cannot request Promotion Authorization, are shown to a Seller as lacking an mName (and cannot be approved), and do not appear as Sellers in the Promotable Catalog | §5.1, §16.1 |
| **mName correction and reassignment.** No operator path exists to correct or reassign an mName with an audit record (for example, an offensive random draw); no denylist screens issued names | §5.1, §8 |
| **mName publication.** The mName is not part of any participant capsule projection or public AgentNet identity | §5.1, §30 |
| **Promotable Catalog scale.** The catalog is derived from authoritative records on every request and sorted in memory; no materialized read model exists | §16.3 |
| **Settlement ledger (G1).** No double-entry ledger exists. `TransactionSettlement` and `ProceedsObligation` record per-sale obligations; nothing advances them in Production (`advanceTransactionSettlement` and `advanceProceedsObligation` have no Production caller), and no processor fee, balance transaction, bank cash, or tax-payable account is recorded | §31.2 |
| **Holds, reserves, holdbacks, and release (G1).** No Settlement Policy, frozen release schedule, reserve, or case-specific holdback exists; the only hold is the derived `payout:receive` / suspension / dispute / reversal refusal inside `advanceProceedsObligation` | §31.3 |
| **Payee identity and tax information (G1).** No payee legal name, mailing address, TIN / W-9 status, or sanctions-screening record exists; the governing privacy rules of `PAYMENT_PROVIDER_ONBOARDING_AND_ACTIVATION.md` §5 forbid storing them and require reconciliation first | §31.4 |
| Payout execution — **check disbursement** (initial method) and **ACH qualification and disbursement** (later). Neither exists | §31.5 |
| **Processor and bank reconciliation (G1).** Reconciliation is local-row only; Stripe balance transactions, processor payouts, bank deposits, check clearing, and tax remittance are not reconciled | §31.6 |
| **Recovery execution (G1).** Offset, receivables, and write-off are not implemented (`RECOVERY_EXECUTION_DEFERRAL`); the processor dispute fee is read and dropped | §25.1, §27, §31.2 |
| **Automatic participant reversal (G1-12).** The implemented reversal path (`recordFullReversalInTx`, Phases 1.2–1.12) reverses Seller and Promoter obligations automatically on every full refund and chargeback. That behavior implements the superseded §25.1 text and contradicts §22 and §25.1 as amended; it is Stripe TEST only and has never touched a real obligation. Its replacement by contractual recovery events is open on D4 | §22, §25.1 |
| **Partial refunds and partial disputes.** Only full reversals can be expressed | §22, §23 |
| **Stripe Connect retirement (G1-14).** Payment readiness still gates participant activation approval, Product activation and continuity (`ProductActivation.basisPaymentEnabledSince`, NOT NULL), Offer activation and terms changes, Storefront activation, promoted Listing activation and checkout (`PAYMENT_NOT_READY`), and the risk gate (`requireSellerPaymentReadiness`, bootstrapped `true`). The Connect adapter, `ParticipantPaymentAccount` / `ParticipantPaymentRequirementRow`, the onboarding service, the Phase 1.46A operator payment commands and `participant:payment-account` capability, and the `/account` payment step remain. Removal of schema needs a migration path that the Production migration user (no `DROP`) cannot perform as-is. **Narrowed by Phase 1.46B (local, not deployed):** payment readiness gates nothing — Product activation and continuity, Offer activation and terms, Storefront activation and go-live, promoted Listing activation, and the risk gate (`requireSellerPaymentReadiness` retired, never evaluated; bootstrap writes `false`); the Connect adapter and payment-account services are deleted; payout is refused for every participant until §31.4 payout eligibility exists. **Still open:** the inert `ParticipantPaymentAccount` / `ParticipantPaymentRequirementRow` tables (D11) | §5, §11, §31.7 |
| **Seller-defined price versus final price (G1-1, G1-D1).** The snapshot records one `commercialRetailAmountMinorUnits`; no Monacado final-price adjustment, adjustment authority, or separate final price exists. Locus and promoted basis are open (D1–D3) | §15, §17.2–§17.4 |
| **Shipping economics (G1, G1-S).** The snapshot records one `shippingAmountMinorUnits` treated as pass-through; the only Seller shipping fact is the per-Product Phase 1.38 `FREE` / `FIXED` policy (`shippingPolicyMethod`), which is not a G1-S rule and is retained as inert history; no Seller shipping profile, ship-from location, Product weight or shipping overrides, pricing group or planned shipment, Seller shipping compensation payable, Buyer-facing shipping charge distinct from it, label model, label expense, or provider integration exists | §20.1, §20.10–§20.13 |
| **Retailer Authority Audit (G1).** No title-acquisition event, wholesale purchase record, or audit read model exists | §17.1, §17.6 |
| **Promoter pricing removal (G1-D1).** The deployed promoted path still implements the superseded model: a Promoter-entered price on the package-promoted Listing (`POST /api/promoted-listings/{listingRef}/price`, optional draft price, `/promote` price form) is the checkout quote and the snapshot's commercial retail basis; Promoter compensation is computed as spread + commission (`calculatePromotedListingEconomics`); economics blockers (`RETAIL_PRICE_MISSING`, `NEGATIVE_PROMOTER_PROCEEDS`, `RETAIL_ECONOMICS_NOT_VIABLE`) gate activation and checkout; the promoted Listing capsule publishes the Promoter's price. The Offer stores a Seller-entered wholesale price and **no Seller-defined price**. Never exercised in Production (no participants). Replacement is scheduled with Phase 1.46B and needs D12. **Not addressed by Phase 1.46B**, whose brief barred checkout-economics changes; split out and still open — promoted Listings should not be offered publicly until it lands | §15–§19 |
| **Cart and cart item commitment (G1-C).** No cart, commitment, or quantity exists; the Order binds one Listing and freezes commercial terms at placement, not at cart addition; the direct Listing → checkout path exists. Design: [`CART_COMMERCIAL_COMMITMENT_DESIGN.md`](CART_COMMERCIAL_COMMITMENT_DESIGN.md) | §20.2–§20.5 |
| **Checkout window and late payment (G1-C).** The Stripe session sets no `expires_at`; a success for a `CANCELLED` or `PAYMENT_FAILED` Order is answered 409 indefinitely with no exception record or refund | §20.5 |
| **Seller-specific wholesale agreements and conflict handling (G1-C).** Only a platform-wide Commercial Policy exists; no `C > W` availability state, Seller notice, or Promoter "Seller action required" status. **Narrowed by Phase 1.46E (deployed `95c7002`):** a durable commercial-unavailability record with the Seller's `OFFER_COMMERCIAL_CONFLICT` notice, public "Unavailable", and Promoter "Seller action required" exist; restoration only through a new Seller Offer version (ruling R1). **Narrowed by Phase 1.46G:** each Commercial Policy activation writes a durable reconciliation intent in its own transaction, processed afterwards by a bounded leased worker through the same gate, with operator status and recovery; **Phase 1.46G-1** dispatches recorded events every five minutes and fails a missing or invalid checkout-policy configuration at once, recoverably; ruling **R2** limits automatic retry to one, for transient communication failures only, forbids recurring reminders, keeps Seller-visible errors until governed correction, and provides an on-demand operator report. Phase 1.46G has no remaining operational gap. **Still open:** Seller-specific wholesale agreements; unexpired cart commitments (CART-1) | §20.4 |
| **Shipping charge at checkout (G1-C, G1-S).** Checkout hard-codes shipping to 0 and reads no Seller shipping fact; no basket invoice, ship-from presentation, delivery estimate, or bound final shipping quote exists; Stripe Tax receives no shipping | §20.6, §20.13, §20.14 |
| **Multi-line Orders and commitment lots (G1-M).** The Order, snapshot, purchase evidence, buyer snapshot, tax evidence and transaction, refund, and tax reversal are each unique per Order and bind one Listing; Proceeds obligations are unique per snapshot and party; the Stripe session and tax calculation send one `quantity: 1` line; refunds are full-only (`PARTIAL_LINE_REFUND_NOT_SUPPORTED`); disputes bind one snapshot | §20.3, §20.5, §20.8 |
| **US-only / USD-only enforcement (G1-M).** Currency is explicit and allow-listed to USD, but the Stripe Checkout shipping allow-list defaults to `US, CA, GB, IE, AU, NZ` (env-overridable); no participant, Product, or shipping-origin country exists; no Market Eligibility Policy; no territory or military-address treatment; `"USD"` is hard-coded in several call sites | §8.1 |
| **Network-origin risk (G1-M).** No client IP is read or persisted anywhere; no trusted-proxy configuration, geolocation, anonymizer detection, or secondary probe exists | §8.2, §8.4 |
| **Action-specific Risk Policies (G1-M).** The versioned `RiskPolicy` evaluates checkout only, with outcomes `ALLOW` / `DENY` and no Buyer, device, network, or velocity signal; decisions are not persisted; activation consults no risk policy | §8.3, §8.4 |
| **Commission basis (G1-M; D18 resolved 2026-12-04).** The Offer stores a commission rate or fixed amount but no `P`, `W_ref`, policy version, rounding basis, or frozen `C`; the deployed promoted calculation applies the rate to the per-sale wholesale amount. Implementation scheduled in Phase 1.46C | §18, D18 |
| **Shipments (G1-M, G1-S).** No shipping pricing group, planned or actual shipment, weight, origin, or Seller tracking record exists; refund code refuses shipping proration (`SHIPPING_ALLOCATION_SEAM`), consistent with §20.6 | §20.1, §20.9, §20.12 |
| **Tax payable, filing, and remittance records (G1)**, and **wholesale resale documentation** | §21.1, §21.2 |
| Digital delivery | §31 |
| Live Stripe mode | §32 |
| Tax operating posture | §21, §21.1 |
| Activation / review UI. **Narrowed by Phase 1.46A:** a participant completes its own activation prerequisites on `/account` (profile checklist, Marketplace Policy acceptance, support-email verification request, submission) through session-bound routes, and an entitled operator registers and syncs payment accounts and decides activation through a confirmed CLI. **Superseded in part by G1-14:** the payment-account registration, onboarding-link, and sync commands, the `participant:payment-account` capability, and the payment step are obsolete (Phase 1.46A Revision). **Narrowed by Phase 1.46A completion (local, not deployed):** an entitled operator reviews the queue and decides on `/operator/activations` (same decision path as the CLI); approval no longer requires provider payment readiness (§31.7). **Narrowed by Phase 1.46B (local, not deployed):** an entitled operator may REOPEN a rejection (`/operator/activations`, `POST /api/internal/participants/{id}/activation-reopen`) — the rejection is preserved, the reopening is recorded beside it, and the participant returns to setup for a fresh submission and decision; submission may precede support-email verification, which approval still requires. **Still open:** a structured profile beyond the section checklist; reopen policy (interval, limits, notification) | §5, §7 |
| Refund-request routes | §22 |
| SMTP bounce / complaint ingestion | §29 |
| Complete AgentNet publication readiness | §30 |
| Admin / operator UI | §8, §23 |

**Sequencing constraint.** Retail Listing activation (§13, §15) may not be
implemented until these gaps are closed, because each is a precondition of the
commerce it enables:

1. declared first / last-name enforcement in the applicable private / public
   marketplace identity readiness checks (§4–§5);
2. Product lifecycle (§9.1);
3. Product activation (§9.2).

This constrains order only; it assigns no phase numbers (§33).

**Phase 1.45 note.** Owner ruling D1 confirms that this constraint is
satisfied for **promoted** Listing activation in Phase 1.45. Its gate requires
the Promoter's verified email and declared names (1), a derived `ACTIVE` Product
lifecycle (2), and that lifecycle reached only through the explicit Seller
activation act (3). The rows above record what remains open for each.
Seller-direct activation is not implemented and is not covered by this ruling.

---

## Appendix — Ruling traceability

Documentation Governance 2A rulings and where each is encoded.

| Ruling | Subject | Section |
| --- | --- | --- |
| A | Document authority | §1 |
| B | Architecture | §3 |
| C | Private marketplace identity | §4 |
| D | Public marketplace identity | §5 |
| E | Automated / bot participants | §6 |
| F | Products and private library capacity | §9, §10 |
| G | Storefronts | §11 |
| H | Wholesale-only Sellers | §12 |
| I | Wholesale catalog capacity | §12 |
| J | Listings and Storefront capacity | §13 |
| K | Seller-direct vs promoted | §14 |
| L | Promoted Listing eligibility | §14 |
| M | Price authority | §15 |
| N | Offer authority | §16 |
| O | Promoter economics | §18 |
| P | Material Offer changes | §19 |
| Q | Merchant of Record | §17 |
| R | Checkout / Orders | §20 |
| S | Tax | §21 |
| T | Refunds | §22 |
| U | Disputes | §23 |
| V | Dispute reason classification | §24 |
| W | Chargeback Fee | §25 |
| X | Chargeback Fee allocation | §26 |
| Y | Provider / network dispute fee | §27 |
| Z | Activation / email / support | §7 |
| AA | Policy versions | §28 |
| AB | Email transport | §29 |
| AC | Restrictions / suspension / closure | §8 |
| AD | AgentNet | §30 |
| AE | Digital delivery / payouts | §31 |
| AF | Maturity definitions | §32 |
| AG | Roadmap / phase conventions | §33 |
| AH | Recognized implementation gaps | §34 |
| AI | Contract amendment | §2 |

Documentation Governance 2C rulings:

| Ruling | Subject | Section |
| --- | --- | --- |
| 1 | Product lifecycle | §9.1 |
| 2 | Product activation | §9.2 |
| 3 | Seller-controlled resale availability | §9.3 |
| 4 | Offer | §16 |
| 5 | Promotion Authorization | §16.1 |
| 6 | Seller control | §16.2 |
| 7 | Promoted-commerce eligibility | §16.3, §14 |
| 8 | Revocation effect | §16.4 |
| 9 | Pause effect | §16.4 |
| 10 | Storefront independence | §11 |
| 11 | Document authority | `DOCUMENT_AUTHORITY.md` §3 |
| 12 | Recognized gaps | §34 |
| 2C-R1 | Retire Product `promotable` | §9.3, §34 |
| 2C-R2 | Product vs Offer availability | §16 |
| 2C-R3 | Product lifecycle transitions | §9.1 |
| 2C-R4 | `AVAILABLE` requires Product `ACTIVE` | §9.3 |
| 2C-R5 | Promotion Authorization edges | §16.1 |
| 2C-R6 | Listing / Storefront model left unresolved | §11, §34 |
| 2C-R7 | Implementation sequence | §34 |
| 2C-F1 | Resale availability preserved across lifecycle changes | §9.3 |
| 2C-F2 | Product completeness is derived | §9.1 |
| 2C-F3 | Explicit activation and reactivation | §9.1, §9.2 |
| 2C-F4 | Promotion Authorization may precede commerce readiness | §16.1 |
| 2C-F5 | Declared-name prerequisite | §34 |
| 2C-F6 | Storefront-activation question retired; placement architecture unresolved | §11, §34 |
| 2C-F7 | Gaps | §34 |
| 2C-S1 | Suspension reinstatement never creates `ACTIVE` authority | §9.1, §9.2, §34 |

Phase 1.43 owner rulings:

| Ruling | Subject | Section |
| --- | --- | --- |
| 1.43-1 | The mName is Monacado-assigned, non-personal, unique, and immutable; no self-selection or rename (supersedes a participant-chosen display name) | §5.1 |
| 1.43-2 | Cross-participant identity is the mName only; declared names, Account name, email, and internal identifiers are never shown | §4, §16.1 |
| 1.43-3 | A Promotion Authorization request requires an mName | §16.1 |
| 1.43-4 | The mName is issued atomically when the MarketplaceParticipant is first created, not at activation; it is marketplace identity, not commerce readiness; a missing mName on a new participant is an invariant violation, and its refusal is defensive / legacy only; preserves 2C-F4 | §5.1, §16.1 |
| 1.43-5 | The Promotable Catalog shows commission as the Offer states it (percentage or fixed amount), never a synthesized percentage | §16, §34 |

Phase 1.44 owner rulings:

| Ruling | Subject | Section |
| --- | --- | --- |
| 1.44-1 | Acceptance is of the Offer's package, all or nothing: {S}, or {S, P} while P is scheduled or running; {S, P} includes S | §16 |
| 1.44-2 | Approval is permission, never acceptance; new acceptance needs the current cycle `APPROVED` and re-checks the request gate and self-promotion | §16, §16.1 |
| 1.44-3 | New acceptance only while the Offer is `ACTIVE` (`DRAFT`, `PAUSED`, `WITHDRAWN`, `ENDED` refused) and the Product `ACTIVE` | §16 |
| 1.44-4 | Resale `AVAILABLE` or `PAUSED` admits acceptance; `NOT_OFFERED` and `WITHDRAWN` do not | §9.3, §16 |
| 1.44-5 | Coverage: S in force by any package naming S; P in force only by exactly {S, P}; no fallback to S during a promotion; after expiry or early end the earlier package covers S; a replacement P or a new S needs a new acceptance | §16.3, §19 |
| 1.44-6 | Acceptance belongs to one cycle; a new cycle inherits none | §16.1, §19 |
| 1.44-7 | First acceptance answers 201; an identical replay answers 200 with the original `acceptedAt` | §16 |
| 1.44-8 | Promotional terms are presented exactly, never characterized as better or worse than the standard terms | §16 |

Governance G1 rulings (owner product decision, 2026-11-04 — authoritative
retail commerce, settlement, and disbursement):

| Ruling | Subject | Section |
| --- | --- | --- |
| G1-1 | Monacado final retail-price authority; participant-defined ("listed") price versus final price; participant economics computed from the participant-defined price only — **narrowed by G1-D1** to the Seller-defined price | §15, §17.1 |
| G1-2 | Monacado is an independent retailer, not a payment intermediary; the four retailer pillars | §17, §17.1 |
| G1-3 | Just-in-time acquisition; title or resale rights acquired on a bona fide sale before transfer to the Buyer; genuine control | §17.1 |
| G1-4 | Wholesale = applicable price (Seller-defined under G1-D1) × 0.925 − $1.00, half-up, integer minor units, versioned; negative wholesale refused; formula unchanged | §17.2 |
| G1-5 | Promoter compensation set by Offer, authorization, and acceptance; allocated within the acquisition amount; unaffected by Monacado adjustment; no double-count. **Spread formula superseded by G1-D1** (Promoter compensation = `C`) | §17.3, §18 |
| G1-6 | Immutable transaction economics, including final price, adjustment, and shipping components | §17.4 |
| G1-7 | Seller and Promoter amounts are Monacado's own commercial payables; gross / net subject to accounting review | §17.5 |
| G1-8 | Seller-defined shipping; Monacado shipping authority; Model A / Model B labels; provider-neutral; separate shipping records | §20.1 |
| G1-9 | Monacado responsible for sales-tax determination, collection, reporting, and remittance; Stripe Tax for calculation; no third-party MoR substitution | §21 |
| G1-10 | Tax is a liability with dedicated records; independent of holds; shipping taxation per jurisdiction; resale documentation | §21.1, §21.2 |
| G1-11 | Retailer Authority Audit | §17.6 |
| G1-12 | Monacado bears refunds and chargebacks; participant recovery is a separate contractual event; **supersedes** the Governance 2A automatic-reversal rule of §25.1 (ruling W) and the §22 snapshot-reversal bullet | §22, §23, §24, §25, §25.1, §26 |
| G1-13 | Buyer payments on Monacado's own Stripe account; Monacado-controlled settlement arrangement subject to approval; double-entry ledger; holds from capture confirmation; versioned Settlement Policy; reserves and holdbacks | §31.1–§31.3 |
| G1-14 | Seller and Promoter Stripe Connect accounts not required; Monacado underwriting and commerce approval replace Stripe underwriting and payment readiness; payout eligibility independent of activation; Connect architecture retired | §4, §5, §5.1, §6, §9, §11, §31.4, §31.7 |
| G1-15 | Mailed check first; `PAID` only on confirmed clearing; mailing is not identity or address proof; ACH only after governed qualification | §31.5 |
| G1-16 | Reconciliation across processor, bank, ledger, checks, ACH, and tax; findings, never silent rewrites | §31.6 |
| G1-17 | External approval gates before live operations, none claimed; a test-mode sale is not a settled sale | §32 |

Decisions G1 did not make, recorded so that none is resolved silently. Each
interim rule is the pre-G1 rule or the absence of any authority to act:

| Open | Question | Interim rule until ruled |
| --- | --- | --- |
| D1 | Does the retailer model keep the Promoter's promoted listed-price authority and retail spread? | **Resolved by G1-D1 (2026-11-05):** no. Promoters have no pricing authority; promoted Listings inherit the Seller-defined price from the governing Offer version |
| D2 | Where does the Seller-defined price live? **Narrowed by G1-D1:** for promoted commerce the exact governing Offer version binds it. Still open: whether the seller-direct price lives on the Product record or the seller-direct Listing, and whether one Seller price must govern both channels | Seller-direct: the Listing |
| D3 | Who may adjust the final retail price, within what limits (including below wholesale), with what disclosure, and at what scope (Order, Listing, campaign)? | No adjustment may be made; none is implemented |
| D4 | On what contractual grounds is a Seller payable or Promoter compensation reduced after a refund, return, or chargeback (defect, non-delivery, Seller-attributable dispute, the Seller's bound refund policy, fraud)? | No automatic reduction; implemented automatic reversal is a TEST-only gap (§34) |
| D5 | Settlement Policy values: hold period, reserve rate and period, release conditions, minimum disbursement, stale-check period | None set; nothing is released |
| D6 | Model A shipping reimbursement basis: the Seller-defined charge, a schedule, or actual cost with a cap? | **Narrowed by G1-S (2026-11-06):** the Seller procures labels; Model A compensation is the Seller-defined charge its governing fee policy produces per pricing group, with no true-up for actual label cost (§20.13). **Still open:** the basis of any packaging / handling compensation under Model B, and any Seller-specific exception to the rule-based basis. None payable live (§32) |
| D7 | The bona fide sale instant at which title or resale rights transfer, and digital-product rights | Legal drafting (Register A) |
| D8 | Whose Buyer-facing return and refund policy governs — the Seller's versioned refund policy (§22) adopted by Monacado, or a Monacado policy? | §22 unchanged |
| D9 | Whether the Monacado Chargeback Fee (§25.2) is compatible with pillar 3, and its contractual basis | §25.2 unchanged; TEST only |
| D10 | The underwriting process (identity, business verification, sanctions) behind Monacado commerce approval, and whether `ParticipantCommerceApproval` is its decision of record | Commerce approval is the decision of record for Stripe test mode only |
| D11 | Removing obsolete Connect schema needs `DROP`, which the Production migration user lacks: approve a privileged migration path, or retain the empty tables as inert history | Tables retained; no code may rely on them after Phase 1.46B |
| D12 | Raised by G1-D1: does an Offer version freeze the Commercial Policy version from which its wholesale acquisition price is derived? | **Resolved by G1-C (2026-11-05):** no. The cart item commitment freezes the wholesale agreement and policy version; changes are prospective (§20.4) |
| D13 | When a prospective wholesale change alters the amount of a percentage commission, must the Promoter be notified? | **Resolved by G1-M (2026-11-05):** moot — a wholesale change never alters a commission (§18, §20.4) |
| D14 | Multi-item carts and quantity semantics | **Resolved by G1-M (2026-11-05):** full multi-item, multi-Seller, multi-Promoter, multi-quantity cart from launch; one payment; quantities in commitment lots (§20.3, §20.8). The one-item recommendation is rejected |
| D15 | Should public AgentNet capsules carry a coarse availability fact, or must agents read live purchasability from Monacado? | Capsules carry none (only purchasable Listings project) |
| D16 | Late payment handling and the payment-session window | **Resolved by G1-M (2026-11-05):** 30-minute window; durable payment exception and controlled automatic refund; refund failures visible and recoverable (§20.5) |
| D17 | May the first Stripe TEST promoted sale run before the cart commitment subphase, as a recorded TEST-only exception to §20.3–§20.5? | No — recommended order is cart commitment first |
| D18 | A percentage commission applies to which basis amount stated by the Offer version — the Seller-defined price `P`, or a reference wholesale amount computed when the Offer version is authored? (Either way the amount is fixed by the Offer version, §18) | **Resolved (2026-12-04):** reference wholesale `W_ref`, derived from `P` under the Commercial Policy version applicable at Offer-version authoring; `P`, `W_ref`, policy version, rate, rounding basis, and `C` recorded on the version; `C` frozen; `C > W` at commitment suspends promotion under §20.4 with no automatic adjustment; fixed commissions remain; historical percentage versions without that evidence are readable but not newly promotable (§18) |
| D19 | US territories, possessions, and military addresses (APO / FPO / DPO): which are authorized, for which participant types and destinations? | None authorized (§8.1) |
| D20 | Risk Policy content per action: which signals, thresholds, and evidence (including when a secondary probe is required) lead to `ALLOW` / `VERIFY` / `REVIEW` / `DENY`, and what `VERIFY` and `REVIEW` workflows are | No network-risk policy exists; LIVE commerce is not authorized until defined (§32). The SEC-1B network security policy (ruling SEC-1B-3) is a separate authentication security control, not D20 content, and does not resolve D20. **Precedence (SEC-1C-2):** network security and market eligibility are mandatory floors; a D20 policy may add restrictions but may never override their DENY |
| D21 | Retention periods, access roles, and privacy disclosures for network and risk evidence; IP-intelligence vendor selection | **Interim ruling SEC-1-D21 (2026-11-30)** for authentication security events only: keyed pseudonym, no raw IP, 90-day automatic audited purge, operator-only audited read-only access, disclosures before activation (see the SEC-1 interim ruling below). Still open: risk-decision evidence (§8.4), its retention and roles, and IP-intelligence vendor selection; no vendor selected (ruling SEC-1B-4: none purchased; comparison and recommendation recorded in the SEC-1 implementation record, §14) |
| D22 | How a Seller-defined shipping charge applies across multiple units and lines in one shipment (per unit, per line, per shipment group) | **Resolved by G1-S (2026-11-06):** Sellers define rules in a versioned shipping profile; Monacado builds shipping pricing groups and planned shipments automatically, applies each Seller's fee policy once per pricing group, and links both per unit (§20.10–§20.12; corrected 2026-11-09) |
| D23 | Monacado's Buyer-facing shipping adjustment authority: who may raise, lower, waive, or subsidize a pricing group's shipping charge, within what limits, at what scope (bundle, Seller, campaign), and with what evidence | No adjustment; the Buyer-facing charge equals the Seller-defined charge (§20.13) |
| D24 | When units in one shipping pricing group froze different versions of the same Seller shipping profile, which version governs the group? | **Resolved (2026-11-11):** none governs another lot's units; each lot keeps its own version; compatible versions may share a group, incompatible versions form distinct groups or the quote is refused (§20.12). The earliest-lot interim is superseded |
| D25 | Do a Seller's independently priced (`PRODUCT_RATE`) units count toward that Seller's order-value or weight tiers for its combined policy group? | **Resolved (2026-11-11):** no, unless a future explicitly governed rule provides otherwise (§20.11) |
| D26 | On a partial refund or return, how is any part of a shipping charge (per-unit, per-line, flat, base, or tier component) attributed to the refunded units? | No allocation rule exists and none is implemented. A refund of every unit a pricing group covers follows the bound refund policy; no partial shipping refund is computed. Components, versions, and unit allocations are preserved as evidence for a future ruling (§20.6, §20.13, §22) |

Governance G1-D1 ruling (owner ruling, 2026-11-05 — final Promoter pricing
authority):

| Ruling | Subject | Section |
| --- | --- | --- |
| G1-D1 | Promoters have no pricing authority; the Seller establishes normal and promotional prices, Offer terms, and Promoter compensation; promoted Listings inherit price and economics from the governing Offer version; Monacado alone sets the final retail price and keeps or bears the difference; wholesale = 92.5% of the Seller-defined price − $1.00; Seller net `W − C`, Promoter `C`, Monacado `F − W`. **Supersedes** Governance 2A ruling M (as to the Promoter's promoted price), ruling O's spread terms (§18), G1-5's spread formula (§17.3), and the MoR model's "settled commercial ruling" on two-component Promoter compensation | §9, §15, §16, §16.3, §17.2–§17.4, §18, §19, §34 |

Governance G1-C rulings (owner ruling, 2026-11-05 — cart lifetime and commercial
commitment):

| Ruling | Subject | Section |
| --- | --- | --- |
| G1-C1 | A cart lives exactly 60 minutes from instantiation; server-set, immutable, never extended by Buyer activity; items share it; server-enforced; secure guest cart identity | §20.2 |
| G1-C2 | Commercial eligibility and economics are decided and frozen in an atomic item commitment when Monacado accepts an item into the cart; no client prices; revisions supersede — **quantities as commitment lots by G1-M** | §20.3 |
| G1-C3 | Wholesale terms (platform default or Seller-specific) change only prospectively, per new commitment; commission agreements are independent and revised only by the Seller; **resolves D12** — **percentage-amount-follows-`W` superseded by G1-M** | §16, §17.2, §17.3, §19, §20.4 |
| G1-C4 | `C > W` makes a promoted Listing unavailable for new carts without removing it; existing commitments stand; Seller notified; Buyer sees no confidential terms | §20.4 |
| G1-C5 | Checkout consumes frozen commitments and re-verifies only non-commercial requirements; bounded, single-use checkout commitment; no grace period; payments outside it never complete a sale | §20, §20.5 |
| G1-C6 | Shipping terms frozen at commitment; destination-dependent shipping and all tax determined at checkout — **refined by G1-S: profile version and attributes frozen; bundle charges recalculated, then bound at checkout** | §20.6 |
| G1-C7 | Commercial and non-commercial restrictions are distinct, each with its own recorded reason | §20.7 |

Governance G1-M rulings (owner ruling, 2026-11-05 — consolidated multi-item
commerce, geographic and currency eligibility, network-origin risk, and
commercial authority). Superseded: the one-item cart recommendation (D14); any
multi-destination checkout reading; any linkage between wholesale changes and
Promoter commissions (G1-D1 §18 "percentage of `W`" as applied per sale; G1-C
§20.4 amount-follows-`W`); any requirement to invalidate unexpired commitments
on a wholesale change; any treatment of unavailable probe evidence as neutral.

| Ruling | Subject | Section |
| --- | --- | --- |
| G1-M1 | Retailer pillars demonstrable through contracts, controls, records, and audit evidence, never by label alone; no autonomous repricing engine | §15, §17.1 |
| G1-M2 | Commission basis explicitly agreed in the Offer; amount fixed by the Offer version; never fluctuates with wholesale changes; only the Seller revises it; resolves D13 | §17.3, §18, §19, §20.4 |
| G1-M3 | `C > W` conflict resolved only by a new Offer version; eligibility never restored while an unrelated restriction remains | §20.4 |
| G1-M4 | Full multi-item, multi-Seller, multi-Promoter, multi-quantity cart and one payment from launch; line-level commitments and obligations; resolves D14 | §20, §20.8 |
| G1-M5 | Quantities as immutable commitment lots; additions at current terms; removals recorded, never rewriting | §20.3 |
| G1-M6 | One physical shipping destination per checkout; multi-origin, multi-shipment; digital alongside | §20, §20.1, §20.9 |
| G1-M7 | Multi-line Orders; atomic payment completion; no partial `PAID`; idempotent | §20.5, §20.8 |
| G1-M8 | 30-minute payment window; late or cancelled-Order payment → durable exception and automatic refund; refund failures recoverable; resolves D16 | §20.5 |
| G1-M9 | Per-line shipping and tax attribution; tax on the actual taxable transaction — **shipping attribution per pricing group by G1-S** | §20.6 |
| G1-M10 | US-only, USD-only launch; explicit ISO 4217 currency; governed Market Eligibility Policy; territories and military addresses need explicit treatment; expansion only by ruling and readiness | §8.1, §28 |
| G1-M11 | Trusted IP capture, geolocation with confidence, anonymizer signals, disclosed secondary probes; a failed probe is a suspect signal | §8.2 |
| G1-M12 | Deterministic versioned action-specific Risk Policies (`ALLOW` / `VERIFY` / `REVIEW` / `DENY`); risk refusal never changes frozen economics or cart expiry | §8.3, §28 |
| G1-M13 | Risk evidence preserved; privacy, least privilege, governed retention | §8.4 |

Governance G1-S rulings (owner ruling, 2026-11-06 — Seller shipping profiles
and automatic fulfillment bundling; resolves D22, narrows D6). Superseded: any
requirement that Sellers create Product combinations or shipping bundles; the
per-Product shipping charge as the Seller's default shipping term (§20.1, §9);
the Phase 1.38 `FREE` / `FIXED` per-Product vocabulary as the governing method
set (`FIXED` maps to no G1-S rule; any `FIXED_PER_ORDER` usage means
`FLAT_PER_SELLER_ORDER`); G1-M9's per-line shipping attribution (now per
bundle); and the D22 interim restricting the cart to `FREE` and digital items.

| Ruling | Subject | Section |
| --- | --- | --- |
| G1-S1 | Sellers define rules, not bundles; Monacado constructs fulfillment bundles; a bundle is not necessarily a package or label — **"bundle" split into pricing group and planned shipment by G1-S13** | §20.1, §20.12 |
| G1-S2 | One versioned Seller default shipping profile; Storefront overrides for Seller-owned Storefronts; Promoters never select a Seller's profile | §9, §20.10 |
| G1-S3 | Initial rules `FREE`, `FLAT_PER_SELLER_ORDER`, `FIXED_PER_UNIT`, `BASE_PLUS_ADDITIONAL_UNIT`, `ORDER_VALUE_TIERS`, `WEIGHT_TIERS`; Seller-subtotal and weight bases; tier boundaries | §20.11 |
| G1-S4 | Product exceptions `STANDARD`, `SHIPS_SEPARATELY`, `ADDITIONAL_HANDLING`, `OVERSIZED`, `DIGITAL`; one per Product; no guessed resolution — refuse the quote — **superseded by G1-S14** | §20.11 |
| G1-S5 | Deterministic grouping; Seller independence; rule applied per bundle; multi-Seller and multi-origin; one US destination — **per-origin application superseded by G1-S15** | §20.12, §20.9 |
| G1-S6 | Missing weight or rule is never invented; incomplete for sale; no fallback authorized | §9.1, §20.11 |
| G1-S7 | Seller procures labels and fulfills; compensation is the rule's charge, not the label cost; no true-up; no duplicate reimbursement; narrows D6 | §20.1, §20.13 |
| G1-S8 | Five distinct shipping facts per bundle; Monacado final Buyer-facing authority never silently changes compensation; differences are Monacado's; no repricing engine; adjustment authority D23 | §17.4, §20.13 |
| G1-S9 | Basket invoice per bundle (**per pricing group, collective fees labeled, by G1-S16**): party, Products and quantities, ships-from city and state, charge, estimate; final total before payment; no confidential economics | §20.13 |
| G1-S10 | Delivery estimates from handling, shipping days, transit by zone, and a governed calendar; never from distance alone; estimated distinct from guaranteed; "Delivery estimate unavailable" | §20.14 |
| G1-S11 | Profile version and Product shipping attributes frozen per lot; bundles and charges recalculated while the cart lives without touching Product economics; final quote bound at checkout and immutable during payment | §20.3, §20.6, §20.13 |
| G1-S12 | Digital Products form no bundle and never alter physical charges; shipping attributed per bundle and taxed on the Buyer-facing charge; never prorated without a governed rule | §20.6, §20.12, §21 |

G1-S correction (owner ruling, 2026-11-09 — physical shipping versus
shipping-fee aggregation). Superseded: the single-valued Product exception
class (G1-S4); any rule that a separately shipped unit forms its own fee bundle;
the automatic per-origin application of a Seller's policy (G1-S5); and the term
"fulfillment bundle" as one grouping for both charge and fulfillment.

| Ruling | Subject | Section |
| --- | --- | --- |
| G1-S13 | Physical shipment requirements, Seller fee policies, pricing groups, actual shipments, and invoice groups are distinct; no one-to-one assumption between pricing groups and shipments | §20.12 |
| G1-S14 | Two independent Product dimensions: physical fulfillment (`SHIPS_WITH_OTHERS` / `SHIPS_SEPARATELY`) and fee treatment (`SELLER_POLICY` / `SELLER_OVERSIZED_POLICY` / `PRODUCT_RATE` with per-unit, per-line, base-plus-additional, or free); optional handling surcharge | §20.11 |
| G1-S15 | Every unit in exactly one pricing group and one planned shipment; combined fees charged once across shipments; independent fees never suppressed by a shared origin; per-origin or across-origin assessment stated by the Seller — **origin default set by G1-S17** | §20.10, §20.12 |
| G1-S16 | Invoice per pricing group with ships-from per origin, collective fees labeled, each fee counted once; estimates per shipment; compensation per pricing group, independent of wholesale and commission; charge components recorded for future partial refunds (D26; **no allocation by rule, G1-S21**) | §20.13, §20.14 |

G1-S final rulings (owner ruling, 2026-11-11). Superseded: the "no default"
multi-origin rule of G1-S15 (now per origin by default); the earliest-lot
interim for D24; the D25 interim (now resolved); and any reading that
per-unit or per-line shipping components may be refunded by rule before D26.

| Ruling | Subject | Section |
| --- | --- | --- |
| G1-S17 | Multiple origins default to independent charges per origin; the Seller may explicitly elect one combined fee across eligible origins | §20.10, §20.12 |
| G1-S18 | Per-line Product rates count logical Product lines (cart / Order lines), never commitment lots | §20.11 |
| G1-S19 | D25 resolved: independently priced Products are excluded from shared-policy value and weight tiers unless a future governed rule provides otherwise | §20.11 |
| G1-S20 | D24 resolved: each lot keeps its own shipping-policy version; compatible versions may share a group; incompatible versions form distinct groups or a deterministic refusal; never the earliest version indiscriminately | §20.12 |
| G1-S21 | Pricing group, planned shipment, and actual package / label are separate identities; D26 stays open with evidence preserved and no allocation rule implemented | §20.12, §20.13 |

SEC-1 interim D21 ruling (owner ruling, 2026-11-30 — authentication security
evidence, after the Nov 24–30 2026 registration and reset abuse). **Interim and
scoped:** it governs pseudonymous network evidence recorded for authentication
security events (sign-up, sign-in, password reset, email verification) and the
ephemeral counters that rate-limit them. It does not decide the §8.4
risk-decision evidence, its retention or roles, or vendor selection, which
remain D21. Implementation record: `docs/SEC1_AUTH_ABUSE_CONTAINMENT_AND_HARDENING.md`.

| Ruling | Subject | Section |
| --- | --- | --- |
| SEC-1-D21a | Network pseudonyms are HMAC-SHA256 under a dedicated secret, separate from every email-throttling credential | §8.4 |
| SEC-1-D21b | No raw IP address is stored in any durable security event record | §8.4 |
| SEC-1-D21c | Each event stores the trusted network source, country, proxy / VPN / Tor flags, classification confidence where available, and the policy version; and preserves action, outcome, reason, timestamp, and a pseudonymous account reference | §8.4 |
| SEC-1-D21d | Security events are purged automatically and auditably after 90 days | §8.4 |
| SEC-1-D21e | Access is operator-only, audited, and read-only | §8.4 |
| SEC-1-D21f | Privacy disclosures are updated before Production activation (implemented as the `/privacy/security` disclosure, linked from every authentication form; the full privacy notice remains a LEGAL item) | §8.4 |
| SEC-1-D21g | Redis network counters remain ephemeral, with TTL ≤ 1 hour | §8.4 |
| SEC-1-D21h | Pseudonymous network evidence is treated as potentially personal data, not anonymous information | §8.4 |

SEC-1B rulings (owner rulings, 2026-12-01 — governance and prelaunch security
closure). They preserve §8.1 and keep three authorities separate: commercial
market eligibility (§8.1, §28), the authentication network security control
(SEC-1), and per-action Risk Policies (§8.3, D20). Implementation record:
`docs/SEC1_AUTH_ABUSE_CONTAINMENT_AND_HARDENING.md` §4, §11, §13–§15.

| Ruling | Subject | Section |
| --- | --- | --- |
| SEC-1B-2 | §8.1 is preserved. Geographic marketplace eligibility is governed only by the versioned, database-backed Market Eligibility Policy; no country value compiled into code is authoritative. **US-only is the initial operator decision**, to be recorded as Market Eligibility Policy version 1.0.0 (US participants, origins, and destinations; USD; no territory or military address authorized, D19 unchanged) and put in force by a governed activation | §8.1, §28 |
| SEC-1B-3 | The network security policy is distinct from commercial market eligibility and from D20 per-action risk evaluation. It denies detected VPN, proxy, and Tor traffic on authentication, fails closed where its required evidence is unavailable, reads no country, and is **not enabled until its evidence source is operational and tested**. It is a mandatory floor (confirmed by SEC-1C-2) | §8.2, §8.3 (boundary), SEC-1 |
| SEC-1B-4 | No IP-intelligence purchase yet (including Vercel Priority). Vendor selection remains D21 | §8.2, D21 |
| SEC-1B-6 | The `/privacy/security` disclosure is scoped to the security record: it must not imply that Monacado never stores email addresses or that infrastructure providers never process IP addresses | §8.4, SEC-1-D21f |

SEC-1C rulings (owner rulings, 2026-12-01 — final governance and audit review).
Implementation record: `docs/SEC1_AUTH_ABUSE_CONTAINMENT_AND_HARDENING.md`
§4, §11, §13, §16–§18.

| Ruling | Subject | Section |
| --- | --- | --- |
| SEC-1C-1 | Recording and activating a Market Eligibility Policy version require the existing `marketplace-policy:govern` entitlement, checked before any read or write. Versions are immutable and hash-pinned; each record, activation, and retirement is attributed (actor and instant) in the same transaction as the act | §8.1, §28 |
| SEC-1C-2 | **Decision precedence.** The network security policy and the Market Eligibility Policy are mandatory floors. A D20 per-action Risk Policy may add restrictions (`VERIFY`, `REVIEW`, `DENY`) but may never override a DENY produced by either floor. A decision evaluated without its floors is a denial | §8.1, §8.3, D20 |
| SEC-1C-3 | Geographic eligibility (§8.1) stays separate from proxy / VPN / Tor security classification; neither policy reads the other's signals | §8.1, §8.2 |
| SEC-1C-4 | No IP-intelligence service is purchased yet (MaxMind, Vercel Priority, or other); vendor selection remains D21 | §8.2, D21 |
| SEC-1C-5 | The unused Vercel Protection Bypass for Automation secret is prepared for controlled revocation, after the owner verifies external dependencies | Prelaunch operations |
| SEC-1C-6 | The outbound email dispatcher is fail closed: it sends only when explicitly configured `OPEN` | §29, SEC-1 |

**Mandatory audit evidence (SEC-1C).** A successful password reset, a privilege
(entitlement) change, and a policy governance act each commit only together
with their durable evidence, in one transaction. Security-event retention
purges commit each deletion batch with its audit record. `SecurityEvent` rows,
rate-limit counters, and logs are best-effort operational telemetry and never
substitute for that evidence.

D18 ruling (owner ruling, 2026-12-04 — percentage-commission basis). Resolves
D18 by selecting option 2, reference wholesale. Superseded: the D18 interim
(fixed commissions only).

| Ruling | Subject | Section |
| --- | --- | --- |
| D18-1 | A percentage commission is calculated on reference wholesale `W_ref`, derived from `P` under the Commercial Policy version applicable at Offer-version authoring | §18 |
| D18-2 | The Offer version records `P`, `W_ref`, policy version, commission rate, rounding basis, and `C`; `C` is frozen for the version and never changes with final price, later wholesale calculations, or policy | §18, §20.4 |
| D18-3 | At commitment, frozen `C` is compared with actual `W`; `C > W` suspends promotion and notifies the Seller under the existing rule; no automatic adjustment | §18, §20.4 |
| D18-4 | Fixed-amount commissions remain supported | §18 |
| D18-5 | Historical percentage Offer versions without sufficient authoritative pricing evidence stay readable but cannot become newly promotable until replaced by a compliant version | §18, §19 |

R1 ruling (owner ruling, 2026-12-04 — restoring a commercially unavailable
promoted Listing). Raised by Phase 1.46E. Confirms the 1.46E interim; not to be
reopened.

| Ruling | Subject | Section |
| --- | --- | --- |
| R1 | A Commercial Policy change, a Seller-specific wholesale agreement, or an operator action cannot restore a commercially unavailable promoted Listing without a new Seller Offer version. Restoration requires a new compliant Seller Offer version, the required Promoter acceptance, and successful evaluation of every governing eligibility condition | §20.4 |

R2 ruling (owner ruling, 2026-12-05 — commercial validation and retry policy).
Replaces the five-attempt reconciliation behaviour of Phase 1.46G.

| Ruling | Subject | Section |
| --- | --- | --- |
| R2-1 | Commercial terms are validated deterministically when created, revised, activated, or accepted through the applicable governed operation. There is no perpetual commercial reconciliation sweep | §20.4 |
| R2-2 | A commercial-rule failure is final for those terms: the invalid state is recorded and the responsible Seller notified; it is never retried | §20.4 |
| R2-3 | A transient communication failure permits exactly one automatic retry; if it fails, the terminal failure is recorded and the responsible party notified. Configuration, authorization, schema, and business-rule failures are never retried automatically | §20.4 |
| R2-4 | A later authorized change to the commercial terms is a new validation event and never silently clears a historical conflict; R1 governs restoration | §20.4 |
| R2-5 | Technical operator alerts are kept separate from Seller-facing commercial notices | §20.4 |
| R2-6 | Scheduled processing exists only to execute outstanding durable work: pending validation events, the single authorized retry, and interrupted work within that limit. It never re-evaluates without a pending event | §20.4 |
| R2-7 | No recurring error-reminder process is authorized, for Sellers or operators. A failure is announced at most once, when first recorded; a scheduled run that executes succeeds even while earlier failures remain unresolved | §20.4 |
| R2-8 | A Seller-visible commercial error persists in the Seller's account until governed correction (a new compliant Offer version, then any required Promoter acceptance, under R1). It discloses no wholesale, commission, or margin outside authorized interfaces | §20.4 |
| R2-9 | Operator investigation is through a governed, read-only report generated on demand, never sent automatically | §20.4 |
