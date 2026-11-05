# Listing Persistence (Phase 0M.7)

> **G1-D1 (2026-11-05).** Persistence of a Promoter-set retail price on
> promoted Listings is superseded (Contract §15); existing columns become
> history in the next implementation phase.

The authoritative Listing record, its immutable source-record versions, and the
narrow service over them — the **last** missing middle stage in the marketplace's
persistence chain.

With this phase the declared pipeline

```
AUTHORITATIVE_SOURCE_MODEL → AUTHORITATIVE_SOURCE_VERSION
  → PROJECTION_MAPPING → CAPSULE_PROJECTION_SHAPE → CAPSULE_PROJECTION
```

has its second stage for **every publishable entity**. A persisted Listing source
version now feeds the existing capsule projection directly and produces a capsule
byte-identical to the equivalent canonical in-memory source.

**This phase adds no Listing fact and no economic rule.** `0M.4A` remains the
authority on what a Listing is and how its economics reconcile; `0M.7` stores
exactly that and nothing more.

---

## 1. Stable Listing versus immutable source versions

Two tables, mirroring the Product, Storefront, and Offer pattern.

**`Listing`** is the enduring identity: `internalListingId`, the constant
`listingSourceRecordId`, the `currentSourceRecordVersion` pointer, the three
placement references, and denormalized `listingType` and `lifecycle` for
querying. The denormalized copies move with the pointer inside the same
transaction and are never an independent truth.

**`ListingSourceRecordVersionRow`** holds complete, immutable snapshots. A
material change inserts a new row; **no historical row is ever updated in
place.** Each snapshot carries every material field rather than a delta.

`@@unique([listingSourceRecordId, sourceRecordVersion])` — a version label mints
once, enforced by the index rather than by a read-then-write check. Version
labels are caller-supplied, matching every prior entity.

## 2. SELLER_DIRECT versus PROMOTED

The discriminated union is **preserved, not collapsed**. `listingType` is the
NOT NULL discriminator; each branch's fields are nullable columns read only when
the discriminator selects them, and the mapper rebuilds the union *from* the
discriminator. A `SELLER_DIRECT` row reconstructs with no `offerDependency` field
at all, and a `PROMOTED` row with no `sale` field — the structural impossibility
`0M.4A` designed, carried intact through storage.

Both branches carry an ordinary commercial retail price. Neither branch acquires
the other's fields, and a version that changes branch writes the vacated arm as
explicit `NULL` so no residue survives.

## 3. Product relationship

Every Listing references a persisted `Product` through `internalProductId`, on
both the stable row and every version row, **RESTRICT** on each.

No Product descriptive fact is duplicated — a Listing places a Product; it does
not restate one (ADR §2). Product availability is a *supplied* input to buyer
eligibility, never read here: it is the Product model's question, and this phase
adds no second answer.

## 4. Storefront relationship

Every Listing references a persisted `Storefront` through `storefrontId`, on both
tables, **RESTRICT** on each.

**No reverse Listing array or column is added to the Storefront.** `0M.3A` is
explicit that Listings reference Storefronts and never the reverse. The Prisma
back-relation on `Storefront` is a required virtual field, not a column — a test
asserts the Storefront tables gain no `internalListingId`, no retail price, and
no listing count. Storefront presentation facts are not duplicated; Storefront
remains independent authority.

## 5. Controller Participant relationship

`controllingParticipantId` references `MarketplaceParticipant` on both tables,
plus `authorizedByParticipantId` on the version row — all **RESTRICT**.

The branch decides which role the controller must hold: **SELLER** for
`SELLER_DIRECT`, **PROMOTER** for `PROMOTED`. There is **no Seller table and no
Promoter table** — roles stay additive assignments on the single neutral
participant identity settled in `0M.5`.

Authority is never inferred from Account ownership: the acting account is
resolved to a `MarketplaceSubject` through the existing `0M.5` machinery, and the
subject must additionally *be* the controlling participant.

## 6. The exact accepted Offer source-version binding

This is the centre of the phase.

A promoted Listing binds **one exact persisted `OfferSourceRecordVersionRow`**,
through a **composite foreign key** onto the
`(offerSourceRecordId, sourceRecordVersion)` unique key `0M.6` established:

```prisma
acceptedOfferVersion OfferSourceRecordVersionRow? @relation(
  fields:     [acceptedOfferSourceRecordId, acceptedOfferSourceRecordVersion],
  references: [offerSourceRecordId, sourceRecordVersion],
  onDelete:   Restrict)
```

That makes three guarantees structural rather than merely procedural:

- a promoted Listing **cannot** name an Offer version that does not exist — the
  database refuses the row;
- the accepted version **cannot be deleted** while a Listing depends on it;
- the binding **never follows the Offer's current-version pointer**, because it
  names a version label rather than reading the stable Offer row.

Both columns are `NULL` for `SELLER_DIRECT`, and MySQL's MATCH SIMPLE semantics
leave that branch unconstrained by the composite key.

The accepted wholesale price, currency, and commission-policy version are read
**from the persisted Offer version**, never from the caller: a caller-supplied
number could disagree with the Offer actually accepted, which is precisely the
divergence the exact binding prevents. The service also confirms the Offer is for
the same Product the Listing places.

### When the Offer advances

**Nothing happens to the Listing.** It remains bound to the version it accepted.
A promoter agreed to a number, and a new number is a new agreement.

The accepted binding moves **only** when a caller explicitly names a different
exact version in an update. There is no "rebind to current" flag and no code path
that upgrades an accepted version by observing a newer one. Prior Listing
versions continue to record what was originally accepted.

> **Phase 1.42.** Offer versions are now `STANDING` or `SCHEDULED_PROMOTION`, and
> pausing, resuming, or withdrawing an Offer mints no version at all. None of it
> touches a Listing's binding. A Listing whose Seller pauses, withdraws, or lets
> the Offer end stops being buyer-active through the Offer's **current derived
> lifecycle** (`OFFER_NOT_CURRENTLY_OFFERED`), with the accepted version left
> exactly as it was. Applying a running promotion to a promoted Listing, and
> review on Offer change, remain deferred (Contract §19, §34).
>
> **Phase 1.44.** Promoter acceptance now exists as `PromotionOfferAcceptance`
> (per cycle, per exact package; `PRODUCT_PERSISTENCE.md`). The Listing's
> `acceptedOffer*` binding is untouched and not migrated; reconciling it with
> package acceptance, and gating promoted Listings on coverage, is Phase 1.45.
>
> **Phase 1.45 — this section is now LEGACY.** The Offer-copying path that wrote
> the binding above is retired (`createPromotedListing` and promoted revisions
> refuse with `PROMOTED_LISTING_PATH_RETIRED`). Promoted Listings are written
> only by `promoted-listing-service.ts`, with a new nullable column
> `ListingSourceRecordVersionRow.promotedTermsBasis = 'PROMOTION_PACKAGE'`: the
> Listing is Product + Storefront + Promoter + an optional retail price, and
> **names no Offer**. Every `accepted*` column and `upstreamReviewState` is NULL
> on such a row — the CHECK
> `ListingSourceRecordVersionRow_promoted_terms_basis_check` enforces it for the
> five non-key columns (MySQL refuses a CHECK over a column in a foreign key's
> referential action, error 3823), and the write path and the mapper enforce it
> for `acceptedInternalOfferId`, `acceptedOfferSourceRecordId`, and
> `acceptedOfferSourceRecordVersion`. Which Seller terms govern, whether the
> Promoter is authorized, and whether it accepted them are derived at an instant
> by `readPromotedListingCommerceIn` from the Product's current Offer, the
> current Promotion Authorization cycle, and its `PromotionOfferAcceptance` rows,
> so an Offer revision, a promotion starting or ending, a revocation, or a
> re-approval writes nothing to the Listing. Legacy rows (NULL basis, `accepted*`
> populated) remain readable as history and are refused at checkout
> (`PROMOTED_COMMERCE_NOT_ENABLED`).
>
> **Phase 1.46 — the sale.** Checkout asks `readPromotedListingCommerceIn`
> (purpose `TRANSACTION`) at the checkout instant. Because that answer is
> derived from current state and the economic snapshot is written only when
> payment confirms, the Order freezes what the gate passed under —
> `promotionAuthorizationId`, `promotionOfferAcceptanceId`, and the exact
> governing Offer version (`promotedOfferSourceRecordId` /
> `promotedOfferSourceRecordVersion`). The snapshot records the two authority
> ids beside its existing Offer binding, and completion and reconstruction
> recompute the economics from those immutable rows. The Listing row itself
> still names no Offer.

## 7. Retail price and the scheduled sale

The commercial retail price is persisted as an authoritative Listing fact in
integer minor units with the contract's currency rules. It is the **merchandise
price alone**.

### Both retail columns are NULLABLE, and they are a pair (Phase 1.34)

`retailPriceMinorUnits` and `retailPriceCurrency` are both nullable, and only a
`SELLER_DIRECT` placement may use that: a private `DRAFT` Listing is placement,
and placement precedes commercial terms
([`LISTING_SOURCE_MODEL.md`](LISTING_SOURCE_MODEL.md) §2a). Both NULL is an
unpriced placement; both present is a priced one; **one without the other is
corruption**, refused by the mapper on the way out with
`CorruptListingRecordError` rather than repaired — every possible repair would
invent a commercial fact.

MySQL cannot express that pairing as a column constraint, so it is held where it
can be held structurally: the contract keeps price and currency in one nested
object, so half a price is unrepresentable rather than rejected after the fact,
and `placementToColumns` writes the two as an explicit pair of NULLs.

A `PROMOTED` row whose price columns are NULL fails at the contract, because that
branch's `retail` is not nullable. Existing priced Listings are untouched.

The `SELLER_DIRECT` sale schedule persists all four fields — price, currency,
inclusive start, exclusive end — **all present or all NULL**, mirroring the
contract's single nested object. `0M.4A`'s cross-field rules hold at the
persistence boundary: same currency as ordinary retail, strictly lower, and end
after start.

**The ordinary retail price is never overwritten while a sale runs**, so the
price to return to still exists when the window closes.

### Nothing derived from a clock is stored

There is no `currentPrice`, `effectivePrice`, `pricedAt`, or `saleIsActive`
column. The effective price is computed by `0M.4A`'s own
`effectiveSellerRetailPrice` from the persisted schedule plus a **supplied**
instant.

The consequence is the point: **a Listing needs no database write when a sale
reaches its start or its end.** An integration test crosses all four boundaries —
before, at the inclusive start, mid-window, and at the exclusive end — and asserts
that every version row and the stable row are byte-identical afterwards, with no
new version minted.

## 8. MoR economics boundary

**No derived economics are persisted.** There is no column for Monacado's
retained amount, the MoR wholesale-acquisition amount, seller proceeds, promoter
retail spread, promoter net proceeds, promoter margin rate, the seller-funded
commission, or the minimum viable retail price.

Each is computed by `0M.4A` from three inputs: the Listing's commercial retail
price, the accepted Offer source version, and a **supplied** versioned Monacado
wholesale-acquisition policy. A stored copy would be a second answer that goes
stale the moment any input moves.

The acquisition policy is supplied per call and **never persisted** — a
commercial decision must not become stored state or a code constant. `0M.R` will
own choosing it. **Monacado's 7.5% + $1.00 retail policy is hard-coded nowhere**
in this phase, asserted by test; the integration suite uses a deliberately
synthetic policy.

### Promoted viability

At creation, and at any update that reprices or rebinds with a policy supplied,
the service calls `calculatePromotedListingEconomics` and maps its bounded
refusal codes onto a persistence error. **The formula is not reproduced** — the
contract throws `NEGATIVE_PROMOTER_PROCEEDS`, and the result is discarded because
it is a check, not a stored fact.

A test computes the exact threshold with `minimumViablePromotedRetailPrice`,
confirms that **one minor unit below it is refused**, and that the minimum itself
is accepted.

## 9. Tax, shipping, and JIT inventory boundaries

No transaction tax, VAT, GST, shipping, freight, delivery, or checkout total is
persisted as Listing economics, and no column exists for any of them. The
business rule is unchanged:

```
commercial retail price + transaction tax + shipping = later checkout amount
```

Tax and shipping stay outside Monacado's retention basis, the MoR acquisition
basis, the Offer commission, and the promoter's retail margin.

**JIT Monacado Inventory remains the commercial model, not an operation.** This
phase persists the commercial Listing facts and nothing else: no physical
custody, warehouse inventory, fulfillment orchestration, shipping-label workflow,
supplier payout, or transaction-time acquisition ledger. No transaction exists in
`0M.7`, so the acquisition operation is not built.

`0M.T` owns tax and MoR transaction accounting; `0M.9` owns checkout.

## 10. Authorization

Every decision comes from the **existing** `0M.1` capability vocabulary, fed a
`MarketplaceSubject` materialized from persisted account, participant, role, and
entitlement rows. There is no parallel Listing permission model.

- `SELLER_DIRECT` → `canCreateSellerDirectListing`, emitting
  **`listing:seller_direct:create`** (requires **SELLER**)
- `PROMOTED` → `canCreatePromotedListing`, emitting
  **`listing:promoted:create`** (requires **PROMOTER**)

A capability decision answers *"may this kind of participant do this kind of
thing"*; it does not answer *"is this that participant"*. Both are required, so
the service additionally requires the subject to **be** the controlling
participant — conflating the two would let any promoter edit any other's Listing.

Refusals carry the closed `CapabilityReasonCode` vocabulary — never free text,
never a private value, never an amount.

> ### The seller-direct capability was added in this phase
>
> `0M.1`'s `MARKETPLACE_CAPABILITIES` originally contained
> `listing:promoted:create` and **no seller-direct counterpart** — the vocabulary
> predates `0M.4A` splitting Listings into two branches, so it named only the
> promoted half. An early draft of this phase worked around the gap by reusing
> `canCreateDraftProduct`, which has the right gate but the wrong meaning.
>
> That coupling is now corrected. `0M.7` adds
> **`listing:seller_direct:create`** to the authoritative vocabulary — thirteen
> members, still closed — together with `canCreateSellerDirectListing`, which
> applies the same drafting gate the promoted decision uses, against the SELLER
> role.
>
> **Product drafting and Listing creation are distinct authorization concerns.**
> Authoring a Product's authoritative facts and placing a Product for sale are
> different acts. `product:draft:create` governs the former and nothing else; its
> semantics are unchanged, the two capability strings are never aliased, and
> Product creation depends on no Listing capability. One capability answering
> both questions would mean a future change to either rule silently moved the
> other.
>
> Nothing else in the authorization model changed: the same drafting gate, the
> same closed reason-code vocabulary, and the same separate check that the
> subject *is* the controlling participant.

## 11. Lifecycle and buyer-active gating

A Listing is created `DRAFT`; going live is a separate act, checked against
`0M.4A`'s own transition table.

### Commercial terms are required before commercial activation (Phase 1.34)

`DRAFT → ACTIVE` refuses a placement carrying no retail price, with the bounded
`LISTING_COMMERCIAL_TERMS_REQUIRED`. It is deliberately **narrow**: it asks only
the question the same phase's loosening opened — is there a price at all — and
nothing about Offer terms, promoted economics, or the active-Listing allowance.
Those are the governed commercial-readiness gate the activation phase owns.

### `Listing.listingRef` — the application-facing placement reference (Phase 1.35)

The selector a route, a form action, or a page link names a Listing by. It
exists because every identifier a Listing had before it is internal:
`internalListingId` is `mon:listing:<opaque>`, `listingSourceRecordId` is
`mon:srec:<opaque>`, and the primary key is a primary key. A placement was
therefore write-only — creatable, and then never referable to again, which is
why nothing could withdraw one.

- **It names the AGGREGATE, not a version.** A Listing mints a new immutable
  source version whenever its material state moves, and the reference does not
  move with it. A link held before a withdrawal still names the same placement
  after it.
- **Opaque, un-namespaced, and carrying no business meaning.** Not the Product,
  the Storefront, the controller, the lifecycle, or the version. Because every
  internal identity carries a `mon:` or `an:` prefix and this carries none, it
  cannot be read or used as one.
- **Server-minted, with no input path.** 32 CSPRNG-drawn Crockford characters
  (160 bits) from the shared `randomApplicationRef`. A populated-database
  backfill writes `HEX(RANDOM_BYTES(16))` — 128 bits over a strict subset of the
  same alphabet — so both paths clear 128 bits and produce the same shape.
- **Both creation paths mint one**, seller-direct and promoted alike: the
  reference identifies the placement, not its commercial type. Minting it only
  for one branch would make the column's meaning depend on how the row was
  created.

It is **application routing identity, not semantic or public AgentNet
identity**: not a capsule fact, part of no source version, absent from every
projection, and never published.

### Withdrawing a private DRAFT placement (Phase 1.35)

`withdrawDraftPlacement` exposes exactly one transition — `SELLER_DIRECT` +
`DRAFT` → `WITHDRAWN` — through the ordinary versioned path. It resolves the
reference, labels the next version with `nextListingSourceRecordVersion`, and
delegates to `createListingSourceVersion`; the transition table, the authority
decision, the version insert, and the pointer advance are all that function's,
unchanged.

**The ordering is an authorization boundary.** The acting participant is
resolved first, then the reference, then **control**, and only then state. A
reference naming nothing and a real placement belonging to another Seller are
one answer, so a caller holding a guessed reference cannot learn that it exists,
who holds it, or what state it is in. `LISTING_NOT_WITHDRAWABLE` is safe to be
specific because control has already been established when it is raised.

**The release falls out of the lifecycle, not out of this command.** `WITHDRAWN`
is terminal, so `currentPlacementMarkerFor` clears the marker in the same
statement that moves the lifecycle — nothing here writes the marker. The pair is
free again, the replacement placement gets its own new `listingRef`, and the
withdrawn Listing keeps its whole history.

**Everything else is refused and stays refused**: `ACTIVE` and `SUSPENDED`
belong to the activation work that put them in front of buyers; `ENDED` and
`WITHDRAWN` are terminal and must mint nothing; `PROMOTED` is not self-service
in either direction. The destination is not a parameter — a caller able to name
a target state would be a caller able to name `ACTIVE`.

### Pricing a private DRAFT placement (Phase 1.36)

`setDraftPlacementPrice` exposes one commercial act — a `SELLER_DIRECT`
placement in `DRAFT` receives or changes its own retail price — through the
ordinary versioned path. It resolves the reference, labels the next version with
`nextListingSourceRecordVersion`, and delegates to
`createListingSourceVersion`; the material comparator, the authority decision,
the version insert, and the pointer advance are all that function's, unchanged.

**The ordering is the same authorization boundary withdrawal uses**, and it
matters more here: participant, then reference, then **control**, then state.
A reference naming nothing and a real placement belonging to another Seller are
one answer, so this route cannot become a price list for a competitor's private
shelf. `LISTING_NOT_REPRICEABLE` and `LISTING_PRICE_UNCHANGED` are safe to be
specific because control has already been established when either is raised.

**The price is written where the price lives — the version row, never the stable
one.** `Listing` has no price column and gains none; §7's nullable pair moves
from both-NULL to both-present on the new version, and the superseded version
keeps the value it recorded. There is no update to a historical row, and the
`Listing` pointer, `lifecycle`, `listingType`, and `currentPlacementMarker` move
exactly as they do for any other material change — which here means the
lifecycle does not move at all.

**No migration was required, and none was made.** Phase 1.34 made
`retailPriceMinorUnits` and `retailPriceCurrency` nullable and the mapper already
writes them as a pair; Phase 1.36 writes values into columns that were waiting
for them.

**A repeat of the current price mints nothing.** It is answered before the write
opens, from the current version's two price columns, and the write path's own
comparator catches the racing second caller — both answer
`LISTING_PRICE_UNCHANGED`, on the same reasoning that makes a second withdrawal a
refusal rather than a no-op.

**Money crosses the boundary as a decimal exactly once.** The authoritative shape
is integer minor units throughout; `parseRetailAmount` converts a user-facing
`"19.99"` into `1999` by string surgery over a fixed exponent, with no
floating-point arithmetic and with over-precision refused rather than rounded.
`USD` is the only accepted currency, because the repository holds no currency
registry from which an unknown currency's minor-unit exponent could be read.

**Everything else is refused and stays refused**: `ACTIVE` and `SUSPENDED`
belong to the activation work that put them in front of buyers; `ENDED` and
`WITHDRAWN` are terminal; `PROMOTED` retail is governed by its accepted Offer
version and its non-negative-proceeds check. Clearing a price back to NULL is
**deferred** — `UpdateListingInput.retail` is optional rather than nullable, so
the authoritative update path cannot express it yet.

### One current placement per Product + Storefront (Phase 1.34)

`Listing.currentPlacementMarker` holds the canonical string `CURRENT` while an
aggregate still holds its (Product, Storefront) pair, and NULL once a **terminal**
lifecycle state — `ENDED` or `WITHDRAWN`, the two the transition table leaves
with no exit — has released it. The value is derived from the lifecycle by
`currentPlacementMarkerFor`, driven by `0M.4A`'s own terminal predicate, and
written in the **same statement** that moves the lifecycle, so the two cannot
disagree. No release transition was invented for it: both terminal states already
existed.

The composite unique index `(internalProductId, storefrontId,
currentPlacementMarker)` then makes
[`MARKETPLACE_ASSORTMENT_AND_LISTING_RULES.md`](MARKETPLACE_ASSORTMENT_AND_LISTING_RULES.md) §5
a database guarantee. MySQL's unique indexes do not constrain NULLs, so **any**
number of released placements may exist for a pair while at most one may be
current. Immutable historical source versions are unaffected — they are rows on
the version table, not aggregates.

It is deliberately not a Boolean. `false` would be a second "current" namespace
the index would police as its own, so two Listings could be current-by-another-
name for the same pair.

**Two layers, and the split is the point.** The service asks
`requireNoCurrentPlacement` inside the write transaction so an ordinary caller
receives the bounded `LISTING_ALREADY_EXISTS`; the index refuses the caller that
raced past that check before the first committed, and its `P2002` is translated
back to the **same** error rather than escaping as a generic persistence failure.
The refusal names no Listing and carries no database message.

**The same rule governs both branches**, because placement uniqueness is a
property of the shelf rather than of who put the item on it.

**Buyer-active is derived, never stored.** `evaluateListingBuyerEligibility`
computes it from the Listing, Product availability (supplied), Storefront
exposure, controller status, controller role status, and — for promoted Listings
— the accepted Offer version's own commercial state. Every failing condition is
reported, not just the first.

**Expect `buyerActive: false` through `0M.7`, and that is correct.** A drafting
participant is not `ACTIVE`, and a draft Storefront is not publicly accessible.
Nothing here bypasses those gates to make a test pass; Listings persist while
remaining non-purchasable until `0M.8` and later phases supply the missing state.
No checkout capability is added.

## 12. Transactionality

Creating a Listing (or a new version) and advancing the stable pointer happen in
**one transaction**, so the database cannot hold a pointer without a version,
partially created history, a pointer advance without a row, or a promoted Listing
referencing a nonexistent Offer version. The Offer-version read and the
Product-agreement check happen inside the same transaction as the write.

Reading back a stable record whose pointer names no version raises
`CorruptListingRecordError` rather than returning half a Listing.

## 13. Foreign keys and delete behaviour

**Ten foreign keys. All `RESTRICT`. No `CASCADE` anywhere**, and none was
required:

| From | To | Rule |
| --- | --- | --- |
| `Listing.internalProductId` | `Product` | RESTRICT |
| `Listing.storefrontId` | `Storefront` | RESTRICT |
| `Listing.controllingParticipantId` | `MarketplaceParticipant` | RESTRICT |
| `…VersionRow.internalListingId` | `Listing` | RESTRICT |
| `…VersionRow.internalProductId` | `Product` | RESTRICT |
| `…VersionRow.storefrontId` | `Storefront` | RESTRICT |
| `…VersionRow.controllingParticipantId` | `MarketplaceParticipant` | RESTRICT |
| `…VersionRow.authorizedByParticipantId` | `MarketplaceParticipant` | RESTRICT |
| `…VersionRow.acceptedInternalOfferId` | `Offer` | RESTRICT |
| `…VersionRow.(acceptedOfferSourceRecordId, acceptedOfferSourceRecordVersion)` | `OfferSourceRecordVersionRow` | RESTRICT |

Deleting a Product, Storefront, participant, Offer, accepted Offer version, or a
Listing beneath its own history is refused by the database.

## 14. Exact source reconstruction

`versionRowToSourceVersion` is total and lossless; a malformed row raises a
bounded `CorruptListingRecordError` naming field paths only. There is **no
best-effort repair** — corrupt authoritative state must not reach a projection.

Three all-or-none rules carry the weight:

1. **The discriminator drives the branch.** An unrecognised value falls through
   to the contract, which refuses it rather than guessing.
2. **The sale arm is all four columns or none.** A partial arm is corruption, not
   a sale with defaults — a repaired sale would misprice.
3. **The Offer binding is all seven columns or none.** A partial binding cannot
   say which version the promoter accepted, and there is no safe fallback:
   reading "the current Offer" would bind terms nobody agreed to.

Money stays exact — `BIGINT` values outside `Number.MAX_SAFE_INTEGER` are refused
rather than rounded. Instants normalize to canonical millisecond UTC ISO-8601, as
in every prior phase.

## 15. Projection compatibility

A reconstructed persisted version feeds
`listingSourceRecordToCapsuleProjection` unchanged. **No capsule semantics were
altered**, and no contradiction was exposed.

- `SELLER_DIRECT` publishes a self-describing price: base price **and** the sale
  schedule, so the capsule stays semantically correct as time advances and **no
  publication is required merely because a sale starts or ends**.
- `PROMOTED` publishes base retail only.
- Neither emits `currentPrice` or `pricedAt`.

A test proves a capsule from the **persisted** source is byte-identical under
canonical JSON to one from an **independently constructed** canonical source
under the same context.

### The public Offer-reference privacy rule

**A promoted Listing capsule publishes no Offer reference, and this phase keeps
it that way.** `0M.4B` made the decision deliberately: the Offer capsule
publishes its own wholesale price, so a reference would let a consumer subtract
it from the published retail price and recover the promoter's spread. *A
reference that discloses by composition discloses just the same.*

A test asserts the projected promoted capsule contains no Offer source-record id,
no Offer Node, no wholesale figure, no commission, and none of the seller,
promoter, or Monacado economics — while the promoter's own retail price, which is
what a buyer pays, is public.

## 16. Test isolation

The integration suite cleans up **only its own fixtures**, matched by a
`mon:product:M7PR0D…` prefix and a `listing-ctl…` email prefix. There is no
global `product.deleteMany({})` or equivalent against Product, Storefront,
Participant, Account, or publication tables.

`0M.6` exposed why that matters: other suites' Products are referenced by their
Nodes, publications, and outbox rows, so a blanket delete hits the very RESTRICT
rules these phases rely on. The suite was verified **alone, inside the full DB
integration suite, and across repeated consecutive runs**.

## 17. Deferred

Not implemented, and named rather than silently omitted: Listing AgentNet Node
issuance, publication, Registrar registration, and Resolver integration; Offer
publication; payment-provider onboarding and Stripe (`0M.8`); checkout, Order,
settlement, payout, refunds, and chargebacks (`0M.9`); tax calculation and the
MoR transaction ledger (`0M.T`); shipping execution and fulfillment; the
risk-management engine (`0M.R`); participant capsule; HTTP routes and UI.

## Reference

- [`LISTING_SOURCE_MODEL.md`](LISTING_SOURCE_MODEL.md)
- [`MARKETPLACE_ASSORTMENT_AND_LISTING_RULES.md`](MARKETPLACE_ASSORTMENT_AND_LISTING_RULES.md) — governing assortment rules and the gaps before promoted Listings launch (Phase 1.33)
- [`LISTING_CAPSULE_PROJECTION.md`](LISTING_CAPSULE_PROJECTION.md)
- [`OFFER_PERSISTENCE.md`](OFFER_PERSISTENCE.md)
- [`STOREFRONT_PERSISTENCE.md`](STOREFRONT_PERSISTENCE.md)
- [`MONACADO_MOR_BUSINESS_MODEL.md`](MONACADO_MOR_BUSINESS_MODEL.md)
- [`TRANSACTIONAL_TRUTH_AND_CAPSULE_PROJECTION_ADR.md`](TRANSACTIONAL_TRUTH_AND_CAPSULE_PROJECTION_ADR.md)
- [`CDD_ARCHITECTURE_DECISIONS.md`](CDD_ARCHITECTURE_DECISIONS.md)
