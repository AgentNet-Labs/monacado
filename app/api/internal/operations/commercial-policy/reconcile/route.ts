/**
 * GET /api/internal/operations/commercial-policy/reconcile — the scheduled
 * Commercial Policy activation reconciliation (Phase 1.46G-1). Bearer-gated by
 * CRON_SECRET; the route holds no logic. See the handler.
 */

import { handleScheduledCommercialPolicyReconciliation } from "../../../../../../src/server/marketplace/commercial-policy-reconciliation-schedule-route-handler";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 300;

export async function GET(request: Request): Promise<Response> {
  const result = await handleScheduledCommercialPolicyReconciliation({
    authorizationHeader: request.headers.get("authorization"),
  });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}
