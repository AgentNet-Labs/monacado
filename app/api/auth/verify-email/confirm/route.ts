/**
 * POST /api/auth/verify-email/confirm — consume an account verification token
 * (SEC-1). The emailed link only displays a page; this explicit POST is the
 * only thing that verifies. POST only: Next answers 405 for any other method,
 * so a GET, HEAD, or prefetch of this path cannot verify anything either.
 */

import { handleAccountVerificationConfirmRequest } from "../../../../../src/server/account/account-verification-route-handler";
import { after } from "next/server";
import { observeTrustedNetwork } from "../../../../../src/server/security/trusted-network";
import { securityEventSink } from "../../../../../src/server/security/security-event-service";
import { classifyAuthResult } from "../../../../../src/server/security/auth-security-events";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(request: Request): Promise<Response> {
  const rawBody = await request.text();
  const network = observeTrustedNetwork(request.headers);
  const result = await handleAccountVerificationConfirmRequest({
    contentType: request.headers.get("content-type"),
    originHeader: request.headers.get("origin"),
    rawBody,
  });

  /* SEC-1: durable, pseudonymous evidence, written after the response. */
  securityEventSink(network, (task) => after(task))(
    classifyAuthResult("EMAIL_VERIFICATION_CONFIRM", result),
  );

  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { ...result.headers },
  });
}
