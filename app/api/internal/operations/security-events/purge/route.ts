/**
 * GET /api/internal/operations/security-events/purge — the scheduled 90-day
 * retention purge of SecurityEvent (SEC-1, interim D21). Bearer-gated by
 * CRON_SECRET; see the handler.
 */

import { handleSecurityEventPurgeRequest } from "../../../../../../src/server/security/security-event-purge-route-handler";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: Request): Promise<Response> {
  const result = await handleSecurityEventPurgeRequest({
    authorizationHeader: request.headers.get("authorization"),
    now: new Date().toISOString(),
  });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}
