/**
 * POST /api/participant/support-contact/verification — the participant asks to verify its support address (Phase 1.46A).
 *
 * `POST` only; Next answers 405 for every method not exported. Everything else
 * is argued in `participant-readiness-route-handler.ts`.
 */

import { handleParticipantReadinessRequest } from "../../../../../src/server/marketplace/participant-readiness-route-handler";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(request: Request): Promise<Response> {
  const result = await handleParticipantReadinessRequest("support-contact-verification", {
    contentType: request.headers.get("content-type"),
    originHeader: request.headers.get("origin"),
    cookieHeader: request.headers.get("cookie"),
    rawBody: await request.text(),
  });

  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { ...result.headers },
  });
}
