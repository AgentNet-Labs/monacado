/**
 * `/account` presentation and the browser half of Seller/Promoter setup.
 *
 * NO DATABASE, NO NETWORK. The session resolver, the account-home reader,
 * request headers, and router are replaced so the page renders as it would for a
 * live session; what those readers return from real rows is proved by
 * `participant-onboarding.integration.test.ts`, and sign-out submission by
 * `auth-ui-submission.test.ts`.
 */

import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountHome } from "../src/server/account/account-home";

/* Vitest compiles JSX (the page's included) to `React.createElement` against a
   global `React`, where Next uses the automatic runtime. Provide it here rather
   than change the transform for every test. */
(globalThis as { React?: typeof React }).React = React;

const ACCOUNT_ID = "mon:acct:01TESTACCOUNTIDENTIFIER00";

const resolvePageSession = vi.fn();
const readAccountHome = vi.fn();
const redirect = vi.fn((to: string) => {
  throw new Error(`redirect:${to}`);
});

vi.mock("../src/server/account/page-session", () => ({ resolvePageSession }));
vi.mock("../src/server/account/account-home", () => ({ readAccountHome }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "monacado_session=opaque" }),
}));
vi.mock("next/navigation", () => ({
  redirect,
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
}));

const { default: AccountPage } = await import("../app/account/page");
const {
  ONBOARDING_CLOSED,
  ONBOARDING_ENDPOINT,
  ONBOARDING_FAILURE,
  ONBOARDING_NO_ROLE_CHOSEN,
  ONBOARDING_SIGNED_OUT,
  submitOnboarding,
} = await import("../app/account/onboarding-submission");
const {
  STOREFRONT_ENDPOINT,
  STOREFRONT_FAILURE,
  STOREFRONT_HANDLE_TAKEN,
  STOREFRONT_INVALID,
  STOREFRONT_UPGRADE_REQUIRED,
  STOREFRONT_NOT_ELIGIBLE,
  STOREFRONT_SIGNED_OUT,
  submitDraftStorefront,
} = await import("../app/account/storefront-submission");
const {
  PRESENTATION_CONFLICT,
  PRESENTATION_FAILURE,
  PRESENTATION_INVALID,
  PRESENTATION_NOT_EDITABLE,
  PRESENTATION_SIGNED_OUT,
  PRESENTATION_UNCHANGED,
  storefrontPresentationEndpoint,
  submitStorefrontPresentation,
} = await import("../app/account/storefront-presentation-submission");
const {
  PRICE_EMPTY,
  PRICE_FAILURE,
  PRICE_INVALID_AMOUNT,
  PRICE_NOT_AVAILABLE,
  PRICE_NOT_ELIGIBLE,
  PRICE_NOT_REPRICEABLE,
  PRICE_SIGNED_OUT,
  PRICE_UNCHANGED,
  placementPriceEndpoint,
  submitPlacementPrice,
} = await import("../app/account/placement-price-submission");
const {
  WITHDRAW_FAILURE,
  WITHDRAW_NOT_AVAILABLE,
  WITHDRAW_NOT_ELIGIBLE,
  WITHDRAW_NOT_WITHDRAWABLE,
  WITHDRAW_SIGNED_OUT,
  placementWithdrawEndpoint,
  submitPlacementWithdrawal,
} = await import("../app/account/placement-withdraw-submission");
const {
  PLACEMENT_ALREADY_EXISTS,
  PLACEMENT_ENDPOINT,
  PLACEMENT_FAILURE,
  PLACEMENT_INVALID,
  PLACEMENT_NOT_AVAILABLE,
  PLACEMENT_NOT_ELIGIBLE,
  PLACEMENT_SIGNED_OUT,
  submitPlacement,
} = await import("../app/account/placement-submission");
const {
  PRODUCT_ENDPOINT,
  PRODUCT_FAILURE,
  PRODUCT_INVALID,
  PRODUCT_NOT_ELIGIBLE,
  PRODUCT_SIGNED_OUT,
  submitDraftProduct,
} = await import("../app/account/product-submission");

/* Phase 1.40 — the default resale state of a Product that is not ACTIVE. */
const NOT_OFFERED_RESALE = {
  resaleAvailability: "NOT_OFFERED" as const,
  resaleEffective: false,
  resaleOptions: [{ target: "AVAILABLE" as const, refusal: "PRODUCT_NOT_ACTIVE" as const }],
};

const DRAFT_SELLER: AccountHome["marketplace"] = {
  status: "DRAFT",
  mName: "m7kx",
  roles: [{ role: "SELLER", status: "DRAFT" }],
  onboardingOpen: true,
};

function home(overrides: Partial<AccountHome> = {}): AccountHome {
  return {
    name: "Ada Seller",
    email: "ada@example.com",
    emailVerified: true,
    marketplace: null,
    setupRolesAvailable: ["SELLER", "PROMOTER"],
    storefronts: [],
    canCreateStorefront: false,
    storefrontUpgradeRequired: false,
    products: [],
    canCreateProduct: false,
    placements: [],
    canPlaceListing: false,
    promoter: null,
    readiness: null,
    ...overrides,
  };
}

async function renderSignedIn(value: AccountHome): Promise<string> {
  resolvePageSession.mockResolvedValue({ accountId: ACCOUNT_ID });
  readAccountHome.mockResolvedValue(value);
  return renderToStaticMarkup(await AccountPage());
}

describe("/account presentation", () => {
  beforeEach(() => {
    resolvePageSession.mockReset();
    readAccountHome.mockReset();
    redirect.mockClear();
  });

  it("shows name, email, and verified status, reads the home by the session's account, and hides the id", async () => {
    const html = await renderSignedIn(home());

    /* Phase 1.42 — the page passes the one instant its Offer states are derived at. */
    expect(readAccountHome).toHaveBeenCalledWith(ACCOUNT_ID, { now: expect.any(String) });
    expect(html).toContain("<h1>Monacado</h1>");
    expect(html).toContain("You are signed in.");
    expect(html).toContain("<dd>Ada Seller</dd>");
    expect(html).toContain("<dd>ada@example.com</dd>");
    expect(html).toContain("<dd>Verified</dd>");
    expect(html).not.toContain("Email not verified");
    expect(html).toContain("Sign out");
    expect(html).not.toContain(ACCOUNT_ID);
    expect(html).not.toContain("mon:acct:");
    expect(redirect).not.toHaveBeenCalled();
  });

  it("shows an unverified address plainly and still offers setup", async () => {
    const html = await renderSignedIn(home({ emailVerified: false }));

    expect(html).toContain("<dd>Email not verified</dd>");
    expect(html).toContain("must be verified before anything you set up can go live");
    expect(html).toContain("Start setup");
    expect(redirect).not.toHaveBeenCalled();
  });

  it("offers Seller and Promoter setup to an account that has not started", async () => {
    const html = await renderSignedIn(home());

    expect(html).toContain("Sell or promote on Monacado");
    expect(html).toContain('value="SELLER"');
    expect(html).toContain('value="PROMOTER"');
    expect(html).not.toContain('value="BUYER"');
    expect(html).toContain("Start setup");
  });

  it("shows setup in progress and offers only the role not yet started", async () => {
    const html = await renderSignedIn(
      home({
        marketplace: {
          status: "DRAFT",
          mName: "m7kx",
          roles: [{ role: "SELLER", status: "DRAFT" }],
          onboardingOpen: true,
        },
        setupRolesAvailable: ["PROMOTER"],
      }),
    );

    expect(html).toContain("Marketplace status: Setup in progress");
    expect(html).toContain("Seller — Setup in progress");
    expect(html).not.toContain('value="SELLER"');
    expect(html).toContain('value="PROMOTER"');
    expect(html).toContain("Add to setup");
  });

  it("offers no setup control once the participant is out of drafting", async () => {
    const html = await renderSignedIn(
      home({
        marketplace: {
          status: "UNDER_REVIEW",
          mName: "m7kx",
          roles: [{ role: "SELLER", status: "PENDING_ACTIVATION" }],
          onboardingOpen: false,
        },
        setupRolesAvailable: [],
      }),
    );

    expect(html).toContain("Marketplace status: Under review");
    expect(html).toContain("Seller — Awaiting approval");
    expect(html).not.toContain('value="PROMOTER"');
    expect(html).not.toContain("Add to setup");
    expect(html).toContain("Sign out");
  });

  it("offers a draft storefront to an eligible participant that has none", async () => {
    const html = await renderSignedIn(
      home({ marketplace: DRAFT_SELLER, setupRolesAvailable: ["PROMOTER"], canCreateStorefront: true }),
    );

    expect(html).toContain("<h2 id=\"account-storefront-heading\">Storefront</h2>");
    expect(html).toContain("Create a private draft storefront");
    expect(html).toContain('name="displayName"');
    expect(html).toContain('name="publicHandle"');
    expect(html).toContain("Create draft storefront");
  });

  it("shows the included draft by name, state, and handle, then says more need an upgrade", async () => {
    const html = await renderSignedIn(
      home({
        marketplace: DRAFT_SELLER,
        setupRolesAvailable: ["PROMOTER"],
        canCreateStorefront: false,
        storefrontUpgradeRequired: true,
        storefronts: [
          {
            displayName: "Ada's Workshop",
            tagline: "Small-batch ceramics",
            summary: "Made by hand in Leeds.",
            publicHandle: "ada-workshop",
            lifecycle: "DRAFT",
            visibility: "PRIVATE",
            canEditPresentation: true,
            canPlaceProduct: true,
            canGoLive: false,
          },
        ],
      }),
    );
    const text = html.replaceAll("<!-- -->", "");

    expect(text).toContain("Ada&#x27;s Workshop");
    expect(text).toContain(" — Draft · Private");
    expect(text).toContain("Handle: ada-workshop");
    expect(html).not.toContain('name="publicHandle"');
    expect(html).toContain("Additional storefronts require an upgrade.");
    expect(html).not.toContain("mon:");
  });

  it("offers Go live only where the page says the governor may try (Phase 1.46)", async () => {
    const storefront = {
      displayName: "Ada's Workshop",
      tagline: null,
      summary: null,
      publicHandle: "ada-workshop",
      lifecycle: "DRAFT" as const,
      visibility: "PRIVATE" as const,
      canEditPresentation: true,
      canPlaceProduct: true,
    };
    const offered = await renderSignedIn(
      home({ marketplace: DRAFT_SELLER, storefronts: [{ ...storefront, canGoLive: true }] }),
    );
    expect(offered).toMatch(/<button[^>]*>Go live<\/button>/);
    expect(offered).not.toContain("mon:");
    const withheld = await renderSignedIn(
      home({ marketplace: DRAFT_SELLER, storefronts: [{ ...storefront, canGoLive: false }] }),
    );
    expect(withheld).not.toContain(">Go live<");
  });

  it("shows tagline and summary, and an editor for name, tagline, and summary — never the handle", async () => {
    const html = await renderSignedIn(
      home({
        marketplace: DRAFT_SELLER,
        storefrontUpgradeRequired: true,
        storefronts: [
          {
            displayName: "Ada's Workshop",
            tagline: "Small-batch ceramics",
            summary: "Made by hand in Leeds.",
            publicHandle: "ada-workshop",
            lifecycle: "DRAFT",
            visibility: "PRIVATE",
            canEditPresentation: true,
            canPlaceProduct: true,
            canGoLive: false,
          },
        ],
      }),
    );
    const text = html.replaceAll("<!-- -->", "");

    expect(text).toContain("Small-batch ceramics");
    expect(text).toContain("Made by hand in Leeds.");
    expect(text).toContain("Edit storefront details");
    /* Prefilled from the current version. */
    expect(html).toMatch(/name="displayName"[^>]*value="Ada&#x27;s Workshop"/);
    expect(html).toMatch(/name="tagline"[^>]*value="Small-batch ceramics"/);
    expect(html).toContain('name="summary"');
    expect(text).toContain("Made by hand in Leeds.</textarea>");
    /* The handle is shown, and there is no field for it. */
    expect(text).toContain("Handle: ada-workshop. The handle can&#x27;t be changed yet.");
    expect(html).not.toContain('name="publicHandle"');
    expect(text).toContain("Leave one blank to remove it.");
    expect(html).not.toContain("mon:");
  });

  it("offers no editor when the page may not edit the Storefront", async () => {
    const html = await renderSignedIn(
      home({
        marketplace: DRAFT_SELLER,
        storefrontUpgradeRequired: true,
        storefronts: [
          {
            displayName: "Closed Shop",
            tagline: null,
            summary: null,
            publicHandle: "closed-shop",
            lifecycle: "CLOSED",
            visibility: "PRIVATE",
            canEditPresentation: false,
            canPlaceProduct: false,
            canGoLive: false,
          },
        ],
      }),
    );

    expect(html).toContain("Closed Shop");
    expect(html).not.toContain("Edit storefront details");
    expect(html).not.toContain('name="tagline"');
  });

  it("shows no storefront section to an account that cannot draft one and has none", async () => {
    const html = await renderSignedIn(home());

    expect(html).not.toContain("account-storefront-heading");
    expect(html).not.toContain("Create draft storefront");
  });

  it("offers a Seller a draft Product form with only the creator's facts", async () => {
    const html = await renderSignedIn(home({ marketplace: DRAFT_SELLER, canCreateProduct: true }));

    expect(html).toContain('<h2 id="account-product-heading">Products</h2>');
    expect(html).toContain("Drafts are not listed and not for sale.");
    for (const field of ['name="name"', 'name="description"', 'name="deliveryMode"', 'name="generalAvailabilityState"']) {
      expect(html).toContain(field);
    }
    expect(html).toContain('value="DIGITAL"');
    expect(html).toContain('value="PHYSICAL"');
    /* No commercial or placement field, and no delivery chosen for the creator. */
    for (const absent of ["price", "commission", "discount", 'name="storefront"', "checked=\"\" value=\"DIGITAL\"", "checked=\"\" value=\"PHYSICAL\""]) {
      expect(html).not.toContain(absent);
    }
    expect(html).toContain("Add draft product");
  });

  it("lists draft Products as not for sale, with no identifiers", async () => {
    const html = await renderSignedIn(
      home({
        marketplace: DRAFT_SELLER,
        canCreateProduct: true,
        products: [
          {
            productRef: "0123456789ABCDEFGHJKMNPQRSTVWXYZ",
            name: "Hand-thrown mug",
            description: "Stoneware, 350 ml.",
            ...NOT_OFFERED_RESALE,
            generalAvailabilityState: "available",
            deliveryMode: "PHYSICAL",
            recordStatus: "draft",
            revisionToken: "0123456789abcdef0123456789abcdef",
            promotionAuthorizations: [],
            offer: { offer: null, canCreate: false },
            lifecycle: "INCOMPLETE" as const,
            activationBlockers: ["PRODUCT_INCOMPLETE" as const],
            shippingPolicy: null,
            completeness: { complete: false, missing: ["SHIPPING_POLICY_MISSING"] },
          },
        ],
      }),
    );
    const text = html.replaceAll("<!-- -->", "").replace(/<[^>]+>/g, "");

    expect(text).toContain("Hand-thrown mug — Incomplete · Not listed for sale");
    expect(text).toContain(
      "Physical (shipped) · No shipping charge chosen · Available",
    );
    expect(text).toContain("Stoneware, 350 ml.");
    expect(html).not.toContain("mon:");
  });

  it("shows Product completeness, the shipping decision, and an edit control (Phase 1.38)", async () => {
    const base = {
      productRef: "0123456789ABCDEFGHJKMNPQRSTVWXYZ",
      description: "Stoneware, 350 ml.",
      ...NOT_OFFERED_RESALE,
      generalAvailabilityState: "available" as const,
      deliveryMode: "PHYSICAL" as const,
      recordStatus: "draft" as const,
      revisionToken: "0123456789abcdef0123456789abcdef",
      promotionAuthorizations: [],
      offer: { offer: null, canCreate: false },
    };
    const html = await renderSignedIn(
      home({
        marketplace: DRAFT_SELLER,
        canCreateProduct: true,
        products: [
          {
            ...base,
            name: "Free mug",
            shippingPolicy: { method: "FREE" },
            completeness: { complete: true, missing: [] },
            lifecycle: "COMPLETE",
            activationBlockers: ["PARTICIPANT_NOT_ACTIVE"],
          },
          {
            ...base,
            name: "Fixed mug",
            shippingPolicy: { method: "FIXED", amountMinorUnits: 450, currency: "USD" },
            completeness: { complete: true, missing: [] },
            lifecycle: "COMPLETE",
            activationBlockers: ["PARTICIPANT_NOT_ACTIVE"],
          },
          {
            ...base,
            name: "Bare mug",
            description: null,
            shippingPolicy: null,
            completeness: {
              complete: false,
              missing: ["DESCRIPTION_MISSING", "SHIPPING_POLICY_MISSING"],
            },
            lifecycle: "INCOMPLETE",
            activationBlockers: ["PRODUCT_INCOMPLETE"],
          },
        ],
      }),
    );
    const text = html.replaceAll("<!-- -->", "").replace(/<[^>]+>/g, "");

    expect(text).toContain("Physical (shipped) · Free shipping · Available");
    expect(text).toContain("Physical (shipped) · Shipping $4.50 · Available");
    expect(text).toContain("Physical (shipped) · No shipping charge chosen · Available");
    expect(text.match(/Details complete/g)).toHaveLength(2);
    expect(text).toContain("Details incomplete · Missing: description, shipping charge");
    expect(text.match(/Edit product/g)).toHaveLength(3);
    /* The fixed charge is pre-filled as typed decimal, never as minor units. */
    expect(html).toContain('value="4.50"');
    /* Completeness is not activation: a complete Product whose Seller is not
       ready is COMPLETE, says why, and offers no Activate control (Phase 1.39). */
    expect(text.match(/Complete · Not listed for sale/g)).toHaveLength(2);
    expect(text).toContain("Bare mug — Incomplete · Not listed for sale");
    expect(text).not.toMatch(/\bActive\b|Activate product/);
    expect(html).not.toContain("0123456789ABCDEFGHJKMNPQRSTVWXYZ");
    expect(html).not.toContain("mon:");
  });

  it("shows the derived lifecycle badge, an Activate control only where permissible, and the blocker otherwise (Phase 1.39)", async () => {
    const base = {
      productRef: "0123456789ABCDEFGHJKMNPQRSTVWXYZ",
      description: "Stoneware, 350 ml.",
      ...NOT_OFFERED_RESALE,
      generalAvailabilityState: "available" as const,
      deliveryMode: "DIGITAL" as const,
      recordStatus: "draft" as const,
      revisionToken: "0123456789abcdef0123456789abcdef",
      promotionAuthorizations: [],
      offer: { offer: null, canCreate: false },
      shippingPolicy: null,
      completeness: { complete: true, missing: [] },
    };
    const html = await renderSignedIn(
      home({
        marketplace: DRAFT_SELLER,
        canCreateProduct: true,
        products: [
          { ...base, name: "Ready mug", lifecycle: "COMPLETE", activationBlockers: [] },
          { ...base, name: "Unapproved mug", lifecycle: "COMPLETE", activationBlockers: ["COMMERCE_APPROVAL_MISSING", "TAX_CLASSIFICATION_NOT_READY"] },
          { ...base, name: "Live mug", lifecycle: "ACTIVE", activationBlockers: [] },
          { ...base, name: "Held mug", lifecycle: "SUSPENDED", activationBlockers: ["PRODUCT_SUSPENDED"] },
        ],
      }),
    );
    const text = html.replaceAll("<!-- -->", "").replace(/<[^>]+>/g, "").replaceAll("&#x27;", "'");

    expect(text).toContain("Ready mug — Complete · Not listed for sale");
    expect(text).toContain("Unapproved mug — Complete · Not listed for sale");
    expect(text).toContain("Live mug — Active · Not listed for sale");
    expect(text).toContain("Held mug — Suspended · Not listed for sale");
    /* Exactly one Activate control: the permissible one. */
    expect(text.match(/Activate product/g)).toHaveLength(1);
    expect(text).toContain("It does not list it in a storefront.");
    /* The first blocker only, in words; suspension says so. */
    expect(text).toContain("Can't activate yet: Monacado has not approved your account for selling yet.");
    expect(text).not.toContain("classified this product for tax");
    expect(text).toContain("Can't activate yet: This product is suspended by Monacado.");
    /* No Listing, Offer, or Promotion Authorization control arrives with
       activation. (Resale availability, its own axis, arrives in Phase 1.40.) */
    expect(text).not.toMatch(/Promotion Authorization|Publish offer/i);
    expect(html).not.toContain("0123456789ABCDEFGHJKMNPQRSTVWXYZ");
    expect(html).not.toContain("mon:");
  });

  it("shows resale availability as its own axis, with only the governed controls (Phase 1.40)", async () => {
    const base = {
      productRef: "0123456789ABCDEFGHJKMNPQRSTVWXYZ",
      description: "Stoneware, 350 ml.",
      generalAvailabilityState: "available" as const,
      deliveryMode: "DIGITAL" as const,
      recordStatus: "draft" as const,
      revisionToken: "0123456789abcdef0123456789abcdef",
      promotionAuthorizations: [],
      offer: { offer: null, canCreate: false },
      shippingPolicy: null,
      completeness: { complete: true, missing: [] },
      activationBlockers: [],
    };
    const html = await renderSignedIn(
      home({
        marketplace: DRAFT_SELLER,
        canCreateProduct: true,
        products: [
          {
            ...base,
            name: "Offerable mug",
            lifecycle: "ACTIVE",
            resaleAvailability: "NOT_OFFERED",
            resaleEffective: false,
            resaleOptions: [{ target: "AVAILABLE", refusal: null }],
          },
          {
            ...base,
            name: "Resold mug",
            lifecycle: "ACTIVE",
            resaleAvailability: "AVAILABLE",
            resaleEffective: true,
            resaleOptions: [
              { target: "PAUSED", refusal: null },
              { target: "WITHDRAWN", refusal: null },
            ],
          },
          {
            ...base,
            name: "Lapsed mug",
            lifecycle: "COMPLETE",
            resaleAvailability: "AVAILABLE",
            resaleEffective: false,
            resaleOptions: [
              { target: "PAUSED", refusal: null },
              { target: "WITHDRAWN", refusal: null },
            ],
          },
          {
            ...base,
            name: "Paused mug",
            lifecycle: "COMPLETE",
            resaleAvailability: "PAUSED",
            resaleEffective: false,
            resaleOptions: [
              { target: "AVAILABLE", refusal: "PRODUCT_NOT_ACTIVE" },
              { target: "WITHDRAWN", refusal: null },
            ],
          },
          {
            ...base,
            name: "Ended mug",
            lifecycle: "ACTIVE",
            resaleAvailability: "WITHDRAWN",
            resaleEffective: false,
            resaleOptions: [],
          },
        ],
      }),
    );
    const text = html.replaceAll("<!-- -->", "").replace(/<[^>]+>/g, "");

    /* The lifecycle badge is unchanged; resale is a separate line. */
    expect(text).toContain("Offerable mug — Active · Not listed for sale");
    expect(text).toContain("Not offered for resale");
    expect(text).toContain("Resale available");
    /* A preserved AVAILABLE on a Product that is not ACTIVE is never shown as resale. */
    expect(text).toContain(
      "Resale preference: Available, currently ineffective because the product is not active",
    );
    expect(text).toContain("Resale paused");
    expect(text).toContain("Withdrawn from resale");

    expect(text.match(/Make available for resale/g)).toHaveLength(1);
    expect(text.match(/Pause resale/g)).toHaveLength(2);
    /* Withdrawal is offered where governed and asks for confirmation before sending. */
    expect(text.match(/Withdraw from resale/g)).toHaveLength(3);
    expect(text).not.toContain("Confirm withdrawal");
    /* PAUSED → AVAILABLE is held back while not ACTIVE, with the reason. */
    expect(text).not.toContain("Resume resale");
    expect(text).toContain("Resale can be made available only while the product is active.");
    expect(text).toContain("Reopening a withdrawn product is not available.");
    /* Resale is never presented as an Offer, a Promoter approval, or a sale. */
    expect(text).toContain("It does not create an offer, approve any promoter, or list anything for sale.");
    expect(text).not.toMatch(/Promoters may feature|Not open to promoters/);
    expect(html).not.toContain("0123456789ABCDEFGHJKMNPQRSTVWXYZ");
    expect(html).not.toContain("mon:");
  });

  it("keeps offering Product creation beyond five Products, with no upgrade message (Phase 1.33)", async () => {
    const draft = {
      productRef: "0123456789ABCDEFGHJKMNPQRSTVWXYZ",
      description: null,
      ...NOT_OFFERED_RESALE,
      generalAvailabilityState: "available" as const,
      deliveryMode: "DIGITAL" as const,
      recordStatus: "draft" as const,
      revisionToken: "0123456789abcdef0123456789abcdef",
      promotionAuthorizations: [],
      offer: { offer: null, canCreate: false },
      lifecycle: "INCOMPLETE" as const,
      activationBlockers: ["PRODUCT_INCOMPLETE" as const],
      shippingPolicy: null,
      completeness: { complete: false, missing: ["DESCRIPTION_MISSING" as const] },
    };
    const html = await renderSignedIn(
      home({
        marketplace: DRAFT_SELLER,
        canCreateProduct: true,
        products: [1, 2, 3, 4, 5, 6].map((n) => ({ ...draft, name: `Library product ${n}` })),
      }),
    );
    const text = html.replaceAll("<!-- -->", "").replace(/<[^>]+>/g, "");

    expect(text).toContain("Library product 6 — Incomplete · Not listed for sale");
    expect(html).toContain("Add draft product");
    expect(html).toContain('name="deliveryMode"');
    expect(text).not.toMatch(/require[s]? an upgrade/i);
    expect(html).not.toContain("mon:");
  });

  it("gives a Promoter-only account no Product section", async () => {
    const html = await renderSignedIn(
      home({
        marketplace: { status: "DRAFT", mName: "p4qz", roles: [{ role: "PROMOTER", status: "DRAFT" }], onboardingOpen: true },
        setupRolesAvailable: ["SELLER"],
        canCreateStorefront: true,
        canCreateProduct: false,
      }),
    );

    expect(html).not.toContain("account-product-heading");
    expect(html).not.toContain("Add draft product");
    /* The Storefront and onboarding sections are untouched. */
    expect(html).toContain("account-storefront-heading");
    expect(html).toContain("Sell or promote on Monacado");
  });

  it("still sends a visitor without a session to sign-in", async () => {
    resolvePageSession.mockResolvedValue(undefined);

    await expect(AccountPage()).rejects.toThrow("redirect:/sign-in");
    expect(readAccountHome).not.toHaveBeenCalled();
  });

  it("treats a session whose account has since gone as signed out", async () => {
    resolvePageSession.mockResolvedValue({ accountId: ACCOUNT_ID });
    readAccountHome.mockResolvedValue(undefined);

    await expect(AccountPage()).rejects.toThrow("redirect:/sign-in");
  });
});

describe("Seller/Promoter setup submission", () => {
  function captureFetch(reply: Response | (() => never)) {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchImpl = (async (url: unknown, init: unknown) => {
      calls.push({ url: String(url), init: (init ?? {}) as RequestInit });
      if (typeof reply === "function") reply();
      return reply;
    }) as unknown as typeof fetch;
    return { calls, fetchImpl };
  }

  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  it("sends exactly the chosen roles and nothing else", async () => {
    const { calls, fetchImpl } = captureFetch(json(200, { status: "DRAFT", roles: [] }));

    expect(await submitOnboarding(["SELLER", "PROMOTER"], { fetchImpl })).toEqual({
      outcome: "started",
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(ONBOARDING_ENDPOINT);
    expect(calls[0]!.init.method).toBe("POST");
    expect(calls[0]!.init.credentials).toBe("same-origin");
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ roles: ["SELLER", "PROMOTER"] });
  });

  it("asks for a choice before sending anything", async () => {
    const { calls, fetchImpl } = captureFetch(json(200, {}));

    expect(await submitOnboarding([], { fetchImpl })).toEqual({
      outcome: "failed",
      message: ONBOARDING_NO_ROLE_CHOSEN,
    });
    expect(calls).toHaveLength(0);
  });

  it("maps every refusal onto bounded copy", async () => {
    const cases: Array<[Response | (() => never), string]> = [
      [json(409, { error: "PARTICIPANT_ONBOARDING_CLOSED" }), ONBOARDING_CLOSED],
      [json(401, { error: "UNAUTHENTICATED" }), ONBOARDING_SIGNED_OUT],
      [json(409, { error: "PARTICIPANT_ONBOARDING_CONFLICT" }), ONBOARDING_FAILURE],
      [json(500, { error: "anything the server says" }), ONBOARDING_FAILURE],
      [new Response("not json", { status: 502 }), ONBOARDING_FAILURE],
      [
        () => {
          throw new TypeError("network");
        },
        ONBOARDING_FAILURE,
      ],
    ];
    for (const [reply, message] of cases) {
      const { fetchImpl } = captureFetch(reply);
      expect(await submitOnboarding(["SELLER"], { fetchImpl })).toEqual({
        outcome: "failed",
        message,
      });
    }
  });
});

describe("draft storefront submission", () => {
  function captureFetch(reply: Response | (() => never)) {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchImpl = (async (url: unknown, init: unknown) => {
      calls.push({ url: String(url), init: (init ?? {}) as RequestInit });
      if (typeof reply === "function") reply();
      return reply;
    }) as unknown as typeof fetch;
    return { calls, fetchImpl };
  }

  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  it("sends exactly the name and handle typed, unaltered", async () => {
    const { calls, fetchImpl } = captureFetch(json(201, {}));

    expect(
      await submitDraftStorefront({ displayName: " Ada's ", publicHandle: "Ada-Shop" }, { fetchImpl }),
    ).toEqual({ outcome: "created" });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(STOREFRONT_ENDPOINT);
    expect(calls[0]!.init.method).toBe("POST");
    expect(calls[0]!.init.credentials).toBe("same-origin");
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      displayName: " Ada's ",
      publicHandle: "Ada-Shop",
    });
  });

  it("maps every refusal onto bounded copy", async () => {
    const cases: Array<[Response | (() => never), string]> = [
      [json(400, { error: "INVALID_STOREFRONT_REQUEST" }), STOREFRONT_INVALID],
      [json(409, { error: "STOREFRONT_HANDLE_UNAVAILABLE" }), STOREFRONT_HANDLE_TAKEN],
      [json(403, { error: "STOREFRONT_NOT_ELIGIBLE" }), STOREFRONT_NOT_ELIGIBLE],
      [json(409, { error: "STOREFRONT_UPGRADE_REQUIRED" }), STOREFRONT_UPGRADE_REQUIRED],
      [json(401, { error: "UNAUTHENTICATED" }), STOREFRONT_SIGNED_OUT],
      [json(403, { error: "CROSS_ORIGIN_REQUEST_REFUSED" }), STOREFRONT_FAILURE],
      [json(500, { error: "anything the server says" }), STOREFRONT_FAILURE],
      [new Response("not json", { status: 502 }), STOREFRONT_FAILURE],
      [
        () => {
          throw new TypeError("network");
        },
        STOREFRONT_FAILURE,
      ],
    ];
    for (const [reply, message] of cases) {
      const { fetchImpl } = captureFetch(reply);
      expect(
        await submitDraftStorefront({ displayName: "Shop", publicHandle: "shop" }, { fetchImpl }),
      ).toEqual({ outcome: "failed", message });
    }
  });
});

describe("storefront presentation submission", () => {
  function captureFetch(reply: Response | (() => never)) {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchImpl = (async (url: unknown, init: unknown) => {
      calls.push({ url: String(url), init: (init ?? {}) as RequestInit });
      if (typeof reply === "function") reply();
      return reply;
    }) as unknown as typeof fetch;
    return { calls, fetchImpl };
  }

  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  it("sends the complete presentation to the handle's endpoint, blank optional fields as null", async () => {
    const { calls, fetchImpl } = captureFetch(json(200, {}));

    expect(
      await submitStorefrontPresentation(
        "ada-workshop",
        { displayName: "Ada's", tagline: "   ", summary: "About." },
        { fetchImpl },
      ),
    ).toEqual({ outcome: "saved" });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("/api/storefronts/ada-workshop/presentation");
    expect(storefrontPresentationEndpoint("a b")).toBe("/api/storefronts/a%20b/presentation");
    expect(calls[0]!.init.method).toBe("POST");
    expect(calls[0]!.init.credentials).toBe("same-origin");
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      displayName: "Ada's",
      tagline: null,
      summary: "About.",
    });
  });

  it("reports a no-op as unchanged, and every refusal as bounded copy", async () => {
    const unchanged = captureFetch(json(409, { error: "STOREFRONT_PRESENTATION_UNCHANGED" }));
    expect(
      await submitStorefrontPresentation("shop", { displayName: "A", tagline: "", summary: "" }, {
        fetchImpl: unchanged.fetchImpl,
      }),
    ).toEqual({ outcome: "unchanged", message: PRESENTATION_UNCHANGED });

    const cases: Array<[Response | (() => never), string]> = [
      [json(400, { error: "INVALID_STOREFRONT_PRESENTATION_REQUEST" }), PRESENTATION_INVALID],
      [json(409, { error: "STOREFRONT_EDIT_CONFLICT" }), PRESENTATION_CONFLICT],
      [json(403, { error: "STOREFRONT_NOT_EDITABLE" }), PRESENTATION_NOT_EDITABLE],
      [json(404, { error: "STOREFRONT_NOT_FOUND" }), PRESENTATION_NOT_EDITABLE],
      [json(401, { error: "UNAUTHENTICATED" }), PRESENTATION_SIGNED_OUT],
      [json(403, { error: "CROSS_ORIGIN_REQUEST_REFUSED" }), PRESENTATION_FAILURE],
      [json(500, { error: "anything" }), PRESENTATION_FAILURE],
      [new Response("not json", { status: 502 }), PRESENTATION_FAILURE],
      [
        () => {
          throw new TypeError("network");
        },
        PRESENTATION_FAILURE,
      ],
    ];
    for (const [reply, message] of cases) {
      const { fetchImpl } = captureFetch(reply);
      expect(
        await submitStorefrontPresentation("shop", { displayName: "A", tagline: "", summary: "" }, { fetchImpl }),
      ).toEqual({ outcome: "failed", message });
    }
  });
});

describe("draft Product submission", () => {
  function captureFetch(reply: Response | (() => never)) {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchImpl = (async (url: unknown, init: unknown) => {
      calls.push({ url: String(url), init: (init ?? {}) as RequestInit });
      if (typeof reply === "function") reply();
      return reply;
    }) as unknown as typeof fetch;
    return { calls, fetchImpl };
  }
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const fields = {
    name: "Mug",
    description: "   ",
    generalAvailabilityState: "available" as const,
    deliveryMode: "PHYSICAL" as const,
  };

  it("sends exactly the creator's facts, a blank description as null", async () => {
    const { calls, fetchImpl } = captureFetch(json(201, {}));

    expect(await submitDraftProduct(fields, { fetchImpl })).toEqual({ outcome: "created" });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(PRODUCT_ENDPOINT);
    expect(calls[0]!.init.method).toBe("POST");
    expect(calls[0]!.init.credentials).toBe("same-origin");
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      name: "Mug",
      description: null,
      promotable: false,
      generalAvailabilityState: "available",
      deliveryMode: "PHYSICAL",
    });
  });

  it("asks for a delivery type before sending anything", async () => {
    const { calls, fetchImpl } = captureFetch(json(201, {}));
    expect(await submitDraftProduct({ ...fields, deliveryMode: null }, { fetchImpl })).toEqual({
      outcome: "failed",
      message: PRODUCT_INVALID,
    });
    expect(calls).toHaveLength(0);
  });

  it("maps every refusal onto bounded copy", async () => {
    const cases: Array<[Response | (() => never), string]> = [
      [json(400, { error: "INVALID_PRODUCT_REQUEST" }), PRODUCT_INVALID],
      [json(403, { error: "PRODUCT_NOT_ELIGIBLE" }), PRODUCT_NOT_ELIGIBLE],
      [json(401, { error: "UNAUTHENTICATED" }), PRODUCT_SIGNED_OUT],
      [json(403, { error: "CROSS_ORIGIN_REQUEST_REFUSED" }), PRODUCT_FAILURE],
      [json(409, { error: "PRODUCT_CREATE_CONFLICT" }), PRODUCT_FAILURE],
      [new Response("not json", { status: 502 }), PRODUCT_FAILURE],
      [
        () => {
          throw new TypeError("network");
        },
        PRODUCT_FAILURE,
      ],
    ];
    for (const [reply, message] of cases) {
      const { fetchImpl } = captureFetch(reply);
      expect(await submitDraftProduct(fields, { fetchImpl })).toEqual({ outcome: "failed", message });
    }
  });
});

// — Phase 1.34: placing a Product in a Storefront —

describe("placement presentation", () => {
  const PRODUCT_REF = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  const OTHER_REF = "ZYXWVTSRQPNMKJHGFEDCBA9876543210";

  const product = {
    productRef: PRODUCT_REF,
    name: "Hand-thrown mug",
    description: null,
    ...NOT_OFFERED_RESALE,
    generalAvailabilityState: "available" as const,
    deliveryMode: "PHYSICAL" as const,
    recordStatus: "draft" as const,
    revisionToken: "0123456789abcdef0123456789abcdef",
    promotionAuthorizations: [],
    offer: { offer: null, canCreate: false },
    lifecycle: "INCOMPLETE" as const,
    activationBlockers: ["PRODUCT_INCOMPLETE" as const],
    shippingPolicy: null,
    completeness: { complete: false, missing: ["DESCRIPTION_MISSING" as const] },
  };

  /* No apostrophe: this suite compares rendered text, and an entity-encoded
     one would make every assertion about HTML escaping instead of content. */
  const storefront = {
    displayName: "Ada Workshop",
    tagline: null,
    summary: null,
    publicHandle: "ada-workshop",
    lifecycle: "DRAFT" as const,
    visibility: "PRIVATE" as const,
    canEditPresentation: true,
    canPlaceProduct: true,
    canGoLive: false,
  };

  it("offers the form with a safe selector per Product and per Storefront", async () => {
    const html = await renderSignedIn(
      home({
        marketplace: DRAFT_SELLER,
        canCreateProduct: true,
        canPlaceListing: true,
        products: [product, { ...product, productRef: OTHER_REF, name: "Stoneware bowl" }],
        storefronts: [storefront],
      }),
    );

    expect(html).toContain("Add product to storefront");
    expect(html).toContain("Add as draft listing");

    /* The reference is the option's VALUE; the name is what a person reads. */
    expect(html).toContain(`value="${PRODUCT_REF}"`);
    expect(html).toContain(`value="${OTHER_REF}"`);
    expect(html).toContain("Hand-thrown mug");
    expect(html).toContain("Stoneware bowl");
    expect(html).toContain('value="ada-workshop"');
    expect(html).toContain("Ada Workshop");

    /* Placement is not pricing, and the page must not imply otherwise: no
       commercial control of any kind, and nothing that takes a listing live. */
    for (const absent of [
      "mon:",
      "an:node",
      "currency",
      "Currency",
      "Offer",
      "commission",
      "Activate",
      "Go live",
      "Publish",
    ]) {
      expect(html).not.toContain(absent);
    }
    /* "price" appears exactly once, and only in the sentence that says there
       ISN'T one. Asserted this way rather than by banning the word, so the page
       stays free to tell the truth about what it is not doing. */
    expect(html.match(/price/gi) ?? []).toHaveLength(1);
    expect(html).toContain("no price is set and nothing goes on sale");
    /* And no field could carry one. Scoped to the placement form itself — the
       page holds other forms, and a page-wide count would pass or fail for
       reasons that have nothing to do with this one. */
    const form = html.slice(
      html.indexOf("account-placement-form"),
      html.indexOf("</form>", html.indexOf("account-placement-form")),
    );
    expect(form).toContain("Add as draft listing");
    expect(form.match(/<select/g) ?? []).toHaveLength(2);
    expect(form.match(/<input/g) ?? []).toHaveLength(0);
    expect(html).not.toContain('type="number"');
  });

  it("lists a created placement as a draft that is not for sale", async () => {
    const html = await renderSignedIn(
      home({
        marketplace: DRAFT_SELLER,
        canCreateProduct: true,
        canPlaceListing: true,
        products: [product],
        storefronts: [storefront],
        placements: [
          {
            listingRef: "ZYXWVTSRQPNMKJHGFEDCBA9876543210",
            productName: "Hand-thrown mug",
            storefrontDisplayName: "Ada Workshop",
            storefrontHandle: "ada-workshop",
            lifecycle: "DRAFT",
            retail: null,
          },
        ],
      }),
    );
    const text = html.replaceAll("<!-- -->", "").replace(/<[^>]+>/g, "");

    expect(text).toContain("Hand-thrown mug in Ada Workshop — Draft · Not live · Not for sale");
    expect(text).toContain("Storefront: ada-workshop");
    expect(html).not.toContain("mon:");
  });

  it("names the missing half instead of showing a dead control", async () => {
    /* A Seller with products and nowhere to put them. No form, one sentence,
       and no redirect into another flow — the Storefront control is already on
       this page. */
    const noShop = await renderSignedIn(
      home({
        marketplace: DRAFT_SELLER,
        canCreateProduct: true,
        canPlaceListing: false,
        products: [product],
        storefronts: [],
      }),
    );
    expect(noShop).toContain("Create a storefront to add your products to.");
    expect(noShop).not.toContain("Add as draft listing");

    /* And a Seller with a shop and nothing to put in it. */
    const noProduct = await renderSignedIn(
      home({
        marketplace: DRAFT_SELLER,
        canCreateProduct: true,
        canPlaceListing: false,
        products: [],
        storefronts: [storefront],
      }),
    );
    expect(noProduct).toContain("Add a product before you can add it to a storefront.");
    expect(noProduct).not.toContain("Add as draft listing");
  });

  it("shows the section to nobody who cannot place at all", async () => {
    /* Neither half, and no Seller capability: the whole section is absent
       rather than present and empty. */
    const newcomer = await renderSignedIn(home({ marketplace: DRAFT_SELLER }));
    expect(newcomer).not.toContain("Add product to storefront");

    const promoter = await renderSignedIn(
      home({
        marketplace: { status: "DRAFT", mName: "p4qz", roles: [{ role: "PROMOTER", status: "DRAFT" }], onboardingOpen: true },
        canCreateProduct: false,
        canPlaceListing: false,
        storefronts: [storefront],
      }),
    );
    expect(promoter).not.toContain("Add product to storefront");
  });
});

describe("placement submission", () => {
  function captureFetch(reply: Response | (() => never)) {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchImpl = (async (url: unknown, init: unknown) => {
      calls.push({ url: String(url), init: (init ?? {}) as RequestInit });
      if (typeof reply === "function") reply();
      return reply;
    }) as unknown as typeof fetch;
    return { calls, fetchImpl };
  }
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  const fields = {
    productRef: "0123456789ABCDEFGHJKMNPQRSTVWXYZ",
    storefrontHandle: "ada-workshop",
  };

  it("sends exactly the two selectors, and nothing else", async () => {
    const { calls, fetchImpl } = captureFetch(json(201, {}));
    expect(await submitPlacement(fields, { fetchImpl })).toEqual({ outcome: "created" });

    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(PLACEMENT_ENDPOINT);
    expect(calls[0]!.init.method).toBe("POST");
    expect(calls[0]!.init.credentials).toBe("same-origin");
    /* The body is the whole request. There is no participant, no internal id,
       no lifecycle, no price, and no Offer — this module cannot build one. */
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual(fields);
  });

  it("sends nothing at all when either selector is empty", async () => {
    for (const partial of [
      { ...fields, productRef: "" },
      { ...fields, storefrontHandle: "" },
    ]) {
      const { calls, fetchImpl } = captureFetch(json(201, {}));
      expect(await submitPlacement(partial, { fetchImpl })).toEqual({
        outcome: "failed",
        message: PLACEMENT_INVALID,
      });
      expect(calls).toHaveLength(0);
    }
  });

  it("maps every refusal onto bounded copy", async () => {
    const cases: Array<[Response | (() => never), string]> = [
      [json(400, { error: "INVALID_LISTING_REQUEST" }), PLACEMENT_INVALID],
      [json(404, { error: "PLACEMENT_NOT_AVAILABLE" }), PLACEMENT_NOT_AVAILABLE],
      [json(403, { error: "LISTING_NOT_ELIGIBLE" }), PLACEMENT_NOT_ELIGIBLE],
      [json(409, { error: "LISTING_ALREADY_EXISTS" }), PLACEMENT_ALREADY_EXISTS],
      [json(401, { error: "UNAUTHENTICATED" }), PLACEMENT_SIGNED_OUT],
      [json(403, { error: "CROSS_ORIGIN_REQUEST_REFUSED" }), PLACEMENT_FAILURE],
      [json(500, { error: "LISTING_UNAVAILABLE" }), PLACEMENT_FAILURE],
      [new Response("not json", { status: 502 }), PLACEMENT_FAILURE],
      [
        () => {
          throw new TypeError("network");
        },
        PLACEMENT_FAILURE,
      ],
    ];
    for (const [reply, message] of cases) {
      const { fetchImpl } = captureFetch(reply);
      expect(await submitPlacement(fields, { fetchImpl })).toEqual({ outcome: "failed", message });
    }
  });

  it("never names a price, a currency, or an Offer in its copy", async () => {
    /* The person is told what happened, not invited to think a price exists. */
    for (const message of [
      PLACEMENT_INVALID,
      PLACEMENT_NOT_AVAILABLE,
      PLACEMENT_NOT_ELIGIBLE,
      PLACEMENT_ALREADY_EXISTS,
      PLACEMENT_SIGNED_OUT,
      PLACEMENT_FAILURE,
    ]) {
      expect(message).not.toMatch(/price|currency|offer|commission|\$/i);
      expect(message).not.toMatch(/mon:|an:/);
    }
  });
});

// — Phase 1.35: withdrawing a draft placement —

describe("placement withdrawal presentation", () => {
  const LISTING_REF = "ABCDEFGHJKMNPQRSTVWXYZ0123456789";

  const product = {
    productRef: "0123456789ABCDEFGHJKMNPQRSTVWXYZ",
    name: "Hand-thrown mug",
    description: null,
    ...NOT_OFFERED_RESALE,
    generalAvailabilityState: "available" as const,
    deliveryMode: "PHYSICAL" as const,
    recordStatus: "draft" as const,
    revisionToken: "0123456789abcdef0123456789abcdef",
    promotionAuthorizations: [],
    offer: { offer: null, canCreate: false },
    lifecycle: "INCOMPLETE" as const,
    activationBlockers: ["PRODUCT_INCOMPLETE" as const],
    shippingPolicy: null,
    completeness: { complete: false, missing: ["DESCRIPTION_MISSING" as const] },
  };

  const storefront = {
    displayName: "Ada Workshop",
    tagline: null,
    summary: null,
    publicHandle: "ada-workshop",
    lifecycle: "DRAFT" as const,
    visibility: "PRIVATE" as const,
    canEditPresentation: true,
    canPlaceProduct: true,
    canGoLive: false,
  };

  const placed = (overrides: Record<string, unknown> = {}) =>
    home({
      marketplace: DRAFT_SELLER,
      canCreateProduct: true,
      canPlaceListing: true,
      products: [product],
      storefronts: [storefront],
      placements: [
        {
          listingRef: LISTING_REF,
          productName: "Hand-thrown mug",
          storefrontDisplayName: "Ada Workshop",
          storefrontHandle: "ada-workshop",
          lifecycle: "DRAFT" as const,
          retail: null,
        },
      ],
      ...overrides,
    });

  it("offers the action on a DRAFT placement, and says what survives", async () => {
    const html = await renderSignedIn(placed());
    const text = html.replaceAll("<!-- -->", "").replace(/<[^>]+>/g, "");

    expect(html).toContain("Remove from storefront");
    /* The two reassurances are the point: a person removing a draft placement
       needs to know they are not deleting the thing they made or the shop they
       made it for. */
    expect(text).toContain("This removes the draft listing only.");
    expect(text).toContain("Your product stays in your library");
    expect(text).toContain("your storefront is unchanged");
    expect(text).toContain("You can add it again later.");
  });

  it("never renders the reference as visible copy", async () => {
    const html = await renderSignedIn(placed());
    /* Strip <script> BODIES before tags: the reference legitimately appears in
       React's hydration payload, because the button has to submit it. What it
       must never be is something a person reads. */
    const body = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ");
    const text = body.replace(/<[^>]+>/g, "").replaceAll("<!-- -->", "");
    expect(text).not.toContain(LISTING_REF);
    expect(html).not.toContain("mon:");
    expect(html).not.toContain("an:node");
  });

  it("offers nothing to withdraw when no placement is current", async () => {
    /* A withdrawn placement stops being current, so the projection simply does
       not return it — no history view, and none built in this phase. */
    const html = await renderSignedIn(placed({ placements: [] }));
    expect(html).not.toContain("Remove from storefront");
    expect(html).toContain("Add as draft listing");
  });

  it("offers no withdrawal on a placement that is not DRAFT", async () => {
    /* ACTIVE and SUSPENDED placements were in front of buyers; taking one down
       belongs with the activation work that put it there. */
    for (const lifecycle of ["ACTIVE", "SUSPENDED"] as const) {
      const html = await renderSignedIn(
        placed({
          placements: [
            {
              listingRef: LISTING_REF,
              productName: "Hand-thrown mug",
              storefrontDisplayName: "Ada Workshop",
              storefrontHandle: "ada-workshop",
              lifecycle,
              retail: null,
            },
          ],
        }),
      );
      expect(html).not.toContain("Remove from storefront");
    }
  });

  it("shows no Offer, commission, or activation control beside the action", async () => {
    /* Amended at Phase 1.36: a pricing control now legitimately sits here, and
       the list of things that must NOT is unchanged apart from losing the price.
       A currency SELECTOR is still absent — USD is the only one this phase
       prices in, and a one-option select is a decision nobody is being asked to
       make. */
    const html = await renderSignedIn(placed());
    for (const absent of ["Offer", "commission", "Activate", "Publish", "Go live"]) {
      expect(html).not.toContain(absent);
    }
    /* No number input: a browser-normalized numeric value is how a price
       becomes a float before it ever leaves the page. */
    expect(html).not.toContain('type="number"');
    /* And no currency selector inside the price editor. Scoped to that form —
       the page holds the placement form's own two selects. */
    const priceForm = html.slice(
      html.indexOf("account-placement-price-form"),
      html.indexOf("</form>", html.indexOf("account-placement-price-form")),
    );
    expect(priceForm).not.toContain("<select");
    expect(priceForm.match(/<input/g) ?? []).toHaveLength(1);
  });
});

describe("placement withdrawal submission", () => {
  function captureFetch(reply: Response | (() => never)) {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchImpl = (async (url: unknown, init: unknown) => {
      calls.push({ url: String(url), init: (init ?? {}) as RequestInit });
      if (typeof reply === "function") reply();
      return reply;
    }) as unknown as typeof fetch;
    return { calls, fetchImpl };
  }
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  const LISTING_REF = "ABCDEFGHJKMNPQRSTVWXYZ0123456789";

  it("sends the reference in the path and NO body at all", async () => {
    const { calls, fetchImpl } = captureFetch(json(200, {}));
    expect(await submitPlacementWithdrawal(LISTING_REF, { fetchImpl })).toEqual({
      outcome: "withdrawn",
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(`/api/listings/${LISTING_REF}/withdraw`);
    expect(calls[0]!.url).toBe(placementWithdrawEndpoint(LISTING_REF));
    expect(calls[0]!.init.method).toBe("POST");
    expect(calls[0]!.init.credentials).toBe("same-origin");
    /* The narrowest possible surface: a lifecycle, a Product, a Storefront, a
       controller, a price, or an Offer has nowhere to go because there is
       nowhere for anything to go. */
    expect(calls[0]!.init.body).toBeUndefined();
  });

  it("escapes the reference rather than interpolating it raw", async () => {
    /* The reference is server-minted and always URL-safe, so this can never
       matter today — which is exactly when it is cheap to be correct. */
    expect(placementWithdrawEndpoint("a/b?c")).toBe("/api/listings/a%2Fb%3Fc/withdraw");
  });

  it("sends nothing when there is no reference to send", async () => {
    const { calls, fetchImpl } = captureFetch(json(200, {}));
    expect(await submitPlacementWithdrawal("", { fetchImpl })).toEqual({
      outcome: "failed",
      message: WITHDRAW_NOT_AVAILABLE,
    });
    expect(calls).toHaveLength(0);
  });

  it("maps every refusal onto bounded copy", async () => {
    const cases: Array<[Response | (() => never), string]> = [
      [json(404, { error: "LISTING_NOT_AVAILABLE" }), WITHDRAW_NOT_AVAILABLE],
      [json(409, { error: "LISTING_NOT_WITHDRAWABLE" }), WITHDRAW_NOT_WITHDRAWABLE],
      [json(403, { error: "LISTING_NOT_ELIGIBLE" }), WITHDRAW_NOT_ELIGIBLE],
      [json(401, { error: "UNAUTHENTICATED" }), WITHDRAW_SIGNED_OUT],
      [json(403, { error: "CROSS_ORIGIN_REQUEST_REFUSED" }), WITHDRAW_FAILURE],
      [json(500, { error: "LISTING_UNAVAILABLE" }), WITHDRAW_FAILURE],
      [new Response("not json", { status: 502 }), WITHDRAW_FAILURE],
      [
        () => {
          throw new TypeError("network");
        },
        WITHDRAW_FAILURE,
      ],
    ];
    for (const [reply, message] of cases) {
      const { fetchImpl } = captureFetch(reply);
      expect(await submitPlacementWithdrawal(LISTING_REF, { fetchImpl })).toEqual({
        outcome: "failed",
        message,
      });
    }
  });

  it("never names a price, a currency, an Offer, or an identifier in its copy", async () => {
    for (const message of [
      WITHDRAW_NOT_AVAILABLE,
      WITHDRAW_NOT_WITHDRAWABLE,
      WITHDRAW_NOT_ELIGIBLE,
      WITHDRAW_SIGNED_OUT,
      WITHDRAW_FAILURE,
    ]) {
      expect(message).not.toMatch(/price|currency|offer|commission|\$/i);
      expect(message).not.toMatch(/mon:|an:/);
    }
  });
});

// — Phase 1.36: pricing a draft placement —

describe("placement pricing presentation", () => {
  const LISTING_REF = "ABCDEFGHJKMNPQRSTVWXYZ0123456789";

  const product = {
    productRef: "0123456789ABCDEFGHJKMNPQRSTVWXYZ",
    name: "Hand-thrown mug",
    description: null,
    ...NOT_OFFERED_RESALE,
    generalAvailabilityState: "available" as const,
    deliveryMode: "PHYSICAL" as const,
    recordStatus: "draft" as const,
    revisionToken: "0123456789abcdef0123456789abcdef",
    promotionAuthorizations: [],
    offer: { offer: null, canCreate: false },
    lifecycle: "INCOMPLETE" as const,
    activationBlockers: ["PRODUCT_INCOMPLETE" as const],
    shippingPolicy: null,
    completeness: { complete: false, missing: ["DESCRIPTION_MISSING" as const] },
  };

  const storefront = {
    displayName: "Ada Workshop",
    tagline: null,
    summary: null,
    publicHandle: "ada-workshop",
    lifecycle: "DRAFT" as const,
    visibility: "PRIVATE" as const,
    canEditPresentation: true,
    canPlaceProduct: true,
    canGoLive: false,
  };

  const placed = (
    retail: { amountMinorUnits: number; currency: string } | null,
    lifecycle: "DRAFT" | "ACTIVE" = "DRAFT",
  ) =>
    home({
      marketplace: DRAFT_SELLER,
      canCreateProduct: true,
      canPlaceListing: true,
      products: [product],
      storefronts: [storefront],
      placements: [
        {
          listingRef: LISTING_REF,
          productName: "Hand-thrown mug",
          storefrontDisplayName: "Ada Workshop",
          storefrontHandle: "ada-workshop",
          lifecycle,
          retail,
        },
      ],
    });

  const visibleText = (html: string): string =>
    html
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]+>/g, "")
      .replaceAll("<!-- -->", "");

  it("offers Set price on an unpriced draft, and says it is still not for sale", async () => {
    const html = await renderSignedIn(placed(null));
    const text = visibleText(html);

    expect(text).toContain("Set price");
    expect(text).not.toContain("Change price");
    expect(text).toContain("No price set");
    /* The status line still says what this is, and the note inside the editor
       says what pricing does NOT do. Both, because a person who has just typed
       an amount is the person most likely to assume the item is now on sale. */
    expect(text).toContain("Draft · Not live · Not for sale");
    expect(text).toContain("pricing it does not make it live or put it on sale");
  });

  it("shows the current price and offers Change price on a priced draft", async () => {
    const html = await renderSignedIn(placed({ amountMinorUnits: 1999, currency: "USD" }));
    const text = visibleText(html);

    /* The formatted amount, never the stored integer. */
    expect(text).toContain("$19.99");
    expect(text).not.toContain("1999");
    expect(text).toContain("Change price");
    expect(text).not.toContain("Set price");
    expect(text).not.toContain("No price set");
    /* Priced is still not live. */
    expect(text).toContain("Draft · Not live · Not for sale");
  });

  it("pre-fills the editor with the stored price as a plain decimal", async () => {
    const html = await renderSignedIn(placed({ amountMinorUnits: 2450, currency: "USD" }));
    expect(html).toContain('value="24.50"');
    expect(visibleText(html)).toContain("$24.50");
  });

  /** The one span that states this placement's price, as a person reads it. */
  const priceShown = (html: string): string => {
    const match = /account-placement-price-current[^>]*>([^<]*)</.exec(html);
    return match?.[1] ?? "";
  };

  it("formats whole and sub-dollar amounts, and shows the minor-unit integer nowhere", async () => {
    for (const [minorUnits, display, prefill] of [
      [1900, "$19.00", "19.00"],
      [99, "$0.99", "0.99"],
      [123456, "$1,234.56", "1234.56"],
    ] as const) {
      const html = await renderSignedIn(placed({ amountMinorUnits: minorUnits, currency: "USD" }));
      /* Asserted on the price span itself rather than page-wide: "99" occurs in
         the example amount inside the field hint, and a page-wide ban would
         fail for a reason that has nothing to do with what is displayed. */
      expect(priceShown(html)).toBe(display);
      expect(priceShown(html)).not.toBe(String(minorUnits));
      expect(html).toContain(`value="${prefill}"`);
    }
  });

  it("offers no pricing control on a placement that is not DRAFT", async () => {
    /* ACTIVE and SUSPENDED placements were in front of buyers; repricing one is
       a commercial act, and it belongs with the activation work that took it
       live. */
    const html = await renderSignedIn(placed({ amountMinorUnits: 1999, currency: "USD" }, "ACTIVE"));
    const text = visibleText(html);
    expect(text).not.toContain("Set price");
    expect(text).not.toContain("Change price");
    /* The price itself is still stated — it is a fact of the placement, and
       hiding it would be the page lying about what it knows. */
    expect(text).toContain("$19.99");
  });

  it("never renders the reference as visible copy, and holds no internal identifier", async () => {
    const html = await renderSignedIn(placed({ amountMinorUnits: 1999, currency: "USD" }));
    expect(visibleText(html)).not.toContain(LISTING_REF);
    expect(html).not.toContain("mon:");
    expect(html).not.toContain("an:node");
  });
});

describe("placement pricing submission", () => {
  function captureFetch(reply: Response | (() => never)) {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchImpl = (async (url: unknown, init: unknown) => {
      calls.push({ url: String(url), init: (init ?? {}) as RequestInit });
      if (typeof reply === "function") reply();
      return reply;
    }) as unknown as typeof fetch;
    return { calls, fetchImpl };
  }
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

  const LISTING_REF = "ABCDEFGHJKMNPQRSTVWXYZ0123456789";
  const fields = { listingRef: LISTING_REF, amount: "19.99", currency: "USD" };

  it("sends the reference in the path and exactly the amount and currency", async () => {
    const { calls, fetchImpl } = captureFetch(json(200, {}));
    expect(await submitPlacementPrice(fields, { fetchImpl })).toEqual({ outcome: "priced" });

    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(`/api/listings/${LISTING_REF}/price`);
    expect(calls[0]!.url).toBe(placementPriceEndpoint(LISTING_REF));
    expect(calls[0]!.init.method).toBe("POST");
    expect(calls[0]!.init.credentials).toBe("same-origin");
    /* Two members and nothing else: no lifecycle, no Product, no Storefront, no
       controller, no Offer, no commission, no tax, no shipping. */
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      amount: "19.99",
      currency: "USD",
    });
  });

  it("sends the amount as the STRING typed, never a number", async () => {
    const { calls, fetchImpl } = captureFetch(json(200, {}));
    await submitPlacementPrice({ ...fields, amount: "  19.90  " }, { fetchImpl });
    const body = JSON.parse(String(calls[0]!.init.body)) as { amount: unknown };
    /* Trimmed, and otherwise untouched. Parsing here would mean sending the
       browser's arithmetic to the server as an authoritative price. */
    expect(body.amount).toBe("19.90");
    expect(typeof body.amount).toBe("string");
  });

  it("escapes the reference rather than interpolating it raw", async () => {
    expect(placementPriceEndpoint("a/b?c")).toBe("/api/listings/a%2Fb%3Fc/price");
  });

  it("sends nothing for a blank amount, and never reads one as clear-price", async () => {
    for (const amount of ["", "   "]) {
      const { calls, fetchImpl } = captureFetch(json(200, {}));
      expect(await submitPlacementPrice({ ...fields, amount }, { fetchImpl })).toEqual({
        outcome: "failed",
        message: PRICE_EMPTY,
      });
      expect(calls).toHaveLength(0);
    }
  });

  it("sends nothing when there is no reference to send", async () => {
    const { calls, fetchImpl } = captureFetch(json(200, {}));
    expect(await submitPlacementPrice({ ...fields, listingRef: "" }, { fetchImpl })).toEqual({
      outcome: "failed",
      message: PRICE_NOT_AVAILABLE,
    });
    expect(calls).toHaveLength(0);
  });

  it("maps every refusal onto bounded copy", async () => {
    const cases: Array<[Response | (() => never), string]> = [
      [json(400, { error: "INVALID_RETAIL_AMOUNT" }), PRICE_INVALID_AMOUNT],
      [json(400, { error: "INVALID_LISTING_REQUEST" }), PRICE_INVALID_AMOUNT],
      [json(404, { error: "LISTING_NOT_AVAILABLE" }), PRICE_NOT_AVAILABLE],
      [json(409, { error: "LISTING_NOT_REPRICEABLE" }), PRICE_NOT_REPRICEABLE],
      [json(409, { error: "LISTING_PRICE_UNCHANGED" }), PRICE_UNCHANGED],
      [json(403, { error: "LISTING_NOT_ELIGIBLE" }), PRICE_NOT_ELIGIBLE],
      [json(401, { error: "UNAUTHENTICATED" }), PRICE_SIGNED_OUT],
      [json(403, { error: "CROSS_ORIGIN_REQUEST_REFUSED" }), PRICE_FAILURE],
      [json(500, { error: "LISTING_UNAVAILABLE" }), PRICE_FAILURE],
      [new Response("not json", { status: 502 }), PRICE_FAILURE],
      [
        () => {
          throw new TypeError("network");
        },
        PRICE_FAILURE,
      ],
    ];
    for (const [reply, message] of cases) {
      const { fetchImpl } = captureFetch(reply);
      expect(await submitPlacementPrice(fields, { fetchImpl })).toEqual({
        outcome: "failed",
        message,
      });
    }
  });

  it("never names an Offer, a commission, or an identifier in its copy", async () => {
    for (const message of [
      PRICE_EMPTY,
      PRICE_INVALID_AMOUNT,
      PRICE_NOT_AVAILABLE,
      PRICE_NOT_REPRICEABLE,
      PRICE_UNCHANGED,
      PRICE_NOT_ELIGIBLE,
      PRICE_SIGNED_OUT,
      PRICE_FAILURE,
    ]) {
      expect(message).not.toMatch(/offer|commission|promoter|tax|shipping|activate/i);
      expect(message).not.toMatch(/mon:|an:/);
    }
    /* And none of them promises the listing is live. */
    for (const message of [PRICE_UNCHANGED, PRICE_NOT_REPRICEABLE]) {
      expect(message).not.toMatch(/live|on sale|for sale/i);
    }
  });
});

describe("mName on /account (Phase 1.43)", () => {
  beforeEach(() => {
    resolvePageSession.mockReset();
    readAccountHome.mockReset();
    redirect.mockClear();
  });

  it("shows the participant its own Monacado-assigned mName, with no control to change it", async () => {
    const html = await renderSignedIn(home({ marketplace: DRAFT_SELLER }));
    expect(html).toContain('<span class="account-mname">m7kx</span>');
    expect(html).toContain("assigned by Monacado");
    expect(html).not.toMatch(/name="(mName|marketplaceName)"/);
  });

  it("says a pre-1.43 participant has none, rather than showing anything in its place", async () => {
    const html = await renderSignedIn(home({ marketplace: { ...DRAFT_SELLER!, mName: null } }));
    expect(html).toContain('<span class="account-mname">Not assigned yet</span>');
  });
});

describe("Promotion Authorization presentation (Phase 1.41)", () => {
  beforeEach(() => {
    resolvePageSession.mockReset();
    readAccountHome.mockReset();
    redirect.mockClear();
  });

  const PENDING_REF = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
  const APPROVED_REF = "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB";
  const PRODUCT_REF = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  const product = {
    productRef: PRODUCT_REF,
    name: "Hand-thrown mug",
    description: null,
    ...NOT_OFFERED_RESALE,
    generalAvailabilityState: "available" as const,
    deliveryMode: "PHYSICAL" as const,
    recordStatus: "draft" as const,
    revisionToken: "0123456789abcdef0123456789abcdef",
    lifecycle: "INCOMPLETE" as const,
    offer: { offer: null, canCreate: false as boolean },
    activationBlockers: ["PRODUCT_INCOMPLETE" as const],
    shippingPolicy: null,
    completeness: { complete: false, missing: ["SHIPPING_POLICY_MISSING" as const] },
    promotionAuthorizations: [
      { authorizationRef: PENDING_REF, promoterMName: "p4qz", state: "REQUESTED" as const, canApprove: true, termsAcceptance: null },
      { authorizationRef: APPROVED_REF, promoterMName: "a7mx", state: "APPROVED" as const, canApprove: false, termsAcceptance: null },
    ],
  };
  const text = (html: string) => html.replaceAll("<!-- -->", "").replace(/<[^>]+>/g, "");

  it("shows the Seller each pending and approved Promoter, with Approve / Deny and an independent Revoke, while the Product is not even complete", async () => {
    const html = await renderSignedIn(home({ marketplace: DRAFT_SELLER, canCreateProduct: true, products: [product] }));
    const t = text(html);

    /* 1.43 — each Promoter is its mName. */
    expect(t).toContain("p4qz — Requested");
    expect(t).toContain("a7mx — Approved");
    expect(t).toContain("Approve");
    expect(t).toContain("Deny");
    expect(t).toContain("Revoke");
    expect(t).toContain("It is permission only");
    /* The references are action values, never rendered; nothing commercial is offered. */
    expect(html).not.toContain(PENDING_REF);
    expect(html).not.toContain(APPROVED_REF);
    expect(t).not.toMatch(/commission|wholesale|offer terms/i);
    expect(html).not.toContain("mon:");
  });

  it("1.43 — a Promoter without an mName is shown as such, never by another name, and offered Deny but not Approve", async () => {
    const html = await renderSignedIn(
      home({
        marketplace: DRAFT_SELLER,
        canCreateProduct: true,
        products: [
          {
            ...product,
            promotionAuthorizations: [
              { authorizationRef: PENDING_REF, promoterMName: null, state: "REQUESTED" as const, canApprove: false, termsAcceptance: null },
            ],
          },
        ],
      }),
    );
    const t = text(html);
    expect(t).toContain("Promoter without an mName (cannot be approved) — Requested");
    expect(t).toContain("Deny");
    expect(html).not.toContain(">Approve<");
  });

  it("shows no Promoter controls for a Product nobody has asked about", async () => {
    const html = await renderSignedIn(
      home({ marketplace: DRAFT_SELLER, canCreateProduct: true, products: [{ ...product, promotionAuthorizations: [] }] }),
    );
    expect(text(html)).not.toContain("Approve");
    expect(text(html)).not.toContain("Revoke");
  });

  it("shows no Promoter section without a PROMOTER role", async () => {
    const html = await renderSignedIn(home({ marketplace: DRAFT_SELLER }));
    expect(text(html)).not.toContain("Promotion requests");
  });

  it("shows the Promoter its requests by the reference it supplied, every state, and Cancel / Request again where governed", async () => {
    const authorization = (state: "REQUESTED" | "APPROVED" | "DENIED" | "REVOKED" | "CANCELLED", n: number) => ({
      productRef: String(n).repeat(32),
      authorizationRef: String.fromCharCode(67 + n).repeat(32),
      state,
      canCancel: state === "REQUESTED" || state === "APPROVED",
      canRequestAgain: state === "DENIED" || state === "REVOKED" || state === "CANCELLED",
      termsAcceptance: null,
    });
    const html = await renderSignedIn(
      home({
        marketplace: { status: "DRAFT", mName: "p4qz", roles: [{ role: "PROMOTER", status: "DRAFT" }], onboardingOpen: true },
        promoter: {
          canRequest: true,
          requestRefusals: [],
          authorizations: [
            authorization("REQUESTED", 1),
            authorization("APPROVED", 2),
            authorization("DENIED", 3),
            authorization("REVOKED", 4),
            authorization("CANCELLED", 5),
          ],
        },
      }),
    );
    const t = text(html);
    expect(t).toContain("Promotion requests");
    expect(t).toContain(`${"1".repeat(32)} — Requested Cancel request`);
    expect(t).toContain(`${"2".repeat(32)} — Approved Stop promoting`);
    expect(t).toContain(`${"3".repeat(32)} — Denied Request again`);
    expect(t).toContain(`${"4".repeat(32)} — Revoked Request again`);
    expect(t).toContain(`${"5".repeat(32)} — Cancelled Request again`);
    expect(t).toContain("Product reference");
    expect(t).toContain("Request permission");
    /* 1.43 — discovery is the Promotable Catalog, one link away; the
       reference form stays. */
    expect(html).toContain('href="/promote"');
    expect(t).toContain("Browse promotable products");
  });

  it("tells a Promoter who cannot request yet why, and offers no request form", async () => {
    const html = await renderSignedIn(
      home({
        emailVerified: false,
        marketplace: { status: "DRAFT", mName: "p4qz", roles: [{ role: "PROMOTER", status: "DRAFT" }], onboardingOpen: true },
        promoter: { canRequest: false, requestRefusals: ["EMAIL_UNVERIFIED", "FIRST_NAME_MISSING"], authorizations: [] },
      }),
    );
    const t = text(html);
    expect(t).toContain("Before you can ask to promote products: verify your email address; add your first name.");
    expect(t).not.toContain("Request permission");
  });
});
