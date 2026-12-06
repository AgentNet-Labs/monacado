# Phase 1.46G — Commercial Policy Activation Reconciliation

> **Status: deployed.** Phase 1.46G at `2e3be46`, with one additive migration,
> `20261207120000_commercial_policy_reconciliation`, applied to Production
> first. **Phase 1.46G-1** (§9) closed its two operational gaps: a schedule, and
> permanent handling of checkout-policy configuration errors. It has no
> migration. **Ruling R2** (§10, owner policy 2026-12-05) replaced the
> five-attempt retry with one automatic retry for transient communication
> failures only; its CHECK-only migration
> `20261208120000_commercial_policy_reconciliation_rejected_codes` was applied
> to Production first. Production remains unpublished: no DNS, Vercel Authentication on,
> outbound email held.
>
> **Authority.** [`MONACADO_PROJECT_CONTRACT.md`](MONACADO_PROJECT_CONTRACT.md)
> §20.4 and ruling R1; SEC-1C (mandatory audit evidence). Where this brief and
> the Contract disagree, the Contract controls.

## 1. What existed

| Concern | Existing mechanism, reused unchanged in role |
| --- | --- |
| Activation | `activateCommercialPolicyVersion`: one transaction retires the incumbent and activates the target. Its governance evidence is the version row's own `activatedAt` / `activatedByAccountId` (Phase 1.20) |
| Activation entry point | `commercial-policy:bootstrap`, the only caller outside tests |
| Eligibility | `evaluatePromotedListingAvailability` (1.46E): Product lock, clearing of superseded rows, the commerce gate, and the durable record with its idempotent Seller notice |
| Sweep | `evaluateAllPromotedListingsAvailability` (1.46E). It existed but nothing called it |
| Worker pattern | The Product publication outbox: lease claim, conditional update, bounded retry, immutable remediation |

There is still **one eligibility authority, the gate**. Nothing here computes
`W`, compares `C`, or decides availability.

## 2. Activation trigger

`activateCommercialPolicyVersion` now also writes one
`CommercialPolicyReconciliation` intent (`PENDING`) **inside its existing
transaction**, keyed by `(policyId, policyVersion)`. The activation, its audit
columns and its intent commit together or not at all.

- **The insert is idempotent.** The id is derived deterministically from the
  version key, and the insert is INSERT IGNORE.
- **Nothing is swept inside that transaction.**

The **scheduled path** (1.46G-1, §9) runs the worker every five minutes.

The **event-driven path** is `commercial-policy:bootstrap`. After an
`ACTIVATED` outcome commits, it processes due intents once, best effort, but
only when its own environment names the activated policy as the checkout
policy; otherwise it leaves the intent for the schedule. The outcome is
printed and never changes the activation's result.

The **operator path** is `commercial-policy:reconcile --action=run`, which
picks up anything due.

## 3. Reconciliation worker

`processCommercialPolicyReconciliations({ maxItems ≤ 50 })` is one-shot and
bounded.

1. **Claim.** One due intent (`PENDING` / `RETRYABLE` with `availableAt ≤ now`,
   or `PROCESSING` with an expired lease), by a conditional update on exactly
   the state read. Of two racing workers, only one matches. Then a lease
   (default 15 minutes) and `attemptCount + 1`.
2. **Resolve the checkout policy** exactly as every gate caller does:
   `MONACADO_CHECKOUT_POLICY_ID` → its ACTIVE version. Only once that resolves
   does an intent for any other policy complete as `NOT_CHECKOUT_POLICY`
   without evaluating, because no gate answer changed. A configuration naming
   no policy, or one with no ACTIVE version, is an error (§9.2), never a
   `NOT_CHECKOUT_POLICY` completion.
3. **Sweep.** For every promoted Listing that still holds its placement, call
   `evaluatePromotedListingAvailability` in its own transaction. One Listing's
   failure is counted and never stops the rest.
4. **Finish**, guarded by the claim's lock token:
   - `COMPLETED` (`SWEPT`) when every Listing evaluated;
   - a transient communication failure (`SWEEP_FAILED`,
     `LISTING_EVALUATION_FAILED`) on the first attempt: `RETRYABLE` after 60 s,
     the **one** automatic retry (§10);
   - anything else, or a failed retry: `FAILED` at once (§9.2, §10).

   A worker whose lease was taken over writes nothing (`CLAIM_LOST`). An
   expired claim on the final attempt becomes `FAILED` (`LEASE_EXPIRED`).

Error state holds only a fixed code (`CHECKOUT_POLICY_UNCONFIGURED`,
`CHECKOUT_POLICY_NOT_ACTIVE`, `LISTING_EVALUATION_FAILED`, `SWEEP_FAILED`,
`LEASE_EXPIRED`) and its fixed summary, enforced by a CHECK. No raw message,
amount or identifier is stored.

## 4. Recovery and observability

`commercial-policy:reconcile` provides three actions, each requiring an active
`commercial-policy:govern`, checked before any read:

- `--action=status [--status=…]` reads the newest intents: state, attempts,
  counts, last error code, and number of recoveries.
- `--action=run` processes due intents. It is a dry run unless `--execute`
  carries the exact phrase, and it is refused (`CHECKOUT_POLICY_UNCONFIGURED`)
  when the command's own environment lacks a valid checkout policy id, so a
  workstation cannot fail intents the deployment would process.
- `--action=recover --id=… --reason=CODE` returns a **FAILED** intent to
  `RETRYABLE` with a fresh attempt (first attempt plus one retry). It writes an immutable
  `CommercialPolicyReconciliationRecovery` row: who, when, why, and the prior
  status, attempt count and error code. It also requires the exact phrase.

A worker failure never touches the activation: the version stays ACTIVE and
the gate refuses conflicting transactions immediately regardless (1.46C).

## 5. R1 and what is never changed

- The sweep records conflicts. It clears only rows whose Offer version can no
  longer govern (1.46E). **A later policy that would price the Listing again
  does not restore it** (tested).
- `P`, `C`, `W_ref` and the Offer versions are never written.
- Views and capsule projection inputs remain read-only.

## 6. Integrity

| Guarantee | Mechanism |
| --- | --- |
| One intent per activation | UNIQUE `(policyId, policyVersion)`; deterministic id; INSERT IGNORE |
| Activation and intent atomic | Same transaction |
| Single claim | Conditional update on the read state; unique `lockToken` |
| Claim fields consistent | CHECK: `lockToken` and `leaseExpiresAt` present iff `PROCESSING` |
| Completion consistent | CHECK: `completedAt` and `disposition` present iff `COMPLETED` |
| Bounded vocabulary | CHECK on status, disposition and error codes |
| Recovery history | Immutable rows, FK RESTRICT; CHECK `priorStatus = 'FAILED'`; reason-code shape CHECK |
| No duplicate notices or rows | 1.46E unique keys and idempotent notice upsert under the Product lock |

**No FK onto the version row.** The intent is operational state, like
`PublicationWorkerRun`. The version row remains the governance record, and test
suites that delete policies are unaffected.

## 7. Tests

**`promoted-listing.integration.test.ts`**, Phase 1.46G block (8 tests, real
DB, real policy activation):

1. activation writes the intent beside intact audit columns;
2. a newly invalid Listing is held with one notice while an unaffected one
   stays eligible, Offer versions are unchanged, and redelivery is idempotent;
3. three concurrent workers over two overlapping intents give one row and one
   notice;
4. a transient fault retried once ends in `FAILED`, the activation stands, recovery is
   refused to a non-governor, and governed recovery completes;
5. an expired lease is reclaimed and the stale token writes nothing;
6. R1: a later lenient policy does not restore;
7. a non-checkout policy is completed without evaluating;
8. the operator command: status, dry run, wrong phrase, execute, refusal.

**Migration rehearsal.** On a disposable MySQL 8.4 with
`sql_require_primary_key=ON`, applied as a user with exactly the Production
migration privileges: 59 migrations, no drift, all constraints present. CHECK
and UNIQUE were probed with invalid rows.

## 8. Limits

- The worker evaluates under the checkout policy named in **its own**
  environment, as every gate caller does. The scheduled route uses
  Production's; an operator run from a workstation must set
  `MONACADO_CHECKOUT_POLICY_ID`, or `run` is refused.
- **One sweep re-evaluates every promoted Listing.** A tick's 300 s function
  limit bounds how many Listings one sweep can cover; a sweep cut short is
  reclaimed after its lease and retried. Production has none today. Paging
  the sweep across ticks is the remedy if the count ever approaches that bound.
- **Seller-specific wholesale agreements** do not exist. When they do, their
  activation needs the same intent.
- **CART-1** (unexpired cart commitments) is untouched.

## 9. Phase 1.46G-1 — closing the operational gaps

Both gaps 1.46G left open are closed. No migration: the error codes and the
`FAILED` state already existed.

### 9.1 Scheduled reconciliation

`GET /api/internal/operations/commercial-policy/reconcile`, declared in
`vercel.json` at `*/5 * * * *` (Vercel Cron, Production only).

- **Gate.** The repository's scheduled-route gate
  (`isAuthorizedScheduledDispatch`): `Authorization: Bearer $CRON_SECRET`,
  constant-time. Unconfigured, absent, malformed or wrong is one answer, 401,
  and runs nothing.
- **Work.** One call to `processCommercialPolicyReconciliations`, at most
  5 intents, and none claimed after the first 60 s (`claimUntil`). The route's
  `maxDuration` is 300 s and the worker's lease 15 min, so a tick the platform
  kills mid-sweep is reclaimed by a later tick, and no live claim is taken
  over. Overlapping ticks are safe: claims are conditional updates.
- **Reply.** `no-store`; counts and fixed codes only (`claimed`, `completed`,
  `retryScheduled`, `failed`, `claimLost`, `errorCodes`,
  `checkoutPolicyConfigured`), never an identifier or amount.
  - 200: ran, nothing needs an operator;
  - 500: ran, but the checkout policy id is missing or malformed, or an intent
    reached `FAILED` this tick (`attention: OPERATOR_ACTION_REQUIRED`). The
    platform's cron log shows the tick as failed;
  - 503: the worker could not run; the work stays due.

### 9.2 Permanent configuration errors

| Code | Cause | Handling |
| --- | --- | --- |
| `CHECKOUT_POLICY_UNCONFIGURED` | `MONACADO_CHECKOUT_POLICY_ID` absent or malformed | **Permanent:** `FAILED` on the attempt that found it |
| `CHECKOUT_POLICY_NOT_ACTIVE` | The configured policy does not exist or has no ACTIVE version | **Permanent:** `FAILED` on the attempt that found it |
| `SWEEP_FAILED`, `LISTING_EVALUATION_FAILED` | A transient communication failure | **Transient:** one automatic retry (§10) |
| `SWEEP_REJECTED`, `LISTING_EVALUATION_REJECTED` | Any other failure (§10) | **Permanent:** `FAILED` on the attempt that found it |
| `LEASE_EXPIRED` | The final attempt's claim expired | `FAILED` (unchanged) |

A permanently failed intent keeps its row, its error code and its recovery
history. It is never marked `COMPLETED`, and no worker claims it again. Once the
configuration is corrected, `commercial-policy:reconcile --action=recover`
returns it to `RETRYABLE` (immutable recovery row), and the next tick
completes it.

### 9.3 Tests

In the same file, a nested Phase 1.46G-1 block (8 tests): missing and invalid
secrets (401, nothing run); a valid tick (counts only, Listing held, one
notice); three concurrent ticks; missing, malformed, and not-ACTIVE
configuration (`FAILED` at attempt 1, never claimed again, the tick reports
500); recovery after correction, including the command's refusal without a
valid id; worker unavailable (503); and a closed claim window. The 1.46G retry
test now uses a transient database fault (`SWEEP_FAILED`), and the
`NOT_CHECKOUT_POLICY` test uses an intent for another policy under a valid
configuration.

## 10. Ruling R2 — commercial validation and retry policy (2026-12-05)

The owner replaced the five-attempt behaviour with deterministic,
event-driven validation (Contract ruling appendix, R2).

### 10.1 Validation events

Commercial terms are validated by the governed operation that changes them;
nothing re-validates on a timer.

| Event | Where | Outcome of a commercial-rule failure |
| --- | --- | --- |
| Offer created or revised | Offer pricing (`P`, `W_ref`, `C`) | Refused to the Seller in the operation; nothing is stored |
| Promoter acceptance / Listing activation | `promoted-listing-service` (`ACTIVATION`) | Unavailability recorded, Seller notice |
| Commercial Policy activation | intent → worker → 1.46E evaluation (`EVALUATION`) | Unavailability recorded, Seller notice |
| Commitment (checkout) | commerce gate (`TRANSACTION`) | Refused, unavailability recorded, Seller notice |

A commercial-rule failure is never an error of the worker: it is the
Listing's durable record and the Seller's notice, and the intent **completes**.
It is never retried.

### 10.2 Technical failures

The worker's errors are technical only. `isTransientCommunicationFailure`
recognises a lost, refused, timed-out or conflicting database exchange (Prisma
`P1001`, `P1002`, `P1008`, `P1017`, `P2024`, `P2028`, `P2034`, an initialisation
failure, or a MySQL deadlock or lock-wait timeout), including when a domain
error carries it as its retained cause.

- **Transient** (`SWEEP_FAILED`, `LISTING_EVALUATION_FAILED`): exactly one
  automatic retry, 60 s later. An expired lease (an interrupted attempt) is
  reclaimed, and that reclaim is the retry.
- **Everything else** (configuration, schema, constraint, unclassified:
  `CHECKOUT_POLICY_UNCONFIGURED`, `CHECKOUT_POLICY_NOT_ACTIVE`,
  `SWEEP_REJECTED`, `LISTING_EVALUATION_REJECTED`), a failed retry, or a second
  interruption (`LEASE_EXPIRED`): `FAILED` at once.

### 10.3 Operator alert, separate from Seller notices

Every scheduled tick counts unrecovered `FAILED` intents. While any exist, or
the checkout policy id is invalid, the tick answers 500 and writes one
error-level line, `commercial_policy_reconciliation.operator_action_required`,
with the opaque ids (at most 10) and fixed codes. It repeats every tick until
governed recovery, so neither an interrupted event nor a failed retry can be
lost silently. No technical failure ever produces a Seller notice.

### 10.4 No recurring sweep

The five-minute route is a **dispatcher of recorded events**, not a sweep: it
evaluates nothing unless an activation has written an intent that is due (the
first attempt, if the activating command did not run it, or its one retry).
With no due intent it only counts terminal failures for the alert.
`evaluateAllPromotedListingsAvailability` has no scheduled caller.

### 10.5 R1 and the gate

Unchanged. Evaluation goes through the commerce gate only; nothing clears a
conflict because policy changed; restoration needs a new Seller Offer version
and Promoter acceptance.

### 10.6 Tests

Unit (`commercial-policy-reconciliation-retry.test.ts`): `MAX = 2`, the transient
set, and the classifier, wrapped and unwrapped. Integration (same file as
above): a transient fault retried once, then `FAILED`, then recovered; a
transient fault whose retry succeeds; schema and unclassified faults terminal
at attempt 1 with no Seller notice; an interruption on the retry becoming
`LEASE_EXPIRED`; and the repeating operator alert, cleared by recovery.
