# Governed Participant and Payment Readiness — Phase `1.46A`

> **Governance G1 (G1-14).** The payment-account registration, onboarding-link,
> and sync commands, the `participant:payment-account` capability, the
> `PAYMENT_ACCOUNT_REGISTERED` / `PAYMENT_READINESS_OBSERVED` act kinds, the
> `/account` payment step, the runbook's payment steps, and the transfers-only
> gap note are **superseded** and are removed by the Phase 1.46A Revision. The
> participant prerequisite routes, readiness-act audit, and
> `operator:activation-decide` remain.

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
| Payment-account registration | **Operator** (`participant:payment-account`) | `npm run operator:payment-register` | `registerParticipantPaymentAccount` |
| Provider onboarding | **Participant, at the provider** | one-time link from `npm run operator:payment-onboarding-link` | `createConnectOnboardingLink` |
| Payment readiness | **Provider** (recorded by an operator) | `npm run operator:payment-sync` | `syncProviderReadiness` → `recordObservedProviderState` |
| Activation decision | **Operator** (`activation:review`) | `npm run operator:activation-decide` | `decideParticipantActivation` |

The `/account` page shows the participant's five steps (checklist, policy,
support email, payment setup, review) with a control for each of the four acts
that are theirs. Payment setup and review are shown, never actionable there.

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

Every command checks, before disclosing anything about the participant:

1. the acting account holds the **persisted** grant (`activation:review` for the
   decision, `participant:payment-account` for payments), resolved on every
   call;
2. the participant is **not the operator's own** (self-review and self-payment
   are refused).

**Registration** proves the account is *linked*, not that it is *payable*. The
reference (given, or created in Stripe **test mode** only after authorization)
must be confirmed by the provider — read back through the readiness port as the
same account — or it is refused (`PROVIDER_ACCOUNT_NOT_VERIFIED`). The account is
created `NOT_STARTED`; registration has no readiness parameter. A second
registration, or a reference already linked to another participant, is refused —
never re-pointed.

**Sync** records the provider's answer through the 0M.1 transition table. An
illegal move (e.g. `NOT_STARTED → ENABLED`) is refused and writes nothing.

**Decision.** The dry run runs `previewActivationDecision` — the same grant and
self-review checks and the same approval evaluation as the decision — and
reports every refusal without writing. The execute runs
`decideParticipantActivation` with every existing prerequisite and refusal
intact: `UNDER_REVIEW`, complete profile, activatable role, payment `ENABLED`,
every required policy audience accepted, and a verified support contact.

**Seller and Promoter are evaluated independently.** Each participant has its
own payment account, its own provider readiness and its own acceptance audience
(`SELLER` / `PROMOTER`); one participant's `ENABLED` account does nothing for
another.

### New capability

`participant:payment-account` — register, link-onboard and sync a participant's
payment account. Narrow, separate from `activation:review` (an operator who may
admit a participant may not thereby attach payment accounts, and vice versa).
`entitlement:govern` may now grant `activation:review` and
`participant:payment-account` through `operator:grant`.

## 3. Audit

`ParticipantReadinessAct` is the append-only attribution of every transition
whose own record names no actor. Written **in the same transaction** as the
transition (through service hooks), except where noted.

| Act | Basis | Actor | Evidence | Outcome |
| --- | --- | --- | --- | --- |
| `PROFILE_SECTIONS_ASSERTED` | `PARTICIPANT_SESSION` | participant's account | section codes, e.g. `+ID+BS-RK` | completeness |
| `PROFILE_STATUS_RECONCILED` | `PROFILE_DERIVATION` | the account whose act caused it | from-status | to-status |
| `SUPPORT_CONTACT_VERIFICATION_REQUESTED` | `PARTICIPANT_SESSION` | participant's account | delivery id | delivery status |
| `ACTIVATION_SUBMITTED` | `PARTICIPANT_SESSION` | participant's account | activation id | participant status |
| `PAYMENT_ACCOUNT_REGISTERED` | `OPERATOR_ENTITLEMENT` | operator | payment-account id | `NOT_STARTED` |
| `PAYMENT_READINESS_OBSERVED` | `OPERATOR_ENTITLEMENT` | operator who ran the sync | payment-account id | `FROM>TO` |

Not duplicated, because the record already names its actor: policy acceptance
(`acceptedByAccountId`, mechanism, hash, instant), verification proof
(the challenge's consumption), and the activation decision (`decidedByActorId`,
reason code, instant). A refused act writes no act.

**Transaction boundaries (accepted, recorded):** the verification-request act is
written after the dispatch commits, and the terms gate is set in its own
transaction after the acceptance commits. A failure between the two leaves the
acceptance (or delivery) without its follow-on; repeating the act is idempotent
and completes it.

## 4. First-sale operator runbook

All Production commands require prior review. Never print credential values;
refer to the `~/.config/monacado/production.env` variable names only.

**Prerequisites.** The Phase 1.46A migration applied to Production and its code
deployed. A separate operational staff account (not the first operator, not any
participant's account).

1. **Grant the staff account** (by the `entitlement:govern` holder, one grant per
   capability, each with its dry run first):
   `activation:review`, `participant:payment-account`,
   `participant:commerce-approve`, `product:tax-classify`, `risk-policy:govern`.
2. **Seller and Promoter sign up** and verify their account emails, then
   onboard their role from `/account`.
3. **Each completes their own steps on `/account`:** checklist, Marketplace
   Policy acceptance, support-email verification (click the emailed link), and
   **Submit for review**.
4. **Payment, per participant** (Seller and Promoter separately):
   1. `npm run operator:payment-register -- --target=production --actor=<staff> --participant=<id> --create` (dry run; then `--execute --confirm="…"`);
   2. `npm run operator:payment-onboarding-link -- … --execute --confirm="…"`, and give the one-time link to **that participant**, who completes Stripe's hosted onboarding themselves;
   3. `npm run operator:payment-sync -- …` until the provider reports `ENABLED`.
5. **Decide**, per participant:
   `npm run operator:activation-decide -- --target=production --actor=<staff> --participant=<id>`
   — read the dry run's `approvalRefusals`; execute only when it is empty.
6. Continue with the existing 1.46 sequence: commerce approval, tax
   classification, risk-policy bootstrap, Storefront go-live, Products, Offer,
   Promotion Authorization, acceptance, promoted Listing, checkout.

### Stripe test-mode preparation

The payment commands use the same Stripe configuration as checkout:
`MONACADO_STRIPE_SECRET_KEY` (a **test-mode** key) must be present in the
environment the CLI runs in, and `MONACADO_APP_ORIGIN` for the onboarding
return URL. `--create` opens a test-mode Express account; no participant data
is sent to Stripe by Monacado — the participant enters it on Stripe's hosted
form. In test mode, Stripe's documented test values complete onboarding.

**Known gap — needs a ruling before the first sale.** The test-mode account is
created requesting only the `transfers` capability, while the readiness port
reports `ENABLED` only when Stripe reports both `charges_enabled` and
`payouts_enabled`. A transfers-only account may never report `charges_enabled`,
in which case a fully onboarded participant would read `RESTRICTED` and could not
be approved. This phase deliberately changes neither (provider-authority
mapping is not a readiness-caller decision); either the account request or the
mapping must be ruled on.
