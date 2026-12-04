/**
 * `POST /api/auth/password-reset/complete` (Phase 1.28).
 *
 * A thin adapter over `handlePasswordResetComplete`. It sets no cookie: a reset
 * does not sign anybody in.
 */

import { handlePasswordResetComplete } from "../../../../../src/server/account/password-reset-route-handlers";
import { after } from "next/server";
import { observeTrustedNetwork } from "../../../../../src/server/security/trusted-network";
import { securityEventSink } from "../../../../../src/server/security/security-event-service";
import { classifyAuthResult } from "../../../../../src/server/security/auth-security-events";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(request: Request): Promise<Response> {
  const rawBody = await request.text();
  const network = observeTrustedNetwork(request.headers);
  const result = await handlePasswordResetComplete({
    contentType: request.headers.get("content-type"),
    originHeader: request.headers.get("origin"),
    rawBody,
  });

  /* SEC-1: durable, pseudonymous evidence, written after the response. */
  securityEventSink(network, (task) => after(task))(
    classifyAuthResult("PASSWORD_RESET_COMPLETE", result),
  );

  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { ...result.headers },
  });
}
