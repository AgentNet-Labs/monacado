# Governed Participant and Payment Readiness — Phase `1.46A`

> **Governance G1 (G1-14).** The payment-account registration, onboarding-link,
> and sync commands, the `participant:payment-account` capability, the
> `PAYMENT_ACCOUNT_REGISTERED` / `PAYMENT_READINESS_OBSERVED` act kinds, the
> `/account` payment step, the runbook's payment steps, and the transfers-only
> gap note were **superseded** and are **removed by the Phase 1.46A Revision**
> (implemented locally, 2026-11-11). The participant prerequisite routes,
> readiness-act audit, and `operator:activation-decide` remain. This spec now
> describes the revised mechanism; the removed parts survive only in git
> history.
>
> **Phase 1.46A — Participant Activation Completion** (implemented locally,
> 2026-12-03) removes the payment-readiness prerequisite from activation
> approval (the activation slice of 1.46B), retires the provider decision
> reasons for new decisions, adds the operator review queue and web decision
> route, and shows the participant its stage, outstanding items, and the
> decision's reason. See §5. Storefront, Offer, Product, and promoted-Listing
> commerce gates still read payment readiness until 1.46B.
>
> **Phase 1.46B — Marketplace Go-Live Eligibility** (implemented locally,
> 2026-12-04) removes provider payment readiness from every commerce gate,
> retires the Connect adapter and payment-account services, records the 1.46A
> rulings (operator REOPEN of a rejection; submission before support-email
> verification), and adds migration
> `20261204120000_activation_reopening_and_product_basis`. See §6.

**Status:** implemented locally. Migration
`20261103120000_add_participant_readiness_act` is additive and **must be applied
to Production before this code is pushed** (CLAUDE.md, migration-bearing
releases).

Implementation spec. Authoritative for **how** the mechanism works, never for
business policy: activation rules are Contract §5 and §7 and
[`MARKETPLACE_ACCOUNT_ROLE_AND_ACTIVATION_ARCHITECTURE.md`](MARKETPLACE_ACCOUNT_ROLE_AND_ACTIVATION_ARCHITECTURE.md);
payment readiness is
[`PAYMENT_PROVIDER_ONBOARDING_AND_ACTIVATION.md`](PAYMENT_PROVIDER_ONBOARDING_AND_ACTIVATION.md);
policy acceptance and support contacts are
[`MARKETPLACE_POLICY_ACCEPTANCE_AND_SUPPORT_CONTACTS.md`](MARKETPLACE_POLICY_ACCEPTANCE_AND_SUPPORT_CONTACTS.md).

---

## 1. Why this phase exists

Every activation prerequisite already had a domain service with its own
validation, transition table and refusals. **None had a Production caller.** A
participant could be created by onboarding and could go no further: there was no
way to complete a profile, accept the Marketplace Policy, request verification of
a support address, submit for review, link a payment account, record the
provider's answer, or decide the activation.

`1.46A` adds callers, and nothing else. It adds no lifecycle, no readiness model,
no admin console and no second copy of any rule. Every write goes through the
existing service that owns it.

## 2. Who may do what

| Prerequisite | Whose act | Path | Existing service |
| --- | --- | --- | --- |
| Profile sections | **Participant** | `POST /api/participant/profile` | `upsertParticipantProfileIn` (shared with `updateParticipantProfile`) |
| Profile status `DRAFT → PROFILE_INCOMPLETE → PROFILE_COMPLETE` | **Derived** | as a consequence of the two acts above and below | `reconcileParticipantProfileStatusIn` → `isValidParticipantTransition` |
| Marketplace Policy acceptance | **Participant** | `POST /api/participant/policy-acceptance` | `recordPolicyAcceptance` (`ONBOARDING_AFFIRMATION`) |
| Support-contact verification **request** | **Participant** | `POST /api/participant/support-contact/verification` | `requestEmailContactVerification` |
| Support-contact verification **proof** | **Holder of the mailbox** | `/verify-email?token=…` (unchanged) | `consumeVerificationChallenge` |
| Activation submission | **Participant** | `POST /api/participant/activation` | `submitParticipantForActivation` |
| Activation decision | **Operator** (`activation:review`) | `/operator/activations` → `POST /api/internal/participants/{id}/activation-decision`, or `npm run operator:activation-decide` | `decideParticipantActivation` (one path for both) |

The `/account` page shows the participant's four steps (checklist, policy,
support email, review) with a control for each of the four acts that are
theirs. Review is shown, never actionable there. (The 1.46A payment-setup step
is removed: Sellers and Promoters hold no provider payment account — Contract
§31.7, G1-14.)

### Participant acts

Same shape as every session-bound route: origin, then session, then a **strict**
body, then the service, then a bounded mapping. **No body can name a participant
or an account** — the session decides both — so no request can act for anyone
else, and an operator cannot perform these acts on a participant's behalf
through this surface. Unknown keys (`participantId`, `acceptedByAccountId`,
`mechanism`, …) are a `400`.

| Status | Code | When |
| --- | --- | --- |
| 200 | — | done |
| 400 | `INVALID_PARTICIPANT_READINESS_REQUEST` | non-JSON, or outside the strict shape |
| 401 | `UNAUTHENTICATED` | no session |
| 403 | `CROSS_ORIGIN_REQUEST_REFUSED` | foreign origin |
| 409 | `PARTICIPANT_READINESS_REFUSED` + `reason` | `PARTICIPANT_REQUIRED`, `PARTICIPANT_NOT_DRAFTING`, `NO_ACTIVATABLE_ROLE`, `NO_ACTIVE_POLICY`, `POLICY_VERSION_NOT_CURRENT` |
| 409 | `ACTIVATION_SUBMISSION_REFUSED` + `reasons` | the existing `canSubmitActivation` refusals |
| 503 | `PARTICIPANT_READINESS_UNAVAILABLE` | missing configuration or a failure |

**Profile.** The participant asserts or withdraws any of the seven section
markers. Completeness is still `deriveProfileCompleteness`'s answer, which also
requires the two gates below; status moves only along the existing transition
table, one validated hop at a time, and only from a draft-writable status. Once
submitted (`UNDER_REVIEW`), the profile is refused (`PARTICIPANT_NOT_DRAFTING`).

The two non-section gates are **copied from records that already establish
them**, never asserted:

- **email** — `emailVerifiedAt` is the account's own `Account.emailVerifiedAt`
  (Contract §7: the account email is verified at sign-up). An unverified account
  cannot complete its profile.
- **terms** — `termsAcceptedAt` / `termsVersion` are set only by the
  participant's own acceptance of the ACTIVE Marketplace Policy: the instant of
  that acceptance and its version (0M.5 Decision 2). Nothing else sets them.

**Policy acceptance.** The body quotes the exact `policyVersion` and
`contentHash` the participant was shown; anything other than the ACTIVE
version's is refused (`POLICY_VERSION_NOT_CURRENT`) and writes nothing. The
acceptance is recorded once per audience the participant's roles require, with
mechanism `ONBOARDING_AFFIRMATION`, `acceptedByAccountId` = the session's
account, and the content hash. **`OPERATOR_RECORDED` is never used here.**

**Support contact.** The request only sends a challenge. Verification is proved
only by consuming the token delivered to the address; the request creates no
verified state, and no operator path issues or consumes a challenge.

### Operator acts

`scripts/operator-readiness.ts`, the same discipline as every operator CLI:
dry-run by default; `--execute` plus an exact `--confirm` phrase naming the act,
the participant, the actor and the target; `--target=local|production`
(production uses `MONACADO_PROD_RUNTIME_DATABASE_URL` and nothing else). Exit
codes `0` done · `1` refused · `2` usage · `75` failure. Output is JSON; no
secret, message text or cause chain is printed.

The one command is `activation-decide`. It checks, before disclosing anything
about the participant:

1. the acting account holds the **persisted** `activation:review` grant,
   resolved on every call;
2. the participant is **not the operator's own** (self-review is refused).

The 1.46A `payment-register`, `payment-onboarding-link` and `payment-sync`
commands are removed; naming one is a usage error (exit `2`) that writes
nothing.

**Decision.** The dry run runs `previewActivationDecision` — the same grant and
self-review checks and the same approval evaluation as the decision — and
reports every refusal without writing. The execute runs
`decideParticipantActivation` with every existing prerequisite and refusal
intact: `UNDER_REVIEW`, complete profile, activatable role, every required
policy audience accepted, and a verified support contact. Provider payment
readiness is **not** a prerequisite (removed by Phase 1.46A completion,
Contract §31.7).

**Seller and Promoter are evaluated independently.** Each participant has its
own prerequisites and its own acceptance audience (`SELLER` / `PROMOTER`); one
participant's satisfied prerequisite does nothing for another.

### Capability

`entitlement:govern` may grant `activation:review` through `operator:grant`.
The 1.46A `participant:payment-account` capability is removed from the
capability set and the governed list. Any grant row already persisted for it
(none is known in Production) is inert historical data: no code resolves it.

## 3. Audit

`ParticipantReadinessAct` is the append-only attribution of every transition
whose own record names no actor. Written **in the same transaction** as the
transition (through service hooks), except where noted.

| Act | Basis | Actor | Evidence | Outcome |
| --- | --- | --- | --- | --- |
| `PROFILE_SECTIONS_ASSERTED` | `PARTICIPANT_SESSION` | participant's account | section codes, e.g. `+ID+BS-RK` | completeness |
| `PROFILE_STATUS_RECONCILED` | `PROFILE_DERIVATION` | the account whose act caused it | from-status | to-status |
| `SUPPORT_CONTACT_VERIFICATION_REQUESTED` | `PARTICIPANT_SESSION` | participant's account | outbox delivery id | `PENDING` (the committed delivery; later attempts are on the delivery row) |
| `ACTIVATION_SUBMITTED` | `PARTICIPANT_SESSION` | participant's account | activation id | participant status |

The `act` and `basis` columns are `VARCHAR`, so removing the two payment act
kinds and the `OPERATOR_ENTITLEMENT` basis needs no migration; any such rows
(none is known in Production) remain readable history.

Not duplicated, because the record already names its actor: policy acceptance
(`acceptedByAccountId`, mechanism, hash, instant), verification proof
(the challenge's consumption), and the activation decision (`decidedByActorId`,
reason code, instant). A refused act writes no act.

**Transaction boundaries (Phase 1.46A Revision).** The two gaps 1.46A recorded
are closed:

- **Policy acceptance** — the version check, every audience's acceptance row,
  the profile's terms gate, the status reconciliation and its
  `PROFILE_STATUS_RECONCILED` acts commit in **one transaction**
  (`recordPolicyAcceptanceIn`, `readActiveMarketplacePolicyIn`). An acceptance
  already present is read, not re-inserted, so a repeat is idempotent. A
  concurrent identical acceptance can still lose the unique-key race and fail
  whole; the retry is idempotent.
- **Verification request** — the contact upsert, the challenge, the outbox
  `OutboundEmailDelivery` row (`enqueueEmailDeliveryIn`, deduplicated by its
  key) and the `SUPPORT_CONTACT_VERIFICATION_REQUESTED` act commit in **one
  transaction, before any send**. Dispatch is best-effort after commit, through
  the existing outbox; a failed send leaves a `PENDING`/`FAILED` delivery the
  outbox retries, never a sent link without its act.

## 4. First-sale operator runbook

All Production commands require prior review. Never print credential values;
refer to the `~/.config/monacado/production.env` variable names only.

**Prerequisites.** The Phase 1.46A migration applied to Production and its code
deployed. A separate operational staff account (not the first operator, not any
participant's account).

1. **Grant the staff account** (by the `entitlement:govern` holder, one grant per
   capability, each with its dry run first):
   `activation:review`, `participant:commerce-approve`, `product:tax-classify`, `risk-policy:govern`.
2. **Seller and Promoter sign up** and verify their account emails, then
   onboard their role from `/account`.
3. **Each completes their own steps on `/account`:** checklist, Marketplace
   Policy acceptance, support-email verification (click the emailed link), and
   **Submit for review**.
4. **No payment account.** No participant payment account is created or
   onboarded (Contract §31.7); approval does not require one.
5. **Decide**, per participant: signed in as the staff account, open
   `/operator/activations`, read each entry's outstanding list, and record the
   decision with its reason. Or, from the CLI:
   `npm run operator:activation-decide -- --target=production --actor=<staff> --participant=<id>`
   — read the dry run's `approvalRefusals`; execute only when it is empty.
6. Continue with the existing 1.46 sequence: commerce approval, tax
   classification, risk-policy bootstrap, Storefront go-live, Products, Offer,
   Promotion Authorization, acceptance, promoted Listing, checkout.

## 5. Participant Activation Completion (Phase 1.46A, local)

**What changed.**

| Area | Change |
| --- | --- |
| Approval | `evaluateActivationApproval` takes no payment field and has no `PAYMENT_NOT_ENABLED` / `PAYMENT_RESTRICTED` refusal. Approval requires: `UNDER_REVIEW`, complete profile (account email, checklist, terms), an activatable role, every role's policy audience accepted, a verified support contact, and no active suspension. |
| Decision reasons | `PROVIDER_ONBOARDING_INCOMPLETE` and `PROVIDER_DECLINED` are `RETIRED_ACTIVATION_DECISION_REASON_CODES`: still parseable on historical rows, refused as incoherent for every new decision (CLI and web). |
| Operator queue | `listActivationReviewQueue` — `activation:review` checked first; undecided activations oldest first (bounded at 50; one short read transaction per entry); the reviewer's own participant omitted; each entry carries the mName, roles, submission instant, suspension flag, and the same approval evaluation the decision runs. No name, email, profile content, or support address. |
| Operator decision | `POST /api/internal/participants/{participantId}/activation-decision`, body `{ decision, reasonCode }` only. The reviewer is the session's account; the instant is the server's. Calls `decideParticipantActivation` — the same path as the CLI. |
| Operator page | `/operator/activations`: signed-out → `/sign-in`; no grant → not found. Approve is offered only when nothing is outstanding; every decision asks for confirmation. |
| Participant page | `/account` shows the stage (`SETUP`, `READY_TO_SUBMIT`, `SUBMITTED`, `MORE_INFORMATION_REQUIRED`, `NOT_APPROVED`, `APPROVED`, …), what each stage permits, every outstanding item, and the latest decision with its reason. A rejection is shown as "Not approved" although the status stays `UNDER_REVIEW`. "Submit for review" is offered only when nothing an approval checks is outstanding. |

**Unchanged.** The submission route's gate (`PROFILE_COMPLETE` + an
activatable role); the single-claim concurrency guard on decisions (the
`undecidedForParticipantId` unique marker and conditional update); self-review
refusal; suspension dominance; the readiness-act audit; every participant route.

**Audit.** The decision row names its actor (`decidedByActorId` = the session's
account), reason code, and instant; history is append-only (one row per
submission). The queue and the page write nothing.

**Open decisions (not implemented; need a ruling).**

*(Items 1 and 2 were ruled after 1.46A and are implemented in §6; item 3 is
implemented in §6.)*

1. **Resubmission after `REJECTED`.** A rejection leaves the participant
   `UNDER_REVIEW` with no pending activation; it cannot edit its profile or
   resubmit, and no path returns it to setup. Whether a rejected participant may
   reapply, after what interval, and by whose act, is a policy decision.
2. **Submission gate.** The page offers submission only once the support contact
   is verified and every audience is accepted; the route still admits a
   submission from `PROFILE_COMPLETE` (as documented in
   `MARKETPLACE_ACCOUNT_ROLE_AND_ACTIVATION_ARCHITECTURE.md`). Whether the route
   should refuse such a submission is a ruling for that document.
3. **Commerce gates (Phase 1.46B).** Storefront go-live, Offer publication,
   Product activation, and promoted Listing still require provider payment
   readiness `ENABLED`, which no caller can establish. An approved participant can
   draft but cannot go live until 1.46B replaces those gates (the Product
   activation basis needs a migration).

---

## 6. Marketplace Go-Live Eligibility (Phase 1.46B, local)

**Status:** implemented locally, 2026-12-04. Migration
`20261204120000_activation_reopening_and_product_basis` is additive and ALTER-only
and **must be applied to Production before this code is pushed** (CLAUDE.md,
migration-bearing releases).

### 6.1 Rulings recorded from Phase 1.46A

**REOPEN.** A rejected participant cannot resubmit on its own. An operator holding
`activation:review` may reopen the latest activation when, and only when, its
decision is `REJECTED` and it has not been reopened.

| Property | Mechanism |
| --- | --- |
| Authority | `activation:review`, resolved before any participant is read (an unentitled caller learns nothing, not even whether the participant exists); self-review refused. |
| The rejection is preserved | `decision`, `decisionReasonCode`, `decidedAt`, `decidedByActorId` are never written by a reopening. Three nullable columns on the same row record it: `reopenedAt`, `reopenedByActorId`, `reopenReasonCode`. |
| Corrective state | Participant `UNDER_REVIEW` → `PROFILE_INCOMPLETE` through the 0M.1 transition table (the edge `MORE_INFORMATION_REQUIRED` already uses). Roles are not touched. `/account` shows the stage `REOPENED`. |
| Fresh submission and decision | Reopening writes no activation row and decides nothing. The participant re-saves its checklist (re-deriving `PROFILE_COMPLETE`) and submits; that submission is a new row needing its own decision. |
| Duplicate and concurrent requests | The claim is a conditional update (`decision = REJECTED AND reopenedAt IS NULL`); exactly one of two racing reopenings succeeds, the other is `ACTIVATION_ALREADY_REOPENED`. The status move is itself conditional on `UNDER_REVIEW`. |
| Surfaces | `POST /api/internal/participants/{participantId}/activation-reopen` (body `{ reasonCode }` only; session is the actor; the instant is the server's) and the "Rejected applications" list on `/operator/activations` (`listReopenableActivations`, newest rejection first, bounded at 50). No CLI command was added. |

**Reopen reason vocabulary (provisional).** `CORRECTABLE_DEFICIENCY` (the
participant can correct what led to the rejection) and `DECISION_RECONSIDERED`
(Monacado is reconsidering). These are mechanism labels, not policy: **whether a
waiting interval, a limit on reopenings, or participant notification applies is
not ruled** and nothing implements one.

**Support email.** Submission may precede support-email verification. The
server's submission gate was already `PROFILE_COMPLETE` + an activatable role;
1.46B aligns the page with it: `/account` offers "Submit for review" when the
only outstanding item is `SUPPORT_EMAIL_UNVERIFIED`, still lists that item, and
says approval waits on it. **Approval is unchanged** — `NO_VERIFIED_SUPPORT_CONTACT`
refuses it, and the operator queue shows the refusal.

### 6.2 Provider payment readiness removed (Contract §5 G1-14, §11, §31.7)

| Gate | Before | After |
| --- | --- | --- |
| Capability `evaluateCommerce` (Storefront activation, Offer publish/terms) | participant `ACTIVE`, role `ACTIVE`, payment `ENABLED` | participant `ACTIVE`, role `ACTIVE` |
| Storefront go-live (`StorefrontOwnerFacts`) | owner admitted, payment `ENABLED`, go-live approval | owner admitted with a Storefront-capable role `ACTIVE`, commerce approval (`goLiveApproval`), SUPER_OWNER, verified owner account email — unchanged except payment |
| Product activation readiness | … `PAYMENT_NOT_READY` … | blocker removed; every other gate unchanged (completeness, authority, email, names, participant and SELLER role `ACTIVE`, commerce approval, suspension, `product:activate` restriction, tax classification) |
| Product activation basis | `basisPaymentEnabledSince` NOT NULL, compared for continuity | nullable; a new activation records `NULL` and compares nothing about payment; a Stripe-era basis (non-null) still compares against the legacy row's `readinessEnabledSince`, so a historical lapse stays a lapse (§9.2) |
| Offer activation / resumption | `PAYMENT_NOT_READY` | removed; commerce approval, standing, `offer:publish` restriction, Product `ACTIVE` unchanged |
| Promoter readiness (promoted Listing) | `PAYMENT_NOT_READY` | removed; commerce approval, standing, restriction unchanged |
| Checkout risk `requireSellerPaymentReadiness` | evaluated; bootstrap wrote `true` | **retired, never evaluated**; the column stays on every version for history; the bootstrap writes `false`; `SELLER_PAYMENT_NOT_READY` is never emitted. `requireSellerCommerceApproval` is the governed control. |
| Commerce-approval reason `PAYMENT_NOT_ENABLED` | recordable | retired for new decisions (`RETIRED_COMMERCE_APPROVAL_REASON_CODES`); parseable on history |
| Payout `canReceivePayout` | admitted + payment `ENABLED` | **refused for everyone** (`PAYOUT_NOT_AVAILABLE`) after the subject's own deficiencies. §31.4 makes payout eligibility independent with its own requirements, none implemented; dropping only the payment check would have reduced payout to "admitted". No disbursement path exists (§31.5). |
| Commission accrual | refused under a provider hold | the provider-hold branch is gone; accrual needs an admitted Promoter |
| Participant view / privacy scan | `paymentReadiness` field; scan exception for it | field removed; the exception withdrawn (the scan is strict for every `payment` key) |

**Gates deliberately not added.** No mailing-address, payee, or
payout-disbursement readiness gates any publication act. No gate was added that
an account's existence alone could satisfy: every publication act still needs
Monacado's activation decision **and** its commerce approval.

### 6.3 Connect code retired or retained

| Item | Disposition | Rationale |
| --- | --- | --- |
| `src/server/payments/stripe-connect-account-adapter.ts` | deleted | no callers after 1.46A-R |
| `payment-account-service.ts`, `-mapper.ts`, `-errors.ts` | deleted | only callers were the retired gates and tests |
| `nextPaymentAccountId` | removed | no writer remains |
| `PAYMENT_READINESS_STATUSES`, transitions, `INITIAL_PAYMENT_READINESS` | removed | no reader remains |
| `PaymentProvider` / `PAYMENT_PROVIDERS` | **retained** | Buyer Checkout, Orders, refunds, reversals, and transaction accounting name the provider |
| `ParticipantPaymentAccount` / `ParticipantPaymentRequirementRow` tables and `PARTICIPANT_PAYMENT_ACCOUNT_ID_RE` | **retained, inert** | historical rows stay readable; the only reader is the legacy Product-basis continuity check; removing the tables needs `DROP` (D11) |
| Buyer Checkout, Stripe Tax, refunds, disputes, webhook | untouched | Monacado remains Merchant of Record and Stripe's buyer-payment customer |

### 6.4 What 1.46B does not change

Checkout economics, wholesale, commission, promotional pricing, and the promoted
Listing's price are **unchanged**. In particular the promoted path still lets the
Promoter enter the Listing price — the pre-G1-D1 model that Contract §15 now
forbids and that the traceability record lists as unbuilt. The brief for this
phase barred economics changes, so **G1-D1 pricing is split out of 1.46B** and
remains open; promoted Listings should not be offered publicly until it lands.

### 6.5 Open decisions (need a ruling; nothing implemented)

1. Reopen policy: waiting interval, maximum reopenings, participant notification
   of a reopening, and whether the reason vocabulary above stands.
2. Payout eligibility requirements (§31.4) — until ruled and built, payout stays
   refused.
3. D11 — whether the inert Connect tables are dropped through a privileged path
   or retained as history.
4. Sequencing of G1-D1 pricing (split from this phase, see §6.4).
