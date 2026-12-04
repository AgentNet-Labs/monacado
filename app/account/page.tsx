/**
 * `/account` — the authenticated account home (Phase 1.25; Phase 1.29).
 *
 * Phase 1.25 made this the smallest page that proves a session exists. Phase
 * 1.29 makes it useful to the person who just registered to sell or promote: who
 * they are signed in as, whether their address is verified, and the one step
 * they can take next — starting Seller and/or Promoter setup. Phase 1.30 adds
 * the step after that: opening a private draft Storefront, and seeing it; Phase
 * 1.31 lets its owner edit that draft's name, tagline, and summary; Phase 1.32
 * lets a Seller add private draft Products, which are not listed or for sale;
 * Phase 1.34 lets a Seller put one of those Products into one of their
 * Storefronts as a private draft placement — no price, not live, not for sale;
 * Phase 1.35 lets them take that draft placement back out again; Phase 1.36
 * lets them say what it would cost — a price on a draft, which is still not
 * live and still not for sale.
 *
 * It is still deliberately **not** a dashboard or a settings screen. Nothing
 * here edits the account, changes a password, lists sessions, or changes a
 * Storefront's handle. Phase 1.46A adds the participant's OWN activation
 * prerequisites — its setup checklist, Marketplace Policy acceptance, a support
 * email verification request, and submission for review — and shows, without
 * any control over it, Monacado's review decision. (The 1.46A payment-setup
 * step was removed by the 1.46A Revision, Governance G1-14.)
 *
 * ## The guard is here, in the page that renders the content
 *
 * Not in `middleware.ts`, which still does not exist. A matcher is a second
 * statement of which paths are protected, kept in a different file from the
 * thing it protects, and the failure mode is a route added later that nobody
 * adds to the list. A page that resolves the session before it renders cannot be
 * forgotten, because forgetting it means the page has no session to render from.
 *
 * The redirect happens during render, so no protected content is ever in the
 * document for an unauthenticated visitor — not briefly, not in a payload the
 * browser discards. `resolvePageSession` returns `undefined` for an expired,
 * revoked, or since-disabled session exactly as it does for no cookie at all, so
 * a stale cookie lands on `/sign-in` like any other signed-out visitor.
 *
 * ## What is shown, and what is not
 *
 * Name, email, and verification status are read server-side on every render
 * from the account the session resolved to (`readAccountHome`); none of them is
 * carried in the session. No internal identifier — account, session,
 * participant, role, Storefront, or Product — is ever handed to this page, so none can be
 * rendered.
 *
 * An unverified address is shown plainly and blocks nothing here. Verification
 * gates going live, which is enforced where going live happens, not on setup.
 */

import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { resolvePageSession } from "../../src/server/account/page-session";
import { readAccountHome } from "../../src/server/account/account-home";
import {
  EMAIL_UNVERIFIED_LABEL,
  EMAIL_UNVERIFIED_NOTE,
  EMAIL_VERIFIED_LABEL,
  PARTICIPANT_STATUS_LABELS,
  ROLE_LABELS,
  ROLE_STATUS_LABELS,
  STOREFRONT_INTRO,
  STOREFRONT_LIFECYCLE_LABELS,
  STOREFRONT_UPGRADE_NOTE,
  STOREFRONT_VISIBILITY_LABELS,
  AVAILABILITY_LABELS,
  DELIVERY_MODE_LABELS,
  PRODUCT_LIFECYCLE_LABELS,
  PRODUCT_NOT_LISTED,
  formatActivationBlocker,
  PRODUCT_INTRO,
  RESALE_AVAILABILITY_HINT,
  formatResaleAvailability,
  PROMOTION_SELLER_HEADING,
  OFFER_HEADING,
  OFFER_NOTE,
  PROMOTION_SELLER_NOTE,
  PROMOTION_PROMOTER_HEADING,
  PROMOTION_PROMOTER_INTRO,
  PROMOTION_CATALOG_LINK_LABEL,
  MNAME_LABEL,
  MNAME_MISSING,
  MNAME_NOTE,
  formatPromotionRequestRefusals,
  PLACEMENT_DRAFT_STATUS,
  PLACEMENT_NEEDS_PRODUCT,
  PLACEMENT_NEEDS_STOREFRONT,
  PLACEMENT_WITHDRAW_NOTE,
  PLACEMENT_PRICE_NONE,
  PRODUCT_COMPLETENESS_LABELS,
  SHIPPING_POLICY_LABELS,
  SHIPPING_POLICY_NONE,
  formatCompletenessGaps,
  formatRetailPrice,
  READINESS_HEADING,
  READINESS_INTRO,
  ACTIVATION_STAGE_LABELS,
  ACTIVATION_STAGE_GUIDANCE,
  ACTIVATION_OUTSTANDING_HEADING,
  SUPPORT_EMAIL_APPROVAL_NOTE,
  ACTIVATION_OUTSTANDING_LABELS,
  formatLatestDecision,
} from "./account-home-copy";
import { OnboardingForm } from "./onboarding-form";
import { PlacementForm } from "./placement-form";
import { PlacementPriceForm } from "./placement-price-form";
import { PlacementWithdrawButton } from "./placement-withdraw-button";
import { ProductForm } from "./product-form";
import { ProductRevisionForm } from "./product-revision-form";
import { ProductActivateButton } from "./product-activate-button";
import { ProductResaleAvailabilityControls } from "./product-resale-availability-controls";
import { PromotionAuthorizationSellerControls } from "./promotion-authorization-seller-controls";
import { OfferSellerControls } from "./offer-seller-controls";
import { PromotionAuthorizationPromoterSection } from "./promotion-authorization-promoter-section";
import { StorefrontForm } from "./storefront-form";
import { StorefrontPresentationForm } from "./storefront-presentation-form";
import { StorefrontGoLiveButton } from "./storefront-go-live-button";
import { SignOutButton } from "./sign-out-button";
import {
  PolicyAcceptanceControl,
  ProfileChecklistForm,
  SubmitForReviewButton,
  SupportContactControl,
} from "./participant-readiness-controls";
import { SIGN_OUT_DESTINATION } from "./sign-out-submission";
/* Server-side only: the exact minor-unit <-> decimal conversion, used here to
   pre-fill the editor with the price already stored. The page is a server
   component, so the zod contracts it reaches for never ship to the browser. */
import { formatRetailAmount } from "../../src/contracts/marketplace/retail-amount";

/* This page reads a cookie. A cached render would be somebody else's session. */
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AccountPage() {
  const session = await resolvePageSession((await headers()).get("cookie"));
  if (session === undefined) redirect(SIGN_OUT_DESTINATION);

  /* The session resolved, but the account can still have gone in between. That
     is a signed-out visitor, not an error page. */
  const home = await readAccountHome(session.accountId, { now: new Date().toISOString() });
  if (home === undefined) redirect(SIGN_OUT_DESTINATION);

  const marketplace = home.marketplace;
  const setupRoles = (marketplace?.roles ?? []).filter((r) => r.role !== "BUYER");

  return (
    <main className="auth-main">
      <div className="auth-card">
        <h1>Monacado</h1>
        <p className="auth-signed-in">You are signed in.</p>

        <dl className="account-details">
          <dt>Name</dt>
          <dd>{home.name}</dd>
          <dt>Email</dt>
          <dd>{home.email}</dd>
          <dt>Email status</dt>
          <dd>{home.emailVerified ? EMAIL_VERIFIED_LABEL : EMAIL_UNVERIFIED_LABEL}</dd>
        </dl>
        {home.emailVerified ? null : <p className="auth-hint account-note">{EMAIL_UNVERIFIED_NOTE}</p>}

        <section className="account-section" aria-labelledby="account-marketplace-heading">
          <h2 id="account-marketplace-heading">Sell or promote on Monacado</h2>

          {setupRoles.length === 0 ? (
            <p className="auth-status">
              Set up as a Seller, a Promoter, or both. Setup is private — nothing is public
              until your setup is complete and approved.
            </p>
          ) : (
            <>
              <p className="auth-status">
                {/* Phase 1.46A completion: the stage reads the latest decision too,
                    so a rejection (status still UNDER_REVIEW) is not shown as
                    "under review". */}
                Marketplace status:{" "}
                {home.readiness !== null
                  ? ACTIVATION_STAGE_LABELS[home.readiness.progress.stage]
                  : PARTICIPANT_STATUS_LABELS[marketplace!.status]}
              </p>
              {/* Phase 1.43 — the participant's own mName: what other
                  participants see in place of the name and email above.
                  Monacado-assigned; there is no control to change it. */}
              <p className="auth-status">
                {`${MNAME_LABEL}: `}
                <span className="account-mname">{marketplace!.mName ?? MNAME_MISSING}</span>
              </p>
              <p className="auth-hint">{MNAME_NOTE}</p>
              <ul className="account-roles">
                {setupRoles.map((r) => (
                  <li key={r.role}>
                    {ROLE_LABELS[r.role]} — {ROLE_STATUS_LABELS[r.status]}
                  </li>
                ))}
              </ul>
            </>
          )}

          {home.setupRolesAvailable.length > 0 ? (
            <OnboardingForm
              available={home.setupRolesAvailable}
              submitLabel={setupRoles.length === 0 ? "Start setup" : "Add to setup"}
            />
          ) : null}
        </section>

        {/* Phase 1.46A — the activation prerequisites. The participant acts on
            the first three and submits; the review is Monacado's, so it is
            shown, never controlled. */}
        {home.readiness !== null ? (
          <section className="account-section" aria-labelledby="account-readiness-heading">
            <h2 id="account-readiness-heading">{READINESS_HEADING}</h2>
            <p className="auth-status">{READINESS_INTRO}</p>
            <p className="auth-status account-readiness-stage">
              {ACTIVATION_STAGE_LABELS[home.readiness.progress.stage]}
            </p>
            <p className="auth-hint">{ACTIVATION_STAGE_GUIDANCE[home.readiness.progress.stage]}</p>
            {home.readiness.progress.outstanding.length > 0 ? (
              <div className="account-readiness-outstanding">
                <p className="auth-hint">{ACTIVATION_OUTSTANDING_HEADING}</p>
                <ul>
                  {home.readiness.progress.outstanding.map((item) => (
                    <li key={item}>{ACTIVATION_OUTSTANDING_LABELS[item]}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            <h3>1. Setup checklist</h3>
            {home.readiness.canEditProfile ? (
              <ProfileChecklistForm
                sections={home.readiness.sections}
                emailVerified={home.emailVerified}
                profileComplete={home.readiness.profileComplete}
              />
            ) : null}
            <h3>2. Marketplace Policy</h3>
            <PolicyAcceptanceControl policy={home.readiness.policy} canAccept={home.readiness.canAcceptPolicy} />
            <h3>3. Support email</h3>
            <SupportContactControl
              verified={home.readiness.supportContactVerified}
              canRequest={home.readiness.canRequestVerification}
            />
            <h3>4. Review</h3>
            {home.readiness.latestActivation !== null ? (
              <p className="auth-hint">{formatLatestDecision(home.readiness.latestActivation)}</p>
            ) : null}
            {home.readiness.canSubmit && home.readiness.progress.outstanding.includes("SUPPORT_EMAIL_UNVERIFIED") ? (
              <p className="auth-hint">{SUPPORT_EMAIL_APPROVAL_NOTE}</p>
            ) : null}
            {home.readiness.canSubmit ? <SubmitForReviewButton /> : null}
          </section>
        ) : null}

        {home.storefronts.length > 0 || home.canCreateStorefront ? (
          <section className="account-section" aria-labelledby="account-storefront-heading">
            <h2 id="account-storefront-heading">Storefront</h2>
            {home.storefronts.length === 0 ? (
              <p className="auth-status">{STOREFRONT_INTRO}</p>
            ) : (
              <ul className="account-storefronts">
                {home.storefronts.map((s) => (
                  <li key={s.publicHandle}>
                    <span className="account-storefront-name">{s.displayName}</span>
                    {` — ${STOREFRONT_LIFECYCLE_LABELS[s.lifecycle]} · ${STOREFRONT_VISIBILITY_LABELS[s.visibility]}`}
                    <br />
                    <span className="auth-hint">{`Handle: ${s.publicHandle}`}</span>
                    {s.tagline !== null ? (
                      <p className="account-storefront-tagline">{s.tagline}</p>
                    ) : null}
                    {s.summary !== null ? (
                      <p className="account-storefront-summary">{s.summary}</p>
                    ) : null}
                    {/* Phase 1.31: the presentation editor. The handle is shown
                        inside it and is not editable. */}
                    {s.canEditPresentation ? (
                      <details className="account-storefront-edit">
                        <summary>Edit storefront details</summary>
                        <StorefrontPresentationForm
                          publicHandle={s.publicHandle}
                          displayName={s.displayName}
                          tagline={s.tagline}
                          summary={s.summary}
                        />
                      </details>
                    ) : null}
                    {/* Phase 1.46: ACTIVE and PUBLIC, decided by the domain. */}
                    {s.canGoLive ? <StorefrontGoLiveButton publicHandle={s.publicHandle} /> : null}
                  </li>
                ))}
              </ul>
            )}
            {/* A participant may own several Storefronts. The form appears while
                the allowance has room — the included one today — and the note
                once it is used. No upgrade path is offered here yet. */}
            {home.canCreateStorefront ? <StorefrontForm /> : null}
            {home.storefrontUpgradeRequired ? (
              <p className="auth-hint">{STOREFRONT_UPGRADE_NOTE}</p>
            ) : null}
          </section>
        ) : null}

        {home.products.length > 0 || home.canCreateProduct ? (
          <section className="account-section" aria-labelledby="account-product-heading">
            <h2 id="account-product-heading">Products</h2>
            <p className="auth-status">{PRODUCT_INTRO}</p>
            {home.products.length > 0 ? (
              <ul className="account-products">
                {home.products.map((product, i) => (
                  /* No identifier reaches this page, so position keys the list;
                     it is re-rendered whole on every change. */
                  <li key={i}>
                    <span className="account-storefront-name">{product.name}</span>
                    {/* Phase 1.39 — the derived lifecycle. ACTIVE is eligibility to
                        sell, never a listing: nothing here is for sale yet. */}
                    {` — ${PRODUCT_LIFECYCLE_LABELS[product.lifecycle]} · ${PRODUCT_NOT_LISTED}`}
                    <br />
                    <span className="auth-hint">
                      {[
                        product.deliveryMode !== null ? DELIVERY_MODE_LABELS[product.deliveryMode] : null,
                        /* Phase 1.38 — the shipping decision, for a shipped
                           Product only. None is shown as none, never as free. */
                        product.deliveryMode === "PHYSICAL"
                          ? product.shippingPolicy === null
                            ? SHIPPING_POLICY_NONE
                            : product.shippingPolicy.method === "FREE"
                              ? SHIPPING_POLICY_LABELS.FREE
                              : `Shipping ${formatRetailPrice(
                                  product.shippingPolicy.amountMinorUnits,
                                  product.shippingPolicy.currency,
                                )}`
                          : null,
                        AVAILABILITY_LABELS[product.generalAvailabilityState],
                      ]
                        .filter((part) => part !== null)
                        .join(" · ")}
                    </span>
                    {product.description !== null ? (
                      <p className="account-storefront-summary">{product.description}</p>
                    ) : null}
                    {/* Phase 1.38 — content completeness (PRODUCT_COMPLETENESS_V1).
                        Not the lifecycle, which the badge above shows. */}
                    <p className="auth-hint">
                      {product.completeness.complete
                        ? PRODUCT_COMPLETENESS_LABELS.complete
                        : `${PRODUCT_COMPLETENESS_LABELS.incomplete} · ${formatCompletenessGaps(
                            product.completeness.missing,
                          )}`}
                    </p>
                    {/* Phase 1.39 — explicit activation, offered only where the
                        server found it permissible; otherwise the first thing in
                        the way. INCOMPLETE is already explained by the line above. */}
                    {home.canCreateProduct && product.lifecycle === "COMPLETE" && product.activationBlockers.length === 0 ? (
                      <ProductActivateButton
                        productRef={product.productRef}
                        revisionToken={product.revisionToken}
                      />
                    ) : (product.lifecycle === "COMPLETE" || product.lifecycle === "SUSPENDED") &&
                      product.activationBlockers.length > 0 ? (
                      <p className="auth-hint">{formatActivationBlocker(product.activationBlockers)}</p>
                    ) : null}
                    {/* Phase 1.40 — the Seller's resale choice: its own line, never
                        merged into the lifecycle badge, and never shown as resale
                        when the Product is not active. */}
                    <p className="auth-hint">
                      {formatResaleAvailability(product.resaleAvailability, product.resaleEffective)}
                    </p>
                    {home.canCreateProduct ? (
                      <>
                        <p className="auth-hint">{RESALE_AVAILABILITY_HINT}</p>
                        <ProductResaleAvailabilityControls
                          productRef={product.productRef}
                          current={product.resaleAvailability}
                          options={product.resaleOptions}
                        />
                      </>
                    ) : null}
                    {/* Phase 1.41 — Promoter-specific permission, its own axis:
                        shown whatever the lifecycle or resale state, and never
                        as anything being for sale. Seller authority decides. */}
                    {product.promotionAuthorizations.length > 0 ? (
                      <div className="account-promotion">
                        <p className="auth-hint">{`${PROMOTION_SELLER_HEADING} · ${PROMOTION_SELLER_NOTE}`}</p>
                        <PromotionAuthorizationSellerControls
                          productRef={product.productRef}
                          authorizations={product.promotionAuthorizations}
                        />
                      </div>
                    ) : null}
                    {/* Phase 1.42 — the Seller's Offer: commercial authority for
                        promoted resale, its own axis. These controls and the
                        Seller's proceeds are the Seller's alone; Promoters see
                        the standard terms and any promotion, never the
                        proceeds, in the Promotable Catalog (Phase 1.43, 1.44).
                        Nothing here is listed. */}
                    {product.offer.offer !== null || product.offer.canCreate ? (
                      <div className="account-promotion">
                        <p className="auth-hint">{`${OFFER_HEADING} · ${OFFER_NOTE}`}</p>
                        <OfferSellerControls productRef={product.productRef} offer={product.offer} />
                      </div>
                    ) : null}
                    {home.canCreateProduct ? (
                      <ProductRevisionForm
                        productRef={product.productRef}
                        revisionToken={product.revisionToken}
                        fieldIdPrefix={`product-${i}`}
                        name={product.name}
                        description={product.description}
                        deliveryMode={product.deliveryMode}
                        shippingPolicy={product.shippingPolicy}
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            {home.canCreateProduct ? (
              <details className="account-storefront-edit" open={home.products.length === 0}>
                <summary>Add a product</summary>
                <ProductForm />
              </details>
            ) : null}
          </section>
        ) : null}

        {/* Phase 1.41 — the Promoter's own requests. Phase 1.43 adds the
            promotable catalog as the discovery entry point; a reference the
            Seller shared still works here. */}
        {home.promoter !== null ? (
          <section className="account-section" aria-labelledby="account-promotion-heading">
            <h2 id="account-promotion-heading">{PROMOTION_PROMOTER_HEADING}</h2>
            <p className="auth-status">{PROMOTION_PROMOTER_INTRO}</p>
            <p className="auth-status">
              <Link href="/promote">{PROMOTION_CATALOG_LINK_LABEL}</Link>
            </p>
            {home.promoter.canRequest ? null : (
              <p className="auth-hint">{formatPromotionRequestRefusals(home.promoter.requestRefusals)}</p>
            )}
            <PromotionAuthorizationPromoterSection
              canRequest={home.promoter.canRequest}
              authorizations={home.promoter.authorizations}
            />
          </section>
        ) : null}

        {/* Phase 1.34 — placements. Shown to a Seller who has either side of the
            act, so a person who has done half of it learns what the other half
            is rather than seeing nothing. */}
        {home.canCreateProduct && (home.products.length > 0 || home.storefronts.length > 0) ? (
          <section className="account-section" aria-labelledby="account-placement-heading">
            <h2 id="account-placement-heading">Add product to storefront</h2>

            {home.placements.length > 0 ? (
              <ul className="account-placements">
                {home.placements.map((placement, i) => (
                  /* No identifier reaches this page, so position keys the list;
                     it is re-rendered whole on every change. */
                  <li key={i}>
                    <span className="account-storefront-name">{placement.productName}</span>
                    {` in ${placement.storefrontDisplayName} — ${PLACEMENT_DRAFT_STATUS}`}
                    <br />
                    <span className="auth-hint">{`Storefront: ${placement.storefrontHandle}`}</span>
                    <br />
                    {/* Phase 1.36: the placement's own price, or the plain fact
                        that it has none. Stated beside the draft status rather
                        than instead of it — a priced draft is still a draft, and
                        the status line is what says so. */}
                    <span className="auth-hint account-placement-price-current">
                      {placement.retail === null
                        ? PLACEMENT_PRICE_NONE
                        : formatRetailPrice(
                            placement.retail.amountMinorUnits,
                            placement.retail.currency,
                          )}
                    </span>
                    {/* Phase 1.35: withdrawal, and Phase 1.36: pricing. Both are
                        offered only for the one state self-service governs. A
                        DRAFT placement is private, so neither act reaches a
                        buyer — which is why the note beside the withdrawal says
                        what survives, and the one inside the price editor says
                        what pricing does not do. */}
                    {placement.lifecycle === "DRAFT" ? (
                      <>
                        <PlacementPriceForm
                          listingRef={placement.listingRef}
                          fieldId={`placement-price-${i}`}
                          currentAmount={
                            placement.retail === null
                              ? ""
                              : formatRetailAmount({
                                  retailPriceMinorUnits: placement.retail.amountMinorUnits,
                                  retailPriceCurrency: placement.retail.currency,
                                })
                          }
                        />
                        <p className="auth-hint account-placement-note">
                          {PLACEMENT_WITHDRAW_NOTE}
                        </p>
                        <PlacementWithdrawButton listingRef={placement.listingRef} />
                      </>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}

            {/* The form only when both sides exist; otherwise the one sentence
                that names the missing half. Neither branch offers a shortcut
                into another flow — the controls for both are already on this
                page. */}
            {home.canPlaceListing ? (
              <PlacementForm
                products={home.products.map((product) => ({
                  value: product.productRef,
                  label: product.name,
                }))}
                storefronts={home.storefronts
                  .filter((storefront) => storefront.canPlaceProduct)
                  .map((storefront) => ({
                    value: storefront.publicHandle,
                    label: storefront.displayName,
                  }))}
              />
            ) : home.products.length === 0 ? (
              <p className="auth-status">{PLACEMENT_NEEDS_PRODUCT}</p>
            ) : (
              <p className="auth-status">{PLACEMENT_NEEDS_STOREFRONT}</p>
            )}
          </section>
        ) : null}

        <SignOutButton />
      </div>
    </main>
  );
}
