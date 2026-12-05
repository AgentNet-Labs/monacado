# Phase 1.46E — Durable Promoted Listing Availability

> **Status: deployed** — committed as `95c7002` (parent `78abc5b`) and
> deployed to Production on 2026-12-04, after its additive migration
> `20261206120000_promoted_listing_commercial_unavailability` was applied.
> Production remains unpublished: no DNS, Vercel Authentication on, outbound
> email held.
>
> **Authority.** [`MONACADO_PROJECT_CONTRACT.md`](MONACADO_PROJECT_CONTRACT.md)
> §20.4 (wholesale/commission conflict), §18, §30; D18; 1.46C review ruling 6.
> Where this brief and the Contract disagree, the Contract controls.

## 1. Existing authority reused

| Concern | Reused, unchanged in role |
| --- | --- |
| Whether a promoted Listing may activate or sell | The commerce gate `readPromotedListingCommerceIn` and its pure decision `decidePromotedListingCommerce` |
| Seller resale availability, Promotion Authorization, acceptance, Product and Offer state, Storefront access, participant standing and restrictions | Read by the gate, as before |
| `C > W` / `W < 0` under the policy in force | `evaluatePromotedPrice` (Phase 1.46C, D12) |
| The Seller's notice | The `OFFER_COMMERCIAL_CONFLICT` notification obligation, idempotent by its obligation key |
| Buyer view, Promoter panel, capsule input, activation, checkout | All already call the gate |

There is **no second availability authority**. The durable record is a
finding of the gate, and the gate reads it back. Everything that already
consults the gate (activation, checkout, the public Listing page, the
Promoter's panel, the capsule projection input) therefore agrees without
changes of its own. The Listing lifecycle is untouched; it stays the
Promoter's intent.

## 2. The durable Unavailable representation

The table is `PromotedListingCommercialUnavailability`, with one row per
(Listing, governing Offer version). Each row records:

- the Listing, Product, Offer, Offer source record and **version**, and the
  Seller;
- the **Commercial Policy id and version** under which `W` was derived;
- a bounded `reasonCode`: `COMMISSION_EXCEEDS_WHOLESALE` or
  `WHOLESALE_NEGATIVE`;
- `detectionContext`: `ACTIVATION`, `CHECKOUT` or `EVALUATION`;
- `detectedAt`;
- the **`notificationObligationId`** of the Seller's notice (FK, RESTRICT);
- `clearedAt` and `clearedReasonCode`, set together, once.

Database guarantees:
- **UNIQUE** (Listing, Offer record, version), so repeated or concurrent
  detections give one row;
- **FKs** onto Listing and NotificationObligation (RESTRICT);
- **CHECK** constraints for bounded codes and all-or-nothing clearing.

**Effect.** While an open row names the Offer version that governs a promoted
Listing, the gate adds the blocker **`COMMERCIALLY_UNAVAILABLE`**. The rule is
keyed by Offer version, so it covers every promoted Listing on that version,
including one placed after the detection. It holds even when the policy now in
force would price the version.

**Untouched:**
- Listing versions and history;
- `C`, `W_ref` and `P`;
- Seller, operator, suspension and revocation restrictions. They are reported
  alongside, never overwritten.

## 3. Transition and audit

**Who records.** Recording is done by a governed evaluation that finds a §20.4
conflict:

- **Refused activation** or **checkout commitment**
  (`prepareCommittedCheckout`). The refusal's own transaction rolls back. A
  separate short transaction then records the state and the notice, and the
  refusal is rethrown unchanged.
- **Explicit evaluation.** `evaluatePromotedListingAvailability` handles one
  Listing. `evaluateAllPromotedListingsAvailability` is a sweep, to run after
  a policy change takes effect.

**Who never records.** A Buyer's view, the Promoter's panel and the capsule
input only read. A view is not a commitment.

**Atomicity.** `recordCommercialUnavailabilityInTx` writes the notice
(idempotent upsert) and the rows (INSERT IGNORE on the unique key) **in one
transaction**. The state and its evidence cannot diverge, and the FK prevents
deleting the notice from under it.

**Concurrency.** Every recording and evaluation transaction takes the **Product
row lock as its first statement**. This is the same lock that Offer revisions,
authorization decisions and acceptances take. InnoDB fixes a REPEATABLE READ
snapshot at the first non-locking read. Taking the lock first means each
transaction sees what a concurrent winner committed. Without it, the notice
upsert's re-read missed the winner, and the unique violation surfaced as an
error.

## 4. Notice idempotency

- One `OFFER_COMMERCIAL_CONFLICT` obligation per (Seller, Offer version,
  reason code), shared by every Listing row.
- An acknowledged notice is never returned to unread, and notice history is
  never rewritten.
- `WHOLESALE_NEGATIVE` was added as a context code, because §20.4 names it.
- Outbound email stays held.

## 5. Restoration

**When a row is cleared.** A row is cleared, once and never deleted, only when
its Offer version **can no longer govern**:

- `OFFER_VERSION_SUPERSEDED`: the Seller's governed revision replaced it, or
  the Offer is no longer the Product's current Offer;
- `PROMOTION_ENDED`: the promotion it belongs to has ended.

A conflicted standing version under a running promotion is **not** cleared. It
holds again when the promotion ends.

**What clearing does not do.** Clearing restores nothing by itself. A Listing
becomes purchasable only when the gate passes again in full:

- authorization;
- the Promoter's **acceptance of the new terms**;
- Product and Offer state;
- standing;
- the policy in force;
- `C ≤ W` under the new version.

Revocation, a suspended Product, withdrawn resale and participant restrictions
all keep blocking (validation 9).

**Policy change.** It does **not** clear. This follows the literal §20.4 text:
*"The Seller resolves the conflict only through a new governed Offer
version."*

### Ruling R1 — resolved (owner ruling, 2026-12-04)

A Commercial Policy change, a Seller-specific wholesale agreement, or an
operator action **cannot** restore a commercially unavailable Listing without a
new Seller Offer version. Restoration requires:

- a new compliant Seller Offer version;
- the required Promoter acceptance;
- successful evaluation of every governing eligibility condition.

This confirms the implemented behaviour: there is no policy-driven clearing
reason and no operator clearing command, and none is to be added. Recorded in
the Contract (§20.4 and the ruling appendix) and the traceability matrix.

## 6. Catalog, Listing and capsule consistency

| Surface | Unavailable shows as |
| --- | --- |
| Public Listing page (`/listings/{id}`) | **"Unavailable"**, no price, no Buy button. No §20.4 code is public-safe, so a Buyer sees no wholesale or commission detail |
| Promoter's panel | **"Unavailable — the seller needs to revise their terms…"**. Every §20.4 code reads as "unavailable — seller action required", never which figure exceeds which |
| Promotable catalog (card and detail) | `commerciallyUnavailable` set, shown as **"Unavailable — seller action required"**. It is read from the same durable record for the terms in force |
| Capsule projection input | `readPromotedListingProjectionInputIn` returns `null`, so no promoted capsule presents the Listing as purchasable |
| Activation and checkout | Refused (`COMMERCIALLY_UNAVAILABLE`); no Order is created |

**Catalog boundary.** The catalog evaluates no wholesale (it has no policy), so
it marks only **recorded** conflicts. A conflict that is derived but not yet
recorded still blocks every Listing through the gate. The sweep after a policy
change records it, and the catalog then shows it.

**Historical capsules.** They remain verifiable; no capsule shape changed.

## 7. Deferred and next phase

1. ~~**Ruling R1** (§5).~~ **Resolved 2026-12-04**: no policy- or
   operator-driven restoration.
2. ~~**Wiring the sweep to policy activation.**~~ **Delivered by Phase 1.46G**
   ([`PHASE_1_46G_COMMERCIAL_POLICY_ACTIVATION_RECONCILIATION.md`](PHASE_1_46G_COMMERCIAL_POLICY_ACTIVATION_RECONCILIATION.md)).
   `evaluateAllPromotedListingsAvailability` exists but is not yet called when
   a Commercial Policy version takes effect. Until it is, a policy-created
   conflict becomes durable, with its Seller notice, at the first commitment
   attempt or explicit evaluation. The gate refuses sales immediately
   regardless.
3. **Capsule publication lifecycle.** The pipeline must:
   - consume the gate (via `readPromotedListingProjectionInputIn`) at
     publication time;
   - on `COMMERCIALLY_UNAVAILABLE`, or any refusal, supersede or withdraw an
     already-published promoted capsule. The choice is the Publication
     Lifecycle's, and ties to D15.

   Clearing a row should trigger re-evaluation for republication.
4. **CART-1.** Existing unexpired cart commitments remain valid under their
   frozen terms (§20.4). That needs the cart model, so it does not exist yet.
5. **Contract implementation register.** The Contract's gap row for §20.4
   ("no `C > W` availability state, Seller notice, or Promoter 'Seller action
   required' status") is now partly stale. It is surfaced for reconciliation,
   not edited here.

## 8. Tests

- **`promoted-listing.integration.test.ts`**, Phase 1.46E block (10 tests,
  real DB and gate). Covers validation items 1–10:
  - eligible stays eligible;
  - the durable row with its exact fields;
  - repeated evaluations and commitments;
  - concurrent detections converge (rerun 5×);
  - no commitment proceeds, even under a pricing policy;
  - the public view, panel, catalog and capsule input agree;
  - a policy change does not restore, while a Seller revision plus Promoter
    acceptance does;
  - clearing never overrides revocation or suspension;
  - the evidence survives a rolled-back activation, the FK and CHECK hold, and
    a duplicate is refused;
  - multi-Listing fan-out with the sweep.

  The pre-existing activation-conflict test now asserts the durable hold
  instead of restoration under the authoring policy.
- **`promoted-listing-contract.test.ts`** (+3): the
  `COMMERCIALLY_UNAVAILABLE` blocker, unrelated blockers still reported, and
  the vocabulary.
- **`promoted-listing-availability-ui.test.tsx`** (4): Promoter wording, panel
  rendering, and no public-safe §20.4 code.
- **`promote-page.test.tsx`** (+1): the catalog card marker.
- **Migration rehearsal.** On a disposable MySQL 8.4 with
  `sql_require_primary_key=ON`, applied as a user with exactly the Production
  migration privileges: 58 migrations, no drift, all constraints present.
