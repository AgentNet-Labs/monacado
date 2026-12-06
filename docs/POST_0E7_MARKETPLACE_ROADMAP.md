# Post-0E.7 Marketplace Roadmap (Track 0M)

Phase 0E.7 closed with an authenticated internal status route. Development then
left worker operations and resumed the marketplace sequence.

> **Authority (Documentation Governance 2B).** This roadmap records
> **sequencing and status only** and creates no business authority
> ([`MONACADO_PROJECT_CONTRACT.md`](MONACADO_PROJECT_CONTRACT.md) §33). It never
> overrides the Contract or any document
> [`DOCUMENT_AUTHORITY.md`](DOCUMENT_AUTHORITY.md) ranks above it; where a
> statement here conflicts with the Contract, **the Contract governs**. Phase
> narratives below record what was true when each phase completed and are
> historical, not current policy. A **phase number identifies a work unit, not a
> commit**: multi-commit phases are valid, and corrective commits may remain
> unnumbered.

This roadmap names the phases, in order, with the boundary each one must not
cross. It is a plan, not an authorization: **each phase begins only when
explicitly instructed**, and none of the deferred work below is started early
because it appears here.

## Sequence

Each publishable entity takes **three stages**, in this order:

1. **authoritative source model** — what the entity is, and who may change it;
2. **authoritative persistence** — the immutable source *versions* that actually
   exist in the database;
3. **capsule projection shape** — the deterministic public artifact derived from
   one of those versions.

That ordering is the bifurcated architecture made procedural — a projection
cannot be designed before the truth it projects exists (ADR §12;
[`TRANSACTIONAL_TRUTH_AND_CAPSULE_PROJECTION_ADR.md`](TRANSACTIONAL_TRUTH_AND_CAPSULE_PROJECTION_ADR.md)).

> **The middle stage was originally missing from this plan.** Offer, Storefront,
> and Listing each received a source model and a projection shape with no
> persistence phase between them, so their projections could only ever be fed
> synthetic fixtures — the declared pipeline's `AUTHORITATIVE_SOURCE_VERSION`
> stage had nothing behind it. `0M.3C` closed that gap for the Storefront,
> `0M.6` for the Offer, and `0M.7` for the Listing — **every publishable entity
> now has all three stages.** Stage *2* may legitimately run after stage *3* for
> an entity whose projection already exists, as it did in all three.

### How phases are numbered

Two numbering conventions coexist, and neither supersedes the other.

- **Numeric `0M.x` phases are the primary implementation sequence.** From this
  point forward they increase monotonically: the next unstarted phase is always
  the next number, never a lower entity-family number.
- **Lettered `0M.N` / `0M.R` / `0M.T` phases are cross-cutting workstreams.**
  Their letter is thematic and **implies no chronological position** — each is a
  prerequisite that must land before the production capability it gates, and the
  Dependency order below states where each one falls.
- **Early entity-family phases used `A`/`B`/`C` suffixes** (`0M.2A`, `0M.3B`,
  `0M.3C`…) to keep an entity's source model, persistence, and projection
  visibly related. That convention is **retired for future work.** Entity lineage
  is now carried in the phase *description*, not by reusing a lower number.

### The `0M.x` sequence is closed

**The marketplace-foundation sequence ends at `0M.9`. There will be no `0M.10`.**

The `0M` track had one job: establish the authoritative records, contracts, and
governed decisions a marketplace needs before it can transact. `0M.9` finished
it — Listing → checkout → Order → payment result → immutable economics →
proceeds obligations → review eligibility all exist, all provider-neutral, all
tested. What was left was not another foundation phase; it was **executing** the
foundation against a real payment provider.

**Operational work is numbered from `1.0`.** The leading `0` in `0M` always meant
pre-operational, and continuing it past the point where real money moves would
have made the label say the opposite of what the system does. Numbering restarts
once, here, and increases monotonically from `1.0` onward.

- **No historical phase is renumbered.** `0M.1` through `0M.9`, and the
  cross-cutting `0M.N` / `0M.R` / `0M.T` workstreams, keep the labels they were
  committed under. A completed phase label is a historical identifier, and this
  document has said so since the `0M.6`/`0M.7` reservation was withdrawn.
- **The cross-cutting `0M` workstreams keep their labels and stay open.**
  `0M.T2`, `0M.R2`, and `0M.N2` are production gates on capabilities the `1.x`
  sequence turns on. Their letters were never chronological, so they do not
  become `1.x` merely because the numeric sequence moved.

**Completed phase labels are historical identifiers and are never reassigned.**
`0M.2A` means exactly what it meant when it was committed. In particular,
Storefront persistence stays `0M.3C` — the label under which it was actually
implemented — rather than being renamed to sit at the end of the sequence.

### Completed phases

Listed in the order the work was actually completed, which is not the order the
labels sort in.

| # | Phase | Title | State |
| --- | --- | --- | --- |
| 1 | **0M.1** | Account, role, activation, and review-authority architecture | **complete** — `084b315` |
| 2 | **0M.2A** | Authoritative Offer Source Model | **complete** — `4687772` |
| 3 | **0M.2B** | Offer Capsule Projection Shape | **complete** — `cb4a96d` |
| 4 | **0M.3A** | Authoritative Storefront Source Model | **complete** — `fe0f803` |
| 5 | **0M.2C** | **Offer economics correction** — required before any Listing pricing, checkout, or settlement | **complete** — `2ac467e` |
| 6 | **0M.5** | Participant persistence and draft onboarding | **complete** — `a316dd1`, draft-only |
| 7 | **0M.3B** | Storefront Capsule Projection Shape | **complete** — `f67383e` |
| 8 | **0M.4A** | **Authoritative Listing Source Model** — seller-controlled vs promoted, promoter retail price, upstream blocking | **complete** — `3d8dee7` |
| 9 | **0M.4B** | Listing Capsule Projection Shape | **complete** — `e6e6885` |
| 10 | **0M.3C** | **Storefront Persistence and Governance** | **complete** — `e93b9e9` |
| 11 | **0M.6** | **Offer Persistence** | **complete** — `7fdf745`, draft-only |
| 12 | **0M.7** | **Listing Persistence** | **complete** — draft-only |
| 13 | **0M.8** | **Payment-provider Onboarding and Activation** | **complete** — `d8424fa` |
| 14 | **0M.R1** | **Versioned Commercial Policy and Activation Risk Records** | **complete** — `4377fc1` |
| 15 | **0M.N1** | **Notification Obligation Records** | **complete** |
| 16 | **0M.T1** | **MoR Transaction Accounting Foundation** | **complete** |
| 17 | **0M.9** | **Buyer Checkout, Order, Commission, Payout, and Review-Submission Foundation** | **complete** — `6abc3ac`; **closes the `0M.x` sequence** |
| 18 | **1.0** | **Executable Checkout and Payment Integration (Stripe test mode)** — the first operational phase | **complete** — `cb5281f` |
| 19 | **1.1** | **Order Expiry and Buyer Notification Delivery** — the first concrete notification channel | **complete** — `a0dba2f` |
| 20 | **1.2** | **Pre-Live Commerce Controls** — tax boundary, reversal accounting, risk gate, payout hold, live-readiness gate | **complete** |
| 21 | **1.3** | **Marketplace Policy, Acceptance, Seller Support Contacts, and Email Verification** | **complete** — `c0b74e8` |
| 22 | **1.4** | **Policy Bootstrap and Verification Email Delivery** — operational only; makes `1.3`'s two prerequisites satisfiable | **complete** |
| 23 | **1.5** | **Production Communications and Notification Delivery** — durable retrying email, Postmark, bounce/complaint ingestion, suppression | **complete** — Postmark later replaced as the deployment transport by Google Workspace SMTP at `1.27`; Postmark references are historical (Contract §29) |
| 24 | **1.6** | **Production Tax Integration** — Stripe Tax behind the unchanged tax port, Product tax classification, strengthened evidence, registration/filing posture, operator readiness | **complete** — `1bf79b7` |
| 25 | **1.7** | **Stripe Tax Transaction Recording and Private Tax Capsule Foundation** — post-payment provider reporting, durable audit-efficient tax record, retry/recovery, reconciliation, first private capsule | **complete** — `71d28f2` |
| 26 | **1.8** | **Tax Recording Operations and Recovery** — dispatcher endpoint, scheduler, best-effort immediate attempt, backlog/status tooling, governed requeue, operational readiness | **complete** — `c16bdfd` |
| 27 | **1.9** | **Refunds and Tax Reversals** — line-unit refund execution, versioned Seller refund policy bound at purchase, Stripe TEST refund adapter, Stripe Tax reversal adapter, independently durable payment/tax halves, promoter-commission recovery seam, reconciliation, private refund capsules | **complete** |
| 28 | **1.10** | **Marketplace Refund Policy Governance and Receipt Contract** — Marketplace Policy 1.1.0 stating the settled refund rules, Seller/Promoter/Buyer refund renderings, the authoritative receipt read contract and its rendering, checkout refund disclosure with binding confirmation | **complete** — policy version `DRAFT`, activation pending |
| 29 | **1.11** | **Disputes and Chargebacks** — provider dispute intake behind the existing signed webhook (Stripe TEST), a dispute event ledger with replay and out-of-order tolerance, dispute-held seller/promoter proceeds, recovery evidence for already-paid economics, `CHARGEBACK` reversal accounting on a lost dispute, refund/dispute double-reversal refusal, a fail-closed tax consequence, local reconciliation, `dispute:status`, and a private dispute capsule | **complete** — `6b17507` |
| 30 | **1.12** | **Dispute Evidence Response and Seller Chargeback Fee Policy** — governed evidence assembly and operator-approved submission (Stripe TEST); the seller chargeback fee moved from a compiled amount to a versioned policy | **complete** — `f570938`, `2e39a09` |
| 31 | **1.13** | **Seller Fraud and Risk Intelligence** — deterministic rates, windows, attribution, velocity, and staff review over existing rows; no scoring thresholds or automatic suspension | **complete** — `59e2008` |
| 32 | **1.14** | **Governed Participant Risk Mitigation** — participant-level mitigation authority; Marketplace Policy 1.3.0 text written (not active — Contract §28) | **complete** — `3fe969d` |
| 33 | **1.15** | **Participant Restriction Enforcement** | **complete** — `630518d` |
| 34 | **1.16** | **Participant Status and Mitigation Reconciliation** | **complete** — `e6634b1` |
| 35 | **1.17** | **Participant Lifecycle Closure** — owner-initiated `CLOSED` | **complete** — `cade383` |
| 36 | **1.18** | **Marketplace Production Authority Boundary** — authority decided from the authenticated actor, never caller-supplied facts | **complete** — `b006ca8` |
| 37 | **1.19** | **Latent Marketplace Authority Paths** | **complete** — `394cb00`; follow-up `9f9aed5` (comments and tests only, no runtime change) |
| 38 | **1.20** | **Policy and Internal System Authority** — governed grants for commercial, chargeback-fee, and risk policy | **complete** — `04b64da` |
| 39 | **1.21** | **Authenticated Storefront Governance Routes** | **complete** — `2a56ae8` |
| 40 | **1.22** | **Authenticated Account Sign-in** | **complete** — `bfda25f` |
| 41 | **1.23** | **Sign-in Credential-Abuse Protection** | **complete** — `a5832d6` |
| 42 | **1.24** | **Account Sign-out** | **complete** — `5186fc0` |
| 43 | **1.25** | **Minimal Account Authentication UI** | **complete** — `abafe54` |
| 44 | **1.26** | **Tracked Environment Example** — associated with this commit per Contract §33 | **complete** — `b9c40e1` |
| 45 | **1.27** | **Verified Self-Service Account Registration** — Account email verification; deployment mail transport moved to Google Workspace SMTP | **complete** — `e23d18a`; correction `e6b4883` (onboarding permitted before email verification) |
| 46 | **1.28** | **Self-Service Password Recovery** | **complete** — `4f2f21a` |
| — | *unnumbered* | **Account-identity correction** — internal account id hidden on `/account` | `8433355` |
| 47 | **1.29** | **Seller and Promoter Onboarding Entry** | **complete** — `e49a823` |
| 48 | **1.30** | **Self-Service Draft Storefront Creation** — one included Storefront allowance | **complete** — `760cc24` |
| 49 | **1.31** | **Draft Storefront Presentation Editing** | **complete** — `489fc55` |
| — | *unlabelled* | **Unbound creator identity for draft Products** — carries no phase label | `308e5c4` |
| 50 | **1.32** | **Self-Service Draft Product Creation** — including a five-Product free-plan limit, removed at `1.33` | **complete** — `061fc7e`, `e7fa6db` |
| 51 | **1.33** | **Assortment Rules Archive and Product Quota Removal** — its unlimited-Product rule is since **superseded** by Contract §10 Product library tiers | **complete** — `80c4219` |
| 52 | **1.34** | **Product References, Placement Guards, and Seller-Direct Draft Listing Self-Service** | **complete** — `2f8da70`, `eaef4e8` |
| 53 | **1.35** | **Listing References and Draft Withdrawal** | **complete** — `b461c93` |
| 54 | **1.36** | **Draft Listing Retail Pricing** | **complete** — `e717985`; accepted in Production |
| 55 | **1.37** | **Declared First / Last Name Identity Primitive** — nullable `Account.firstName` / `lastName` (a declaration, never a verification; Contract §4), required on public sign-up; `Account.name` stays a display value; no readiness enforcement yet | **complete** — `a702131`; accepted in Production |
| — | *governance* | **Documentation Governance 2D — Product Completeness Profile** — [`PRODUCT_COMPLETENESS_PROFILE.md`](PRODUCT_COMPLETENESS_PROFILE.md) (`PRODUCT_COMPLETENESS_V1`); closes the completeness governance blocker for `1.38` | documentation only |
| 56 | **1.38** | **Product Revision and Completeness Enablement** — Seller Product revision and the Seller shipping-policy primitive, so Sellers can satisfy `PRODUCT_COMPLETENESS_V1` | **complete** — `af2c70c`; accepted in Production at `80b5d63`, with migrations through `20261016000000_add_product_shipping_policy` applied |
| 57 | **1.39** | **Product Lifecycle and Explicit Product Activation** (Contract §9.1–§9.2) — derived `INCOMPLETE` / `COMPLETE` / `ACTIVE` / `SUSPENDED`; explicit Seller activation route with one readiness evaluator; `product:activate` restriction; governed Product suspension / reinstatement primitive; Monacado operator tax-classification route (`product:tax-classify`); no commerce gate yet | **complete** — `aec4b86`; accepted in Production at `aec4b86`, with migration `20261017000000_add_product_lifecycle_authority` applied before push. Deferred: the Product suspension operator path (below) |
| 58 | **1.40** | **Product Resale Availability** (Contract §9.3) — Seller-controlled `NOT_OFFERED` / `AVAILABLE` / `PAUSED` / `WITHDRAWN`, a separate axis from the lifecycle; `POST /api/products/{productRef}/resale-availability`; `AVAILABLE` only while `ACTIVE`; preserved across lifecycle changes; `productResaleEffectiveness` for future promoted-commerce eligibility; legacy `promotable` no longer presented or consulted | **complete** — `b297428`; accepted in Production at `b297428`, with migration `20261018000000_add_product_resale_availability` applied before push |
| 59 | **1.41** | **Promotion Authorization** (Contract §16.1–§16.2) — Seller + Product + Promoter relationship: `REQUESTED` / `APPROVED` / `DENIED` / `REVOKED` / `CANCELLED` as append-only request cycles and acts; `POST /api/products/{productRef}/promotion-authorization/request`, `…/{authorizationRef}/decision`, `…/{authorizationRef}/cancel`; request gated by private marketplace identity and a drafting PROMOTER role (no payment readiness); Seller-only approve / deny / revoke with approval-time Promoter re-check; Promoter-only cancel from `REQUESTED` or `APPROVED`; re-request opens a new cycle; independent of lifecycle and resale availability; `isPromotionAuthorizationApprovedIn` for future promoted-commerce eligibility; minimal Seller and Promoter `/account` controls; no Offer, Listing, Storefront, or commerce effect | **complete** — `73c007b`; accepted in Production at `4303821` (1.41 code unchanged since `73c007b`), with migration `20261023000000_add_promotion_authorization` applied before push. Noted: Production has no `MarketplacePolicy` rows — no effect on `1.41`, but later phases may need a bootstrapped policy |
| 60 | **1.42** | **Seller Offer Authority** (Contract §12, §16, §19) — the Offer as Seller authority for promoted resale only (wholesale + commission; PAID + PROMOTABLE, USD; retail stays on the Listing; 7.5% + $1 acquisition economics are policy, never stored); at most one non-terminal Offer per Product, with a new `offerRef` after `WITHDRAWN` / `ENDED`; lifecycle split from commercial versions — `DRAFT` / `ACTIVE` / `PAUSED` / `WITHDRAWN` as append-only `OfferAct` rows and `ENDED` derived from the optional overall end, with no cron; Seller-controlled `SUSPENDED` removed (reserved); pause / resume mint no version; immutable server-labelled STANDING versions; one scheduled wholesale-only promotion at a time, starting and reverting automatically, replaceable before start, endable early; exact-version confirmation of activation, live standing revisions, and promotions; `expectedVersion` staleness 409s; activation / resumption readiness (Product `ACTIVE`, verified email, declared names, participant and SELLER role `ACTIVE`, not suspended, commerce approval, payment `ENABLED`, no `offer:publish` restriction); pure `effectiveOfferTerms`, wired into neither checkout nor Listings; `POST /api/products/{productRef}/offers` and `…/{offerRef}/{revise,activate,pause,resume,withdraw,promotions,promotions/replace,promotions/end}`; minimal Seller `/account` controls; Offer terms private and unpublished | **complete** — `451c108`; accepted in Production at `451c108`, with migration `20261027000000_offer_lifecycle_acts_and_promotions` applied before push. Production acceptance: **237/237 checks passed** — stable Offer identity (`offerRef`); governed `DRAFT` / `ACTIVE` / `PAUSED` / `WITHDRAWN` lifecycle as append-only Offer acts; derived `ENDED`; immutable standing commercial versions; exact-version Seller confirmation; scheduled wholesale-price promotions, future replacement, early termination, and automatic reversion to standing terms; a replacement Offer after `WITHDRAWN` or `ENDED`; read-model / server action agreement; no Listing, Storefront, Order, or Promotion Authorization side effects. Every acceptance fixture was removed: all 83 Production table counts returned to baseline and the Offer tables to 0 — no Offer data remains in Production. Not built (Contract §34): Promoter acceptance persistence; Promoter visibility of private Offer economics; promoted Listing propagation and wiring; publication; wholesale catalog capacity. The Offer is **not** yet wired as the aggregate promoted-commerce gate — checkout / Listing eligibility remains a later §34 item. Not exercised in Production: participant suspension — Production has no active `MarketplacePolicy`, so the suspension service is refused by its policy gate; covered by the DB suite. Migration lessons: see `CLAUDE.md` → *Production migration constraints* |
| 61 | **1.43** | **mName and Promotable Catalog** (Contract §4, §5.1, §16.1, §16.3) — a Monacado-assigned, random, non-personal, unique, immutable **mName** per participant (`MarketplaceParticipant.marketplaceName`, `VARCHAR(16)` unique), issued at participant creation from a 30-character unambiguous lowercase alphabet with at least one letter and one digit, length 4 rising one step once a quarter of the current length is issued; collision-safe allocation that reruns the creating transaction on a unique-index collision; cross-participant identity is the mName only (declared names are never shown); a Promotion Authorization request requires an mName, and the Seller sees Promoters by mName; the Promotable Catalog `/promote` (and `GET /api/promote/catalog`) for Promoters — Products `ACTIVE` and resale `AVAILABLE` with an `ACTIVE` Offer from an `ACTIVE` Seller with an mName, never the viewer's own; cards show the Product name, Seller mName, a one-line description, wholesale, and commission as the Offer states it; search, delivery / wholesale / commission / seller filters, seven sorts (commission by calculated amount), 24 per page with cursor load-more; detail page `/promote/{productRef}` with standing and promotion terms and Request to Promote through the Phase 1.41 route. Migration `20261028000000_add_participant_marketplace_name` is additive (no backfill) | **complete** — `194fe0f`; accepted in Production at `194fe0f` (deployment `dpl_8oMKjJXBR6SZNuCjS7UQTU8UYr68`), with migration `20261028000000_add_participant_marketplace_name` applied before push (48 migrations applied). Production acceptance: **181/181 checks passed**, with 0 error-level runtime log entries and 0 5xx responses — a system-generated mName issued atomically at `MarketplaceParticipant` creation; one participant, one mName, many Storefronts; the mName is the cross-participant marketplace identity and personal account identity stays private (no other participant's declared name, `Account.name`, email, or internal id in any participant-facing response); the Promotable Catalog live with its inclusion / exclusion gates, cards, and detail pages; search, filters, seven sorts, and cursor pagination live; Promotion Authorization request wiring live, with Sellers deciding by Promoter mName; mName-less (legacy) participants handled defensively (`MARKETPLACE_NAME_MISSING`). Every acceptance fixture was removed: all 83 Production table counts returned to baseline (`MarketplaceParticipant` 0; `marketplaceName IS NULL` 0). No FIX NOW findings. Not built (Contract §34): exact-version Promoter Offer acceptance; mName publication into AgentNet / capsules; an admin mName correction / reassignment flow; a materialized catalog read model. Production had no participants when the migration ran, so none lacks an mName; any pre-1.43 participant elsewhere would have none until such a flow exists. Not exercised in Production: participant suspension (no active `MarketplacePolicy`; covered by the DB suite); Storefront facts; authority transfer |
| 62 | **1.44** | **Promoter Offer-Package Acceptance** (Contract §16, §16.3(7), §19) — an APPROVED Promoter accepts the Seller's exact commercial package, all or nothing: the standing version `{S}`, or `{S, P}` while a promotion is scheduled or running; append-only `PromotionOfferAcceptance` per Promotion Authorization cycle (no inheritance across cycles); `POST /api/products/{productRef}/promotion-authorization/{authorizationRef}/offer-acceptance` restating the exact versions, economics, and window (201 first, 200 replay with the original `acceptedAt`, deterministic `OFFER_ACCEPTANCE_*` 409s); new acceptance only while the cycle is `APPROVED`, the Product `ACTIVE`, resale `AVAILABLE` or `PAUSED`, and the Offer `ACTIVE`; coverage of the terms in force derived (S by any package naming S; P only by exactly `{S, P}`; no fallback during a promotion); catalog cards and detail show standard terms always and a scheduled or running promotion beside them, never characterized; one accept button on the catalog detail and Promoter `/account`; Seller `/account` shows each Promoter's acceptance status by mName; unwired `readPromotedTermsEligibilityIn` helper. Migration `20261029000000_add_promotion_offer_acceptance` is additive. Not built: promoted Listing creation, checkout / Order gating, transaction snapshots, legacy Listing `accepted*` migration (Phase 1.45) | **complete** — implemented in `72aab8f`, with corrective commit `0c11f74` (post-promotion acceptance status: resumed standard terms shown as accepted through an earlier `{S, P}` on the Promoter and Seller views; no persistence, write, or eligibility change); accepted in Production at `0c11f74` (deployment `dpl_FYTFoth3Uy3kzeCeTDrwN6rfVonf`), with migration `20261029000000_add_promotion_offer_acceptance` applied before push (49 migrations applied, no drift). Production acceptance: **170 checks run, 169 passed**; the one failure was harness-only — a check for the words "retail price" matched the acceptance note's own disclaimer ("You set your own retail price on your listing; it isn't part of these terms."), and no Seller proceeds, Monacado retention, or retail price appears in the terms. 0 error-level runtime log entries and 0 5xx responses. Accepted: standard-only and `{S, P}` acceptance (201 first, 200 replay with the original `acceptedAt`, one row per package); every exactness / stale-package refusal writing nothing; promotion timing (pre-acceptance, no write at start, no fallback while P runs, unchanged S covered by an earlier `{S}` or `{S, P}` after expiry and after early end); standing revision and promotion replacement needing new acceptance with prior rows kept as history; authorization states (only a current `APPROVED` cycle accepts; superseded cycles refused; a new cycle inherits nothing); Offer DRAFT / PAUSED / WITHDRAWN / ENDED and Product-not-ACTIVE refused; resale `PAUSED` admits assent while eligibility reports `RESALE_NOT_AVAILABLE`; the unwired eligibility helper's governing versions, evidence, blockers, and `notEvaluated` gates; Promoter and Seller views by mName with no private identity or internal id in 253 responses; bounded concurrency (simultaneous accepts → one row; races with revision, revoke, and cancel consistent); browsing writes nothing and acceptance writes only `PromotionOfferAcceptance`. Every acceptance fixture was removed: all 84 Production table counts returned to baseline. No FIX NOW findings. Fixture bypasses (no service path): Seller participant / SELLER role `ACTIVE`; Product suspension through the operator service (no route). Not exercised in Production: each race's opposite ordering (covered by the DB suite) |
| 63 | **1.44.1** | **First-Operator Governance Bootstrap** — new meta-capability `entitlement:govern`, limited to granting / revoking `commercial-policy:govern` and `marketplace-policy:govern`; append-only `AccountEntitlementAct` (GRANT / REVOKE; GOVERNED / BOOTSTRAP_FIRST_GRANT; actor NULL only for the bootstrap) written atomically with every production-capable entitlement change; once-ever first bootstrap of `entitlement:govern` only, to an existing ACTIVE account verified by `SELF_SERVICE_TOKEN`, one winner under concurrency via a unique marker, no re-bootstrap and no bypass; last `entitlement:govern` holder protected; unrestricted entitlement writers moved to a loopback-only test fixture; CLI only (`operator:bootstrap` / `operator:grant` / `operator:revoke`, `commercial-policy:bootstrap`) with explicit `local` / `production` targets, dry-run default, and exact typed confirmation; governed `STANDARD_V1` CommercialPolicy bootstrap keyed by unique `CommercialPolicy.bootstrapKey`. Migration `20261029120000_add_account_entitlement_act` is additive. No HTTP governance routes | **complete** — `97f53ca`; deployed to Production (deployment `dpl_GzZfui3onZSSoNWxsr26zuGaCJMP`), with migration `20261029120000_add_account_entitlement_act` applied before push. The governed `STANDARD_V1` CommercialPolicy is ACTIVE in Production (USD, 750 bp, 100 minor units, HALF_UP) and named by the Production-only `MONACADO_CHECKOUT_POLICY_ID`. No separate Production acceptance run was made; Phase 1.45's bounded smoke (row 64) ran against this deployment but seeded its operator accounts directly rather than through governed grants. Phase 1.46 widens the governed surface (row 65) |
| 64 | **1.45** | **Promoted Listing Integration** (Contract §13–§16.4, §18, §19) — the existing `Listing` reused with `listingType = PROMOTED` and a new `promotedTermsBasis = PROMOTION_PACKAGE`: Product + Storefront + Promoter + optional retail price, naming no Offer; Seller terms, authorization, and acceptance derived at an instant (`readPromotedListingCommerceIn`), never copied; `POST /api/products/{productRef}/promoted-listings`, `POST /api/promoted-listings/{listingRef}/price`, `…/activate` (full gate at the exact version shown; five ACTIVE per Storefront under a row lock), `…/withdraw` (never gated); draft requires an `APPROVED` cycle, Storefront authority, not self-promotion, a Storefront not owned by the Seller, and no current placement; Promoter proceeds ≥ 0 under 7.5% + $1 policy economics; Seller revisions, promotion timing, revocation, and cancellation change effectiveness only by derivation; the legacy Offer-copying path refuses; checkout refuses every promoted Listing (`PROMOTED_COMMERCE_NOT_ENABLED`); one additive migration (`20261030000000_add_listing_promoted_terms_basis`) | **complete** — `9c113d7`; accepted in Production at `9c113d7` (deployment `dpl_CeRR9HDopaiHEqk65NoF38DCoCfP`), with migration `20261030000000_add_listing_promoted_terms_basis` applied before push (51 migrations applied). Production acceptance by owner ruling is the bounded smoke: **65 checks run, 63 passed**; both failures were non-product — a harness regex for "PROCEEDS" matched inside the bounded code `NEGATIVE_PROMOTER_PROCEEDS`, and `/api/checkout` answered `503 CHECKOUT_NOT_CONFIGURED` because Production has no Stripe configuration (expected; promoted checkout was closed in this phase in any case). Logs clean. Every fixture was removed: all 85 Production table counts returned to baseline. No FIX NOW findings. Fixture workarounds (no service path): direct `AccountEntitlement` rows for synthetic operator accounts; participant and role `ACTIVE` set directly; payment readiness and commerce approval through the services |
| 65 | **1.46** | **First Complete Promoted Sale** (Contract §13–§19, §21) — promoted checkout opened for package-based Listings only (`readPromotedListingCommerceIn`, purpose TRANSACTION, at the checkout instant, under the exact policy the quote is priced with; every blocker surfaced); legacy promoted Listings stay `PROMOTED_COMMERCE_NOT_ENABLED`; the seller-direct pipeline reused unchanged. The governed authority is frozen on the Order at placement (`promotionAuthorizationId`, `promotionOfferAcceptanceId`, and the exact governing Offer version) because every gate source is current-state and the snapshot is written at payment; the snapshot records the two authority ids, and completion recomputes the economics from those immutable rows with no re-gating after payment (the binding is validated as one coherent fact or refused as corrupt). Public buyer reasons became an allowlist so no party-describing promoted blocker reaches the buyer page. `entitlement:govern` may now grant `product:tax-classify`, `participant:commerce-approve`, and `risk-policy:govern` to a separate operational staff account (owner ruling); CLIs `operator:commerce-approve`, `operator:tax-classify`, and the governed `risk-policy:bootstrap` (dry-run default, exact confirmation). Owner Storefront go-live `POST /api/storefronts/{publicHandle}/go-live` (ACTIVE + PUBLIC through `createStorefrontSourceVersion`, gates unchanged) with a Go live button on `/account`; the Promoter's "Your listing" panel on `/promote/{productRef}` (Storefront picker, draft, price, economics and lowest viable price, blockers, Activate, Withdraw, buyer link). Fixes a pre-existing defect: the live checkout path supplied no buyer-snapshot id provider, so every real checkout would have failed after placing its Order. Migration `20261102120000_bind_promoted_sale_authority` is additive | **complete (deployed; sale not yet run)** — `365b0ac`, with `affd0fb` (database-suite stabilization); migration `20261102120000_bind_promoted_sale_authority` applied to Production before push (52 migrations applied, no drift); deployed to Production (deployment `dpl_6M8b8CexscbV6GdibdXHJ9ey2H4s`), health checks OK. Deployment verification: GO for setup, NO-GO for the sale — Production has no participants, Storefronts, Products, or RiskPolicy, no Stripe configuration (`/api/checkout` → `503 CHECKOUT_NOT_CONFIGURED`), and no Production path to any activation prerequisite (row 66) |
| 66 | **1.46A** | **Governed Participant and Payment Readiness** (Contract §5, §7) — Production callers for every activation prerequisite, through the existing services only ([`PARTICIPANT_AND_PAYMENT_READINESS.md`](PARTICIPANT_AND_PAYMENT_READINESS.md)). Participant acts are session-bound and name no participant or actor in the body: `POST /api/participant/profile` (section markers; completeness and `DRAFT → PROFILE_INCOMPLETE → PROFILE_COMPLETE` derived, never set; email gate copied from `Account.emailVerifiedAt`, terms gate set only by the participant's own acceptance), `…/policy-acceptance` (exact ACTIVE version and hash; `ONBOARDING_AFFIRMATION` by the session's account; never `OPERATOR_RECORDED`), `…/support-contact/verification` (request only; proof remains consuming the emailed token), `…/activation`; a five-step readiness panel on `/account`. Operator acts through `operator-readiness` (dry-run default, exact confirmation, `local` / `production`): `operator:payment-register` (provider must confirm the reference; created `NOT_STARTED`; never re-pointed), `operator:payment-onboarding-link` (the participant completes Stripe's hosted form), `operator:payment-sync` (provider answer through the 0M.1 transition table), `operator:activation-decide` (dry run = `previewActivationDecision`; execute = `decideParticipantActivation`, every prerequisite and refusal intact). New capability `participant:payment-account`; `entitlement:govern` may grant it and `activation:review`. Self-review and self-payment refused. Append-only `ParticipantReadinessAct` attributes each transition whose record names no actor (actor, basis, evidence, outcome). Migration `20261103120000_add_participant_readiness_act` is additive | **implemented locally — committed, not pushed**; migration must be applied to Production before push. **Superseded in part by G1** (row 67): the payment-account commands, capability, acts, and UI step are removed by the 1.46A Revision, and the transfers-only ruling is moot (Connect retired) |
| 67 | **G1** | **Authoritative Retail Commerce, Settlement, and Contract Governance** — documentation only. Contract amended (§4, §5, §5.1, §6, §9, §11, §15, §17–§17.6, §18, §20.1, §21–§21.2, §22–§26, §31–§31.7, §32, §34, Appendix rulings G1-1–G1-17 and open decisions D1–D11): Monacado as independent retailer (four pillars), listed versus final price, wholesale formula restated on the listed price, Promoter compensation inside the acquisition amount, shipping and two label models, Monacado tax responsibility, refunds and chargebacks borne by Monacado with recovery as a separate contractual event (supersedes the 2A automatic-reversal rule), double-entry ledger, versioned holds and reserves, mailed checks first with `PAID` on clearing, ACH later, Stripe Connect retired. New governing detail [`RETAIL_COMMERCE_AND_SETTLEMENT_ARCHITECTURE.md`](RETAIL_COMMERCE_AND_SETTLEMENT_ARCHITECTURE.md) and [`CONTRACT_REQUIREMENTS_REGISTER.md`](CONTRACT_REQUIREMENTS_REGISTER.md); status matrix [`G1_IMPLEMENTATION_TRACEABILITY.md`](G1_IMPLEMENTATION_TRACEABILITY.md) | **complete locally — committed, not pushed** (no code, schema, or migration) |
| 68 | **G1-D1** | **Final Promoter Pricing Authority Ruling** — documentation only. Promoters have no pricing authority; the Seller sets normal and promotional prices, Offer terms, and commission; promoted Listings inherit price and economics from the governing Offer version; Monacado alone sets the final price. Wholesale `W` = 92.5% of the Seller-defined price − $1.00; Seller `W − C`, Promoter `C`, Monacado `F − W`. Contract §9, §15, §16, §16.3, §17.2–§17.4, §18, §19, §34, Appendix (D1 resolved, D2 narrowed, D12 raised); MoR model §D rewritten; Promoter-price rules superseded in the Listing, Offer, and Storefront models | **complete locally — committed, not pushed** (no code, schema, or migration) |
| 69 | **G1-C** | **Cart Lifetime and Commercial Commitment** — documentation only. Contract §20.2–§20.7: 60-minute immutable cart; atomic item commitment freezing eligibility, authority, wholesale terms, and amounts; prospective wholesale changes and Seller-specific agreements (**resolves D12**: the commitment, not the Offer, freezes the policy); `C > W` makes a Listing "Unavailable" without removing it; checkout consumes commitments within a bounded single-use window and late payments never form a sale; shipping frozen at commitment, tax at checkout; distinct restriction reasons. §15–§17.4, §19, §34, Appendix G1-C1–C7, D13–D17. Design [`CART_COMMERCIAL_COMMITMENT_DESIGN.md`](CART_COMMERCIAL_COMMITMENT_DESIGN.md); new phase CART-1 | **complete locally — committed, not pushed** (no code, schema, or migration) |
| 70 | **G1-M** | **Consolidated Governance: Multi-Item Commerce, Geographic Eligibility, Network Risk, and Commercial Authority** — documentation only. Contract §8.1–§8.4 (US-only / USD-only market, Market Eligibility Policy, trusted IP and network evidence, failed probe as a suspect signal, action-specific Risk Policies, evidence and retention), §15 (no repricing engine), §17.1 (demonstrability), §17.3 / §18 / §19 / §20.4 (commission fixed per Offer version, independent of wholesale; resolves D13), §20.3 (commitment lots), §20.5 (30-minute window, automatic refund, atomic multi-line completion; resolves D16), §20.6, §20.8 (multi-item from launch; resolves D14), §20.9 (one destination), §28, §34; Appendix G1-M1–M13, D18–D22. Cart design revised; new phases MER-1a, MER-1b | **complete locally — committed, not pushed** (no code, schema, or migration) |
| 71 | **G1-S** | **Shipping Governance: D22 Final Resolution — Seller Shipping Policies and Automatic Fulfillment Bundling** — documentation only. Contract §9, §17.4, §20.1, §20.3, §20.6, §20.10 (versioned Seller shipping profiles, Storefront overrides), §20.11 (six rules, Product exceptions, no guessed quote), §20.12 (automatic bundles, Seller independence), §20.13 (five distinct shipping facts, Model A compensation by rule, basket invoice, bound final quote), §20.14 (delivery estimates), §21, §34; Appendix G1-S1–S12; resolves D22, narrows D6, adds D23–D24. Cart design §5 rewritten | **complete locally — committed, not pushed** (no code, schema, or migration) |
| 72 | **G1-S correction** | **Shipping Fulfillment and Fee Aggregation Correction** — documentation only. Contract §20.10–§20.14: physical shipping requirement and fee treatment as independent Product dimensions; Product rates (per unit, per line, base + additional); shipping pricing groups and planned shipments linked per unit, never assumed one-to-one; combined fees charged once across shipments, independent fees never suppressed; per-origin or across-origin fee scope; collective fees labeled on the invoice; Appendix G1-S13–S16, D25–D26. Supersedes the per-unit fee bundle for separately shipped units | **complete locally — committed, not pushed** (no code, schema, or migration) |
| 73 | **G1-S final** | **Final shipping rulings** — documentation only. Multiple origins charged per origin unless the Seller elects one combined fee; per-line rates count logical Product lines, not lots; D25 resolved (independent Products outside shared tiers); D24 resolved (each lot keeps its version; compatible share, incompatible split or refuse); separate pricing-group, planned-shipment, and package identities; D26 open, evidence preserved. Contract §20.6, §20.10–§20.13; Appendix G1-S17–S21 | **complete locally — committed, not pushed** (no code, schema, or migration) |

### Planned sequence after G1 (owner-directed, Governance G1)

The owner fixed this order. Each phase still begins only when explicitly
instructed; dependencies and implementation state are in
[`G1_IMPLEMENTATION_TRACEABILITY.md`](G1_IMPLEMENTATION_TRACEABILITY.md).

| Order | Phase | Scope |
| --- | --- | --- |
| 1 | **G1** | Governance (row 67) |
| 2 | **1.46A Revision** | Participant activation cleanup: remove the superseded payment-account parts of the unpushed 1.46A work, keep the rest; make policy acceptance and the verification request atomic with their follow-on writes. **Implemented locally — committed, not pushed**; the 1.46A migration is unchanged and still applied first |
| 3 | **1.46B** | Commerce eligibility without provider payment readiness; obsolete Stripe Connect removal (gates, Product activation basis migration, risk flag, adapter, services, fixtures; tables subject to D11); **G1-D1 pricing**: remove Promoter pricing, Offer-version Seller price with derived `W`, D1 economics and snapshot model marker (policy binding resolved by G1-C); **G1-M:** commission fixed per Offer version and independent of `W` (fixed commissions only until D18), US-based Seller / Promoter eligibility and US Product origin. *As executed (local, 2026-12-04):* go-live eligibility and Connect removal only — the G1-D1 pricing and commission work moved to **1.46C** (row 3a); US eligibility moved to MER-1a |
| 3a | **1.46C** | **G1-D1 pricing and D18** (the pricing part 1.46B did not take): Seller price `P` on the Offer version; reference wholesale `W_ref` and frozen `C` with policy provenance; Promoter pricing removed at every boundary (refused, not hidden); Seller-priced promoted economics and snapshot model marker; `C > W` at commitment refused with a Seller notice; legacy wholesale versions readable, not newly promotable. **Deployed** at `6cc55d6` (2026-12-04), its additive migration `20261205120000_offer_seller_price_and_commission_basis` applied to Production first. Brief [`PHASE_1_46C_SELLER_PRICE_AND_COMMISSION_BASIS.md`](PHASE_1_46C_SELLER_PRICE_AND_COMMISSION_BASIS.md) |
| 3b | **1.46D** | **Governed capsule projection** (resolves 1.46C ruling 4 before launch): Offer capsule `3.0.0` publishes the Seller price `P` and no commission terms; Listing capsule `2.0.0` projects promoted Listings at the governing Offer version's `P` supplied by the server commerce gate, naming Offer and Seller; legacy versions never publish; historical capsule versions stay readable, unknown ones are rejected. No migration. **Deployed** at `78abc5b`. Brief [`PHASE_1_46D_GOVERNED_CAPSULE_PROJECTION.md`](PHASE_1_46D_GOVERNED_CAPSULE_PROJECTION.md) |
| 3c | **1.46E** | **Durable promoted Listing availability** (Contract §20.4; 1.46C ruling 6): `C > W` / `W < 0` recorded durably with the Seller's notice in one idempotent, concurrency-safe transaction; the gate holds every Listing on that Offer version (`COMMERCIALLY_UNAVAILABLE`) until the Seller supersedes it; public "Unavailable", Promoter and catalog "seller action required"; capsule input refused. Additive migration `20261206120000_promoted_listing_commercial_unavailability`, applied to Production first; deployed `95c7002`. Ruling R1 resolved 2026-12-04 (no policy- or operator-driven restoration). Brief [`PHASE_1_46E_DURABLE_PROMOTED_LISTING_AVAILABILITY.md`](PHASE_1_46E_DURABLE_PROMOTED_LISTING_AVAILABILITY.md) |
| 3d | **1.46F** | **Governed capsule publication lifecycle** for Offer `3.0.0` and promoted Listing `2.0.0` capsules. **Blocked at discovery (2026-12-04)** on Registrar protocol capability (REGISTER-only, Product-typed), missing Offer / Listing / Storefront / authority Node issuance and its governance, and Contract §30 publication readiness. Record [`PHASE_1_46F_CAPSULE_PUBLICATION_LIFECYCLE_BLOCKERS.md`](PHASE_1_46F_CAPSULE_PUBLICATION_LIFECYCLE_BLOCKERS.md) |
| 3e | **1.46G** | **Commercial Policy activation reconciliation** (§20.4, R1): durable intent written with each activation; bounded leased worker re-evaluates promoted Listings through the gate; retries, `FAILED`, governed recovery. Additive migration `20261207120000_commercial_policy_reconciliation`, applied to Production first. **1.46G-1:** recorded events dispatched every five minutes (Vercel Cron, CRON_SECRET); checkout-policy configuration errors fail at once and are recoverable. **R2:** one automatic retry for transient communication failures only; other failures terminal at once (CHECK-only migration `20261208120000`). **Final closure:** failures announced once, never repeated; Seller-visible conflicts until revision; on-demand operator report. No operational gap remains. Brief [`PHASE_1_46G_COMMERCIAL_POLICY_ACTIVATION_RECONCILIATION.md`](PHASE_1_46G_COMMERCIAL_POLICY_ACTIVATION_RECONCILIATION.md) |
| 4 | **CART-1** | Cart and multi-line checkout (G1-C, G1-M; Contract §20–§20.9): 60-minute server cart, secure guest token; **multi-item, multi-Seller, multi-Promoter, multi-quantity** with immutable commitment lots (LIFO reductions); one shipping destination; **G1-S shipping**: Seller shipping profiles and Product exceptions, physical-fulfillment and fee-treatment Product overrides, automatic shipping pricing groups and planned shipments, seven deterministic rules, basket invoice with ships-from, collective-fee labeling, and per-shipment delivery estimates, final shipping quote bound at checkout, per-pricing-group shipping tax and Seller shipping-compensation obligations (no carrier integration); multi-line Order and per-line snapshots and obligations, atomic completion; one Stripe session with per-line items and per-line tax; 30-minute `expires_at`; late payment → exception and automatic refund; "Unavailable" Listing state and Seller notice; Listing → checkout path removed; Stripe shipping allow-list `US` only, USD only. Design [`CART_COMMERCIAL_COMMITMENT_DESIGN.md`](CART_COMMERCIAL_COMMITMENT_DESIGN.md). Migration-bearing; may split into CART-1a / CART-1b |
| — | *First Stripe TEST promoted sale* | Needs 1.46A Revision, 1.46B (including G1-D1 pricing), **CART-1** (G1-C, G1-M; a TEST-only exception only by D17 ruling), and Production Stripe TEST configuration. Proves checkout and obligation recording; **not** a reconciled or disbursed transaction (Contract §32) |
| 5 | **MER-1a** | Market Eligibility Policy (G1-M, Contract §8.1): versioned countries, participant types, origins, destinations, currencies; territories and military addresses (D19); replaces hard-coded `"USD"` and env shipping countries as authority |
| 6 | **MER-1b** | Network-origin risk (Contract §8.2–§8.4): trusted client IP, provider-neutral IP intelligence, anonymizer signals, optional disclosed STUN probe (failure = suspect), action-specific Risk Policies `ALLOW` / `VERIFY` / `REVIEW` / `DENY`, persisted retention-governed evidence; needs D20, D21, vendor and privacy review. **Before LIVE commerce**, not before the TEST sale |
| 7 | **T2a** | Financial ledger; tax-payable and shipping postings (TAX-1); SHIP-1: Seller actual-shipment / tracking records with unit membership and shipping-compensation postings |
| 8 | **T2b** | Holds, reserves, holdbacks, and release |
| 9 | **T2c** | Processor and bank reconciliation |
| 10 | **T3a** | Payee records and check disbursement (gated on external approvals) |
| 11 | **T3b** | ACH (gated) |
| 12 | **T3c** | Recovery execution (needs D4) |
| later | **SHIP-2**, **TAX-2**, **AUDIT-1** | Provider-neutral labels; tax filing / remittance integration; Retailer Authority Audit read model |

### Status through `1.36` (Documentation Governance 2B)

Reconciled against commit history at `daa6bbc`. Phase/commit associations above
come from each phase's own source tags and commit messages.

- **`1.11`–`1.12` — disputes.** Dispute intake and ledger, held proceeds,
  governed evidence response, and the seller chargeback fee as a versioned
  policy, all in Stripe TEST. The governing rules are now Contract §23–§27.
- **`1.13`–`1.17` — participant risk and standing.** Risk intelligence,
  mitigation, restriction enforcement, status reconciliation, and owner-initiated
  closure (Contract §8).
- **`1.18`–`1.20` — authority hardening.** Authority derived from the
  authenticated actor; governed internal grants.
- **`1.21`–`1.28` — accounts.** Governance routes, sign-in, abuse protection,
  sign-out, minimal UI, verified registration, password recovery (Contract §4,
  §7).
- **`1.29`–`1.36` — private self-service drafting.** Onboarding entry, one draft
  Storefront, presentation editing, draft Products, assortment rules, and
  seller-direct draft Listings with references, withdrawal, and pricing. Every
  surface is **private and draft**: nothing is activated, published, or
  offered for sale.

**Maturity** (Contract §32), kept distinct:

| Level | State |
| --- | --- |
| **Production deployment** | **Yes** — `1.36` is accepted on Production infrastructure. This does **not** imply real-money commerce. |
| **Credible MVP** | **Not yet.** The Seller-direct journey stops at a priced private draft Listing: activation, public presentation/discovery, and fulfillment/delivery are not reachable. |
| **Live commerce** | **Not enabled.** Stripe is TEST-only by construction, and the live-commerce gates are not satisfied. |

**What remains** is the recognized-gap list in Contract §34. It is not restated
here as numbered phases: **no future phase number is assigned by this roadmap**,
and each phase begins only when explicitly instructed.

### Forward sequence

`0M.9` completed the first coherent buyer transaction flow — Listing → checkout →
Order → payment result → immutable transaction economics → commission/payout
obligations → review eligibility — and closed the `0M.x` sequence with it.

**`1.0` made that flow executable.** A buyer can now select a Listing, be quoted
from authoritative state, be charged through Stripe **test mode**, and have the
result confirmed by Stripe's own signed statement rather than by their browser.
The `0M.9` write path finalizes the sale unchanged.

What remains between here and money that is really Monacado's are the production
halves of the cross-cutting workstreams below — `0M.T2`, `0M.R2`, and `0M.N2` —
together with the live-mode gate itself, enumerated in
[`EXECUTABLE_CHECKOUT_AND_STRIPE_TEST_MODE.md`](EXECUTABLE_CHECKOUT_AND_STRIPE_TEST_MODE.md).
**No unstarted `1.x` phase is authorized by appearing here.**

**`1.11` was authorized by explicit instruction, not by this table.** It is
recorded above after the fact, which is the direction this document requires:
the table follows the work rather than authorizing it.

**`1.1` closed the operational gaps `1.0` left in the buyer's experience**: an
abandoned checkout now resolves on Stripe's own `checkout.session.expired`, and
buyers — guests included — are actually told what happened.

**`1.2` built the minimum controls live money requires**, and deliberately did not
enable it: a mandatory tax boundary, reversal accounting, a transaction risk gate,
a payout hold, and a readiness evaluation that **fails closed and currently cannot
pass**.

**`1.3` wrote down what the marketplace is** — one versioned policy source, per-audience
projection, acceptance evidence, seller support contacts, and email verification —
and made an `ACTIVE` policy and a verified support contact prerequisites of both
activation and checkout.

**`1.4` made those two prerequisites satisfiable**: an idempotent, fail-closed
policy bootstrap command, and verification-link delivery through `1.1`'s mail
seam with a consumption endpoint. Operational only — no `1.3` semantic moved.

**`1.5` made transactional email production-capable**: a durable retrying delivery
record, a bounded dispatcher, Postmark behind the unchanged `MailPort` (since
replaced by Google Workspace SMTP at `1.27`; historical), bounce and complaint
ingestion, and digest-keyed suppression that degrades a seller's contact
and lets `1.3`'s resolver fall back. It closed `0M.N2`'s **delivery** half; the
canonical admin-panel channel remains.

**`1.6` put a real engine behind `1.2`'s tax boundary**: Stripe Tax in test mode,
selected because Stripe is already the payment platform and Monacado is merchant
of record on those charges. It adds the authoritative Product fact a real
calculation needs — a **provider-neutral** `taxClassification`, on the source
record and deliberately **outside** the published capsule — pins the exact Product
source version, classification, provider code, and mapping version onto every
sale's tax evidence, derives a stable idempotency key from the checkout's own
facts, models quote expiry explicitly, and sources every sale to its ship-to address.

It **closed `0M.T2`'s calculation half**. Product tax classification, sourcing,
and calculation now exist; **nexus determination, registration, filing, and
remittance remain outside the software by design** — the readiness boundary
records that an operator configured them and refuses to infer any of it.

Two things changed elsewhere, both deliberately. The live-readiness check no
longer *performs* a calculation to prove the adapter works — with a real provider
that would have made an API call from a command documented as read-only — and a
**test tax adapter no longer counts as a satisfied control** for live commerce: a
stub returning a plausible number is more dangerous than no engine, because its
answers look calculated.

Detail: [`PRODUCTION_TAX_INTEGRATION.md`](PRODUCTION_TAX_INTEGRATION.md).

**`1.7` closed the post-payment half of the tax lifecycle.** `1.6` calculated tax
and recorded why; this reports the sale to the provider once the charge succeeds,
and keeps a durable, **audit-efficient** record of what was reported — neither a
bare Stripe id (unanswerable once a credential rotates) nor a mirrored payload
(an unbounded vendor blob with a customer address in it), but the bounded set of
facts an audit, a reconciliation, a refund, a correction, or a filing actually
needs.

The obligation **commits inside the sale's own transaction**, so there is no
window in which Monacado has taken money and holds no record that it owes a tax
report — and the provider is deliberately *not* called there, because a timeout
must never roll back a completed payment. Reporting is bounded, retryable, and
idempotent twice over: a Monacado key derived from the Order and calculation, and
Stripe's own uniqueness rule over transaction references. Sale-time facts are
**immutable across every retry**; a reserved lifecycle vocabulary lets a future
correction append rather than overwrite.

Reconciliation compares Order, evidence, transaction, and provider reference
**from local records only** — which is what audit-efficient persistence is for.
A zero-tax sale is still reported: a jurisdiction where Monacado collected nothing
is a return line, not an absence.

It also projects Monacado's **first private capsule**. `visibility.ts` states the
governing rule — public capsules are for discoverability, private ones for
research, reconciliation, audit, and internal agentic workflow — and a tax
transaction is **private by default**, with public disclosure requiring a separate
governance decision. **Nothing was published**, to AgentNet or anywhere else.

Detail: [`TAX_TRANSACTION_RECORDING_AND_PRIVATE_CAPSULE.md`](TAX_TRANSACTION_RECORDING_AND_PRIVATE_CAPSULE.md).

**`1.8` made tax recording dependable rather than merely durable.** `1.7` shipped
a bounded recorder and nothing to run it — durable work nobody processes is
recoverable in principle and unrecovered in fact. This adds the secret-gated
dispatcher endpoint, the deployment cron that invokes it, a best-effort immediate
attempt on the successful-payment path, and the backlog tooling that makes stuck
work visible.

The invariant is now whole: **a paid Order requiring provider Tax Transaction
recording creates durable work that remains observable and recoverable until
recorded or explicitly terminal.**

No second retry engine: the claim lease, attempts, backoff, and terminal states
are `1.7`'s unchanged, and the dispatcher invokes `1.7`'s cycle. The one state
transition added is a **governed requeue** — operator-invoked, refusing the three
failures a retry could not fix, and preserving both the original failure code and
the evidence that the work had already been abandoned once.

Readiness now distinguishes *can it record* from *will anything run the recorder*
from *is it keeping up*, and a recorder nothing invokes no longer reports tax
lifecycle readiness. An expired calculation is surfaced as an operator
**adjustment**, never silently re-priced: a new calculation would price a
historical sale at today's rates and be indistinguishable from a correct record.

Detail: [`TAX_RECORDING_OPERATIONS.md`](TAX_RECORDING_OPERATIONS.md).

**What remains is the operational half of each workstream**, not another feature:

| Next | Why it is next |
| --- | --- |
| **`0M.T2` — tax operations** | **`1.6` closed the calculation half, `1.7` the recording half, and `1.9` the reversal half**: Stripe Tax behind the port, Product tax classification, ship-to sourcing, pinned evidence, provider Tax Transactions with retry and reconciliation, and now provider reversals driven from the exact recorded transaction — never a fresh calculation. What remains is genuinely operational and mostly external: nexus determination, registrations, and **filing and remittance**. Buyer exemption certificates are **not** on that list and never were — ordinary retail checkout does not adjudicate a buyer's tax status, which is settled policy rather than a gap; provider-determined non-taxability is supported and evidenced. |
| **`0M.R2` — risk operations** | `1.2` supplied a ceiling, restriction and approval checks, and a payout hold. Velocity limits, reserves, per-transaction policy selection, and a review function remain — and a scoring model without somebody to review its output would produce refusals nobody can explain. *Since: velocity analytics and staff review at `1.13`, participant mitigation and enforcement at `1.14`–`1.17`; reserves and caps remain.* |
| **`0M.N2` — the canonical channel** | **`1.5` closed the delivery half**: bounded durable retry, a production provider, bounce and complaint ingestion, and suppression — and `1.2`'s buyer snapshot had already retired the guest-address gate. What remains is the **canonical channel itself**: the admin-panel view, the `SUPER_OWNER`/`ADMIN` visibility rule, and notification preferences. |
| **Live-mode Stripe support** | Does not exist. `STRIPE_MODES` has one member, so `LIVE_PROVIDER_NOT_ENABLED` is reported by construction and no configuration clears it. Building it is a deliberate, reviewed phase. |

| Later operational candidate | Why not now |
| --- | --- |
| **Digital delivery** — entitlements, artifacts, grants, tokens, the download endpoint, seller re-download authorization | `1.2` declared the **policy** (durable entitlement vs transient token, five self-service successful downloads, seller-owned exceptions, no permanent secret URLs) and built none of the machinery. No persistence was needed: `PurchaseEvidence` and the Product's `deliveryMode` already anchor a future entitlement without rewriting Order or Product semantics |
| **Payout execution** — ~~proceeds to sellers and promoters through Connect~~ *(superseded by Governance G1: mailed checks from Monacado's own settlement arrangement, ACH later — Contract §31.5; phases T2a–T3c)* | `1.0` reads Connect readiness through `0M.8`'s port and creates no transfer. Payouts need `0M.R2`'s holds, reserves, and caps first; paying out without them is paying out irreversibly |
| ~~**Seller/promoter Connect onboarding UI**~~ *(superseded by Governance G1 — Connect is retired, Contract §31.7)* | The test-mode adapter and the account-link call exist; nothing renders them. It needs the participant-facing surface `0M.8` deferred |
| **Product suspension operator path** — a controlled, deployed internal route or service-execution path for `product:suspend` | Operator/admin tooling, not an incomplete lifecycle feature: `1.39`'s suspension and reinstatement logic is complete and was accepted in Production. It has no deployed operator route or UI yet. Run remotely from a laptop, the service's interactive transaction can exceed Prisma's default 5-second timeout over Production network latency; in acceptance it failed with `P2028` and rolled back cleanly, and the unchanged service succeeded with a 30-second timeout. Until the deployed path exists, any sanctioned operator tooling must set an explicitly appropriate transaction timeout and pass `MONACADO_PROD_RUNTIME_DATABASE_URL` explicitly — the Production credential file defines no `DATABASE_URL`, and Prisma would otherwise fall back to the repository's local `.env`. Ad hoc Production scripts are not the long-term administrative interface |
| **Refunds, chargebacks, and reversal accounting** | `0M.T2`'s subject. A live processor produces all three within days. *Since built in Stripe TEST: refunds at `1.9`, disputes and chargebacks at `1.11`–`1.12`; governed by Contract §22–§27.* |

| Cross-cutting phase | Title | State |
| --- | --- | --- |
| **0M.N** | **Notification Records** — durable admin-panel notices, deduplication, recipients, notice states | **`0M.N1` complete**; `0M.N2`'s **delivery half complete in `1.5`** (durable retrying email, Postmark — historical since `1.27`'s move to Google Workspace SMTP, whose bounce/complaint ingestion remains open (Contract §29) — bounce/complaint ingestion, suppression); the canonical admin-panel view remains |
| **0M.R** | **Risk Management and Commercial Controls** — required before the **production** payment and commerce capabilities it governs are enabled; **not** a prerequisite to `0M.8` | **`0M.R1` complete**; `0M.R2` not started *(historical — `1.13`–`1.17` have since built risk intelligence, a staff review, participant mitigation, restriction enforcement, and closure; reserves, caps, and payout-risk governance remain open — Contract §31, §34)* |
| **0M.T** | **Tax, MoR and Transaction Accounting** — required before checkout/payment architecture is production-capable; its `0M.T1` foundation is a prerequisite to `0M.9`, **not** to `0M.8` | **`0M.T1` complete**; `0M.T2`'s **calculation half complete in `1.6`**, **recording half in `1.7`**, and **reversal half in `1.9`**; nexus, registrations, filing, and remittance remain — buyer exemption certificates are settled policy (not supported, not planned), distinct from provider-determined non-taxability, which is |

### Dependency order

The intended primary sequence, with the cross-cutting phases placed at the point
they gate:

1. ~~**`0M.6` — Offer Persistence.**~~ **Complete.**
2. ~~**`0M.7` — Listing Persistence.**~~ **Complete.** A promoted Listing binds
   an exact Offer source version through a composite foreign key onto the
   `(offerSourceRecordId, sourceRecordVersion)` key `0M.6` established.
3. ~~**`0M.8` — Payment-provider Onboarding and Activation.**~~ **Complete.** It
   moved no money and created no transaction, so no part of `0M.R`, `0M.T`, or
   `0M.N` was a prerequisite to it — and none was implemented alongside it.
4. ~~**`0M.R1` — Versioned Commercial Policy and Activation Risk Records.**~~
   **Complete.** The wholesale-acquisition policy now has an authoritative
   versioned home, so `0M.T1` has an exact `(policyId, policyVersion)` to bind
   an Order to; and `RESTRICTED` has machine-readable evidence, so the status
   `0M.8` refused to write now means something a later reader can act on.
5. ~~**`0M.N1` — Notification Obligation Records.**~~ **Complete.** Durable
   records; delivery is `0M.N2`. The governed Offer-change notice obligation is
   now recorded and deduplicated, and the model takes `0M.9`'s categories
   without a schema change.
6. ~~**`0M.T1` — MoR Transaction Accounting Foundation.**~~ **Complete.** The
   immutable per-sale economic snapshot, bound by composite foreign key to the
   exact Listing source version, the exact Offer source version where promoted,
   and the exact `(policyId, policyVersion)` `0M.R1` established — so a recorded
   sale's economics do not move when any of the three does. Settlement standing
   and the provider transaction reference live on a separate row, so the economic
   facts have no update path at all.
7. ~~**`0M.9` — Buyer Checkout, Order, Commission, Payout, and Review-Submission
   Foundation.**~~ **Complete.** Guest and account checkout, Order persistence, a
   provider-neutral payment port with no adapter behind it, the atomic
   successful-sale write, seller and promoter proceeds obligations, and the first
   real `ReviewSubmissionAuthority` rows.
8. ~~**`1.0` — Executable Checkout and Payment Integration.**~~ **Complete.**
   The first operational phase. Stripe's server SDK, concrete adapters behind the
   provider-neutral ports, hosted Checkout Sessions keyed on the Order id,
   webhook-confirmed payment results, three minimal routes, and a buyer UI with
   no client JavaScript. **Stripe test mode only**, and structurally so.
9. ~~**`1.1` — Order Expiry and Buyer Notification Delivery.**~~ **Complete.**
   Stripe's `checkout.session.expired` cancels a still-pending Order through
   `0M.9`'s own `cancelOrder`, creating no economics and never downgrading a
   `PAID` sale. The first concrete notification channel delivers buyer receipts,
   failure notices, and expiry notices — **including to guests, with no
   participant fabricated** — plus supplemental notices to sellers and promoters.
   Delivery evidence is persisted; the address is not.
10. ~~**`1.2` — Pre-Live Commerce Controls.**~~ **Complete.** A mandatory
    provider-neutral tax boundary that **refuses rather than defaults**, tax
    evidence explaining every charge, full reversal accounting recorded **beside**
    the immutable snapshot rather than editing it, a narrow synchronous risk gate
    on a versioned policy, a payout hold reusing `0M.R1`'s own restriction
    records, and a live-commerce readiness evaluation that fails closed. **No
    live-money operation was implemented**, and Stripe remains test-mode only.

Later, as production gates rather than sequence steps: **`0M.R2`** (transaction
and commercial risk enforcement), **`0M.T2`** (tax execution, nexus, remittance,
filing, refund/reversal operations), and **`0M.N2`** (notification delivery
channels).

**The binding rules are three.** Offer and Listing persistence must precede any
payment or checkout implementation. A cross-cutting phase sits where its actual
dependency requires it — never earlier merely because it appears in a list, and
never later than the capability it gates. And the production halves of risk, tax,
and notification must be complete before the production capabilities they govern
are enabled, which is a later gate than the phases above.

> **This list is chronological.** The earlier revision placed `0M.R`, `0M.T`, and
> `0M.N` at step 3, ahead of `0M.8`, which read as requiring all three
> cross-cutting phases before payment-provider onboarding. That was never the
> intent and is corrected here. Only the ordering wording changed; no phase scope
> moved.

**Every publishable marketplace entity now has all three stages** — a source
model, authoritative persistence, and a capsule projection shape. The middle
stage that was missing from the original plan is closed everywhere, and `0M.8`
has given the payment-provider axis real storage and written the first governed
activation decisions. Notification records, risk management, tax and transaction
accounting, checkout, and settlement remain **not started** — no contract, no
persistence, no route, no orchestration. *(Historical, as of `0M.8`. All but
payout execution have since been started; see Completed phases.)*

**0M.5 ran ahead of 0M.3B**, out of label order, because every completed 0M
contract terminates at a `mon:mpart:` identity that had no table: Offer
authority, Storefront ownership, and all twelve capability decisions were
unreachable from persisted state. It is **draft onboarding only** — no activation
approval, no payment provider, no Node, no capsule, no route, no UI. 0M.3B then
completed the Storefront source-model/projection pair, and 0M.3C supplied the
persistence stage that pair had been missing.

**No entity is published yet.** Product is the only entity with a publication
path, and it stays gated off. Storefront, Offer, and Listing now all have
persistence, but none has a Node and none has a publication path.

**Monacado's commercial model is Merchant-of-Record.** Monacado is the retailer
and buyer-facing counterparty, and acquires each item at the moment of sale under
a versioned wholesale-acquisition policy — currently 92.5% of the commercial
retail price minus $1.00. There is no separate platform fee. The governing
description is [`MONACADO_MOR_BUSINESS_MODEL.md`](MONACADO_MOR_BUSINESS_MODEL.md),
which carries a governance rule: material changes to the MoR role, the
wholesale-acquisition formula, tax or shipping treatment, fulfillment
responsibility, settlement, or risk-policy application must update that document
before or with implementation.

> **Renumbering history.** Two renumberings have occurred, and neither altered a
> committed phase number.
>
> 1. Splitting Storefront and Listing into their own source-model/projection
>    pairs consumed the numbers 0M.3 and 0M.4, so participant persistence,
>    payment onboarding, and checkout moved from 0M.4/0M.5/0M.6 to
>    0M.5/0M.6/0M.7.
> 2. The missing persistence stage was then reserved *backwards*, as `0M.2D` and
>    `0M.4C`, which pointed the next phase at a number lower than completed work.
>    Those two reservations are withdrawn and reissued as **`0M.6`** and
>    **`0M.7`**, and payment onboarding and checkout move to **`0M.8`** and
>    **`0M.9`**. Only unstarted work moved.
>
> **The order of the work is unchanged**; only the labels of unstarted phases
> moved. No committed phase number was altered — 0M.1 means exactly what it meant
> when it was committed, and the same holds for 0M.3C.
>
> **Committed comments were corrected with it.** Source, Prisma schema, and test
> comments written before this normalization forward-referenced payment-provider
> onboarding and the governed activation review as `0M.6`; all nine now read
> `0M.8`. The edits were comment-text only — no Prisma model, contract, service,
> or test logic changed. A bare `0M.6` anywhere in the repository now means
> **Offer Persistence**, with no legacy reading to apply.

---

## 0M.1 — Account, role, activation, and review authority architecture

**Complete.** Reconciles the Phase 0E.7.4.2A identity foundation with the
marketplace's participants, roles, activation lifecycle, and Buyer review
authority.

- `Account` versus `MarketplaceParticipant`, and why activation never enters
  account status.
- Additive SELLER / PROMOTER / BUYER roles; `INTERNAL_OPERATOR` is not one.
- Guest Buyer as the absence of an identity, never a silently created account.
- Three independent lifecycles — participant admission, role assignment, payment
  readiness — with explicit transition tables.
- Twelve pure capability decisions with bounded reason codes.
- Buyer review authority: the submission authorizes that review's capsule and
  nothing else.
- Proposed relational models, documented and **not** migrated.

Full detail:
[`MARKETPLACE_ACCOUNT_ROLE_AND_ACTIVATION_ARCHITECTURE.md`](MARKETPLACE_ACCOUNT_ROLE_AND_ACTIVATION_ARCHITECTURE.md).

## 0M.2A — Authoritative Offer Source Model

**Complete.** The authoritative record and immutable source versions for
seller-authorized commercial terms: fields, operational lifecycle, commercial
availability, price and promotion terms, Seller authority decisions, and the
material-change policy that decides when a new source version is minted.

**Must hold:** the Product/Offer boundary stays where ADR §10.2 put it — price,
currency, availability windows, territory, and checkout eligibility belong to the
Offer, never to `generalAvailabilityState` on the Product. Authority is
transactional (`sellerParticipantId`); no Creator Node or other public semantic
identity is introduced.

**Not in scope:** the capsule projection shape, projection mapping, Node or
capsule identity, publication, persistence, checkout, or pricing logic.

Full detail:
[`AUTHORITATIVE_OFFER_SOURCE_MODEL.md`](AUTHORITATIVE_OFFER_SOURCE_MODEL.md).

## 0M.2B — Offer Capsule Projection Shape

**Complete.** The deterministic projection of an Offer source version,
following the Product pattern: authored Zod schema, ontology and context terms,
canonical hashing, and derived JSON Schema — plus a strict projection context
carrying the Node bindings, and a bounded eligibility decision.

**Must hold — the database-first one-way boundary (ADR §12):** the projection
reads **one identified `OfferSourceVersion`**, never the current record and never
"the latest". It adds no field to the Offer source model, creates no provenance,
and **writes nothing back**. Monacado remains Publisher and Registrar; the
`mon:offer:` identity stays internal, and public Node references come only from
the validated projection context.

**Not in scope:** publication, Node issuance or registration, Registrar
interaction, persistence, and the `SUSPENDED`/`WITHDRAWN` publication decision.

Full detail:
[`OFFER_CAPSULE_PROJECTION_SHAPE.md`](OFFER_CAPSULE_PROJECTION_SHAPE.md).

## 0M.3A — Authoritative Storefront Source Model

**Complete.** The authoritative Storefront record and its immutable source
versions, following the source-model-before-projection ordering 0M.2A/0M.2B
established: participant ownership, lifecycle and visibility as separate axes, a
strict public handle, bounded presentation text, six authority decisions, and the
material-change policy.

**Must hold:** a Storefront belongs to **one participant and to no role** — roles
are additive capabilities, not Storefront types, and a Storefront may later hold
owned Listings, promoted Listings, or both. Placement authority is evaluated **per
Listing**, against the roles its owner holds at that moment. It **embeds no
Product, Offer, or Listing array** — Listings reference Storefronts, not the
reverse.

Governance is a second axis: exactly one active **`SUPER_OWNER`** is required
before a Storefront may go live and holds financial responsibility; zero or more
**`ADMIN`** assignments hold operational authority only. Monacado's **go-live
approval** is a supplied decision input, never a Storefront field, and **live** is
derived — there is no stored `isLive`.

**Not in scope:** the capsule projection shape, ontology terms, Node or capsule
identity, persistence, publication, routes, UI, and all Listing or placement
work.

Full detail:
[`AUTHORITATIVE_STOREFRONT_SOURCE_MODEL.md`](AUTHORITATIVE_STOREFRONT_SOURCE_MODEL.md).

## 0M.2C — Offer economics correction (required)

**Complete.** The committed Offer contracts (`0M.2A`, `0M.2B`) were written
before the final wholesale-price interpretation and are corrected here, **before
any Listing pricing, checkout, or settlement implementation begins.**

Corrected: wholesale-price terminology; `PERCENT_OF_WHOLESALE` and `FIXED_AMOUNT`;
deterministic BigInt half-up commission calculation under
`WHOLESALE_COMMISSION_V1`; exact creator commission and gross-proceeds disclosure;
creator confirmation bound to **both** the Offer source-record id and its version
label, which a material change invalidates by construction; **multi-category**
business-change classification in a deterministic order; and the Offer capsule's
public economic shape, pinned to capsule version **`2.0.0`** and mapping version
**`offer-projection/2.0.0`** exactly.

No Offer persistence or production publication exists, so **no migration or
republishing is performed**.

The correction addressed:

- **wholesale-price terminology** — the Offer's price is what the *creator*
  receives, not what a buyer pays;
- **`PERCENT_OF_WHOLESALE`** and **`FIXED_AMOUNT`** as the commission methods;
- **deterministic commission calculation**, including minor-unit rounding;
- **exact creator-proceeds presentation** — the creator must see the precise
  commission and expected gross proceeds before Offer activation;
- **immutable Offer-version economics** — a completed sale binds to the exact Offer
  source version, and later Offer changes never alter an accepted order;
- **compatibility with the existing Offer capsule projection**, which is already
  committed and published-shaped.

The downstream behaviours documented below — availability flow-through,
wholesale-price review with Listing deactivation, commission-change notice without
deactivation, and canonical admin-panel notices — are **documented policy only**.
0M.2C implements none of them; they belong to the Listing and notification phases,
which have not started.

**Do not start this correction as part of 0M.3A.** The economics are documented in
[`AUTHORITATIVE_STOREFRONT_SOURCE_MODEL.md`](AUTHORITATIVE_STOREFRONT_SOURCE_MODEL.md)
§3; no committed Offer file is modified there.

## 0M.3B — Storefront Capsule Projection Shape

**Complete.** The deterministic Storefront projection, on the same terms as
0M.2B: authored Zod shape, ontology and context terms, canonical hashing, and
derived JSON Schema — plus a strict projection context carrying the Node
bindings, a bounded eligibility decision, and a re-derivation verifier.

**Must hold — and held:** the projection reads **one identified
`StorefrontSourceVersion`**, never the current record and never "the latest". It
adds no field to the Storefront source model, creates no provenance, and **writes
nothing back**; there is no inverse mapper. The public field set is exactly
0M.3A's `PROJECTION_ELIGIBLE_STOREFRONT_FIELDS`, with governance, account,
private-profile, payment, and moderation data refused by an allow-list rather
than a denylist. `mon:storefront:` stays internal, and public Node references come
only from the validated projection context.

**Not in scope:** publication, Node issuance or registration, Registrar
interaction, persistence, routes, UI, and the `SUSPENDED`/`CLOSED` publication
decision.

Full detail:
[`STOREFRONT_CAPSULE_PROJECTION.md`](STOREFRONT_CAPSULE_PROJECTION.md).

## 0M.3C — Storefront Persistence and Governance

**Complete.** The authoritative Storefront record, its immutable source-record
versions, and its governance assignments — the middle stage that was missing
between `0M.3A` and `0M.3B`. A persisted source version now feeds the existing
capsule projection without a synthetic fixture, producing a byte-identical
capsule to the equivalent in-memory source.

Three tables, all foreign keys `RESTRICT` and **no `CASCADE` anywhere**:
`Storefront` (stable identity plus current-version pointer), 
`StorefrontSourceRecordVersionRow` (immutable snapshots), and
`StorefrontGovernanceAssignment`.

**Must hold — and held:** history is immutable and a material change mints a new
version rather than editing one; the pointer advances in the same transaction, so
a stable record can never point at a version that does not exist; handle
uniqueness applies to current Storefronts while history preserves the handle each
version actually authorized; at most one active `SUPER_OWNER` per Storefront is
enforced by a unique index, with the "at least one" half remaining a go-live
readiness question; and **go-live approval is still a supplied decision input,
with no column anywhere to store it**.

Creating a Storefront deliberately confers **no** governance authority — the
owner must appoint the first `SUPER_OWNER`, which they may do for themselves.

**Not in scope:** Storefront Node issuance, publication, the go-live approval
workflow, Offer or Listing persistence, routes, and UI.

Full detail:
[`STOREFRONT_PERSISTENCE.md`](STOREFRONT_PERSISTENCE.md).

## 0M.4A — Authoritative Listing Source Model

**Complete.** The authoritative Listing record and its immutable source versions:
the buyer-facing placement of a Product in a Storefront, as either a
seller-controlled direct sale or a promoter-controlled resale under an Offer.

Delivered: the `SELLER_DIRECT` / `PROMOTED` discriminated split; seller-only
scheduled sale pricing with half-open UTC timing and a supplied instant;
promoter retail-price autonomy; deterministic non-negative promoter economics in
integer minor units; exact Offer-source-version binding; the wholesale-change
review state with **explicit** reactivation; deterministic upstream blocking; and
the immutable source-version shape.

**Held:** a seller's temporary sale is structurally isolated — it changes no
wholesale price, mints no Offer version, alters no promoted Listing, and creates
no promoter obligation, because a seller placement has no field through which it
could. A promoter's retail-price change never amends the Offer.

**Monacado is the Merchant of Record, not a fee collector.** Listing economics
consume an externally supplied, versioned **wholesale-acquisition policy**:
Monacado retains a percentage plus a fixed amount from the commercial retail
price and acquires the item for the remainder. The earlier "platform fee charged
to the promoter" framing was corrected before commit — it double-counted
Monacado's retention. No rate is hard-coded; policy lookup, risk adjustment, and
override selection belong to `0M.R`.

The seller / promoter / Monacado reconciliation balances exactly to the
commercial retail price, and the Offer's `wholesalePrice` and the MoR
`wholesaleAcquisitionAmount` are named distinctly because they are different
economic layers. Tax and shipping are outside every basis, and the same policy
applies to physical goods under **JIT Monacado Inventory** — just-in-time
economic acquisition with direct supplier fulfillment, requiring no Monacado
warehousing or physical possession.

**Not in scope:** persistence, capsule projection, Node, publication, checkout,
payment, notification delivery, and risk-management policy selection.

Full detail:
[`LISTING_SOURCE_MODEL.md`](LISTING_SOURCE_MODEL.md).

## 0M.4B — Listing Capsule Projection Shape

**Complete.** The deterministic Listing projection, on the same terms as 0M.2B
and 0M.3B: authored Zod shape, ontology and context terms, canonical hashing, and
derived JSON Schema — plus a strict projection context carrying five Node
bindings and the upstream state, a buyer-eligibility gate, and a re-derivation
verifier.

The public claim set is deliberately small — `listingType`, a self-describing
buyer-facing price, and three Node relationships. A seller-direct price publishes
the ordinary price **and** any scheduled sale, so the capsule stays semantically
correct as time advances and **no publication is required merely because a sale
starts or ends**. **No Monacado economics reach it**:
not the retained amount, the MoR wholesale acquisition amount, the policy
identity, the minimum viable price, nor any party's proceeds, spread, or margin.
No Offer internal reaches it either — the mapper never reads the Offer
dependency.

**A promoted Listing publishes no Offer reference**, deliberately: the Offer
capsule publishes its own wholesale price, so a reference would let a consumer
subtract it from this retail price and recover the promoter's spread. A reference
that discloses by composition discloses just the same.

**Must hold — and held:** the projection reads **one identified
`ListingSourceVersion`**, never the current record; it creates no provenance and
**writes nothing back**; there is no inverse mapper. Only a purchasable Listing
projects at all, using the source model's own eligibility decision rather than a
second copy of the upstream rules, and the refusal carries one coarse reason so a
public failure cannot probe a seller's standing. Tax and shipping are outside the
price. The authority partition ADR §2 requires holds — a Listing restates no
Product fact.

**Not in scope:** publication, Node issuance, Registrar interaction, persistence,
checkout, tax, shipping, fulfillment, routes, and UI.

Full detail:
[`LISTING_CAPSULE_PROJECTION.md`](LISTING_CAPSULE_PROJECTION.md).

## 0M.5 — Participant persistence and draft onboarding

**Complete.** The first phase in this track to touch the database. Migrates
`MarketplaceParticipant`, `MarketplaceRoleAssignment`, `ParticipantProfile`, and
`ParticipantActivation` from the 0M.1 §9 design, and wires the twelve 0M.1
capability decisions to real rows behind an application service that
materializes `MarketplaceSubject`.

Settles 0M.1's open decisions 1, 2, and 4: one neutral `Participant` identity
with additive roles rather than separate Creator/Seller identities; email
verification and terms acceptance are operational onboarding gates, never capsule
facts; and the public participant projection is a closed allow-list that excludes
private profile, credentials, payment state, and account/session data. No
`AuthenticatedPrincipal` change was needed — this phase adds no route.

Also resolves `ProductSourceRecordVersionRow`'s long-deferred creator FK, as an
**additive nullable** `authorityCreatorParticipantId` beside the untouched
`mon:creator:` column — the same migration-safety pattern
`RegistrarReceipt.submissionAttemptId` used in 0E.5.3.

**Held:** drafting only. No activation approval, no payment provider, no Node, no
capsule, no publication, no route, no UI.

Full detail:
[`PARTICIPANT_PERSISTENCE.md`](PARTICIPANT_PERSISTENCE.md).

## 0M.6 — Offer Persistence

**Complete.** The authoritative Offer record, its immutable source-record
versions, and the narrow service over them — the middle stage that was missing
between `0M.2A` and `0M.2B`. A persisted source version now feeds the existing
capsule projection without a synthetic fixture, producing a byte-identical
capsule to the equivalent in-memory source.

Two tables, both foreign keys `RESTRICT` and **no `CASCADE` anywhere**: `Offer`
(stable identity plus current-version pointer) and
`OfferSourceRecordVersionRow` (immutable snapshots). Six FKs in total, to
`Product` and `MarketplaceParticipant` as well as to the Offer itself.

**Must hold — and held:** history is immutable and a material change mints a new
version rather than editing one; the pointer advances in the same transaction, so
a stable record can never point at a version that does not exist; the `0M.2C`
wholesale economics are preserved exactly and **no new commission algorithm was
minted** — `calculateOfferEconomics` computes, persistence stores, and the
contract re-checks on the way out; and the
`(offerSourceRecordId, sourceRecordVersion)` unique key gives `0M.7` the exact
accepted version a promoted Listing must bind to, with no dependence on mutable
state, a capsule hash, or publication.

**Draft-only, structurally.** `0M.2A` gates activation behind the full commerce
test, which this phase fails twice over — `PARTICIPANT_NOT_ACTIVATED` (activation
is a governed decision `0M.5` does not make) and `PAYMENT_NOT_ENABLED` behind it
(no payment record until `0M.8`). No override was added; weakening either gate
would let an unactivated, unpayable seller sell.

**Not in scope:** Offer Node issuance, publication, Listing persistence, routes,
and UI. Monacado's retail retention and the promoter's retail price are
deliberately **not** Offer facts and appear nowhere in the schema.

Full detail: [`OFFER_PERSISTENCE.md`](OFFER_PERSISTENCE.md).

## 0M.7 — Listing Persistence

**Complete.** The authoritative Listing record, its immutable source-record
versions, and the narrow service over them — the **last** missing middle stage.
A persisted source version now feeds the existing capsule projection without a
synthetic fixture, producing a byte-identical capsule to the equivalent canonical
in-memory source.

Two tables, ten foreign keys, all `RESTRICT` and **no `CASCADE` anywhere**:
`Listing` (stable identity plus current-version pointer) and
`ListingSourceRecordVersionRow` (immutable snapshots).

**Must hold — and held:** the `SELLER_DIRECT` / `PROMOTED` discriminated union is
preserved rather than collapsed, so neither branch can acquire the other's
fields; a promoted Listing binds **one exact persisted Offer source version**
through a composite foreign key, which makes it structurally impossible to name a
version that does not exist, to delete one a Listing depends on, or to drift onto
the Offer's current-version pointer; and **no derived value is stored** — not the
effective price, not sale-active status, and none of the MoR reconciliation — so
a sale starting or ending requires no database write at all.

**Draft-only, as expected.** Listings persist while remaining non-buyer-active: a
drafting participant is not `ACTIVE` and a draft Storefront is not publicly
accessible. No gate was bypassed to change that.

**Not in scope:** Listing Node issuance, publication, checkout, payment, tax,
shipping, fulfillment, routes, and UI. Monacado's retention, the promoter's
spread, tax, and shipping are deliberately **not** Listing facts and appear
nowhere in the schema.

Full detail: [`LISTING_PERSISTENCE.md`](LISTING_PERSISTENCE.md).

## 0M.N1 — Notification Obligation Records

**Complete.** The first half of `0M.N`: the durable record that Monacado **owes**
a notice, and its lifecycle. **It sends nothing** — there is no channel,
template, body, address, or delivery attempt anywhere, and `0M.N2` owns all of
it.

One table, `NotificationObligation`, `RESTRICT` to its recipient participant.

**Must hold — and held:** the governed §3a rule is enforced by a **unique index**
rather than by discipline — one obligation per promoter participant × exact Offer
source version × change category, so a promoter carrying one Offer in five
storefronts receives one notice; the notice binds to the **exact** effective
Offer source version, and recipients are derived from persisted promoted Listings
rather than supplied, because a caller naming its own list could miss the
promoter the notice exists for; the committed `classifyOfferBusinessChanges` is
**reused, never restated**, so a notice cannot disagree with the classification
about what changed; recording is **idempotent**, and a replay never returns an
acknowledged obligation to unread; recipients are **participants, never
addresses**; and archiving is not deletion.

**`0M.9`-ready by construction.** Category and subject are separate axes, so an
order confirmation is a new vocabulary member and a new subject kind — not a new
table and not a column added to an Offer-shaped schema. Seven future categories
are named with no producer, and a test keeps "named" and "implemented" distinct.

Full detail:
[`NOTIFICATION_OBLIGATION_RECORDS.md`](NOTIFICATION_OBLIGATION_RECORDS.md).

## 0M.N — Notification records (`0M.N1` complete; `0M.N2` deferred)

Defines: durable **admin-panel** notices as the canonical channel;
deduplication as one obligation per **promoter participant × exact Offer source
version × change category**; recipients (the promoter participant's active
`SUPER_OWNER` and `ADMIN`); the unread / acknowledged / resolved / archived states;
and optional supplemental delivery channels that can never replace the
admin-panel notice.

**`0M.N1` implemented the obligation half** — deduplication, recipients, and the
four states, above. **`0M.N2` remains deferred**: rendering, the admin-panel
view, the `SUPER_OWNER`/`ADMIN` visibility rule, and every supplemental delivery
channel. The governing rules are recorded in
[`AUTHORITATIVE_STOREFRONT_SOURCE_MODEL.md`](AUTHORITATIVE_STOREFRONT_SOURCE_MODEL.md)
§3/§3a and remain binding on both.

## 0M.R1 — Versioned Commercial Policy and Activation Risk Records

**Complete.** The first half of `0M.R`, and the narrowest useful one: the
versioned commercial policy `0M.T1` will bind transactions to, and the
machine-readable restriction scope `0M.8` refused to invent.

Three tables. `CommercialPolicy` (stable `mon:cpol:` identity) and
`CommercialPolicyVersionRow` (immutable versions keyed by
`(policyId, policyVersion)`, the same composite the Offer source versions use);
`ParticipantRestriction` (the evidence behind a `RESTRICTED` status). All foreign
keys `RESTRICT`.

**Must hold — and held:** the database became authoritative for commercial policy
while the committed `MonacadoWholesaleAcquisitionPolicy` stayed the shape, so
**no second implementation of the economics was written** and the 0M.4A
calculators consume a reconstructed version unchanged; policy history is immutable
and a rate change mints a new version, with a retired version still bindable so a
past transaction stays reproducible; **no derived economics are stored**, and no
rate is compiled into any module; and "the effective policy" has exactly one
answer, enforced by a unique index rather than by discipline.

**`RESTRICTED` gained meaning.** A restriction names a member of the committed
`MARKETPLACE_CAPABILITIES` vocabulary — narrowed to commerce, because a
restriction withholds commerce and never the ability to correct the work that
caused it — with a bounded reason code and no private provider or underwriting
content. A participant is never `RESTRICTED` without active evidence, the two are
written in one transaction, and lifting is a state change that preserves history
rather than a delete.

**`SUSPENDED` stayed phase-gated.** This phase's model expresses
capability-scoped withholding, which is what `RESTRICTED` means; suspension is
admission withdrawn wholesale — a different governed act needing its own decision
path and evidence. The distinction was not invented here.

**Authority is a new internal `AccountEntitlement`, `participant:restrict`** —
separate from `activation:review`, which authorizes deciding one admission and
would have been silently widened. No marketplace role or ownership confers it,
and 0M.8's self-review prohibition extends to restriction in both directions.

**No transaction-risk machinery**: no cap, velocity check, fraud score, payout
hold, reserve, chargeback control, or manual-review queue. Those are `0M.R2`.

Full detail:
[`VERSIONED_COMMERCIAL_POLICY_AND_ACTIVATION_RISK.md`](VERSIONED_COMMERCIAL_POLICY_AND_ACTIVATION_RISK.md).

## 0M.R — Risk Management and Commercial Controls

**Partly complete.** Platform-wide risk-adjusted commercial controls, and the
phase that must land **before the production payment and commerce capabilities it
governs are enabled**. **`0M.R1` delivered the foundation half** — the versioned
commercial policy and the activation restriction records, above. What remains is
`0M.R2`: transaction and commercial risk enforcement.

> **"Before payment activation" means production enablement, not `0M.8`.** The
> earlier wording was ambiguous: *payment activation* could be misread as `0M.8`'s
> governed **participant**-activation decision, which would make all of `0M.R` a
> `0M.8` blocker. It never was. `0M.8` is explicitly permitted to persist provider
> onboarding and readiness state, record provider requirements, record provider
> `ENABLED` / `DISABLED` readiness, conduct the governed activation review,
> approve an eligible participant to `ACTIVE`, and record `REJECTED` or
> `MORE_INFORMATION_REQUIRED` — with no part of `0M.R` in place.
>
> **`0M.8` must not write `RESTRICTED` or `SUSPENDED`.** Both mean *admitted, some
> capability withheld* (`0M.1` §4.1), and nothing in the repository yet expresses
> **which** capability — `capability.ts` only tests `status !== "ACTIVE"`. Writing
> either would record a status with no machine-readable meaning. They require a
> machine-readable restriction/risk scope, which belongs to **`0M.R1`**; `0M.8`
> refuses them behind a phase gate, as `0M.5` did for `ACTIVE`. The restriction
> model is not designed here.

Its scope will include the versioned Monacado **wholesale-acquisition policy**
that Listing economics already consume as a supplied input — policy lookup,
applicability, and override selection — together with the risk controls that
adjust commercial terms. 0M.R may supply a higher, lower, or otherwise different
effective policy per transaction, participant, or product class.

**Deliberately not designed yet.** Risk classifications, provider and
card-network scoring, reserves, payout holds, transaction caps, velocity limits,
manual-review policy, enhanced verification, account restrictions, additive
surcharges, and override hierarchy are all named here only to record that they
belong to this phase and to no earlier one.

**Must hold:** risk classifications are **private operational data** and must
never become public capsule facts.

## 0M.T1 — MoR Transaction Accounting Foundation

**Complete.** The immutable per-sale economic snapshot `0M.9` writes its first
real Order and payment against. Monacado must not create a transactional payment
record it cannot account for, and this is the record.

Two tables, and the split is the point. `TransactionEconomicSnapshot` holds
economic facts and has **no update path at all** — no service operation writes to
it after the insert, and it has no `updatedAt` column because nothing updates it.
`TransactionSettlement` holds what legitimately moves: settlement standing and
the provider transaction reference. Recording provider evidence therefore targets
a different table from the one holding what the parties earned.

**The binding is structural.** Three composite foreign keys onto the unique keys
`0M.6`, `0M.7`, and `0M.R1` established — the exact Listing source version, the
exact Offer source version where promoted, and the exact
`(policyId, policyVersion)`. All `RESTRICT`. Every binding names a version
*label*; no code path in the phase reads a current-version pointer, and the policy
lookup is `getCommercialPolicyVersion` rather than the effective one. A seller
reprices, a seller renegotiates, Monacado replaces the rate — the recorded sale
reproduces exactly, and a `RETIRED` policy version stays bindable so that it can.

**Must hold — and held:** the economics are 0M.4A's calculators consumed
unchanged, so **no second implementation of the MoR, commission, or
promoter-spread arithmetic was written**; the retail price is *read* from the
bound version at the sale instant rather than supplied, so a scheduled sale
window prices itself and no caller can invent a price the Listing never offered;
the accounting identity is checked before the write and an imbalance is refused
rather than recorded; and tax, shipping, and pass-through amounts are recorded
but enter **no** basis — structurally, because `CommercialRetailBasis` has no
field for any of them.

**Seller-direct and promoted are a discriminated union.** A seller-direct
snapshot has no field for an Offer binding, a wholesale price, a commission, a
spread, or promoter proceeds — nowhere to go, rather than a zero that would
describe a promoter who earned nothing.

**Settlement is four provider-neutral states** — `PENDING`, `FUNDS_RECEIVED`,
`SETTLED`, `REVERSED` — and `REVERSED` is a *state, not a workflow*: no reversal
amount, no partial reversal, no recovery from seller or promoter economics, no
refund-versus-chargeback distinction. It exists now so that provider reversal
evidence arriving does not require rewriting a financial row's schema.

**No checkout, payment execution, tax calculation, nexus determination,
remittance, payout, refund, chargeback, or processor reconciliation.** No Order
either — `0M.9` mints those and binds one with an additive nullable column.

Full detail:
[`MOR_TRANSACTION_ACCOUNTING_FOUNDATION.md`](MOR_TRANSACTION_ACCOUNTING_FOUNDATION.md).

## 0M.T — Tax, MoR and Transaction Accounting

**Partly complete.** The phase that must land **before checkout and payment
architecture become production-capable**, because Merchant-of-Record status
places transaction-tax and transaction-accounting responsibility on Monacado
rather than on the seller. **`0M.T1` delivered the foundation half**, above; what
remains is `0M.T2`: tax execution and reversal accounting.

> **`0M.T` is not a prerequisite to `0M.8`.** `0M.8` moves no money: no sale, no
> order, no payment, no payout, no tax event, no ledger entry. Every part of this
> phase presupposes a transaction that `0M.8` does not create.
>
> **`0M.T1` — MoR Transaction Accounting Foundation — was a structural
> prerequisite to `0M.9`**, because `0M.9` writes the first real Order and payment
> transaction and must be able to account for its economic components at the
> moment it does. Monacado must not create a transactional payment record it
> cannot account for. It is now **complete** — see the section above.

Reserved for `0M.T2`. **Phase `1.6` delivered its calculation half** — product
tax classification, sourcing, tax calculation through Stripe Tax, and evidence
that pins the exact Product source version a rate was computed from. `0M.T1` had
recorded tax and shipping **amounts** and the settlement states that would carry
provider evidence; it determined, calculated, and remitted nothing.

**Phase `1.7` delivered its recording half** — provider-side Tax Transactions
created from the exact calculation once a sale is paid, with bounded retry,
local reconciliation, and the durable provider reference a reversal must name.

**Still reserved, and designed in none of it yet:** sales-tax nexus
determination; registration (configured by an operator inside the provider, and
only *evidenced* on Monacado's side); VAT and GST specifics; exemption
certificates; filing and remittance; tax refunds and reversals; refund and
chargeback accounting; double-entry ledger postings; processor reconciliation
workflows; and settlement audit evidence.

**Must hold:** tax and shipping stay **outside** the wholesale-acquisition basis
and outside commission and promoter-margin bases — `0M.4A` already enforces that
structurally, and this phase must not relax it. Customer tax and location
evidence remains private operational data and never becomes public capsule
content.

See [`MONACADO_MOR_BUSINESS_MODEL.md`](MONACADO_MOR_BUSINESS_MODEL.md) §G, §H,
and §I.

## 0M.8 — Payment-provider Onboarding and Activation

**Complete.** The provider axis 0M.5 deliberately left with no storage, and the
governed activation review the `ParticipantActivation` table was created for and
never written.

Two tables, both foreign keys deliberate and **no `CASCADE` from a participant**:
`ParticipantPaymentAccount` (provider linkage and observed readiness, `RESTRICT`
to the participant) and `ParticipantPaymentRequirementRow` (bounded outstanding
requirement categories, `CASCADE` from its own account because it describes a
current set rather than history).

**Must hold — and held:** the generic `PaymentReadinessStatus` lifecycle stays
provider-neutral, reused from 0M.1 rather than restated, with no
provider-*shaped* status, requirement, or column anywhere and no payment-provider
dependency in `package.json`; **no raw participant provider credential, bank
detail, tax identifier, document, or KYC/KYB payload is stored**, and none is
admissible through a `strictObject` input; marketplace activation and payment
readiness remain two independent gates, so an `ENABLED` observation activates
nobody and an approval writes no provider state; and one provider account belongs
to exactly one participant, so no payout attribution built on it is ambiguous.

**`RESTRICTED` and `SUSPENDED` stayed unreachable** from every path. This phase
advances participant status no further than `UNDER_REVIEW` and `ACTIVE`, and
records the decisions `APPROVED`, `MORE_INFORMATION_REQUIRED`, and `REJECTED`.
The machine-readable restriction scope those two statuses require belongs to
`0M.R1`, and the 0M.5 draft gate was **not** lifted — the activation service
writes the two statuses together with the audit row instead.

**0M.8 moved no money**, and no charge, order, payout, settlement, tax, ledger,
risk, or notification model was introduced.

**The authorization split is settled.** Activation review is a Monacado internal
operational authority, not a marketplace role: `activation:submit` stays a
marketplace capability derived from participant and role state, and
**`activation:review`** is a new internal `AccountEntitlement`, evaluated against
persisted state on every decision. The two closed vocabularies share no member
and neither accepts the other's strings. No marketplace role, participant
ownership, or account ownership confers review authority. See
[`PAYMENT_PROVIDER_ONBOARDING_AND_ACTIVATION.md`](PAYMENT_PROVIDER_ONBOARDING_AND_ACTIVATION.md) §9.

**Not in scope:** the concrete provider adapter (`PaymentProviderPort` is an
interface with no implementation), hosted onboarding, webhook ingestion, routes,
and UI.

Full detail:
[`PAYMENT_PROVIDER_ONBOARDING_AND_ACTIVATION.md`](PAYMENT_PROVIDER_ONBOARDING_AND_ACTIVATION.md).

## 0M.9 — Buyer Checkout, Order, Commission, Payout, and Review-Submission Foundation

**Complete.** The first phase that creates an actual commercial transaction, and
the first coherent buyer flow: Listing → checkout → Order → payment result →
immutable transaction economics → commission/payout obligations → review
eligibility.

Four tables. `Order` (who bought, what they were quoted, where the payment got
to), `ProceedsObligation` (what Monacado owes the seller and any promoter),
`PurchaseEvidence` (the private record that a buyer transacted), and
`ReviewSubmissionAuthority` (the stored grant ADR §11.6 requires) — plus the
**additive nullable `orderId` column** on `TransactionEconomicSnapshot` that
`0M.T1` anticipated, so binding an Order was a migration rather than a rewrite.

**An Order is not an economic snapshot.** It records the **quote** — what the
buyer was told they would be charged, which must exist before any payment runs
and therefore before any snapshot can. What the sale *earned each party* stays on
`0M.T1`'s snapshot, bound one-to-one, and the sale path **asserts the quote equals
the snapshot** before writing. The overlap is a checked invariant rather than a
second answer left to drift.

**Must hold — and held:** guest checkout creates **no Account and no fabricated
participant**, asserted by counting both tables across a guest purchase;
financial records are relational-first and no capsule is projected or published
anywhere in the phase; a review submission authorizes **that review's capsule and
nothing else**, proved by feeding a persisted authority to `0M.1`'s own
`canPublishProductReviewCapsule` and watching it deny the Product capsule and
somebody else's review; and **buyer identity is not published by default** —
there is no column for a buyer's email, name, address, IP, card, or device on any
table this phase created.

**Guest purchase claiming** is the minimum durable foundation, not a subproject: a
256-bit code returned once, only its SHA-256 digest stored, verified by
possession, with every refusal indistinguishable so it cannot become an oracle.
`buyerKind` stays `GUEST_BUYER` after a claim — the sale was made by a guest.

**A guest may review.** `0M.1` settled that a guest is "a real, supported case…
and is not an account in disguise" and requires `VERIFIED` purchase provenance
rather than an account. Requiring a claim first would have contradicted a
committed contract, so the phase does not.

**The successful-sale write is one transaction**: snapshot, settlement row,
provider reference, proceeds obligations, purchase evidence, seller and promoter
notices, and the Order's move to `PAID`. A `PAID` Order without economics,
economics without an Order, and a promoted sale without its promoter obligation
are each **impossible** rather than unlikely — asserted by forcing a mid-transaction
failure and finding nothing survived.

**The payment boundary is a port with no adapter.** `BuyerPaymentPort` is
provider-neutral and has **no implementation**: no SDK, no credential, no
endpoint, no network call, and no payment dependency in `package.json`. A test
supplies a scripted double.

**Go-live approval became a governed record.** `0M.3A` defined it as "a supplied
decision input… Monacado's opinion about a participant, not a fact about a shop",
and until this phase the supplier was a caller. Once a Listing being buyer-active
meant real money moved, that was indefensible: a caller passing `APPROVED` would
have been a caller making a Listing purchasable. `ParticipantCommerceApproval`
records the decision **against the participant**, honouring the 0M.3A ruling —
there is no `storefrontId` column — under a **new narrow internal capability,
`participant:commerce-approve`**, which is deliberately neither `activation:review`
(deciding an admission) nor `participant:restrict` (withholding, the inverse act).
Absence means `NOT_APPROVED`, nothing is seeded, history supersedes rather than
edits, and no checkout input can assert or override it.

**Not in scope, and none of it started:** live payment integration, payout
execution, tax calculation or remittance, refund and chargeback accounting,
review content or capsule publication, routes, and UI.

Full detail:
[`BUYER_CHECKOUT_ORDER_AND_POST_SALE_FOUNDATION.md`](BUYER_CHECKOUT_ORDER_AND_POST_SALE_FOUNDATION.md).

---

## 1.0 — Executable Checkout and Payment Integration (Stripe test mode)

**Complete.** The **first operational phase**, and the one that ends the
pre-operational `0M` numbering: everything before it built the records a
marketplace needs; this one executes a purchase against a real payment provider.

`0M.9` deferred exactly one thing — "the concrete adapter behind
`BuyerPaymentPort`, hosted checkout, 3-D Secure, webhook ingestion". `1.0`
supplies it, in **Stripe test mode only**, and changes no economics doing so.

**What it added.** Stripe's server SDK; concrete adapters behind the
provider-neutral ports; hosted Checkout Sessions keyed on the Order id;
signature-verified webhook confirmation; three minimal routes; and a buyer UI
with no client JavaScript.

**What it did not touch.** No pricing, no commercial policy, no retention, no
seller or promoter proceeds, no transaction snapshot, and no post-sale write
path. `recordPaymentResult` finalizes the sale exactly as `0M.9` wrote it, and
**no second finalization path exists**.

**The three properties that matter.**

1. **Stripe never calculates Monacado's economics.** It is handed one amount —
   the buyer's total, already derived by `prepareCheckout` from the bound Listing
   version and the bound commercial policy — and returns payment evidence. There
   is no application fee, no destination charge, and no `transfer_data` anywhere
   in the repository.
2. **A payment is true because Stripe signed it.** The webhook is the only path
   that can reach `PAID`. The buyer's return page reads the database and asserts
   nothing, and the begin-checkout request has exactly one field — which Listing
   — so there is no shape in which a client could state an outcome.
3. **Test mode is structural, not configured.** `STRIPE_MODES` has one member and
   `resolveStripeApiKey` refuses a key that is not `sk_test_`-prefixed. Live mode
   requires editing source in the open.

**Idempotency, with no new machinery.** The Order id is the idempotency key from
`prepareCheckout` through to Stripe's own `Idempotency-Key` header, so one Order
has one Checkout Session and one PaymentIntent. A repeated webhook delivery
creates no second snapshot, settlement row, proceeds obligation, purchase
evidence, notification obligation, or `PAID` transition — each guarantee resting
on a `0M.9` rule or the `UNIQUE` index on `TransactionEconomicSnapshot.orderId`.
**No event-processing framework and no processed-event ledger was built.**

**Connect, bounded deliberately.** `0M.8`'s `PaymentProviderPort` now has a real
test-mode implementation, so readiness is read from Stripe rather than stubbed.
Test-mode account creation and hosted onboarding links exist as two plain
functions feeding the existing `registerParticipantPaymentAccount`. **No payout,
transfer, or application fee is executed**, and none is implemented.

Detail, configuration, and the full live-mode gate:
[`EXECUTABLE_CHECKOUT_AND_STRIPE_TEST_MODE.md`](EXECUTABLE_CHECKOUT_AND_STRIPE_TEST_MODE.md).

---

## 1.1 — Order Expiry and Buyer Notification Delivery

**Complete.** The second operational phase, and the one that makes the buyer's
experience honest: `1.0` could take money but could neither resolve an abandoned
checkout nor tell anybody anything.

**Order expiry.** Stripe's own `checkout.session.expired` is the trigger — there
is **no sweeper, cron, `expiresAt` column, or timer** anywhere in the payment
path, and a test greps for each. Only Stripe knows whether a hosted session is
still payable; a Monacado clock guessing would eventually cancel an Order a buyer
was midway through paying. A still-pending Order moves to `CANCELLED` through
`0M.9`'s existing `cancelOrder`, which writes one lifecycle column and has no path
to a snapshot, obligation, evidence, or review authority. **A `PAID` Order is
never downgraded** — `PAID` is terminal in `0M.9`'s transition table — and
repeated expiry events are idempotent.

Abandonment got its **own disposition** rather than a new failure code:
`BuyerPaymentConfirmation` is now a union whose `ABANDONED` arm has no `result`
field at all. `PAYMENT_FAILED` asserts a provider reported a failure, and nobody
declined an expired checkout.

**Notification delivery.** The first concrete channel, and **supplemental by
construction**. `AUTHORITATIVE_STOREFRONT_SOURCE_MODEL.md` §3a governs: the admin
panel is canonical and email "can never replace it". Nothing in the delivery path
writes to `NotificationObligation` — a test greps for every write method — so a
delivery never satisfies, closes, or advances one.

**Guest delivery, without a fabricated participant.** This closes the gap `0M.9`
recorded in its own words: buyer-facing notice for guests "needs an addressing
model that does not exist yet". `NotificationDelivery.obligationId` and
`recipientParticipantId` are both nullable, so a buyer who is not a participant
still gets a receipt. A test counts `Account` and `MarketplaceParticipant` across
a guest purchase-and-notify and asserts neither moved.

**The address is not stored.** Only a SHA-256 digest of the normalised
destination — the same construction as `0M.9`'s guest claim code. Monacado can
prove *that* it wrote to an address, deduplicate, and answer a support question
without becoming a store of buyer email addresses. The operational cost is real
and was accepted deliberately.

**At-most-once, by claiming before sending.** The row is inserted (unique on a
derived delivery key), then the message is sent, then evidence is recorded.
Send-then-record would be at-least-once, and a second "your payment succeeded"
reads as a second charge. Duplicate suppression sits *above* that too: a replayed
webhook finalizes to `ALREADY_RECORDED`, so nothing newly became true and nobody
is newly owed a message.

**No email vendor was added.** The repository identified none, so this phase built
the provider-neutral `MailPort`, a local logging adapter that redacts the
destination and never logs a body, an in-memory test adapter, and a disabled
adapter. Disabled is first-class: every message is refused with
`CHANNEL_NOT_CONFIGURED` and the delivery row is **still written**, so an
unconfigured deployment reports exactly what it did not send.

One additive migration (`NotificationDelivery`) and one additive `0M.N1` category
(`ORDER_CANCELLED`) — the change that vocabulary was explicitly built to take.

**One pre-live gate is recorded rather than solved**: delivery is at-most-once
with no retry, and because only a digest of a buyer's address is kept, a failed
**guest** receipt cannot be re-sent from Monacado's data alone. Tolerable in test
mode; a real decision — bounded retry, provider re-read, or encrypted retention —
belongs with `0M.N2` alongside bounce handling.

**No `0M.T2`, `0M.R2`, payout, refund, chargeback, or live-mode work was begun.**

Detail:
[`ORDER_EXPIRY_AND_BUYER_NOTIFICATION_DELIVERY.md`](ORDER_EXPIRY_AND_BUYER_NOTIFICATION_DELIVERY.md).

---

## 1.2 — Pre-Live Commerce Controls

**Complete.** The third operational phase, and the one that builds what live money
requires **without enabling it**. `1.0` made a purchase executable and `1.1` made
its outcome communicable; both ran on assumptions that are fine in test mode and
indefensible with real money.

**Tax is no longer an assumption.** Checkout obtains an authoritative `TaxQuote`
before it places an Order, and `taxPort` is a **required argument** — there is no
untaxed path that compiles. With no engine configured the adapter **throws**: a
zero returned because tax is unconfigured is indistinguishable from a zero that is
genuinely correct, and the difference is an uncollected liability nobody can find
later. `OrderTaxEvidence` records which engine answered, on what basis, under
which treatment, and the amount is **checked** against the Order rather than
copied. Tax reaches the buyer's total and **no commercial basis** — a $100.00 sale
with $10.00 tax still retains $8.50, not $9.35. **No tax vendor was selected or
installed.**

**Reversals are new evidence, never a correction.** `0M.T1` built the snapshot
with no update path and said a reversal "will be recorded as its own entry rather
than by editing this one". `TransactionReversal` is that entry: a test reads the
snapshot before and after and asserts the rows are **equal**. The settlement row —
`0M.T1`'s mutable half — advances to the `REVERSED` state that phase created in
anticipation. No amount is a parameter; every figure is derived from the snapshot
and balanced before writing. **Full reversals only**: a partial forces a decision
about *whose* money comes back first, and every allocation rule is a commercial
policy decision with different winners. Proceeds obligations are untouched and
reconcile to **zero** by derivation.

**The risk gate is narrow and versioned.** Four controls — a maximum commercial
order amount, active restrictions, commerce approval, and payment readiness — each
justified by something that could actually go wrong at launch. Thresholds live in
`RiskPolicyVersionRow`, mirroring `0M.R1` exactly, so every decision names the
exact `(policyId, policyVersion)` that produced it, on an **`ALLOW`** as well as a
`DENY`. It **fails closed**: no active policy is a denial, never a default limit.
It runs **before an Order is written**, so a denial leaves nothing behind.
**No fraud scoring, ML, velocity engine, reserve system, chargeback prediction, or
review workflow was built** — a score with nobody to review it is a number that
blocks buyers for reasons no one can explain.

**Payout holds reuse what already exists.** `advanceProceedsObligation` refuses
`ELIGIBLE` when an active `payout:receive` restriction stands or the sale was
reversed. `0M.R1`'s record already means "may not be paid", and a second flag
would be a second answer that can disagree with it. **No payout is executed.**

**Live-commerce readiness fails closed and currently cannot pass.**
`LIVE_PROVIDER_NOT_ENABLED` is reported by construction — `STRIPE_MODES` has one
member, so no configuration clears it. A test configures every other control and
asserts readiness is **still** `false`. It is a readiness *decision*, not a
switch: a test greps the module for every write method and asserts none.

**Checkout collects what a merchant of record needs.** Buyer name, email, and a
structured billing address are always required; a **shipping address only when the
basket contains something physical**, decided from an explicit `deliveryMode`
Product fact and never inferred from free-form metadata. An unknown mode fails
closed. Guests remain first-class throughout, with no `Account` or
`MarketplaceParticipant` created.

**Digital delivery policy is declared, not built.** A completed digital purchase
creates a durable entitlement; a download token is a transient credential and
never the right itself. Five self-service successful downloads by default, the
seller owning exceptions beyond that, and no permanent reusable secret URLs for
externally hosted products.

Additive migrations only, touching no pre-existing table.

**Stripe remains test-mode only, and no live-money operation exists.**

Detail, and the full remaining list before real-money launch:
[`PRE_LIVE_COMMERCE_CONTROLS.md`](PRE_LIVE_COMMERCE_CONTROLS.md).

---

## 1.3 — Marketplace Policy, Acceptance, Seller Support Contacts, and Email Verification

**Complete.** The fourth operational phase, and the one that writes down what the
marketplace *is*. `1.0`–`1.2` built a purchase, its outcome, and the controls live
money requires — while Monacado took payment as merchant of record without ever
having stated what that means, and activated sellers with no verified way for a
buyer to reach them.

**One policy source, three renderings.** A structured versioned document whose
sections declare their audiences; `selectSectionsForAudience` is the only
projection, so a seller's onboarding page and a printable seller document cannot
disagree about what a seller was told. Order is the document's, never re-sorted.
Paragraphs carry **no markup**, so every channel renders the same source rather
than three files that agree today. The policy **references** the commercial policy
instead of restating any rate — a copied figure is a second authority capable of
disagreeing with the one that actually priced a sale — and states operating rules
rather than **any jurisdiction-specific legal conclusion**.

**Versions mirror `0M.R1` exactly.** `DRAFT → ACTIVE → RETIRED`, one transaction to
activate, at most one `ACTIVE` through the same `activeMarker` unique-index trick,
and a retired version never returns. `recordMarketplacePolicyVersion` has **no
`status` parameter**, so a caller cannot record a version as already governing
somebody. Every version carries a `sha256` **derived** from its source and
recomputed on every read: a governance row asserting a version is worthless if the
prose behind it can move, and the drift that check catches is silent otherwise.

**Acceptance is evidence with no mutable half.** One participant × one **exact**
version × one audience, pinned by content hash. Seller and promoter are separate
undertakings, because one acceptance standing in for the other would record an
agreement nobody made. A newer version **does not touch** an older acceptance;
re-acceptance is a new row and both remain queryable. **Buyers accept nothing** —
gating a purchase behind a click-through adds friction to the one flow that must
not have it, and a guest has no durable identity to record it against, so
buyer-facing sections are disclosed rather than accepted.

**Activation gained two prerequisites, and fails closed.** An activatable role must
have accepted the current version, and a verified support contact must resolve.
Distinct refusal codes, because the remedies differ, and a reviewer is told both at
once. With no `ACTIVE` policy every required audience is outstanding — an
unconfigured control that permits activation is not a control. *A deployment must
therefore activate the shipped policy version before any participant can be
activated.*

**One resolver decides a seller's support address.** Verified dedicated → verified
primary → unavailable, with two distinct unavailable reasons so an operator knows
whether to chase onboarding or an outage. **No `support@` local part is required.**
An unverified dedicated address never displaces a working primary: switching
optimistically would make every typo an outage on the one channel a buyer uses to
complain about it. The primary address is **never copied** out of `Account`.

**Verification proves control at one instant, and stores no token.** Signed
single-use link; **SMTP mailbox probing explicitly not used**. 256-bit token
returned once, only its SHA-256 digest written, `timingSafeEqual` compared,
24h TTL, consumed inside the same transaction that verifies the contact, and any
outstanding challenge superseded on reissue. No IP address, user agent, attempt
counter, or bounce score is recorded. Every refusal looks the same, so the endpoint
is not an oracle for which tokens exist. **No mail vendor was wired.**

**Bounce posture is declared, not simulated.** `REVERIFY_REQUIRED` and
`DELIVERY_FAILED` exist and are usable; nothing transitions into them
automatically, the future signal is `0M.N2` provider feedback, and degrading keeps
`verifiedAt` alongside `degradedAt` so an address can stop being trustworthy
without rewriting when it was trusted.

**Every new transaction binds the version that governed it.** Checkout resolves the
`ACTIVE` version **before** an Order exists and binds it; **a missing `ACTIVE`
policy refuses the sale** — `MARKETPLACE_POLICY_UNAVAILABLE`, raised before
`placeOrder`, so nothing is left behind. Monacado is merchant of record, and
selling under terms it cannot afterwards name is worse than not selling. That also
closes the lifecycle hole: retiring a version with nothing to replace it stops new
commerce rather than letting it continue silently ungoverned. The columns stay
nullable only for pre-1.3 Orders, which are read as historical and unbound rather
than shown today's terms; nothing is backfilled.

**Seller reachability is checked at the till, not only at activation.** A mailbox
can stop working the day after review, and the harm lands per transaction, so
checkout asks the **canonical resolver** again before creating an Order —
`SELLER_SUPPORT_CONTACT_UNAVAILABLE` when nothing is usable. A degraded dedicated
address falls back to the verified primary and the seller keeps selling; a seller
with neither stops until one is restored. Checkout asks a yes/no question and
never learns the address. These supplement the activation gates rather than
replacing them.

**Receipts use two different clocks, deliberately.** The governing policy is the
**historical** version stored on the Order; the seller support destination is the
**current** effective contact, resolved at read time — support must route to a
mailbox that works now. No support-address snapshot is added to `Order`.

Additive migration only: five new tables, two nullable columns, no drop, no
rewrite. Two existing suites now satisfy the new prerequisites through the real
flows rather than routing around them.

**Stripe remains test-mode only, and no live-money operation exists.**

Detail: [`MARKETPLACE_POLICY_ACCEPTANCE_AND_SUPPORT_CONTACTS.md`](MARKETPLACE_POLICY_ACCEPTANCE_AND_SUPPORT_CONTACTS.md).

---

## 1.4 — Policy Bootstrap and Verification Email Delivery

**Complete.** Operational, not architectural. `1.3` created two prerequisites and
left both unreachable: no path outside a test fixture could put an `ACTIVE` policy
version in a database, and `issueVerificationChallenge` returned a raw token to
its caller with nothing to put it in front of the person who has to click it. A
fresh deployment therefore refused every activation and every sale, correctly,
forever. **No `1.3` semantic changed and no prerequisite was relaxed.**

**A bootstrap that refuses rather than resolves.** `npm run policy:bootstrap`
records the shipped version; `policy:bootstrap:activate` activates it;
`policy:bootstrap:inspect` reports what it would do and writes nothing. Four
situations are refusals with bounded codes rather than repairs: another version is
`ACTIVE` (replacing it retires terms participants are live under, silently), the
persisted hash disagrees with the source (the prose moved, and the row is the only
evidence), the shipped version is `RETIRED` (`0M.R1`'s rule — a retired version
never returns), and the named recorder does not exist. **No historical version is
ever written to**, and there is no path here that retires anything.

**Idempotent by observation, not by upsert.** The state is read and the action
chosen from it, so a repeat writes no statement at all — the test asserts the row
is byte-identical, not merely still active. An upsert would have quietly restamped
`recordedAt`, `recordedByAccountId`, and `activatedAt` on exactly the row the
table exists to keep immutable. The source hash is derived on every run, never
read from a stored constant. The printed report is an allow-list built from the
outcome alone — no connection string, no environment value, no account email, no
prose.

**Production writes are gated, not forbidden.** This command is eventually how a
production deployment gets its governing policy, so refusing production
permanently would be refusing the job. A **mutating** run against a
production-classified target requires the argv flag `--confirm-production` and
otherwise refuses before the database client is constructed and before any write;
`--inspect` never needs it. The confirmation is deliberately not an environment
variable — a variable is set once and then silently authorises every later
invocation. `NODE_ENV` **classifies** the target and never authorises one, and
nothing is inferred from `DATABASE_URL`, a CI variable, or a hostname. A preflight
block naming the policy id, version, source hash, requested action, and
environment classification is printed before any production-capable mutation,
permitted or refused. **A production activation needs both words** —
`policy:bootstrap:activate` *and* `--confirm-production` — because "write to
production" and "start governing live sellers with these terms" are different
answers. **No production execution has occurred**: the gate is exercised by
classifying the environment, against the disposable local database.

**Verification mail through `1.1`'s seam and no second one.** `MailPort`,
`resolveMailPort`, and the same three adapters: no SMTP client, no vendor SDK, no
template engine, no HTML part. Disabled stays first-class — the message is refused
with `CHANNEL_NOT_CONFIGURED` and the challenge is still issued. **The origin is
resolved before a challenge is minted**, so a misconfigured deployment refuses
without having superseded a seller's working link. **The token is never returned**:
`VerificationDispatch` has two fields, and the tests obtain the token the way a
recipient does — out of the delivered body.

**No `NotificationDelivery` row, deliberately.** `1.1`'s delivery table is evidence
about notices accompanying marketplace *obligations*, and its three vocabularies
are `0M.N1`'s. A verification link is an account-security credential owing nothing
and confirming nothing; fitting it in meant widening all three and making "what
does Monacado owe?" harder to answer for one row. Delivery evidence for
non-obligation mail is `0M.N2`'s.

**The link carries the token and nothing else.** Origin from `MONACADO_APP_ORIGIN`
— the variable `1.0` already declared, validated by the same `normalizeOrigin`,
imported rather than restated — and **never** from a request `Host` header, which
would turn every verification email into a link to whatever host asked for it. No
participant, contact, challenge, or account id appears in the URL or in the
message; the message does not even name the address it verifies.

**One endpoint, three answers, and no oracle.** `GET /verify-email?token=…`
verifies, reports already-used, or reports not-valid. Expired, superseded, and
unknown collapse into one answer — `1.3`'s rule, because distinguishing them makes
the page a probe for which tokens exist — and a test asserts a never-issued token
and a superseded one are indistinguishable. The result is one field: no address,
no participant, no contact. A malformed token is refused without a lookup.

**Reissue is supersession, and there is no public endpoint.** A new request
supersedes the outstanding challenge, so only the newest link can verify. The
acting account must own the participant, the destination is read from `Account` or
the contact row and never chosen by the caller, and nomination stays a separate
deliberate act. **Rate limiting is not implemented** and is recorded as a future
operational control — safe to omit only because the traffic cannot be aimed.

**Nothing is auto-approved.** Verification satisfies a *prerequisite*; a test
asserts the participant is still `DRAFT` with zero activation rows afterwards.
What changes is only that the canonical resolver now returns the address.
Bootstrapping the policy activates nobody. Checkout's fail-closed behaviour is
untouched.

**No migration** — `1.3`'s tables carry everything. **Stripe remains test-mode
only**, and no mail vendor was selected.

Detail: [`POLICY_BOOTSTRAP_AND_VERIFICATION_EMAIL_DELIVERY.md`](POLICY_BOOTSTRAP_AND_VERIFICATION_EMAIL_DELIVERY.md).

---

## 1.5 — Production Communications and Notification Delivery

> **Historical provider.** Postmark, as described in this section, is no longer
> the deployment transport: Google Workspace SMTP replaced it at `1.27`. Policy
> stays provider-neutral, and SMTP-native bounce/complaint ingestion remains an
> open gap (Contract §29, §34).

**Complete.** The `0M.N2` **delivery** gap, closed. `1.1` built the first concrete
channel and recorded its own limitation as a pre-live gate — at-most-once, no
retry, a guest address unrecoverable from a digest. `1.2` retired the second half
with `OrderBuyerSnapshot`; this retires the first.

**Three records, three questions — and the third is now permanently legacy.**
`NotificationObligation` says what Monacado **owes** and is untouched;
`OutboundEmailDelivery` says whether the communication **got out** and when it is
tried again; `1.1`'s `NotificationDelivery` said what **one attempt** did and is
now **legacy and read-only**. Its writer was removed: the `deliveryKey` unique
index enforces at-most-once, which is the exact behaviour this phase corrects and
could not be relaxed without losing the duplicate protection it existed for.
**The table is retained indefinitely** for historical readability — evidence does
not become disposable because a better mechanism arrived — with **no planned
destructive cleanup migration**, no deletion, and no rename. New functionality
must not depend on it. `obligationId` is
**nullable**, and that nullability is why a new model exists rather than an
extension of `0M.N1`'s: a verification link owes nothing and confirms nothing.
**Retries never touch an obligation** — a test asserts a delivery that exhausts its
attempts leaves its obligation `UNREAD`.

**No body is stored, and it is load-bearing.** A delivery holds a *source
reference* and every attempt re-renders from the authoritative record. A retry
therefore states what is true now, the table never becomes a mail archive of every
buyer address and amount, and — the one that matters — **a verification link is
retryable without a plaintext token ever being written down**.

**One message, five attempts.** The unique `dedupeKey` governs the **message** and
the attempt counter governs the **attempts**; `1.1` conflated the two and got
at-most-once. Policy stated once as constants: five attempts over ~4.5 hours,
increasing backoff, a 300s claim lease. Claiming is the guarded `UPDATE`
`PublicationOutbox` settled, so of two concurrent workers exactly one matches a
row, and resolution re-asserts the token. **A crash costs an attempt, never the
message**: an expired lease returns the row to the queue *and counts the attempt*,
because the send may well have gone out. `CHANNEL_NOT_CONFIGURED` is transient —
an operator fixes it — and still exhausts the bound, so an unconfigured deployment
reports exactly how many notices it did not send.

**A bounded dispatcher, and no cron.** `npm run email:dispatch:once` and a
secret-gated `POST /api/internal/operations/email-dispatcher`, both one cycle with
no loop, no daemon, no self-rescheduling. **No schedule is wired**: there is no
deployment configuration file here to add one to, and inventing one is a
deployment decision. The suppression check sits **immediately before the send**,
never at enqueue — a receipt committed on Monday and retried on Tuesday must
respect Monday night's bounce.

**The vendor, finally chosen: Postmark**, behind the unchanged `MailPort`, in the
one file that knows what Postmark is. **No caller above the port changed** — which
is what the `1.1` seam was built to demonstrate. No SDK: one `fetch` to one
documented endpoint. Responses are normalised **once**, at the boundary, into
accepted / transient / permanent, because retrying a rejected address is how a
sender's reputation dies and giving up on a five-minute outage is how a receipt is
lost. Open and click tracking are **off**: a pixel in a receipt is surveillance,
and a rewritten link in a verification message routes a credential through a third
party. Configuration **fails closed** and holds the token's variable *name*, never
its value.

**Bounce and complaint ingestion, idempotent by construction.** Authenticate
before parsing; normalise before acting; insert the provider event row **first**,
so a redelivered webhook rolls back rather than suppressing twice. **Postmark does
not sign its webhooks** — a constant-time shared secret is the strongest mechanism
the provider supports, and that is recorded rather than left for somebody to hunt
for a signature that does not exist. Almost everything answers `200`; `503` is
reserved for a persistence failure, which must be retried. **No raw payload is
persisted** — a bounce body quotes the original message, which for a verification
email is a live credential.

**Suppression holds no addresses**, only digests: otherwise it is a directory of
every address that ever failed. A soft or unrecognised bounce suppresses
**nothing** — the retry policy owns transient conditions, and silencing a customer
on an unread vendor string is worse than one more attempt.

**Seller reachability degrades and falls back, and never suspends.** A bounce moves
the matching contact to `DELIVERY_FAILED` keeping `verifiedAt`; `1.3`'s resolver
then falls back verified-dedicated → verified-primary, and only when nothing is
usable does `hasUsableSupportContactIn` go false and `1.3`'s untouched checkout
rule refuse new commerce. **An address failing is a fact about a mailbox, not a
governed decision about a participant** — a test asserts the seller's status is
unchanged after both addresses bounce.

**Verification, made durable without weakening the token.** Issuing the challenge
and scheduling its email are now one operation because neither happens at request
time: the request commits a delivery naming the *contact*, and the dispatcher mints
the challenge on each attempt. A retry **mints a fresh challenge**, superseding its
predecessor exactly as `1.3` specified for reissue — and the superseded link was
never delivered, which is *why* there is a retry. Still 256 bits, still opaque,
still digest-only, still 24h, still single-use.

**Guests stay first-class and stay uninvented.** The recipient is resolved from
`1.2`'s durable `OrderBuyerSnapshot` on every attempt; no `Account` or
`Participant` is fabricated, no address enters a capsule, and only a digest is
stored. `RECIPIENT_UNRESOLVABLE` replaces `1.1`'s silent `skippedForNoAddress`.

One additive migration: three tables, one foreign key, **no `ALTER`, no drop, no
committed migration modified**. **Stripe remains test-mode only**, and **no
production email was sent** — every test drives a capturing adapter or an injected
`fetch`.

Recorded plainly: **a hard-bounced address cannot receive a new verification
email**, because the message that would prove control is itself suppressed. That is
correct, and the remedy is `1.3`'s own — the seller supplies a *different* address.

Detail: [`PRODUCTION_COMMUNICATIONS_AND_NOTIFICATION_DELIVERY.md`](PRODUCTION_COMMUNICATIONS_AND_NOTIFICATION_DELIVERY.md).

---

## 1.6 — Production Tax Integration

**Complete.** `1.2` built the tax boundary and deliberately named no vendor. This
phase names one — **Stripe Tax**, in test mode — and supplies everything a real
engine needs that `1.2` did not have.

**Why Stripe Tax.** Stripe is already the payment platform and Monacado is
merchant of record on those charges, so the tax engine sharing that account is the
one whose registrations, reports, and eventual reversals line up with the charges
they concern. It adds **no dependency**: the calls go through the SDK the payment
integration already installed, on the same account and the same test-mode-only
credential path. `1.2`'s harder blocker — "a real engine needs to know where the
buyer is, and Monacado collects no address" — was resolved by `1.2`'s own buyer
snapshot.

**A provider-neutral Product fact, outside the capsule.**
`taxClassification` — `DIGITAL_GOOD` \| `SOFTWARE` \| `PHYSICAL_GOOD` \|
`SERVICE` — lives on the Product **source record**, beside `recordStatus`, not
inside `facts`. A fiscal characterization published under *creator* authority
would be the flat capsule ADR §2 forbids, and a capsule reader would reasonably
mistake it for a determination about tax due. Classifying a Product therefore
changes nothing about the artifact it publishes: **same candidate, same hash**, as
a test asserts. There is **no `UNSPECIFIED` member** — a value meaning "we do not
know" is one an engine can be handed, and absence must fail closed instead. A
`txcd_…` never enters Product semantics; the map lives in configuration, so
changing engine never rewrites immutable history.

**Everything unresolvable refuses.** An unclassified Product, a classification
this deployment has not mapped, a `PHYSICAL_GOOD` declared as delivered
digitally, an absent destination, a `livemode` answer, a calculation Stripe will
not give a reference for, a total that does not reconcile — each throws, and
checkout refuses. The first three refuse **before any provider is contacted and
before an Order exists**. Not one returns a zero.

**Two addresses, and one sourcing rule.** Standard retail checkout collects a
**billing** address and a **ship-to** address on every purchase, and **tax is
always sourced to ship-to** — digital, physical, and a future mixed basket alike.
`shipToSameAsBilling` supplies the second from the first, so nobody types one
address twice, and a ship-to address on a download implies no physical
fulfillment. There is **no runtime choice of tax source**: no buyer-declared
location, no billing mode, no IP. Only the ship-to destination crosses the tax
boundary, as a bounded country/subdivision/postal triple — Stripe Tax cannot
produce a correct US rate from a country code — and the billing address never
reaches it at all. No street line, name, or email crosses, and there is no field
in which one could. This does not claim to resolve every international sourcing
rule: it decides which facts the engine is given, and the engine determines the
result.

**Ordinary checkout accepts no buyer tax-exemption credentials** — no exemption
number, VAT number, resale certificate, buyer exemption state, or approval
workflow. Provider-determined non-taxability is ordinary and fully evidenced; a
buyer's own status is pursued through the applicable tax processes. Monacado and
its providers retain authority to correct or adjust transaction tax later
determined to have been charged or reported incorrectly. That is internal policy
and Terms material, recorded as `MONACADO_RETAIL_TAX_POLICY` — **no checkout copy
was added**.

**Evidence that stays interpretable.** Seven additive columns pin the provider
mode, the exact Product source version and classification, the provider code, the
mapping version, and the calculation's expiry. **Pinned, never joined** —
reclassifying a Product tomorrow, or remapping `SOFTWARE` next quarter, changes
nothing about a sale made today. No raw payload, no address: the address lives
once on the buyer snapshot and is reached through `buyerSnapshotId`.

**Idempotency the Order id could not provide.** Tax is calculated *before*
`placeOrder` commits, so there is no Order id to key on. The key is a digest of
the calculation's own facts, with the instant excluded — a reload reuses the
calculation, and anything that could change the tax owed does not. Quote expiry is
modelled explicitly and checked at both boundaries.

**Registration and filing are stated, never inferred.** Stripe owns registration
configuration; Monacado keeps the smallest honest record that an operator
configured it deliberately, plus a reference to where that decision lives — both,
or the posture is incomplete. **Monacado files and remits nothing**, recorded as a
value rather than left in prose, and the consequence is stated plainly: until
provider-side **Tax Transactions** are recorded — deferred to the phase that also
needs to reverse them — Stripe Tax's reports do not contain Monacado's sales.

**Two deliberate changes elsewhere.** `1.2`'s live-readiness check proved the tax
adapter worked by *performing a calculation*; with a real provider that would have
made an API call from a command documented as read-only, so readiness is now
configuration inspection and the narrowing is recorded rather than glossed. And a
**test tax adapter no longer counts as a satisfied control** for live commerce — a
stub returning a plausible number is more dangerous than no engine, because its
answers look calculated.

**`STRIPE_MODES` is unchanged.** Tax using Stripe does not widen it, tax reaches
the account through the same one credential resolver that refuses a live prefix,
and the adapter additionally refuses a `livemode` answer on the **provider's own
statement** — which is what catches a deployment holding a live key it believes is
a test one. `npm run tax:readiness` reports the whole posture without a secret,
without a provider call, and without a write.

One additive migration: two `ALTER TABLE … ADD COLUMN` and one index, **no drop,
no narrowing, no committed migration modified**. **No production tax call and no
production write occurred** — every test drives an injected client double.

Detail: [`PRODUCTION_TAX_INTEGRATION.md`](PRODUCTION_TAX_INTEGRATION.md).

---

## 1.7 — Stripe Tax Transaction Recording and Private Tax Capsule Foundation

**Complete.** `1.6` priced tax and recorded why. This reports the sale to the
provider once the charge succeeds, and keeps a record an audit can actually use.

**Audit-efficient, neither a pointer nor a mirror.** Storing only a Stripe id
would make every audit, reconciliation, refund, correction, and filing
preparation begin with a round trip — and become unanswerable once a credential
rotates or a provider is replaced. Mirroring the raw response would put an
unbounded vendor payload, with a customer address in it, in a table nobody
scoped. What is kept is the bounded set of facts a later reader needs: both
provider references, the amounts, the currency, the ship-to jurisdiction code,
the exact Product source version and classification, the provider code and mapping
version, and the three instants.

**The obligation commits with the sale, and the provider is not called there.**
Either the sale and its tax-recording obligation both exist, or neither does — so
there is no window in which Monacado has taken money and holds no record that it
owes a tax report. Contacting Stripe inside that transaction would hold a lock
across a network round trip and let a timeout roll back a **completed payment**;
the rule is the opposite, and stated as one: *the payment stands, and the
unreported tax becomes durable work.*

**Bounded retry, reusing `1.5`'s mechanism rather than a second queue.** A guarded
claim with a lock token and a lease, eight attempts on a readable backoff, and a
terminal pair. A worker that dies mid-call costs an attempt, not the obligation.
Permanent refusals — an expired calculation, a duplicate reference — stop
immediately instead of burning attempts on something that cannot change. **No raw
Stripe error payload is persisted**: a vendor string can echo the request, and the
request named a ship-to destination.

**Idempotent twice over.** A Monacado key derived from the Order and the
calculation — no clock, no attempt counter, so every attempt sends the identical
key — and Stripe's own uniqueness rule over transaction references, which one
Order cannot defeat even if the Monacado key were lost.

**Sale-time facts are immutable.** Nineteen named fields, written once, unchanged
across a failure, a retry, and a success — asserted by test. A reserved lifecycle
vocabulary (`ADJUSTED`, `PARTIALLY_REVERSED`, `REVERSED`; only `RECORDED`
reachable) exists so a later correction can **append rather than overwrite**.

**Reconciliation reads local records and calls nobody** — which is what the
persistence above is *for*. It reports every finding rather than the first, and
it repairs nothing: a divergence between two authoritative records is a fact
somebody must decide about, and quietly fixing one would destroy the evidence that
they ever disagreed.

**A zero-tax sale is still reported.** A jurisdiction where Monacado is registered
and collected nothing is a **return line**, not an absence, and a transaction the
provider never saw cannot appear on one.

**The first private capsule.** `visibility.ts` states the rule that had been a
per-capsule habit: public capsules are for discoverability, private ones for
research, reconciliation, audit, and internal agentic workflow. A tax transaction
is **private by default**, carries no buyer identity of any kind, and becoming
public would need a separate governance decision including an *aggregate*
disclosure review. **Nothing was published** — the module imports no registrar,
outbox, or transport machinery, and a test asserts it.

**Readiness now separates calculating from reporting.** A deployment that can
price a sale but not record it collects tax that never reaches a return, and no
longer reports tax lifecycle readiness. Recording transactions is emphatically
**not** filing readiness: Stripe's reports now contain Monacado's sales, and
somebody still has to be named to submit them.

One additive migration: one table and two foreign keys on it, **no existing table
altered and no committed migration modified**. **`STRIPE_MODES` remains `["TEST"]`,
no live credential is accepted, and no production Stripe call occurred** — every
test drives an injected double.

Detail: [`TAX_TRANSACTION_RECORDING_AND_PRIVATE_CAPSULE.md`](TAX_TRANSACTION_RECORDING_AND_PRIVATE_CAPSULE.md).

---

## 1.8 — Tax Recording Operations and Recovery

**Complete.** `1.7` made tax recording durable. This makes it dependable.

**The gap it closes.** `1.7` shipped `tax:record:once` and nothing to run it. A
bounded cycle with no invoker is durable work nobody will ever process — the
failure mode that looks fine in every test and produces a filing with sales
missing from it.

**Three layers, and only the middle one is a guarantee.** A best-effort immediate
attempt on the successful-payment path reports an ordinary sale in seconds; a
scheduled dispatcher — recommended cadence about every five minutes — is what
actually guarantees recovery once deployed; the backlog tooling is what an
operator uses when neither worked. The immediate attempt runs **outside** the
sale's transaction, catches everything, and **cannot roll back a completed
payment** — a webhook that told Stripe to retry a booked sale because a tax report
was slow would be strictly worse than a slow tax report.

**A dedicated secret, and both verbs.** `MONACADO_TAX_RECORDER_SECRET`, never the
email dispatcher's: one operational secret driving two subsystems is one rotation
away from an outage in the one nobody was thinking about. `401` answers
unconfigured, absent, wrong-scheme, and wrong identically, with a body naming
nothing. `GET` is accepted alongside `POST` — a deliberate departure from `1.5`,
because **Vercel Cron invokes with `GET` and cannot be configured otherwise**, and
the CSRF-shaped concern that made `1.5` POST-only cannot reach past a mandatory
`Authorization` header a browser will not attach cross-origin.

**No cron is committed, and the deployment step is written down instead.** A
`vercel.json` carrying a five-minute schedule was written for this phase and
removed before commit: Vercel caps **Hobby** cron at once per day, minute-level
schedules need **Pro or Enterprise**, and the repository holds no authoritative
statement of which plan Monacado production runs on. Committing that schedule
would have committed a deployment that fails at deploy time on a plan nobody has
ruled out — and downgrading to daily to fit Hobby is worse, because once a day is
not a tax-recording cadence.

So the endpoint ships production-ready and the cadence is documented. The
scheduler **need not be Vercel**: any controlled scheduler issuing an
authenticated request satisfies it. The operator sets the secret, chooses a
scheduler, arranges for its bearer value to equal the Monacado recorder secret
(Vercel sends `CRON_SECRET`, which the endpoint deliberately does not read
directly), and declares `MONACADO_TAX_RECORDER_SCHEDULE`. Monacado cannot see its
own deployment's scheduler, so readiness treats that declaration as an **operator
statement** and never takes a file's presence as proof. **Scheduler deployment
remains a production prerequisite, and readiness stays blocked until it is
done.**

**Backlog visibility with no provider call and no buyer PII.** Counts and ages in
the summary — no identifiers at all, because it is pasted into chat — and Order,
tax-transaction, and provider object references in the per-row view, which
identify a transaction rather than a person.

**A governed requeue, not a retry button.** It refuses the three failures a retry
could not fix and names what is actually required instead: an expired calculation
needs an adjustment, a duplicate reference needs reconciliation, and a record
divergence needs investigation. It retains `lastFailureCode` deliberately — a
requeue is a decision to try again, not a claim the failure never happened — and
the two additive columns exist so resetting `attemptCount` cannot erase the
evidence that the work had already been abandoned.

**An expired calculation is never silently re-priced.** A new calculation would
price a historical sale at today's rates and report it as what the buyer was
charged: a fabricated record indistinguishable from a correct one. The row stays
terminal and named, surfacing that a paid Order exists, its tax reporting is
incomplete, and remediation is required.

Zero-tax sales move through the identical pipeline; the private capsule is
untouched, remains projection-only, and **is not an input to any of this**. One
additive migration, two columns with a default. **No AgentNet publication and no
production Stripe call occurred** — every test drives injected doubles.

Detail: [`TAX_RECORDING_OPERATIONS.md`](TAX_RECORDING_OPERATIONS.md).

---

## 1.9 — Refunds and Tax Reversals

**Complete.** `1.2` built the accounting for undoing a sale and deliberately
shipped no way to execute one. `1.7` reported a sale's tax and kept "the
identifier a later reversal names". This is the execution of both halves, in
Stripe **TEST mode only**.

**The invariant.** A refund is *new evidence about* a completed sale, never a
correction *of* one — and the payment refund and the tax reversal are
**independently durable facts**, either of which may fail while the other
succeeded. Two lifecycle records rather than one, because a single row would make
"the money went back but the tax did not" inexpressible, which is precisely the
state that must be expressible, retryable, and visible.

**The accounting entry is still written once.** `TransactionReversal` gains no
status column, no attempt counter, and no lease. Those live on `OrderRefund`, and
the entry is created inside the transaction that records the provider's
confirmation — the same split `1.7` drew between evidence and transaction.

**The refund unit is a whole Order line.** One or more lines may be selected,
each returned in full; unselected lines are untouched. A refund may therefore be
**partial relative to the Order** while being full relative to every line it
touches. What stays refused is an arbitrary partial-dollar refund of a *single*
line — and structurally, because there is no monetary parameter in the request
path at all. A caller selects lines; the system derives the figure.

Today's Order binds one Listing, so every refund executes as a whole-Order
refund — but `SINGLE_LINE_EXECUTION_LIMIT` records that as a property of the
**Order model**, not of the refund policy, and the subset path fails closed rather
than being absent.

> **Subset-line refund execution is REQUIRED FUNCTIONALITY of whatever phase
> implements `OrderLine` / basket checkout — not an optional extension of it.**
>
> The business policy already permits refunding some lines and not others. What
> blocks it is infrastructure and evidence, not a commercial prohibition: there is
> no `OrderLine` table, `TransactionReversal.scope` has only `FULL`, no
> line-level provider tax evidence is recorded at sale time, and no governed
> shipping-allocation rule exists. A basket phase that shipped multi-line Orders
> while leaving refunds whole-Order-only would be shipping a checkout Monacado
> cannot correctly undo — and the line-level tax mapping in particular **must be
> recorded at sale time**, because it cannot be reconstructed afterwards.

**A receipt records what the buyer was told, not what is true now.** Checkout
freezes the seller's effective verified refund-support contact onto
`OrderRefundContactEvidence` alongside the policy binding, in one transaction. A
seller who later changes their primary email, nominates a dedicated support
address, or publishes tighter terms **cannot rewrite an old receipt**. The
current contact is offered beside the historical one under a different name, is
structurally unable to replace it, and an old receipt reproduces without it —
including for a seller who has since gone dark.

**The seller owns the declared refund policy; Monacado enforces the version that
governed the purchase.** `SellerRefundPolicy` reuses the existing versioned-policy
pattern — immutable versions, `DRAFT`/`ACTIVE`/`RETIRED`, one active marker — and
checkout **binds the exact version**, refusing a sale it cannot bind. Enforced
terms are columns because code decides them; the seller's prose is a hashed
document on an immutable row, and a version whose prose contradicts its terms is
refused. A seller who tightens their terms tomorrow does not retroactively tighten
them for yesterday's buyer. The policy is disclosed **before purchase** and again
**on the receipt**, and the receipt never substitutes today's terms for an old
Order's.

**Shipping refundability follows that seller policy** — never all, never none,
never prorated. Where only part of a basket returns, `1.9` **fails closed** rather
than inventing an allocation rule.

**The whole-buyer-charge invariant is gone.** The amount is composed from selected
lines, their sale-time tax, and policy-governed shipping. For a one-line Order
that may still be the whole charge — or the whole charge *minus non-refundable
shipping*, which is the visible proof.

**Every figure comes from durable sale-time evidence.** Nothing is recomputed
from current Product, Offer, or commercial-policy data — a refund priced from
today's data, under today's terms, would return a figure the buyer was never
charged under terms they were never shown, and both would look entirely correct.

**Ordering, and forward recovery.** Persist intent → refund → persist success,
the accounting entry, the settlement reversal, the tax-reversal obligation, and
any recovery exceptions *in one transaction* → reverse the tax → reconcile. A
failed payment refund produces **no** tax reversal, structurally. A refunded
payment whose tax reversal failed is preserved, retried, surfaced, and closed by a
later cycle — never rolled back and never hidden.

**Idempotency is the whole safety property on the payment side.** Stripe's Refunds
API has no `reference` uniqueness rule to lean on, so a key derived from immutable
identity — no clock, no counter, no randomness — is the only thing standing
between a timeout-plus-retry and a buyer refunded twice.

**Proceeds and promoter commission, treated identically.** Unpaid claims become
payout-ineligible through `1.2`'s existing hold, now actually reachable.
Already-paid and already-eligible ones raise a durable
`ProceedsRecoveryException` — carrying both the obligation's whole figure and the
part the refunded lines attribute to it — and are **never rewritten**: a refund
does not un-pay anybody, and fabricating a negative obligation would assert a
claim against a participant that no phase has designed. The symmetry is
deliberate: silently absorbing an already-paid promoter commission into Monacado
would turn a refund into an unrecorded marketplace expense nobody authorised.
Clawback execution is `T2`'s.

**Guests can start a refund without an account.** Verified with the claim code
the purchase already established, digest-compared, with nothing minted and no
Account fabricated — and a wrong code answers identically to an unknown Order.

**The Marketplace Policy document needs a new version to state all this, and this
phase did not write one.** Editing an `ACTIVE`, already-accepted version would
silently change what participants agreed to, so the requirement is recorded in
`REQUIRED_MARKETPLACE_POLICY_NEXT_VERSION` rather than applied.

**Zero-tax sales follow the identical lifecycle** and the provider *is* called —
`1.7` reports them so they appear as return lines, and a reversal the provider
never saw cannot appear on one.

**Notices never control financial success.** Enqueued after the transaction
commits, every failure swallowed; a test drives a refund with a notice subsystem
that throws on every write and asserts the money still went back.

**Readiness gains four blockers**, kept separate from `1.2`'s
`REVERSAL_ACCOUNTING_UNAVAILABLE` on purpose: that control asks whether the
reversal table is reachable, and a deployment can pass it while being wholly
unable to return anybody's money. A marketplace able to take live payments and
unable to refund them is not launch-ready.

**One honest limitation, recorded rather than papered over:** `Stripe.Refund`
carries no `livemode` field on the pinned API version, so the refund adapter has
two mode gates where `1.7`'s tax adapter has three. The credential gate carries
the guarantee — an `sk_test_` key cannot reach live data — and what is checked
instead is that the returned refund names the payment intent Monacado asked about.

Private `Refund` and `TaxReversal` capsules are projected and **nothing is
published**; the `Refund` candidate carries the seller policy *reference* and
never its prose. Two additive migrations, six tables, and two nullable columns on
`Order` — pre-binding Orders stay valid and are never backfilled. **No AgentNet publication and no production Stripe call occurred** —
every test drives injected doubles, and the tax-reversal double throws if reached
on a failed-payment path.

Detail: [`REFUNDS_AND_TAX_REVERSALS.md`](REFUNDS_AND_TAX_REVERSALS.md).

---

## 1.10 — Marketplace Refund Policy Governance and Receipt Contract

**Complete.** `1.9` settled every rule governing a refund and deliberately wrote
none of them into the Marketplace Policy: version 1.0.0 was `ACTIVE` and already
accepted, and editing an accepted document in place is the one thing a governance
model exists to make impossible. It recorded the requirement in
`REQUIRED_MARKETPLACE_POLICY_NEXT_VERSION` instead. **This is that version, plus
the receipt that states it to a buyer.** No refund mechanics changed.

**Marketplace Policy 1.1.0, recorded `DRAFT`.** Content ref
`marketplace-policy/1.1.0`, hash `sha256:b0a48644…8e74b6`, all three audiences,
`requiresReacceptance: true`. Four new sections — `REFUNDS_AND_CANCELLATION`,
`REFUND_REQUESTS`, `PURCHASE_RECEIPTS`, `REFUND_EFFECT_ON_PROCEEDS` — plus
extensions to the seller's and promoter's obligations and the buyer's checkout
disclosure. **1.0.0 is untouched**: `sha256:e50e8771…43cb85`, still `ACTIVE`, and
1.1.0 is written out as a complete document rather than composed from it, because
a shared paragraph constant would have made an edit to 1.1.0 silently move
1.0.0's hash and therefore what participants who accepted it are recorded as
having accepted.

**The refund unit is stated as the marketplace's, not the Order model's.** The
policy says a refund returns one or more complete lines, that unselected lines are
unaffected, and that today's single-line Order is *a consequence of how orders are
currently composed and not a rule that a refund must cover an entire order*. A
test asserts across every audience's rendering that nothing anywhere reads as
"whole Orders only".

**Shipping refundability follows the seller's declared policy** — never all, never
none, never apportioned — and where a subset refund would split a single carriage
charge, the policy says Monacado may require that question settled before
executing rather than applying a rule nobody adopted. `SHIPPING_ALLOCATION_SEAM`,
stated to the parties it binds.

**Proceeds and commission, in commercially understandable terms and naming no
internal record.** Unpaid amounts attributable to refunded merchandise cease to be
payable; already-paid ones may be recovered, offset, or reflected as an
account-balance adjustment under settlement rules; a refund never erases a payment
that was made. A promoter's commission is conditional on the sale remaining
economically valid, and a promoter neither sets the seller's terms nor decides a
refund.

**Legal posture stays operational.** Statutory buyer rights are not displaced;
Monacado retains merchant-of-record authority under applicable law and provider
requirements; no governing law, jurisdiction, consumer-law guarantee, provider
name, or commercial percentage appears anywhere in the document.

**The receipt is one read and one clock per fact.** `OrderReceiptView` carries the
money, the line, the shipping treatment, `1.9`'s historical refund view whole, and
the refund rules **from the marketplace version the Order bound** — so an Order
bound to 1.0.0 shows that 1.0.0 states none, rather than borrowing 1.1.0's. The
only value read from the seller's current configuration is the one field
explicitly named as current. It names no promoter, no economics, and no buyer
identity.

**`1.9` recorded the renderer as `NOT_IMPLEMENTED`, and that reasoning is what
made it small when it arrived.** `renderBuyerConfirmation` now carries the exact
seller policy version reference, the complete governing policy, the procedure, the
contact disclosed at purchase, and the current contact beside it only when it
differs — and renders `1.1`'s original thin confirmation when a receipt cannot be
assembled, because withholding a buyer's receipt over its refund section would
deny them the fact they want most.

**Checkout gained one read and no second source of truth.**
`readCheckoutRefundDisclosure` returns the seller's complete terms, the active
marketplace version's buyer-facing refund sections, and the exact versions the
Order will bind — the seller half *is* `1.9`'s disclosure, called. An integration
test drives the disclosure and then a real checkout and asserts the Order binds
what the disclosure named.

**The operator path publishes a second version, and still refuses to supersede.**
`--version=` selects a shipped version, defaulting to the newest; an unshipped one
is refused rather than defaulted. Recording a `DRAFT` beside a standing `ACTIVE`
version is now permitted — a `DRAFT` governs nobody, and it is how the next
version comes into existence — while **activating over a standing version is still
refused**. That gate was written to stop a command retiring live terms by
accident, which recording cannot do.

**Two gaps found and recorded rather than closed with schema.** There is **no
authoritative seller display name** anywhere in the repository; a Storefront name
would name the promoter on a promoted sale and an account address is not a trading
name, so `seller.displayName` is `null` by type. And **no purchase-time product
description is bound to an Order** — the bound Listing version carries placement
and commercial terms only, and `Product.currentSourceRecordVersion` is mutable, so
a title read now would be today's. Like `1.9`'s line-level tax evidence, that one
**must be recorded at sale time** and is required of whichever phase implements
`OrderLine` / basket checkout.

> **Superseded status (Contract §28).** 1.1.0 and 1.2.0 are intermediate
> drafts and are not activated merely to preserve sequence. The next intended
> active version is a reconciled 1.3.0 or later.

**Activation is pending and deliberate.** 1.1.0 stands `DRAFT`; activating it
retires 1.0.0, starts governing live sales, and obliges every activated seller and
promoter to accept again. **No production activation occurred, no migration was
written, no AgentNet publication occurred, and no production network or provider
write occurred** — the single activation anywhere is inside the disposable local
database, in one test that restores 1.0.0 afterwards.

Detail:
[`MARKETPLACE_REFUND_GOVERNANCE_AND_RECEIPTS.md`](MARKETPLACE_REFUND_GOVERNANCE_AND_RECEIPTS.md).

---

## Standing constraints across the track

1. **Publication stays gated and asynchronous.** Creators and promoters never hold
   AgentNet publishing credentials, and no live Registrar call belongs inside an
   ordinary save request (ADR §5, §11.1).
2. **Authority stays partitioned.** Creator, promoter, Monacado, and buyer
   assertions live in separate capsules around a shared node identity, never one
   flat capsule (ADR §2).
3. **Private data never enters a capsule.** Profiles, provider state, buyer
   identity, and purchase evidence are operational-only.
4. **Internal entitlements and marketplace roles never meet.**
5. **The database is the sole source of truth.** Every phase writes business truth
   through transactional services; capsules are deterministic projections that
   never write back, never create provenance, and never authorize a business
   change (ADR §12).
6. **Narrow phases, tests and validation at every boundary, and a pre-commit
   fix-now-versus-acceptable review** (CLAUDE.md).

## Reference

- [`MONACADO_PROJECT_CONTRACT.md`](MONACADO_PROJECT_CONTRACT.md) — canonical Project Contract
- [`DOCUMENT_AUTHORITY.md`](DOCUMENT_AUTHORITY.md) — authority hierarchy and document classification
- [`MARKETPLACE_ACCOUNT_ROLE_AND_ACTIVATION_ARCHITECTURE.md`](MARKETPLACE_ACCOUNT_ROLE_AND_ACTIVATION_ARCHITECTURE.md)
- [`TRANSACTIONAL_TRUTH_AND_CAPSULE_PROJECTION_ADR.md`](TRANSACTIONAL_TRUTH_AND_CAPSULE_PROJECTION_ADR.md)
- [`SOURCE_VERSION_RETENTION_AND_ARCHIVAL_POLICY.md`](SOURCE_VERSION_RETENTION_AND_ARCHIVAL_POLICY.md)
- [`CDD_ARCHITECTURE_DECISIONS.md`](CDD_ARCHITECTURE_DECISIONS.md)
- [`IDENTITY_SESSION_AND_INTERNAL_ENTITLEMENT_FOUNDATION.md`](IDENTITY_SESSION_AND_INTERNAL_ENTITLEMENT_FOUNDATION.md)
- [`PRODUCT_PUBLICATION_WORKER_OPERATIONS_TRACK.md`](PRODUCT_PUBLICATION_WORKER_OPERATIONS_TRACK.md)
- [`POLICY_BOOTSTRAP_AND_VERIFICATION_EMAIL_DELIVERY.md`](POLICY_BOOTSTRAP_AND_VERIFICATION_EMAIL_DELIVERY.md)
- [`PRODUCTION_COMMUNICATIONS_AND_NOTIFICATION_DELIVERY.md`](PRODUCTION_COMMUNICATIONS_AND_NOTIFICATION_DELIVERY.md)
- [`PRODUCTION_TAX_INTEGRATION.md`](PRODUCTION_TAX_INTEGRATION.md)
- [`TAX_TRANSACTION_RECORDING_AND_PRIVATE_CAPSULE.md`](TAX_TRANSACTION_RECORDING_AND_PRIVATE_CAPSULE.md)
- [`TAX_RECORDING_OPERATIONS.md`](TAX_RECORDING_OPERATIONS.md)
- [`REFUNDS_AND_TAX_REVERSALS.md`](REFUNDS_AND_TAX_REVERSALS.md)
- [`MARKETPLACE_REFUND_GOVERNANCE_AND_RECEIPTS.md`](MARKETPLACE_REFUND_GOVERNANCE_AND_RECEIPTS.md)
