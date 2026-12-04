/**
 * POST /api/promoted-listings/{listingRef}/price — RETIRED in Phase 1.46C: a
 * Promoter has no pricing authority (G1-D1). Always refuses with
 * `PROMOTER_PRICING_NOT_PERMITTED` after origin and session checks.
 *
 * `POST` only; Next answers 405 for every method not exported. Everything else
 * is argued in `promoted-listing-route-handler.ts`.
 */

import { handleSetPromotedListingPriceRequest } from "../../../../../src/server/marketplace/promoted-listing-route-handler";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(
  request: Request,
  context: { params: Promise<{ listingRef: string }> },
): Promise<Response> {
  const { listingRef } = await context.params;
  const result = await handleSetPromotedListingPriceRequest({
    listingRef,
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
