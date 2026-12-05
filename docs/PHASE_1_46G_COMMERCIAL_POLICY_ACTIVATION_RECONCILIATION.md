# Phase 1.46G — Commercial Policy Activation Reconciliation

> **Status: implemented on `main`** (parent `155114d`). It has one additive
> migration, `20261207120000_commercial_policy_reconciliation`, which must be
> applied to Production **before** the application commit is pushed. Production
> remains unpublished: no DNS, Vercel Authentication on, outbound email held.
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

The **event-driven path** is `commercial-policy:bootstrap`. After an
`ACTIVATED` outcome commits, it processes due intents once, best effort. The
outcome is printed and never changes the activation's result.

The **recovery path** is `commercial-policy:reconcile --action=run`, which
picks up anything due, including a missed event.

## 3. Reconciliation worker

`processCommercialPolicyReconciliations({ maxItems ≤ 50 })` is one-shot and
bounded.

1. **Claim.** One due intent (`PENDING` / `RETRYABLE` with `availableAt ≤ now`,
   or `PROCESSING` with an expired lease), by a conditional update on exactly
   the state read. Of two racing workers, only one matches. Then a lease
   (default 15 minutes) and `attemptCount + 1`.
2. **Resolve the checkout policy** exactly as every gate caller does:
   `MONACADO_CHECKOUT_POLICY_ID` → its ACTIVE version. An intent for any other
   policy completes as `NOT_CHECKOUT_POLICY` without evaluating, because no
   gate answer changed.
3. **Sweep.** For every promoted Listing that still holds its placement, call
   `evaluatePromotedListingAvailability` in its own transaction. One Listing's
   failure is counted and never stops the rest.
4. **Finish**, guarded by the claim's lock token:
   - `COMPLETED` (`SWEPT`) when every Listing evaluated;
   - otherwise `RETRYABLE`, after 60 s, 120 s, 240 s, … (capped at 1 h);
   - after **5 attempts**, `FAILED`.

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
  carries the exact phrase.
- `--action=recover --id=… --reason=CODE` returns a **FAILED** intent to
  `RETRYABLE` with a fresh attempt budget. It writes an immutable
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
4. bounded retries end in `FAILED`, the activation stands, recovery is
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

- **No scheduler.** As with the publication worker (0E.7), nothing runs
  `commercial-policy:reconcile` on a cadence. The bootstrap command processes
  immediately after activation; anything missed waits for an operator run.
- The worker evaluates under the checkout policy named in **its own**
  environment, as every gate caller does. An operator running it from a
  workstation must set `MONACADO_CHECKOUT_POLICY_ID`; without it, intents retry
  as `CHECKOUT_POLICY_UNCONFIGURED` and are visible in `status`.
- **Seller-specific wholesale agreements** do not exist. When they do, their
  activation needs the same intent.
- **CART-1** (unexpired cart commitments) is untouched.
