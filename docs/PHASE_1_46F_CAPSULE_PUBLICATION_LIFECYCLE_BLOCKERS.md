# Phase 1.46F — Governed Capsule Publication Lifecycle: Discovery and Blockers

> **Status: blocked at discovery (2026-12-04). No implementation, no migration.**
> The brief directs: *"If the resolver does not support a required operation,
> identify the gap and stop rather than inventing behavior"* and *"If resolver
> credentials, protocol capabilities, or governance decisions are missing,
> report the blocker rather than inventing a substitute implementation."* Each
> blocker below is one of those cases.
>
> **Authority.** [`MONACADO_PROJECT_CONTRACT.md`](MONACADO_PROJECT_CONTRACT.md)
> §3, §30, §34 (Complete AgentNet publication readiness), D15;
> [`CDD_ARCHITECTURE_DECISIONS.md`](CDD_ARCHITECTURE_DECISIONS.md) §10.3, §11.5;
> [`TRANSACTIONAL_TRUTH_AND_CAPSULE_PROJECTION_ADR.md`](TRANSACTIONAL_TRUTH_AND_CAPSULE_PROJECTION_ADR.md).
> Where this record and the Contract disagree, the Contract controls.

Ruling R1 was recorded in the same change (Contract §20.4 and ruling
appendix; [`PHASE_1_46E_DURABLE_PROMOTED_LISTING_AVAILABILITY.md`](PHASE_1_46E_DURABLE_PROMOTED_LISTING_AVAILABILITY.md) §5).

## 1. Existing publication infrastructure (Product only)

| Concern | What exists | Reusable for Offer / Listing? |
| --- | --- | --- |
| Publication record | `ProductPublication`: FKs to `ProductNode` and `ProductSourceRecordVersionRow`; unique `(nodeId, sourceRecordId, sourceRecordVersion)`; `supersedesCapsuleId` / `revokesCapsuleId` | **No.** Every key is Product-typed. The uniqueness rule is documented as REGISTER-only and "must be revisited" before any revoke / supersede operation ([`PRODUCT_PUBLICATION_PREPARATION.md`](PRODUCT_PUBLICATION_PREPARATION.md)) |
| Outbox, claims, leases, retry | `PublicationOutbox` (`PENDING → PROCESSING → RETRYABLE / COMPLETED / DEAD_LETTER / CANCELLED`), lease recovery, idempotency key | Pattern yes; table no. `operationType` is REGISTER only, the payload is validated as `PublishedProductCapsule`, and the row FKs `ProductPublication` |
| Submission attempts | `PublicationSubmissionAttempt` (immutable expectation, hashed claim token) | Pattern yes; FKs are Product-publication-bound |
| Receipts and reconciliation | `RegistrarReceipt`, at most one ACCEPTED per publication; local state kept separate from Registrar confirmation | Pattern yes; FKs are Product-publication-bound |
| Remediation | `PublicationRemediation` (RETRY / CLOSE, human decision) | Pattern yes; Product-bound |
| Worker | One-shot cycle `worker:publication:once`, worker-run records, health, internal status route | Product-only claim query |
| Transport | `HttpRegistrarRegisterTransport`, protocol `monacado.registrar` **1.0** | **No.** See §2 |
| Node identity | `ProductNode`, issued **offline** by Monacado's Registrar domain (`an:registrar:monacado`) | Product only. See §3 |

**Production state (read-only count, 2026-12-04):** 0 Product Nodes,
0 publications, 0 outbox items, 0 submission attempts, 0 receipts, 0 worker
runs, 0 Offers, 0 Listings. The Registrar and worker configuration variables
exist by name in Production; no publication has ever run. The 0E.7 record
states that live Registrar calls and Resolver integration are deferred.

## 2. Blocker B1: Registrar protocol capability

The only resolver contract is `monacado.registrar` 1.0
(`src/contracts/product/registrar-transport.ts`):

- `operation` is the literal `REGISTER`, in both request and response.
- `capsule` is typed `PublishedProductCapsule`; the request builder refuses any
  non-REGISTER attempt.
- There is **no WITHDRAW, REVOKE, or SUPERSEDE operation**, and no
  Offer- or Listing-capsule request type.
- Supersession and revocation exist only as capsule metadata (`supersedes`,
  `revokes`) carried *inside* a new REGISTER. Whether the remote Registrar or
  Resolver honours a `revokes` capsule, or stops resolving a superseded one, is
  not specified anywhere in the repository.

Withdrawal of an unavailable Listing (brief §6) therefore has no defined
resolver operation. Inventing one (a new verb, a "tombstone" capsule, or a
Node lifecycle change pushed to the Registrar) would be inventing resolver
behaviour, which the brief forbids.

**Needed:** a versioned Registrar protocol revision (for example 1.1 or 2.0)
that names the capsule types accepted and the withdrawal and supersession
semantics, confirmed against the actual Registrar or Resolver.

## 3. Blocker B2: Node identity and its governance

Both capsule projections require Registrar-issued Nodes supplied by context,
and refuse to fabricate them (Contract §30: *no synthetic, placeholder, or
unknown Nodes*):

| Capsule | Nodes required | Exists? |
| --- | --- | --- |
| Offer `3.0.0` | `offerNode`, `productNode`, `authorityNode` (Seller) | Product Node only |
| Promoted Listing `2.0.0` | `listingNode`, `productNode`, `storefrontNode`, `controllerAuthorityNode` (Promoter), `pricedByOffer` (Offer Node), `sellerAuthority` | Product Node only |

The open governance questions are recorded, not decided:

- **Whether an Offer receives its own Node**, and **which public identity a
  Seller's authority projects to**
  ([`AUTHORITATIVE_OFFER_SOURCE_MODEL.md`](AUTHORITATIVE_OFFER_SOURCE_MODEL.md)
  §16, items 1–2).
- **What warrants a Listing Node**
  ([`LISTING_CAPSULE_PROJECTION.md`](LISTING_CAPSULE_PROJECTION.md) §13) and a
  **Storefront Node**
  ([`STOREFRONT_CAPSULE_PROJECTION.md`](STOREFRONT_CAPSULE_PROJECTION.md) §10).
- **Participant Nodes**: ADR §11.5 states a direction (one participant Node
  holding several roles) but no issuance rule, and Contract §30 requires a
  governed public Creator identity before Product publication. No Creator Node
  exists.

**Needed:** an owner ruling on Node issuance for Offer, Listing, Storefront,
and participant authority, consistent with ADR §11.5 and Contract §30.

## 4. Blocker B3: Contract publication readiness and D15

- The Contract gap register lists **Complete AgentNet publication readiness
  (§30)** as open, under the sequencing constraint in Part VIII.
- **D15** is open. Its interim (*capsules carry no availability; only
  purchasable Listings project*) implies that an unavailable Listing's
  published capsule must stop presenting it. *How*, by revocation, supersession
  or Node lifecycle, depends on B1.
- An Offer capsule's `itemOffered` names the Product Node. Publishing it before
  the Product capsule can be published would expose a relationship to an
  unpublished Node.

## 5. What is not blocked, and is ready to consume

Once B1 to B3 are resolved, the following stand unchanged:

- **Eligibility.** `readPromotedListingProjectionInputIn` wraps the commerce
  gate, including the durable `COMMERCIALLY_UNAVAILABLE` state. It returns
  `null` for any refusal, so publication needs no separate calculator.
- **Offer projection.** `projectOfferCapsule` produces `3.0.0` with exact
  provenance (`offerSourceRecordId`, version, `generatorVersion`) and no
  commission or private economics.
- **Re-evaluation trigger.** `evaluateAllPromotedListingsAvailability` is the
  idempotent recovery sweep. Phase 1.46G wired it to Commercial Policy
  activation through a durable intent and a leased worker
  ([`PHASE_1_46G_COMMERCIAL_POLICY_ACTIVATION_RECONCILIATION.md`](PHASE_1_46G_COMMERCIAL_POLICY_ACTIVATION_RECONCILIATION.md)).
- **Patterns.** The Product pipeline's outbox, lease, attempt, receipt and
  remediation patterns. Generalising them is the intended reuse, rather than a
  second framework, but it needs a migration whose shape depends on B1 (which
  operations exist) and B2 (which Nodes are keys).

## 6. Decisions requested

1. **B1:** the Registrar protocol revision, its capsule types, and its
   withdrawal and supersession semantics.
2. **B2:** Node issuance rules for Offer, Listing, Storefront, and Seller and
   Promoter authority.
3. **B3:** whether 1.46F proceeds before Contract §30 readiness and the Creator
   identity, and the D15 withdrawal form.
4. Optionally, approve wiring the availability sweep to Commercial Policy
   activation as a separate small phase, since it is resolver-independent.
