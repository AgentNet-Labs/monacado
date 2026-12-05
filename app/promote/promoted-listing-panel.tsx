"use client";

/**
 * "Your listing" — the Promoter's own promoted Listings for one Product
 * (Phase 1.46).
 *
 * Shown on `/promote/{productRef}` while the Promoter's authorization for the
 * Product is APPROVED. Place the Product in a Storefront the Promoter controls (a
 * DRAFT); see the Seller-defined price it sells at and the Promoter's commission
 * under the Seller terms in force; see every blocker; Activate at the version
 * shown; Withdraw; and, once ACTIVE, the buyer link.
 *
 * Phase 1.46C (G1-D1): there is no price input. A Promoter has no pricing
 * authority; the Listing sells at the Seller's price.
 *
 * Everything shown is the server's: after each act the page re-renders and the
 * state is read again. No Seller proceeds, no wholesale figure, and no Listing
 * copy fields — the Listing presents the Product as it is.
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatRetailPrice } from "../account/account-home-copy";
import {
  blockerText,
  submitCreatePromotedListing,
  submitPromotedListingActivation,
  submitPromotedListingWithdrawal,
  type PromotedListingOutcome,
} from "./promoted-listing-submission";

type PriceView =
  | { ok: true; priceMinorUnits: number; promoterCommissionMinorUnits: number; currency: string }
  | { ok: false; blocker: string };

export interface PanelListing {
  listingRef: string;
  storefrontHandle: string;
  lifecycle: string;
  sourceRecordVersion: string;
  blockers: string[];
  /** Phase 1.46E — commercially unavailable until the Seller revises (§20.4). */
  sellerActionRequired: boolean;
  economics: PriceView | null;
  upcomingPromotion: { effectiveFrom: string; economics: PriceView | null } | null;
  buyerPath: string | null;
}

function Economics({ view }: { view: PriceView | null }) {
  if (view === null) return <p className="auth-hint">No Seller terms are in force, so there is no price to show.</p>;
  if (!view.ok) return <p className="auth-hint">{`Not sellable under the Seller's current terms: ${blockerText(view.blocker)}.`}</p>;
  return (
    <dl className="account-details">
      <dt>Price (set by the seller)</dt>
      <dd>{formatRetailPrice(view.priceMinorUnits, view.currency)}</dd>
      <dt>Your commission per sale</dt>
      <dd>{formatRetailPrice(view.promoterCommissionMinorUnits, view.currency)}</dd>
    </dl>
  );
}

function useAct() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ message: string; blockers: string[] } | undefined>(undefined);
  async function run(act: () => Promise<PromotedListingOutcome>) {
    if (pending) return;
    setPending(true);
    setError(undefined);
    const result = await act();
    if (result.outcome === "done") router.refresh();
    else setError({ message: result.message, blockers: result.blockers });
    setPending(false);
  }
  const errorView =
    error === undefined ? null : (
      <div className="auth-error" role="alert">
        <p>{error.message}</p>
        {error.blockers.length > 0 ? (
          <ul>
            {error.blockers.map((b) => (
              <li key={b}>{blockerText(b)}</li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  return { pending, run, errorView };
}

function ListingRow({ listing }: { listing: PanelListing }) {
  const { pending, run, errorView } = useAct();
  const terminal = listing.lifecycle !== "DRAFT" && listing.lifecycle !== "ACTIVE";

  return (
    <li className="promote-listing">
      <p>
        <strong>{listing.storefrontHandle}</strong>
        {` — ${listing.lifecycle.toLowerCase()}`}
      </p>
      {listing.sellerActionRequired ? (
        <p className="auth-hint">
          <strong>Unavailable</strong>
          {" — the seller needs to revise their terms before buyers can purchase this listing."}
        </p>
      ) : null}
      {listing.buyerPath !== null ? (
        <p className="auth-hint">
          {"Buyer link: "}
          <a href={listing.buyerPath}>{listing.buyerPath}</a>
        </p>
      ) : null}
      <Economics view={listing.economics} />
      {listing.upcomingPromotion !== null ? (
        <>
          <p className="auth-hint">{`From ${listing.upcomingPromotion.effectiveFrom} a scheduled promotion applies:`}</p>
          <Economics view={listing.upcomingPromotion.economics} />
        </>
      ) : null}
      {listing.blockers.length > 0 ? (
        <>
          <p className="auth-hint">{listing.lifecycle === "DRAFT" ? "Before it can go live:" : "Not purchasable right now:"}</p>
          <ul>
            {Array.from(new Set(listing.blockers.map(blockerText))).map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </>
      ) : null}
      {errorView}
      {listing.lifecycle === "DRAFT" ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => void run(() => submitPromotedListingActivation(listing.listingRef, listing.sourceRecordVersion))}
        >
          Activate
        </button>
      ) : null}{" "}
      {!terminal ? (
        <button type="button" disabled={pending} onClick={() => void run(() => submitPromotedListingWithdrawal(listing.listingRef))}>
          Withdraw
        </button>
      ) : null}
    </li>
  );
}

export function PromotedListingPanel({
  productRef,
  storefrontHandles,
  listings,
  canCreate,
}: {
  productRef: string;
  storefrontHandles: string[];
  listings: PanelListing[];
  /** The viewer's authorization is APPROVED. */
  canCreate: boolean;
}) {
  const { pending, run, errorView } = useAct();
  const [storefrontHandle, setStorefrontHandle] = useState(storefrontHandles[0] ?? "");

  return (
    <>
      <h2>Your listing</h2>
      {listings.length > 0 ? (
        <ul className="promote-listings">
          {listings.map((l) => (
            <ListingRow key={l.listingRef} listing={l} />
          ))}
        </ul>
      ) : (
        <p className="auth-hint">You haven&apos;t listed this product yet.</p>
      )}
      {canCreate && storefrontHandles.length > 0 ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => submitCreatePromotedListing(productRef, { storefrontHandle }));
          }}
        >
          {errorView}
          <label>
            {"Storefront "}
            <select value={storefrontHandle} onChange={(e) => setStorefrontHandle(e.target.value)}>
              {storefrontHandles.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
          </label>{" "}
          <button type="submit" disabled={pending || storefrontHandle === ""}>
            Create draft listing
          </button>
        </form>
      ) : canCreate ? (
        <p className="auth-hint">Open a storefront from your account to list this product.</p>
      ) : null}
    </>
  );
}
