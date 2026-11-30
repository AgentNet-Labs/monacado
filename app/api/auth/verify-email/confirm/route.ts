/**
 * POST /api/auth/verify-email/confirm — consume an account verification token
 * (SEC-1). The emailed link only displays a page; this explicit POST is the
 * only thing that verifies. POST only: Next answers 405 for any other method,
 * so a GET, HEAD, or prefetch of this path cannot verify anything either.
 */

import { handleAccountVerificationConfirmRequest } from "../../../../../src/server/account/account-verification-route-handler";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(request: Request): Promise<Response> {
  const result = await handleAccountVerificationConfirmRequest({
    contentType: request.headers.get("content-type"),
    originHeader: request.headers.get("origin"),
    rawBody: await request.text(),
  });

  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { ...result.headers },
  });
}
