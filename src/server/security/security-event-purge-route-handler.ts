/**
 * SEC-1 — scheduled 90-day retention purge of `SecurityEvent` (interim D21).
 *
 * Gated exactly like the scheduled email dispatcher: Vercel Cron's
 * `Authorization: Bearer $CRON_SECRET`, compared in constant time. No other
 * caller can trigger a deletion. Every authorised run writes a PURGE audit row.
 */

import "../server-only";
import { isAuthorizedScheduledDispatch } from "../notifications/email-dispatch-schedule-route-handler";
import type { Env } from "../notifications/email-dispatcher-route-handler";
import { purgeExpiredSecurityEvents } from "./security-event-service";

export const SECURITY_EVENT_PURGE_PATH = "/api/internal/operations/security-events/purge";
/** Daily, 04:17 UTC — off the hour, and well inside a 90-day bound. */
export const SECURITY_EVENT_PURGE_CRON = "17 4 * * *";

export async function handleSecurityEventPurgeRequest(
  request: { authorizationHeader: string | null; now: string },
  deps: { env?: Env; purge?: typeof purgeExpiredSecurityEvents } = {},
): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!isAuthorizedScheduledDispatch(request.authorizationHeader, deps.env ?? process.env)) {
    return { status: 401, body: { error: "UNAUTHORIZED" } };
  }
  try {
    const r = await (deps.purge ?? purgeExpiredSecurityEvents)({ now: request.now });
    return { status: 200, body: { deleted: r.deleted, complete: r.complete } };
  } catch {
    return { status: 503, body: { error: "PURGE_UNAVAILABLE" } };
  }
}
