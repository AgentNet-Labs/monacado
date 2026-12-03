/**
 * POST /api/internal/participants/{participantId}/activation-decision — a
 * Monacado operator decides one submitted participant activation (Phase 1.46A,
 * Participant Activation Completion).
 *
 * Staff only: session plus an explicit `activation:review` grant. `POST` only;
 * Next answers 405 for every method not exported. Everything else is argued in
 * `activation-decision-route-handler.ts`.
 */

import { handleActivationDecisionRequest } from "../../../../../../src/server/marketplace/activation-decision-route-handler";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** Participant ids contain `:`; a client may send them percent-encoded. */
function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ participantId: string }> },
): Promise<Response> {
  const { participantId } = await context.params;
  const result = await handleActivationDecisionRequest({
    participantId: decodeSegment(participantId),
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
