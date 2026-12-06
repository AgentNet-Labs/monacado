/**
 * The scheduled Commercial Policy reconciliation trigger (Phase 1.46G-1) —
 * SERVER ONLY.
 *
 * **A trigger, and nothing else.** It authorises the caller and runs one
 * bounded pass of `processCommercialPolicyReconciliations`, the 1.46G worker.
 * Leases, claims, retries, the permanent-error rule, idempotency and operator
 * recovery all live in that worker and are not restated here. If the schedule
 * stopped firing, no intent would be lost: each waits, durable, for the next
 * tick or an operator run.
 *
 * **The gate** is the one every scheduled route in this repository uses:
 * Vercel Cron's `Authorization: Bearer $CRON_SECRET`, compared in constant time
 * (`isAuthorizedScheduledDispatch`). Unconfigured, absent, malformed or wrong
 * is one answer, 401, and runs nothing.
 *
 * **The bound.** One tick claims at most `SCHEDULED_RECONCILIATION_MAX_ITEMS`
 * intents and claims none after `SCHEDULED_RECONCILIATION_CLAIM_WINDOW_SECONDS`.
 * The route's `maxDuration` is 300 s; the worker's lease (15 min) is longer, so
 * a tick the platform kills mid-sweep leaves its intent claimed until the lease
 * expires, and the next tick reclaims it. No live claim is ever taken over.
 *
 * **The reply** is counts and fixed codes only: no intent, policy, Listing or
 * Seller identifier, and no amount, because it reaches a platform log.
 *
 *   - 200: the pass ran, whatever it found, including terminal failures
 *     recorded earlier or this tick, and a missing checkout policy id
 *     (`checkoutPolicyConfigured: false`).
 *   - 503: the invocation itself failed (for example the database is
 *     unreachable). The work is durable and still due.
 *
 * **Strictly a dispatcher of outstanding durable work** (owner rulings R2,
 * 2026-12-05): pending activation reconciliations, the single retry after a
 * transient database failure, and interrupted claims within that limit. With
 * nothing due it evaluates nothing.
 *
 * **No recurring alert.** When a reconciliation becomes FAILED during THIS
 * tick, one error-level line, `commercial_policy_reconciliation.terminal_failure`,
 * names it (opaque id and fixed code). A failure recorded earlier is never
 * announced again: the FAILED row is the durable record, and operators
 * investigate on demand (`commercial-policy:reconcile --action=report`). No
 * Seller is ever notified of a technical failure.
 */

import "../server-only";
import { isAuthorizedScheduledDispatch } from "../notifications/email-dispatch-schedule-route-handler";
import type { Env } from "../notifications/email-dispatcher-route-handler";
import {
  isCheckoutPolicyConfigured,
  processCommercialPolicyReconciliations,
  type CommercialPolicyReconciliationErrorCode,
  type CommercialPolicyReconciliationWorkerDeps,
} from "./commercial-policy-reconciliation-service";

export const COMMERCIAL_POLICY_RECONCILE_SCHEDULED_PATH = "/api/internal/operations/commercial-policy/reconcile";
/** Every five minutes: the first retry delay is 60 s, so a tick collects it within minutes. */
export const COMMERCIAL_POLICY_RECONCILE_CRON = "*/5 * * * *";
export const SCHEDULED_RECONCILIATION_MAX_ITEMS = 5;
export const SCHEDULED_RECONCILIATION_CLAIM_WINDOW_SECONDS = 60;
export const TERMINAL_FAILURE_EVENT = "commercial_policy_reconciliation.terminal_failure";

export interface ScheduledReconciliationResult {
  status: number;
  body: Record<string, unknown>;
}

export async function handleScheduledCommercialPolicyReconciliation(
  request: { authorizationHeader: string | null },
  deps: Omit<CommercialPolicyReconciliationWorkerDeps, "env"> & {
    env?: Env;
    process?: typeof processCommercialPolicyReconciliations;
    /** Where the one-time terminal-failure line goes; stderr (error level) by default. */
    alert?: (line: string) => void;
  } = {},
): Promise<ScheduledReconciliationResult> {
  const env = deps.env ?? process.env;
  if (!isAuthorizedScheduledDispatch(request.authorizationHeader, env)) {
    return { status: 401, body: { error: "UNAUTHORIZED" } };
  }
  const clock = deps.clock ?? (() => new Date());
  const claimUntil = new Date(clock().getTime() + SCHEDULED_RECONCILIATION_CLAIM_WINDOW_SECONDS * 1_000);
  let run;
  try {
    run = await (deps.process ?? processCommercialPolicyReconciliations)(
      { maxItems: SCHEDULED_RECONCILIATION_MAX_ITEMS, claimUntil },
      { ...deps, env, clock },
    );
  } catch {
    return { status: 503, body: { error: "RECONCILIATION_UNAVAILABLE" } };
  }
  const count = (outcome: string) => run.items.filter((i) => i.outcome === outcome).length;
  const failed = count("FAILED") + count("LEASE_EXPIRED_FAILED");
  const errorCodes = [...new Set(run.items.map((i) => i.errorCode).filter((c): c is CommercialPolicyReconciliationErrorCode => c !== null))].sort();
  const checkoutPolicyConfigured = isCheckoutPolicyConfigured(env);
  /* Only the transitions this tick wrote: each terminal failure is announced once. */
  const newlyFailed = run.items.filter((i) => i.outcome === "FAILED" || i.outcome === "LEASE_EXPIRED_FAILED");
  if (newlyFailed.length > 0) {
    const line = JSON.stringify({
      event: TERMINAL_FAILURE_EVENT,
      failures: newlyFailed.map((i) => ({ reconciliationId: i.reconciliationId, errorCode: i.errorCode })),
    });
    try {
      (deps.alert ?? ((l: string) => console.error(l)))(line);
    } catch {
      /* The line never changes the outcome; the FAILED row is the record. */
    }
  }
  return {
    status: 200,
    body: {
      ran: true,
      checkoutPolicyConfigured,
      claimed: run.claimed,
      completed: count("COMPLETED"),
      retryScheduled: count("RETRY_SCHEDULED"),
      failed,
      claimLost: count("CLAIM_LOST"),
      errorCodes,
    },
  };
}
