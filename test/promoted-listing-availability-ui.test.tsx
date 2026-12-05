/**
 * Phase 1.46E — how commercial unavailability (Contract §20.4) is presented.
 *
 * The Promoter sees "Unavailable — seller action required", never which figure
 * exceeds which; the Buyer's Listing page shows "Unavailable" with no reason
 * that names wholesale or commission (those codes are not public-safe).
 */

import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { publicSafeBlockingReasons } from "../src/contracts/marketplace/listing-source";
import { SELLER_ACTION_REQUIRED_TEXT, blockerText } from "../app/promote/promoted-listing-submission";

(globalThis as { React?: typeof React }).React = React;

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));

const listing = (over: Record<string, unknown> = {}) => ({
  listingRef: "lst_REF",
  storefrontHandle: "shop",
  lifecycle: "ACTIVE",
  sourceRecordVersion: "2",
  blockers: [] as string[],
  sellerActionRequired: false,
  economics: { ok: true as const, priceMinorUnits: 4_000, promoterCommissionMinorUnits: 360, currency: "USD" },
  upcomingPromotion: null,
  buyerPath: "/listings/x",
  ...over,
});

describe("Phase 1.46E — commercial unavailability presentation", () => {
  it("every §20.4 code reads as 'seller action required' to the Promoter", () => {
    for (const code of ["COMMISSION_EXCEEDS_WHOLESALE", "WHOLESALE_NEGATIVE", "COMMERCIALLY_UNAVAILABLE"]) {
      expect(blockerText(code)).toBe(SELLER_ACTION_REQUIRED_TEXT);
    }
    expect(blockerText("TERMS_NOT_ACCEPTED")).toBe("terms not accepted");
  });

  it("the Promoter panel marks the Listing Unavailable, once, with no figure or conflict wording", async () => {
    const { PromotedListingPanel } = await import("../app/promote/promoted-listing-panel");
    const html = renderToStaticMarkup(
      React.createElement(PromotedListingPanel, {
        productRef: "prd_REF",
        storefrontHandles: [],
        canCreate: false,
        listings: [
          listing({
            blockers: ["COMMISSION_EXCEEDS_WHOLESALE", "COMMERCIALLY_UNAVAILABLE"],
            sellerActionRequired: true,
            economics: { ok: false as const, blocker: "COMMISSION_EXCEEDS_WHOLESALE" },
          }),
        ],
      }),
    );
    expect(html).toContain("Unavailable");
    expect(html).toContain("seller needs to revise");
    expect(html.match(/unavailable — seller action required/g)?.length).toBe(2); /* economics line + one de-duplicated blocker */
    expect(html).not.toMatch(/wholesale|exceeds|commercially unavailable/i);
  });

  it("an available Listing shows no Unavailable marker", async () => {
    const { PromotedListingPanel } = await import("../app/promote/promoted-listing-panel");
    const html = renderToStaticMarkup(
      React.createElement(PromotedListingPanel, { productRef: "prd_REF", storefrontHandles: [], canCreate: false, listings: [listing()] }),
    );
    expect(html).not.toContain("Unavailable");
  });

  it("no §20.4 code is public-safe: a Buyer is never shown one", () => {
    expect(
      publicSafeBlockingReasons(["COMMISSION_EXCEEDS_WHOLESALE", "WHOLESALE_NEGATIVE", "COMMERCIALLY_UNAVAILABLE"]),
    ).toEqual([]);
  });
});
