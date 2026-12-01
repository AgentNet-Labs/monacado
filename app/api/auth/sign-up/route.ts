/**
 * POST /api/auth/sign-up — create an Account (Phase 1.27).
 *
 * The counterpart to `/api/auth/sign-in`, and the first endpoint in the
 * repository that brings an Account into existence over HTTP. Until now
 * `createAccount` was reachable only from tests and `scripts/db-check.ts`.
 *
 * **`POST` only**, for the reason sign-in gives and one of its own. A `GET` that
 * accepted a password would put it in the query string, the access log, the
 * referrer header, and browser history. A `GET` that *created* something would
 * additionally be fired by every prefetcher and link-scanner that saw it. Next
 * answers 405 for a method a route does not export, so the absence of the other
 * handlers is the enforcement.
 *
 * Uniform answers, the deliberate absence of a session cookie, and the reason
 * there is no attempt budget here are all argued in `sign-up-route-handler.ts`.
 */

import { after } from "next/server";
import { handleSignUpRequest } from "../../../../src/server/account/sign-up-route-handler";
import { observeTrustedNetwork } from "../../../../src/server/security/trusted-network";
import { securityEventSink } from "../../../../src/server/security/security-event-service";
import { classifyAuthResult, submittedEmailOf } from "../../../../src/server/security/auth-security-events";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(request: Request): Promise<Response> {
  const rawBody = await request.text();
  const network = observeTrustedNetwork(request.headers);
  const result = await handleSignUpRequest(
    {
      contentType: request.headers.get("content-type"),
      originHeader: request.headers.get("origin"),
      rawBody,
      /* SEC-1: trusted only on Vercel and only when configured; see the module. */
      network,
    },
    /* SEC-1: verification mail runs after the response, on every branch. */
    { defer: (task) => after(task) },
  );

  /* SEC-1: durable, pseudonymous evidence, written after the response. */
  securityEventSink(network, (task) => after(task))(
    classifyAuthResult("SIGN_UP", result, { subjectEmail: submittedEmailOf(rawBody), network }),
  );

  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { ...result.headers },
  });
}
