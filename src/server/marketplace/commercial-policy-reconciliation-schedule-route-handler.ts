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
 *   - 200: the pass ran and nothing needs an operator.
 *   - 500: the pass ran, but the checkout-policy configuration is missing or
 *     malformed, or at least one reconciliation is FAILED and unrecovered.
 *     Both need an operator, so the platform's cron log shows the tick as
 *     failed.
 *   - 503: the worker could not run (for example the database is unreachable).
 *     The work is durable and still due.
 *
 * **The operator alert** (owner policy, 2026-12-05) is technical and separate
 * from every Seller-facing notice: an error-level JSON line,
 * `commercial_policy_reconciliation.operator_action_required`, written on
 * EVERY tick while a terminal failure is unrecovered (or the configuration is
 * invalid), with the failed reconciliation ids (opaque, at most 10) and their
 * fixed error codes. The FAILED row is the durable record; the alert repeats
 * until governed recovery, so neither an interrupted event nor a failed retry
 * can be lost silently. No Seller is ever notified of a technical failure.
 */

import "../server-only";
import { getPrisma } from "../db/client";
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
export const OPERATOR_ALERT_EVENT = "commercial_policy_reconciliation.operator_action_required";
const ALERT_ID_LIMIT = 10;

export interface ScheduledReconciliationResult {
  status: number;
  body: Record<string, unknown>;
}

export async function handleScheduledCommercialPolicyReconciliation(
  request: { authorizationHeader: string | null },
  deps: Omit<CommercialPolicyReconciliationWorkerDeps, "env"> & {
    env?: Env;
    process?: typeof processCommercialPolicyReconciliations;
    /** Where the operator alert line goes; stderr (error level) by default. */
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
  let unresolved: Array<{ id: string; lastErrorCode: string | null }>;
  let unresolvedCount: number;
  try {
    run = await (deps.process ?? processCommercialPolicyReconciliations)(
      { maxItems: SCHEDULED_RECONCILIATION_MAX_ITEMS, claimUntil },
      { ...deps, env, clock },
    );
    const db = deps.db ?? getPrisma();
    [unresolvedCount, unresolved] = await Promise.all([
      db.commercialPolicyReconciliation.count({ where: { status: "FAILED" } }),
      db.commercialPolicyReconciliation.findMany({
        where: { status: "FAILED" },
        select: { id: true, lastErrorCode: true },
        orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
        take: ALERT_ID_LIMIT,
      }),
    ]);
  } catch {
    return { status: 503, body: { error: "RECONCILIATION_UNAVAILABLE" } };
  }
  const count = (outcome: string) => run.items.filter((i) => i.outcome === outcome).length;
  const failed = count("FAILED") + count("LEASE_EXPIRED_FAILED");
  const errorCodes = [...new Set(run.items.map((i) => i.errorCode).filter((c): c is CommercialPolicyReconciliationErrorCode => c !== null))].sort();
  const checkoutPolicyConfigured = isCheckoutPolicyConfigured(env);
  const attention = !checkoutPolicyConfigured || unresolvedCount > 0;
  if (attention) {
    const line = JSON.stringify({
      event: OPERATOR_ALERT_EVENT,
      checkoutPolicyConfigured,
      unresolvedFailures: unresolvedCount,
      failures: unresolved.map((r) => ({ reconciliationId: r.id, errorCode: r.lastErrorCode })),
    });
    try {
      (deps.alert ?? ((l: string) => console.error(l)))(line);
    } catch {
      /* The alert never changes the outcome; the status code still reports it. */
    }
  }
  return {
    status: attention ? 500 : 200,
    body: {
      ran: true,
      checkoutPolicyConfigured,
      claimed: run.claimed,
      completed: count("COMPLETED"),
      retryScheduled: count("RETRY_SCHEDULED"),
      failed,
      claimLost: count("CLAIM_LOST"),
      unresolvedFailures: unresolvedCount,
      errorCodes,
      ...(attention ? { attention: "OPERATOR_ACTION_REQUIRED" } : {}),
    },
  };
}
