/**
 * Phase 1.45 — Promoted Listing integration, against a real database
 * (rewritten for Phase 1.46C: the Seller defines the price, G1-D1; D18; D12).
 *
 *   - DRAFT: an APPROVED Promoter places a Product in its own Storefront; the
 *     row carries NO price, names no Offer and carries no legacy binding.
 *     Refused without an APPROVED cycle, without Storefront authority, into the
 *     Seller's own Storefront, or as a duplicate.
 *   - NO PROMOTER PRICE: a price-shaped draft input is refused (not stripped);
 *     the retired price route refuses; nothing is written.
 *   - ACTIVATION: every blocker reported; the exact version shown; the
 *     five-ACTIVE Storefront limit.
 *   - D12 / §20.4: W is derived at the instant under the policy then in force;
 *     the frozen commission is never adjusted; C > W refuses and owes the
 *     Seller one notice.
 *   - DERIVATION: a Seller revision, a promotion starting and ending, a
 *     revocation, a cancellation, and a re-approval write nothing to the
 *     Listing — effectiveness is re-derived.
 *   - CLOSURE: the retired Offer-copying path refuses; the schema refuses a
 *     legacy binding on the new kind. (Phase 1.46 opened checkout for the
 *     package-based kind; `promoted-sale.integration.test.ts` covers the sale,
 *     and the legacy kind stays refused in `buyer-checkout-and-order`.)
 *   - ROUTES and PRIVACY: bounded codes; references only.
 */

import "dotenv/config";
import { randomInt } from "node:crypto";
import { Prisma } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { disconnectPrisma, getPrisma } from "../src/server/db/client";
import {
  handleActivateOfferRequest,
  handleCreateOfferRequest,
  handleReviseOfferRequest,
  handleSchedulePromotionRequest,
  type OfferRouteResult,
} from "../src/server/marketplace/offer-route-handler";
import { handleSetProductResaleAvailabilityRequest } from "../src/server/product/product-resale-availability-route-handler";
import {
  handleAcceptOfferPackageRequest,
  handleCancelPromotionAuthorizationRequest,
  handleDecidePromotionAuthorizationRequest,
  handleRequestPromotionAuthorizationRequest,
  type PromotionAuthorizationRouteResult,
} from "../src/server/marketplace/promotion-authorization-route-handler";
import { readPromoterOfferPackageByRefIn, type PromoterOfferPackageView } from "../src/server/marketplace/promotion-offer-acceptance-read-service";
import {
  activatePromotedListing,
  createPromotedListingDraft,
  readPromotedListingCommerceIn,
  evaluateAllPromotedListingsAvailability,
  evaluatePromotedListingAvailability,
  readPromotedListingProjectionInputIn,
  readPromoterListingPanelIn,
  readPromoterListingsForProductIn,
  resolvePromotedListingPolicy,
  withdrawPromotedListing,
} from "../src/server/marketplace/promoted-listing-service";
import {
  PROMOTED_LISTING_ROUTE_ERROR_CODES as CODES,
  handleActivatePromotedListingRequest,
  handleCreatePromotedListingRequest,
  handleSetPromotedListingPriceRequest,
  handleWithdrawPromotedListingRequest,
  type PromotedListingRouteResult,
} from "../src/server/marketplace/promoted-listing-route-handler";
import {
  createPromotedListing,
  getCurrentSourceVersion,
  insertFirstVersion,
  type ListingSnapshot,
} from "../src/server/marketplace/listing-service";
import {
  LISTING_PROJECTION_MAPPING_VERSION,
  ListingProjectionError,
  SUPPORTED_LISTING_CAPSULE_VERSION,
  listingSourceRecordToCapsuleProjection,
  type ListingProjectionContext,
} from "../src/contracts/marketplace/listing.projection";
import { validateListingCapsuleProjection } from "../src/contracts/marketplace/listing.capsule";
import { suspendProduct } from "../src/server/marketplace/product-suspension-service";
import { cryptoListingIdProvider } from "../src/server/marketplace/listing-ids";
import {
  ListingAlreadyExistsError,
  ListingNotAuthorizedError,
  ListingNotWithdrawableError,
  ListingVersionStaleError,
  PromotedListingNotReadyError,
  PromotedListingPathRetiredError,
  PromotedListingRefusedError,
} from "../src/server/marketplace/listing-errors";
import { prepareCheckout, prepareCommittedCheckout } from "../src/server/marketplace/checkout-service";
import { ListingNotPurchasableError } from "../src/server/marketplace/order-errors";
import { readListingCheckoutView } from "../src/server/payments/listing-checkout-view";
import { readPromotableCatalogDetail } from "../src/server/marketplace/promotable-catalog-read-service";
import { recordCommercialUnavailability } from "../src/server/marketplace/promoted-listing-availability-service";
import {
  MAX_RECONCILIATION_ATTEMPTS,
  listCommercialPolicyReconciliations,
  listUnresolvedReconciliationFailures,
  processCommercialPolicyReconciliations,
  recoverCommercialPolicyReconciliation,
} from "../src/server/marketplace/commercial-policy-reconciliation-service";
import { handleScheduledCommercialPolicyReconciliation } from "../src/server/marketplace/commercial-policy-reconciliation-schedule-route-handler";
import { commercialPolicyReconciliationId } from "../src/server/marketplace/commercial-policy-reconciliation-intent";
import { main as reconcileCommand } from "../scripts/commercial-policy-reconcile";
import { readSellerProductOffersIn } from "../src/server/marketplace/offer-read-service";
import { formatOfferCommercialConflict } from "../app/account/account-home-copy";
import { findParticipantPrivacyViolations } from "../src/contracts/marketplace/participant-record";
import { syntheticListingRef } from "./support/listing-ref-fixture";
import { sellerCommerceFixture, type FixtureActor } from "./support/seller-commerce-fixture";

const RUN = process.env.RUN_DB_TESTS === "1";
const db = RUN ? getPrisma() : (undefined as unknown as ReturnType<typeof getPrisma>);

const NOW = "2029-11-01T09:00:00.000Z";
const ORIGIN = "https://monacado.test";
const PREFIX = "p145pl";

/* The suite's clock spans more than a week of synthetic time (1.46G-1). */
const fx = sellerCommerceFixture({ db, emailPrefix: PREFIX, now: NOW, origin: ORIGIN, sessionTtlSeconds: 30 * 24 * 3_600 });

/* Synthetic, in the shape of the Contract §18 rule: 7.5% of retail + $1.00 —
   the same numbers as the fixture's governed policy version "1". */
const POLICY = {
  policyId: "mon:policy:acquisition/synthetic",
  policyVersion: "1",
  currency: "USD",
  retainedPercentageBasisPoints: 750,
  retainedFixedAmountMinorUnits: 100,
  roundingPolicy: "HALF_UP_TO_MINOR_UNIT" as const,
};
const deps = { db, policy: POLICY };
const usd = (retailPriceMinorUnits: number) => ({ retailPriceMinorUnits, retailPriceCurrency: "USD" });

let clock = Date.parse("2029-11-02T09:00:00.000Z");
const next = (): string => new Date((clock += 10 * 60_000)).toISOString();
const advancePast = (iso: string): void => {
  clock = Math.max(clock, Date.parse(iso));
};
const plus = (from: string, minutes: number): string => new Date(Date.parse(from) + minutes * 60_000).toISOString();

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const opaque = (): string => Array.from({ length: 26 }, () => CROCKFORD[randomInt(32)]).join("");
let handles = 0;

// — Seller side, through the real routes (the Phase 1.44 shapes) —

interface Listed {
  seller: FixtureActor;
  productRef: string;
  internalProductId: string;
  offerRef: string;
}

const STALE_CONFIRMATION = {
  version: "9",
  calculatedCommissionMinorUnits: 0,
  calculatedSellerGrossProceedsMinorUnits: 0,
  commissionCalculationPolicyVersion: "WHOLESALE_COMMISSION_V1",
};
/**
 * The Seller's price P and commission. The default: P = $40.00, 10% of
 * W_ref(4000) = 10% × 3600 → C = $3.60, frozen on the version (D18).
 */
const PCT10 = { method: "PERCENT_OF_WHOLESALE", percent: "10" };
const terms = (price: string, commission: Record<string, string> = PCT10) => ({ price, currency: "USD", commission });

function offerCall(
  handler: typeof handleCreateOfferRequest,
  seller: FixtureActor,
  refs: { productRef: string; offerRef?: string },
  body: Record<string, unknown>,
): Promise<OfferRouteResult> {
  const now = next();
  return handler(
    { ...refs, contentType: "application/json", originHeader: ORIGIN, cookieHeader: seller.cookieHeader, rawBody: JSON.stringify(body) },
    { db, now: () => now, appOrigin: ORIGIN },
  );
}

async function confirmed(handler: typeof handleCreateOfferRequest, item: Listed, body: Record<string, unknown>): Promise<void> {
  const refs = { productRef: item.productRef, offerRef: item.offerRef };
  const asked = await offerCall(handler, item.seller, refs, { ...body, confirmation: STALE_CONFIRMATION });
  expect(asked.status, JSON.stringify(asked.body)).toBe(409);
  const done = await offerCall(handler, item.seller, refs, { ...body, confirmation: asked.body.disclosure });
  expect(done.status, JSON.stringify(done.body)).toBeLessThan(300);
}

async function listed(seller?: FixtureActor, offerTerms = terms("40.00")): Promise<Listed> {
  const s = seller ?? (await fx.readySeller());
  const product = await fx.activeProduct(s);
  const set = await handleSetProductResaleAvailabilityRequest(
    {
      productRef: product.productRef,
      contentType: "application/json",
      originHeader: ORIGIN,
      cookieHeader: s.cookieHeader,
      rawBody: JSON.stringify({ resaleAvailability: "AVAILABLE" }),
    },
    { db, now: next, appOrigin: ORIGIN },
  );
  expect(set.status).toBe(200);
  const created = await offerCall(handleCreateOfferRequest, s, { productRef: product.productRef }, { terms: offerTerms });
  expect(created.status).toBe(201);
  const item = { seller: s, ...product, offerRef: created.body.offerRef as string };
  await confirmed(handleActivateOfferRequest, item, {});
  return item;
}

async function standingVersion(item: Listed): Promise<string> {
  const offer = await db.offer.findUniqueOrThrow({ where: { offerRef: item.offerRef } });
  const row = await db.offerSourceRecordVersionRow.findFirstOrThrow({
    where: { offerSourceRecordId: offer.offerSourceRecordId, termsKind: "STANDING" },
    orderBy: { seq: "desc" },
  });
  return row.sourceRecordVersion;
}

// — Promotion Authorization and acceptance (Phase 1.41 / 1.44) —

function cycleCall(
  handler: typeof handleAcceptOfferPackageRequest,
  actor: FixtureActor,
  item: Listed,
  authorizationRef: string,
  body: unknown,
  now = next(),
): Promise<PromotionAuthorizationRouteResult> {
  return handler(
    { productRef: item.productRef, authorizationRef, contentType: "application/json", originHeader: ORIGIN, cookieHeader: actor.cookieHeader, rawBody: JSON.stringify(body) },
    { db, now: () => now, appOrigin: ORIGIN },
  );
}

async function approved(promoter: FixtureActor, item: Listed): Promise<string> {
  const r = await handleRequestPromotionAuthorizationRequest(
    { productRef: item.productRef, contentType: "application/json", originHeader: ORIGIN, cookieHeader: promoter.cookieHeader, rawBody: "{}" },
    { db, now: next, appOrigin: ORIGIN },
  );
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  const ref = r.body.authorizationRef as string;
  const d = await cycleCall(handleDecidePromotionAuthorizationRequest, item.seller, item, ref, { decision: "APPROVE" });
  expect(d.status).toBe(200);
  return ref;
}

async function accept(promoter: FixtureActor, item: Listed, authorizationRef: string): Promise<void> {
  const at = next();
  const v: PromoterOfferPackageView | null = await db.$transaction((tx) =>
    readPromoterOfferPackageByRefIn(tx, { authorizationRef, promoterParticipantId: promoter.participantId }, at),
  );
  expect(v).not.toBeNull();
  const promotion = v!.promotion === null ? null : (({ inForce: _d, ...rest }) => rest)(v!.promotion);
  const r = await cycleCall(handleAcceptOfferPackageRequest, promoter, item, authorizationRef, { offerRef: v!.offerRef, standing: v!.standing, promotion }, at);
  expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
}

// — Storefronts, written directly as the Listing suites do —

async function storefront(ownerParticipantId: string): Promise<{ id: string; handle: string }> {
  handles += 1;
  const id = `mon:storefront:${opaque()}`;
  const handle = `p145-shop-${handles}-${randomInt(1_000_000)}`;
  await db.storefront.create({
    data: {
      internalStorefrontId: id,
      storefrontSourceRecordId: `mon:srec:${opaque()}`,
      currentSourceRecordVersion: "1",
      ownerParticipantId,
      publicHandle: handle,
      lifecycle: "ACTIVE",
      visibility: "PUBLIC",
    },
  });
  return { id, handle };
}

/**
 * The ACTIVE Commercial Policy (7.5% + $1.00, half-up) named by
 * MONACADO_CHECKOUT_POLICY_ID. Since Phase 1.46C it is the fixture's own: Offer
 * versions now record the exact policy version their reference wholesale was
 * derived under (RESTRICT), so the policy must outlive every Offer row, which
 * only the fixture's cleanup orders correctly.
 */
async function configuredPolicy(): Promise<string> {
  return await fx.referencePolicy();
}

/** Everything this suite adds beyond the fixture: Listings, governance, Storefronts. */
async function cleanupListings(): Promise<void> {
  const accountIds = (await db.account.findMany({ where: { email: { startsWith: PREFIX } }, select: { id: true } })).map((a) => a.id);
  const participantIds = (
    await db.marketplaceParticipant.findMany({ where: { accountId: { in: accountIds } }, select: { id: true } })
  ).map((p) => p.id);
  const storefrontIds = (
    await db.storefront.findMany({ where: { ownerParticipantId: { in: participantIds } }, select: { internalStorefrontId: true } })
  ).map((s) => s.internalStorefrontId);
  const listingIds = (
    await db.listing.findMany({
      where: { OR: [{ storefrontId: { in: storefrontIds } }, { controllingParticipantId: { in: participantIds } }] },
      select: { internalListingId: true },
    })
  ).map((l) => l.internalListingId);
  await db.promotedListingCommercialUnavailability.deleteMany({ where: { internalListingId: { in: listingIds } } });
  await db.listingSourceRecordVersionRow.deleteMany({ where: { internalListingId: { in: listingIds } } });
  await db.listing.deleteMany({ where: { internalListingId: { in: listingIds } } });
  await db.storefrontGovernanceAssignment.deleteMany({ where: { internalStorefrontId: { in: storefrontIds } } });
  await db.storefront.deleteMany({ where: { internalStorefrontId: { in: storefrontIds } } });
}

interface Scene {
  item: Listed;
  promoter: FixtureActor;
  shop: { id: string; handle: string };
  authorizationRef: string;
}

/** A ready Promoter, APPROVED and accepted on a listed Product, with its own Storefront. */
async function scene(opts: { accept?: boolean; terms?: ReturnType<typeof terms> } = {}): Promise<Scene> {
  const item = await listed(undefined, opts.terms);
  const promoter = await fx.readyParticipant(["PROMOTER"]);
  const shop = await storefront(promoter.participantId);
  const authorizationRef = await approved(promoter, item);
  if (opts.accept !== false) await accept(promoter, item, authorizationRef);
  return { item, promoter, shop, authorizationRef };
}

const draft = (s: Scene, actor = s.promoter) =>
  createPromotedListingDraft(
    { productRef: s.item.productRef, storefrontHandle: s.shop.handle, actingAccountId: actor.accountId, now: next() },
    deps,
  );
type Policy = typeof POLICY;
const activate = (snapshot: ListingSnapshot, actor: FixtureActor, policy: Policy | null = POLICY) =>
  activatePromotedListing(
    { listingRef: snapshot.listingRef, expectedVersion: snapshot.currentVersion.sourceRecordVersion, actingAccountId: actor.accountId, now: next() },
    { db, policy },
  );
const commerce = (snapshot: ListingSnapshot, purpose: "ACTIVATION" | "TRANSACTION", at = next(), policy: Policy | null = POLICY) =>
  db.$transaction((tx) =>
    readPromotedListingCommerceIn(tx, { internalListingId: snapshot.record.internalListingId, at, policy, purpose }),
  );
const conflictNotices = (sellerParticipantId: string) =>
  db.notificationObligation.findMany({ where: { recipientParticipantId: sellerParticipantId, category: "OFFER_COMMERCIAL_CONFLICT" } });
const versionCount = (snapshot: ListingSnapshot) =>
  db.listingSourceRecordVersionRow.count({ where: { internalListingId: snapshot.record.internalListingId } });
const rejection = async (p: Promise<unknown>) => await p.then(() => undefined, (e: unknown) => e);

const describeDb = RUN ? describe : describe.skip;

describeDb("Phase 1.45 / 1.46C — promoted Listing integration", () => {
  beforeEach(async () => {
    await cleanupListings();
    await fx.cleanup();
  });
  afterAll(async () => {
    await cleanupListings();
    await fx.cleanup();
    await disconnectPrisma();
  });

  describe("draft creation", () => {
    it("creates a draft that carries NO price, names no Offer, and carries no legacy binding", async () => {
      const s = await scene();
      const snapshot = await draft(s);
      expect(snapshot.currentVersion.lifecycle).toBe("DRAFT");
      expect(snapshot.currentVersion.controllingParticipantId).toBe(s.promoter.participantId);
      expect(snapshot.currentVersion.placement).toEqual({ listingType: "PROMOTED", termsBasis: "PROMOTION_PACKAGE", retail: null });

      const row = await db.listingSourceRecordVersionRow.findFirstOrThrow({ where: { internalListingId: snapshot.record.internalListingId } });
      expect(row.promotedTermsBasis).toBe("PROMOTION_PACKAGE");
      for (const column of [
        row.retailPriceMinorUnits,
        row.retailPriceCurrency,
        row.acceptedInternalOfferId,
        row.acceptedOfferSourceRecordId,
        row.acceptedOfferSourceRecordVersion,
        row.acceptedWholesalePriceMinorUnits,
        row.acceptedWholesalePriceCurrency,
        row.acceptedCommissionCalculationPolicyVersion,
        row.acceptedAt,
        row.upstreamReviewState,
      ]) {
        expect(column).toBeNull();
      }
    });

    it("needs only an APPROVED cycle to draft — not yet an acceptance", async () => {
      const s = await scene({ accept: false });
      expect((await draft(s)).currentVersion.lifecycle).toBe("DRAFT");
    });

    it("refuses without an APPROVED cycle, and writes nothing", async () => {
      const item = await listed();
      const promoter = await fx.readyParticipant(["PROMOTER"]);
      const shop = await storefront(promoter.participantId);
      const refused = await rejection(draft({ item, promoter, shop, authorizationRef: "" }));
      expect(refused).toBeInstanceOf(PromotedListingRefusedError);
      expect((refused as PromotedListingRefusedError).reason).toBe("AUTHORIZATION_NOT_APPROVED");
      expect(await db.listing.count({ where: { storefrontId: shop.id } })).toBe(0);
    });

    it("refuses after a revocation and after a cancellation", async () => {
      const s = await scene();
      await cycleCall(handleDecidePromotionAuthorizationRequest, s.item.seller, s.item, s.authorizationRef, { decision: "REVOKE" });
      expect(await rejection(draft(s))).toMatchObject({ reason: "AUTHORIZATION_NOT_APPROVED" });

      const t = await scene();
      const cancelled = await cycleCall(handleCancelPromotionAuthorizationRequest, t.promoter, t.item, t.authorizationRef, {});
      expect(cancelled.status).toBe(200);
      expect(await rejection(draft(t))).toMatchObject({ reason: "AUTHORIZATION_NOT_APPROVED" });
    });

    it("refuses a Storefront the Promoter has no authority over", async () => {
      const s = await scene();
      const stranger = await fx.readyParticipant(["PROMOTER"]);
      const theirs = await storefront(stranger.participantId);
      const refused = await rejection(draft({ ...s, shop: theirs }));
      expect(refused).toBeInstanceOf(ListingNotAuthorizedError);
      expect((refused as ListingNotAuthorizedError).reasonCodes).toContain("STOREFRONT_AUTHORITY_REQUIRED");
    });

    it("refuses the Seller's own Storefront — that placement would be seller-direct", async () => {
      const s = await scene();
      const sellersShop = await storefront(s.item.seller.participantId);
      await db.storefrontGovernanceAssignment.create({
        data: {
          id: `mon:sgov:${opaque()}`,
          internalStorefrontId: sellersShop.id,
          participantId: s.promoter.participantId,
          role: "ADMIN",
          status: "ACTIVE",
          assignedAt: new Date(NOW),
        },
      });
      expect(await rejection(draft({ ...s, shop: sellersShop }))).toMatchObject({ reason: "STOREFRONT_OWNED_BY_SELLER" });
    });

    it("refuses a duplicate placement of the same Product in the same Storefront", async () => {
      const s = await scene();
      await draft(s);
      expect(await rejection(draft(s))).toBeInstanceOf(ListingAlreadyExistsError);
    });
  });

  describe("Phase 1.46C — a Promoter has no pricing authority (G1-D1)", () => {
    it("refuses any price-shaped draft input outright — never strips it — and writes nothing", async () => {
      const s = await scene();
      const base = { productRef: s.item.productRef, storefrontHandle: s.shop.handle, actingAccountId: s.promoter.accountId, now: next() };
      for (const injected of [
        { retail: usd(9_900) },
        { retail: null },
        { price: "99.00" },
        { retailPriceMinorUnits: 9_900 },
        { spread: 500 },
        { margin: "10" },
        { commission: 1_000 },
      ]) {
        const refused = await rejection(createPromotedListingDraft({ ...base, ...injected }, deps));
        expect(refused, JSON.stringify(injected)).toBeInstanceOf(PromotedListingRefusedError);
        expect((refused as PromotedListingRefusedError).reason).toBe("PROMOTER_PRICING_NOT_PERMITTED");
      }
      expect(await db.listing.count({ where: { storefrontId: s.shop.id } })).toBe(0);
    });

    it("prices a sale at the Seller's P with the frozen C — never a Promoter amount, even a legacy one on the row", async () => {
      const s = await scene();
      const active = await activate(await draft(s), s.promoter);
      /* Plant a legacy Promoter retail on the current row, as pre-1.46C history
         would carry: it must never be read. */
      await db.listingSourceRecordVersionRow.updateMany({
        where: { internalListingId: active.record.internalListingId },
        data: { retailPriceMinorUnits: 99_900n, retailPriceCurrency: "USD" },
      });
      const result = await commerce(active, "TRANSACTION");
      expect(result.economics).toMatchObject({
        ok: true,
        economics: {
          pricingModel: "SELLER_DEFINED_PRICE",
          commercialRetailPriceMinorUnits: 4_000,
          monacadoRetainedAmountMinorUnits: 400,
          morWholesaleAcquisitionAmountMinorUnits: 3_600,
          sellerFundedCommissionMinorUnits: 360,
          sellerProceedsMinorUnits: 3_240,
        },
      });
      expect(JSON.stringify(result.economics)).not.toContain("99900");
    });
  });

  describe("activation", () => {
    it("activates a draft whose terms are accepted, at the exact version shown — no price step", async () => {
      const s = await scene();
      const d = await draft(s);
      const active = await activate(d, s.promoter);
      expect(active.currentVersion.lifecycle).toBe("ACTIVE");
      expect(active.currentVersion.sourceRecordVersion).toBe("2");
      expect(active.currentVersion.placement).toMatchObject({ retail: null });
      const listing = await db.listing.findUniqueOrThrow({ where: { internalListingId: d.record.internalListingId } });
      expect(listing.lifecycle).toBe("ACTIVE");
      expect(listing.currentPlacementMarker).not.toBeNull();
    });

    it("reports every blocker of an unaccepted draft with no policy at once", async () => {
      const s = await scene({ accept: false });
      const d = await draft(s);
      const refused = await rejection(activate(d, s.promoter, null));
      expect(refused).toBeInstanceOf(PromotedListingNotReadyError);
      expect((refused as PromotedListingNotReadyError).blockers).toEqual(["TERMS_NOT_ACCEPTED", "NO_EFFECTIVE_COMMERCIAL_POLICY"]);
      expect(await versionCount(d)).toBe(1);
    });

    it("refuses with no commercial policy in force", async () => {
      const s = await scene();
      const d = await draft(s);
      expect(await rejection(activate(d, s.promoter, null))).toMatchObject({ blockers: ["NO_EFFECTIVE_COMMERCIAL_POLICY"] });
    });

    it("refuses an unready Promoter, naming why", async () => {
      const s = await scene();
      const d = await draft(s);
      await db.marketplaceParticipant.update({ where: { id: s.promoter.participantId }, data: { status: "DRAFT" } });
      const refused = (await rejection(activate(d, s.promoter))) as PromotedListingNotReadyError;
      expect(refused).toBeInstanceOf(PromotedListingNotReadyError);
      expect(refused.blockers).toEqual(["PARTICIPANT_NOT_ACTIVE"]);
    });

    it("refuses when the Product is no longer resale-AVAILABLE or the Offer is not ACTIVE", async () => {
      const s = await scene();
      const d = await draft(s);
      const set = await handleSetProductResaleAvailabilityRequest(
        {
          productRef: s.item.productRef,
          contentType: "application/json",
          originHeader: ORIGIN,
          cookieHeader: s.item.seller.cookieHeader,
          rawBody: JSON.stringify({ resaleAvailability: "WITHDRAWN" }),
        },
        { db, now: next, appOrigin: ORIGIN },
      );
      expect(set.status).toBe(200);
      expect(((await rejection(activate(d, s.promoter))) as PromotedListingNotReadyError).blockers).toContain("RESALE_NOT_AVAILABLE");
    });

    it("refuses a stale version: a change between view and click", async () => {
      const s = await scene();
      const shown = await draft(s);
      await activate(shown, s.promoter);
      expect(await rejection(activate(shown, s.promoter))).toBeInstanceOf(PromotedListingRefusedError);
      expect(
        await rejection(
          activatePromotedListing(
            { listingRef: shown.listingRef, expectedVersion: "7", actingAccountId: s.promoter.accountId, now: next() },
            { db, policy: POLICY },
          ),
        ),
      ).toMatchObject({ reason: "LISTING_NOT_DRAFT" });
      const fresh = await scene();
      const d = await draft(fresh);
      expect(
        await rejection(
          activatePromotedListing(
            { listingRef: d.listingRef, expectedVersion: "7", actingAccountId: fresh.promoter.accountId, now: next() },
            { db, policy: POLICY },
          ),
        ),
      ).toBeInstanceOf(ListingVersionStaleError);
    });

    it("refuses a second activation, and a withdrawn Listing", async () => {
      const s = await scene();
      const d = await draft(s);
      const active = await activate(d, s.promoter);
      expect(await rejection(activate(active, s.promoter))).toMatchObject({ reason: "LISTING_NOT_DRAFT" });
      const withdrawn = await withdrawPromotedListing({ listingRef: d.listingRef, actingAccountId: s.promoter.accountId, now: next() }, { db });
      expect(await rejection(activate(withdrawn, s.promoter))).toMatchObject({ reason: "LISTING_TERMINAL" });
    });

    it("includes five ACTIVE Listings per Storefront: the sixth waits until one is withdrawn", async () => {
      const s = await scene();
      /* Five ACTIVE Listings of other Products already in the Storefront. */
      for (let i = 0; i < 5; i += 1) {
        const other = await fx.activeProduct(s.item.seller);
        const internalListingId = cryptoListingIdProvider.nextInternalListingId();
        await insertFirstVersion(db, {
          internalListingId,
          listingSourceRecordId: cryptoListingIdProvider.nextListingSourceRecordId(),
          listingRef: syntheticListingRef(),
          storefrontId: s.shop.id,
          internalProductId: other.internalProductId,
          controllingParticipantId: s.promoter.participantId,
          placement: { listingType: "PROMOTED", termsBasis: "PROMOTION_PACKAGE", retail: null },
          authorizedByParticipantId: s.promoter.participantId,
          authorizedByActorId: s.promoter.accountId,
          recordedAt: new Date(NOW),
        });
        await db.listing.update({ where: { internalListingId }, data: { lifecycle: "ACTIVE" } });
      }
      const sixth = await draft(s);
      expect(await rejection(activate(sixth, s.promoter))).toMatchObject({ blockers: ["STOREFRONT_ACTIVE_LISTING_LIMIT"] });

      const one = await db.listing.findFirstOrThrow({ where: { storefrontId: s.shop.id, lifecycle: "ACTIVE" } });
      await withdrawPromotedListing({ listingRef: one.listingRef, actingAccountId: s.promoter.accountId, now: next() }, { db });
      expect((await activate(sixth, s.promoter)).currentVersion.lifecycle).toBe("ACTIVE");
      expect(await db.listing.count({ where: { storefrontId: s.shop.id, lifecycle: "ACTIVE" } })).toBe(5);
    });
  });

  describe("D12 / §20.4 — W at the instant; the frozen commission is never adjusted", () => {
    it("a later governed policy moves W at commitment, never C or the recorded W_ref", async () => {
      const s = await scene();
      const active = await activate(await draft(s), s.promoter);
      /* A stricter policy after the Seller authored version 1: 20% + $1.00. */
      expect(await fx.adoptPolicyVersion({ retainedPercentageBasisPoints: 2_000, retainedFixedAmountMinorUnits: 100 })).toBe("2");
      const policy = await resolvePromotedListingPolicy(db);
      expect(policy).toMatchObject({ policyVersion: "2", retainedPercentageBasisPoints: 2_000 });

      const result = await commerce(active, "TRANSACTION", next(), policy);
      /* W = 4000 − (800 + 100) = 3100; C = 360 still fits and is unchanged. */
      expect(result.economics).toMatchObject({
        ok: true,
        economics: { policyVersion: "2", morWholesaleAcquisitionAmountMinorUnits: 3_100, sellerFundedCommissionMinorUnits: 360, sellerProceedsMinorUnits: 2_740 },
      });
      const version = await db.offerSourceRecordVersionRow.findFirstOrThrow({
        where: { offer: { offerRef: s.item.offerRef }, sourceRecordVersion: "1" },
      });
      expect(version.calculatedCommissionMinorUnits).toBe(360n);
      expect(version.referenceWholesaleMinorUnits).toBe(3_600n);
      expect(version.referencePolicyVersion).toBe("1");
    });

    it("C > W at activation refuses, owes the Seller exactly one notice, and never adjusts C", async () => {
      /* A fixed $35.00 commission fits W_ref(4000) = 3600 under version 1. */
      const s = await scene({ terms: terms("40.00", { method: "FIXED_AMOUNT", amount: "35.00" }) });
      const d = await draft(s);
      await fx.adoptPolicyVersion({ retainedPercentageBasisPoints: 2_000, retainedFixedAmountMinorUnits: 100 });
      const policy = await resolvePromotedListingPolicy(db);
      /* W under version 2 = 3100 < C = 3500. */
      const refused = await rejection(activate(d, s.promoter, policy));
      expect(refused).toBeInstanceOf(PromotedListingNotReadyError);
      expect((refused as PromotedListingNotReadyError).blockers).toEqual(["COMMISSION_EXCEEDS_WHOLESALE"]);
      expect(await versionCount(d)).toBe(1);

      const notices = await conflictNotices(s.item.seller.participantId);
      expect(notices).toHaveLength(1);
      const offer = await db.offer.findUniqueOrThrow({ where: { offerRef: s.item.offerRef } });
      expect(notices[0]).toMatchObject({
        subjectKind: "OFFER",
        subjectRef: offer.offerSourceRecordId,
        subjectVersionRef: "1",
        contextCode: "COMMISSION_EXCEEDS_WHOLESALE",
        status: "UNREAD",
      });
      /* A second refused attempt owes no second notice. */
      await rejection(activate(d, s.promoter, policy));
      expect(await conflictNotices(s.item.seller.participantId)).toHaveLength(1);
      /* The Promoter never learns the Seller's wholesale; the notice names no amount. */
      expect(JSON.stringify(notices[0])).not.toMatch(/3500|3100|3600/);

      const version = await db.offerSourceRecordVersionRow.findFirstOrThrow({ where: { internalOfferId: offer.internalOfferId } });
      expect(version.fixedCommissionMinorUnits).toBe(3_500n);
      expect(version.calculatedCommissionMinorUnits).toBe(3_500n);

      /* Phase 1.46E — the refusal recorded a durable unavailability on that
         Offer version. A return to the authoring policy does NOT restore it
         (Contract §20.4: the Seller resolves the conflict only through a new
         governed Offer version; ruling R1 open). */
      const held = await rejection(activate(d, s.promoter, POLICY));
      expect((held as PromotedListingNotReadyError).blockers).toEqual(["COMMERCIALLY_UNAVAILABLE"]);
      expect(await versionCount(d)).toBe(1);
    });

    it("a transaction-purpose read reports the conflict and records nothing — only a commitment does", async () => {
      const s = await scene({ terms: terms("40.00", { method: "FIXED_AMOUNT", amount: "35.00" }) });
      const active = await activate(await draft(s), s.promoter);
      const stricter = { ...POLICY, policyVersion: "2", retainedPercentageBasisPoints: 2_000 };
      const result = await commerce(active, "TRANSACTION", next(), stricter);
      expect(result.blockers).toContain("COMMISSION_EXCEEDS_WHOLESALE");
      expect(result.commissionConflict).toMatchObject({ sellerParticipantId: s.item.seller.participantId, offerSourceRecordVersion: "1" });
      expect(await conflictNotices(s.item.seller.participantId)).toHaveLength(0);
    });
  });

  describe("derived effectiveness — nothing is written to the Listing", () => {
    it("a Seller revision suspends coverage until the Promoter accepts the new terms — and reprices the Listing", async () => {
      const s = await scene();
      const active = await activate(await draft(s), s.promoter);
      expect((await commerce(active, "TRANSACTION")).blockers).not.toContain("TERMS_NOT_ACCEPTED");

      await confirmed(handleReviseOfferRequest, s.item, { expectedVersion: await standingVersion(s.item), terms: terms("45.00") });
      const after = await commerce(active, "TRANSACTION");
      expect(after.blockers).toContain("TERMS_NOT_ACCEPTED");
      /* P = $45.00: W_ref = 4500 − (338 + 100) = 4062; C = 10% → 406, half-up. */
      expect(after.governingTerms?.pricing).toEqual({ sellerPriceMinorUnits: 4_500, currency: "USD", frozenCommissionMinorUnits: 406 });
      expect(after.economics).toMatchObject({ ok: true, economics: { commercialRetailPriceMinorUnits: 4_500 } });

      await accept(s.promoter, s.item, s.authorizationRef);
      expect((await commerce(active, "TRANSACTION")).blockers).not.toContain("TERMS_NOT_ACCEPTED");
      expect(await versionCount(active)).toBe(2);
      expect((await db.listing.findUniqueOrThrow({ where: { internalListingId: active.record.internalListingId } })).lifecycle).toBe("ACTIVE");
    });

    it("a promotion governs only while it runs, and is warned of before", async () => {
      const s = await scene();
      const active = await activate(await draft(s), s.promoter);
      const at = new Date(clock).toISOString();
      const window = { effectiveFrom: plus(at, 600), effectiveUntil: plus(at, 720) };
      await confirmed(handleSchedulePromotionRequest, s.item, { expectedVersion: await standingVersion(s.item), price: "30.00", ...window });
      await accept(s.promoter, s.item, s.authorizationRef);

      const before = await commerce(active, "TRANSACTION");
      expect(before.governingTerms?.pricing?.sellerPriceMinorUnits).toBe(4_000);
      expect(before.upcomingPromotion).toMatchObject({ effectiveFrom: window.effectiveFrom, economics: { ok: true } });

      advancePast(window.effectiveFrom);
      const during = await commerce(active, "TRANSACTION");
      /* The promotion's own P and C: W_ref(3000) = 2675; 10% → 268 (half-up). */
      expect(during.governingTerms?.pricing).toEqual({ sellerPriceMinorUnits: 3_000, currency: "USD", frozenCommissionMinorUnits: 268 });
      expect(during.blockers).not.toContain("TERMS_NOT_ACCEPTED");

      advancePast(window.effectiveUntil);
      const afterwards = await commerce(active, "TRANSACTION");
      expect(afterwards.governingTerms?.pricing?.sellerPriceMinorUnits).toBe(4_000);
      expect(await versionCount(active)).toBe(2);
    });

    it("revocation suspends it; a new approval and acceptance restore it — the same Listing", async () => {
      const s = await scene();
      const active = await activate(await draft(s), s.promoter);
      await cycleCall(handleDecidePromotionAuthorizationRequest, s.item.seller, s.item, s.authorizationRef, { decision: "REVOKE" });
      expect((await commerce(active, "TRANSACTION")).blockers).toContain("AUTHORIZATION_NOT_APPROVED");
      expect((await db.listing.findUniqueOrThrow({ where: { internalListingId: active.record.internalListingId } })).lifecycle).toBe("ACTIVE");

      const again = await approved(s.promoter, s.item);
      /* A new cycle inherits no acceptance. */
      expect((await commerce(active, "TRANSACTION")).blockers).toContain("TERMS_NOT_ACCEPTED");
      await accept(s.promoter, s.item, again);
      const restored = await commerce(active, "TRANSACTION");
      expect(restored.blockers).not.toContain("AUTHORIZATION_NOT_APPROVED");
      expect(restored.blockers).not.toContain("TERMS_NOT_ACCEPTED");
      expect(await versionCount(active)).toBe(2);
    });

    it("a Promoter's cancellation suspends it, and withdrawal still works afterwards", async () => {
      const s = await scene();
      const active = await activate(await draft(s), s.promoter);
      await cycleCall(handleCancelPromotionAuthorizationRequest, s.promoter, s.item, s.authorizationRef, {});
      expect((await commerce(active, "TRANSACTION")).blockers).toContain("AUTHORIZATION_NOT_APPROVED");

      const withdrawn = await withdrawPromotedListing({ listingRef: active.listingRef, actingAccountId: s.promoter.accountId, now: next() }, { db });
      expect(withdrawn.currentVersion.lifecycle).toBe("WITHDRAWN");
      expect(
        await rejection(withdrawPromotedListing({ listingRef: active.listingRef, actingAccountId: s.promoter.accountId, now: next() }, { db })),
      ).toBeInstanceOf(ListingNotWithdrawableError);
      const row = await db.listing.findUniqueOrThrow({ where: { internalListingId: active.record.internalListingId } });
      expect(row.currentPlacementMarker).toBeNull();
    });

    it("binds exactly what governed on a pass, for the later transaction phase", async () => {
      const s = await scene();
      const active = await activate(await draft(s), s.promoter);
      await db.storefront.update({ where: { internalStorefrontId: s.shop.id }, data: { lifecycle: "ACTIVE" } });
      const result = await commerce(active, "TRANSACTION");
      /* The Storefront owner here has commerce approval, so it is exposed. */
      expect(result.blockers).toEqual([]);
      expect(result.eligible).toBe(true);
      expect(result.commissionConflict).toBeNull();
      expect(result.notEvaluated).toEqual(["CROSS_ACCOUNT_ECONOMIC_PRINCIPAL", "TRANSACTION_CONDITIONS"]);
      expect(result.bound).toMatchObject({
        governing: { termsKind: "STANDING", economicsVersion: await standingVersion(s.item) },
        /* P 4000 = Seller 3240 + Promoter C 360 + Monacado 400. */
        economics: { commercialRetailPriceMinorUnits: 4_000, sellerProceedsMinorUnits: 3_240, sellerFundedCommissionMinorUnits: 360, monacadoRetainedAmountMinorUnits: 400 },
      });
    });
  });

  describe("closure of the old path and of checkout", () => {
    it("the retired Offer-copying path refuses", async () => {
      const s = await scene();
      const offer = await db.offer.findUniqueOrThrow({ where: { offerRef: s.item.offerRef } });
      const refused = await rejection(
        createPromotedListing(
          {
            storefrontId: s.shop.id,
            internalProductId: s.item.internalProductId,
            controllingParticipantId: s.promoter.participantId,
            retail: usd(5_000),
            acceptedOfferSourceRecordId: offer.offerSourceRecordId,
            acceptedOfferSourceRecordVersion: "1",
            acquisitionPolicy: POLICY,
            actingAccountId: s.promoter.accountId,
            now: next(),
          },
          { db },
        ),
      );
      expect(refused).toBeInstanceOf(PromotedListingPathRetiredError);
      expect(await db.listing.count({ where: { storefrontId: s.shop.id } })).toBe(0);
    });

    it("checkout quotes the Seller's P for an ACTIVE, fully eligible package-based Listing and binds its authority", async () => {
      const s = await scene();
      const policyId = await configuredPolicy();
      const active = await activate(await draft(s), s.promoter);
      const orders = await db.order.count();
      const prepared = await prepareCheckout(
        {
          internalListingId: active.record.internalListingId,
          buyerAccountId: null,
          taxAmountMinorUnits: 0,
          shippingAmountMinorUnits: 0,
          otherPassThroughAmountMinorUnits: 0,
          currency: "USD",
          productAvailability: "available",
          placedAt: next(),
        } as never,
        policyId,
        { db },
      );
      expect(prepared).toMatchObject({
        transactionType: "PROMOTED",
        sellerParticipantId: s.item.seller.participantId,
        promoterParticipantId: s.promoter.participantId,
        promotedBinding: { offerSourceRecordVersion: await standingVersion(s.item) },
        quote: { quotedCommercialRetailAmountMinorUnits: 4_000, currency: "USD" },
      });
      /* Preparation writes nothing. */
      expect(await db.order.count()).toBe(orders);
    });

    it("the schema refuses a legacy binding on a package-based row", async () => {
      const s = await scene();
      const d = await draft(s);
      await expect(
        db.listingSourceRecordVersionRow.updateMany({
          where: { internalListingId: d.record.internalListingId },
          data: { acceptedAt: new Date(NOW) },
        }),
      ).rejects.toThrow();
      await expect(
        db.listingSourceRecordVersionRow.updateMany({
          where: { internalListingId: d.record.internalListingId },
          data: { upstreamReviewState: "NO_UPSTREAM_CHANGE" },
        }),
      ).rejects.toThrow();
    });

    it("resolves no policy from an unset or malformed identity — fail closed", async () => {
      expect(await resolvePromotedListingPolicy(db, {})).toBeNull();
      expect(await resolvePromotedListingPolicy(db, { MONACADO_CHECKOUT_POLICY_ID: "not-a-policy" })).toBeNull();
    });
  });

  describe("routes and privacy", () => {
    const call = (
      handler: (r: never, d: never) => Promise<PromotedListingRouteResult>,
      actor: FixtureActor | null,
      ref: { productRef: string } | { listingRef: string },
      body: unknown,
      origin = ORIGIN,
    ) =>
      handler(
        {
          ...ref,
          contentType: "application/json",
          originHeader: origin,
          cookieHeader: actor?.cookieHeader ?? null,
          rawBody: JSON.stringify(body),
        } as never,
        { db, now: next, appOrigin: ORIGIN } as never,
      );

    it("drafts, activates, and withdraws through the routes, answering references only — no price anywhere", async () => {
      const s = await scene();
      const policyId = await configuredPolicy();
      expect(await resolvePromotedListingPolicy(db)).toMatchObject({ policyId, retainedPercentageBasisPoints: 750 });

      const created = await call(handleCreatePromotedListingRequest, s.promoter, { productRef: s.item.productRef }, { storefrontHandle: s.shop.handle });
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      expect(Object.keys(created.body).sort()).toEqual(["lifecycle", "listingRef", "version"]);
      expect(created.body).toMatchObject({ lifecycle: "DRAFT", version: "1" });
      const listingRef = created.body.listingRef as string;

      const activated = await call(handleActivatePromotedListingRequest, s.promoter, { listingRef }, { expectedVersion: "1" });
      expect(activated).toMatchObject({ status: 200, body: { lifecycle: "ACTIVE", version: "2" } });

      const withdrawn = await call(handleWithdrawPromotedListingRequest, s.promoter, { listingRef }, {});
      expect(withdrawn).toMatchObject({ status: 200, body: { lifecycle: "WITHDRAWN", version: "3" } });

      for (const r of [created, activated, withdrawn]) {
        const json = JSON.stringify(r.body);
        expect(json).not.toMatch(/mon:[a-z]+:/);
        expect(json).not.toMatch(/retail|price|amount/i);
        expect(json).not.toContain(s.promoter.participantId);
        expect(json).not.toContain(s.item.seller.participantId);
        expect(findParticipantPrivacyViolations(r.body)).toEqual([]);
      }
    });

    it("refuses a Promoter price through the create route and the retired price route — explicitly, writing nothing", async () => {
      const s = await scene();
      const injected = await call(
        handleCreatePromotedListingRequest,
        s.promoter,
        { productRef: s.item.productRef },
        { storefrontHandle: s.shop.handle, retail: { amount: "99.00", currency: "USD" } },
      );
      expect(injected).toEqual({
        status: 409,
        body: { error: CODES.refused, reason: "PROMOTER_PRICING_NOT_PERMITTED" },
        headers: injected.headers,
      });
      expect(await db.listing.count({ where: { storefrontId: s.shop.id } })).toBe(0);

      const d = await draft(s);
      const stranger = await fx.readyParticipant(["PROMOTER"]);
      for (const actor of [s.promoter, stranger]) {
        expect(await call(handleSetPromotedListingPriceRequest, actor, { listingRef: d.listingRef }, { amount: "60.00", currency: "USD" })).toMatchObject({
          status: 409,
          body: { error: CODES.refused, reason: "PROMOTER_PRICING_NOT_PERMITTED" },
        });
      }
      /* Still origin- and session-checked first. */
      expect(await call(handleSetPromotedListingPriceRequest, null, { listingRef: d.listingRef }, { amount: "60.00", currency: "USD" })).toMatchObject({
        status: 401,
      });
      expect(
        await call(handleSetPromotedListingPriceRequest, s.promoter, { listingRef: d.listingRef }, { amount: "60.00", currency: "USD" }, "https://evil.test"),
      ).toMatchObject({ status: 403 });
      expect(await versionCount(d)).toBe(1);
    });

    it("fails closed through the routes when no commercial policy is configured", async () => {
      const s = await scene();
      const created = await call(handleCreatePromotedListingRequest, s.promoter, { productRef: s.item.productRef }, { storefrontHandle: s.shop.handle });
      const listingRef = created.body.listingRef as string;
      delete process.env.MONACADO_CHECKOUT_POLICY_ID;
      expect(await call(handleActivatePromotedListingRequest, s.promoter, { listingRef }, { expectedVersion: "1" })).toMatchObject({
        status: 409,
        body: { error: CODES.notReady, blockers: ["NO_EFFECTIVE_COMMERCIAL_POLICY"] },
      });
    });

    it("refuses a stranger, a forged body, a foreign origin, and no session — each bounded", async () => {
      const s = await scene();
      const d = await draft(s);
      const stranger = await fx.readyParticipant(["PROMOTER"]);
      expect(await call(handleActivatePromotedListingRequest, stranger, { listingRef: d.listingRef }, { expectedVersion: "1" })).toMatchObject({
        status: 404,
        body: { error: CODES.listingNotAvailable },
      });
      expect(
        await call(handleCreatePromotedListingRequest, s.promoter, { productRef: s.item.productRef }, { storefrontHandle: s.shop.handle, offerRef: s.item.offerRef }),
      ).toMatchObject({ status: 400, body: { error: CODES.invalidRequest } });
      expect(
        await call(handleActivatePromotedListingRequest, s.promoter, { listingRef: d.listingRef }, { expectedVersion: "1", lifecycle: "ACTIVE" }),
      ).toMatchObject({ status: 400 });
      expect(await call(handleWithdrawPromotedListingRequest, s.promoter, { listingRef: d.listingRef }, {}, "https://evil.test")).toMatchObject({
        status: 403,
        body: { error: CODES.crossOrigin },
      });
      expect(await call(handleWithdrawPromotedListingRequest, null, { listingRef: d.listingRef }, {})).toMatchObject({
        status: 401,
        body: { error: CODES.unauthenticated },
      });
      expect(await call(handleActivatePromotedListingRequest, s.promoter, { listingRef: d.listingRef }, { expectedVersion: "7" })).toMatchObject({
        status: 409,
        body: { error: CODES.versionStale },
      });
      expect(await versionCount(d)).toBe(1);
    });

    it("the Promoter's own view shows the Seller's price and its commission — no internal id, Seller identity, wholesale, or authorization", async () => {
      const s = await scene();
      await draft(s);
      const views = await db.$transaction((tx) =>
        readPromoterListingsForProductIn(tx, {
          internalProductId: s.item.internalProductId,
          promoterParticipantId: s.promoter.participantId,
          at: next(),
          policy: POLICY,
        }),
      );
      expect(views).toHaveLength(1);
      expect(views[0]).toMatchObject({
        lifecycle: "DRAFT",
        storefrontHandle: s.shop.handle,
        blockers: [],
        economics: { ok: true, priceMinorUnits: 4_000, promoterCommissionMinorUnits: 360, currency: "USD" },
      });
      const json = JSON.stringify(views);
      expect(json).not.toMatch(/mon:[a-z]+:/);
      expect(json).not.toContain(s.item.seller.participantId);
      expect(json).not.toContain(s.authorizationRef);
      expect(json).not.toMatch(/participantId|accountId|authorizationId|acceptance|wholesale|retained|sellerProceeds|retail/i);
    });
  });

  // — Phase 1.46D — governed capsule projection, against the real gate —

  describe("Phase 1.46D — a promoted capsule is priced only by the governing Offer version", () => {
    const NODE = {
      listing: `an:node:${"1".repeat(26)}`,
      product: `an:node:${"2".repeat(26)}`,
      storefront: `an:node:${"3".repeat(26)}`,
      promoter: `an:node:${"4".repeat(26)}`,
      offer: `an:node:${"5".repeat(26)}`,
      seller: `an:node:${"6".repeat(26)}`,
    };

    /**
     * What a publication caller does: resolve the gate's input, read the exact
     * current source version, and bind Registrar Nodes (synthetic here). The
     * upstream facts are the healthy ones; the gate is what decides.
     */
    async function projection(snapshot: ListingSnapshot, at = next(), policy: Policy | null = POLICY) {
      const input = await db.$transaction((tx) =>
        readPromotedListingProjectionInputIn(tx, { internalListingId: snapshot.record.internalListingId, at, policy }),
      );
      const sourceVersion = await getCurrentSourceVersion(snapshot.record.internalListingId, { db });
      const context: ListingProjectionContext = {
        listingBinding: { listingNode: NODE.listing, internalListingId: sourceVersion.internalListingId },
        productBinding: { productNode: NODE.product, internalProductId: sourceVersion.internalProductId },
        storefrontBinding: { storefrontNode: NODE.storefront, storefrontId: sourceVersion.storefrontId },
        controllerBinding: { controllerAuthorityNode: NODE.promoter, controllingParticipantId: sourceVersion.controllingParticipantId },
        sourceVersionBinding: {
          listingSourceRecordId: sourceVersion.listingSourceRecordId,
          sourceRecordVersion: sourceVersion.sourceRecordVersion,
        },
        upstream: {
          productAvailability: "available",
          storefrontLifecycle: "ACTIVE",
          storefrontVisibility: "PUBLIC",
          storefrontGoLiveApproval: "APPROVED",
          controllingParticipantStatus: "ACTIVE",
          controllingRoleStatus: "ACTIVE",
        },
        ...(input === null
          ? {}
          : {
              promotedCommerce: {
                governingOfferVersion: input.governingOfferVersion,
                sellerPriceMinorUnits: input.sellerPriceMinorUnits,
                sellerPriceCurrency: input.sellerPriceCurrency,
                offerBinding: { offerNode: NODE.offer, internalOfferId: input.internalOfferId },
                sellerBinding: { sellerAuthorityNode: NODE.seller, sellerParticipantId: input.sellerParticipantId },
              },
            }),
        capsuleId: `an:capsule:${"7".repeat(26)}`,
        capsuleVersion: SUPPORTED_LISTING_CAPSULE_VERSION,
        mappingVersion: LISTING_PROJECTION_MAPPING_VERSION,
        generatedAt: at,
        nodePolicy: { ref: "mon:policy:node/listing", version: "1" },
        capsulePolicy: { ref: "mon:policy:capsule/listing", version: "1" },
      };
      return { input, sourceVersion, project: () => listingSourceRecordToCapsuleProjection({ sourceVersion, context }) };
    }

    const refusedAsNotPurchasable = (fn: () => unknown) => {
      expect(fn).toThrow(ListingProjectionError);
      try {
        fn();
      } catch (error) {
        expect((error as ListingProjectionError).code).toBe("NOT_PROJECTION_ELIGIBLE");
      }
    };

    it("projects a conforming 2.0.0 capsule at the governing Offer version's P, naming Offer, Seller, and Promoter", async () => {
      const s = await scene();
      const active = await activate(await draft(s), s.promoter);
      const { input, sourceVersion, project } = await projection(active);
      const offer = await db.offer.findUniqueOrThrow({ where: { offerRef: s.item.offerRef } });
      const governing = await db.offerSourceRecordVersionRow.findFirstOrThrow({
        where: { internalOfferId: offer.internalOfferId, sourceRecordVersion: input!.governingOfferVersion },
      });
      /* The price is the Offer version's own recorded P — nothing else. */
      expect(input).toEqual({
        governingOfferVersion: "1",
        sellerPriceMinorUnits: Number(governing.sellerPriceMinorUnits),
        sellerPriceCurrency: "USD",
        internalOfferId: offer.internalOfferId,
        sellerParticipantId: s.item.seller.participantId,
      });
      expect(governing.sellerPriceMinorUnits).toBe(4_000n);

      const capsule = project();
      expect(validateListingCapsuleProjection(capsule)).toMatchObject({ ok: true, version: "2.0.0" });
      expect(capsule.data).toEqual({
        listingType: "PROMOTED",
        price: { basePrice: 4_000, priceCurrency: "USD", priceBasis: "SELLER_DEFINED_OFFER_PRICE", governingOfferVersion: "1" },
        relationships: {
          offeredProduct: NODE.product,
          listedInStorefront: NODE.storefront,
          operatedBy: NODE.promoter,
          pricedByOffer: NODE.offer,
          sellerAuthority: NODE.seller,
        },
      });
      expect(capsule.metadata.provenance).toMatchObject({
        sourceRecordId: sourceVersion.listingSourceRecordId,
        sourceRecordVersion: sourceVersion.sourceRecordVersion,
        generatorVersion: LISTING_PROJECTION_MAPPING_VERSION,
      });
      /* W_ref 3600, C 360, retained 400, Seller 3240: none is public. */
      expect(JSON.stringify(capsule)).not.toMatch(/3600|"360"|:360|3240|wholesale|commission|retained|proceeds/i);
    });

    it("a Promoter price planted on the row, or injected at the route, never reaches the capsule", async () => {
      const s = await scene();
      const active = await activate(await draft(s), s.promoter);
      const before = (await projection(active)).project();
      await db.listingSourceRecordVersionRow.updateMany({
        where: { internalListingId: active.record.internalListingId },
        data: { retailPriceMinorUnits: 99_900n, retailPriceCurrency: "USD" },
      });
      const r = await handleSetPromotedListingPriceRequest(
        {
          listingRef: active.listingRef,
          contentType: "application/json",
          originHeader: ORIGIN,
          cookieHeader: s.promoter.cookieHeader,
          rawBody: JSON.stringify({ retail: "1.00" }),
        },
        { db, now: next, appOrigin: ORIGIN },
      );
      expect(r.status).toBe(409);
      const after = (await projection(active)).project();
      expect(after.data).toEqual(before.data);
      expect(JSON.stringify(after)).not.toContain("99900");
    });

    it("a running promotion publishes its own P and version; the standing price returns when it ends", async () => {
      const s = await scene();
      const active = await activate(await draft(s), s.promoter);
      const at = new Date(clock).toISOString();
      const window = { effectiveFrom: plus(at, 600), effectiveUntil: plus(at, 720) };
      await confirmed(handleSchedulePromotionRequest, s.item, { expectedVersion: await standingVersion(s.item), price: "30.00", ...window });
      await accept(s.promoter, s.item, s.authorizationRef);

      const standing = (await projection(active)).project();
      advancePast(window.effectiveFrom);
      const during = await projection(active);
      expect(during.input).toMatchObject({ sellerPriceMinorUnits: 3_000, governingOfferVersion: "2" });
      expect(during.project().data.price).toMatchObject({ basePrice: 3_000, governingOfferVersion: "2" });
      advancePast(window.effectiveUntil);
      const afterwards = (await projection(active)).project();
      expect(afterwards.data).toEqual(standing.data);
    });

    it("an unresolved commission conflict (C > W) prevents publication and records no notice", async () => {
      const s = await scene({ terms: terms("40.00", { method: "FIXED_AMOUNT", amount: "35.00" }) });
      const active = await activate(await draft(s), s.promoter);
      const stricter = { ...POLICY, policyVersion: "2", retainedPercentageBasisPoints: 2_000 };
      const conflicted = await projection(active, next(), stricter);
      expect(conflicted.input).toBeNull();
      refusedAsNotPurchasable(conflicted.project);
      expect(await conflictNotices(s.item.seller.participantId)).toHaveLength(0);
      /* No policy in force fails closed the same way. */
      expect((await projection(active, next(), null)).input).toBeNull();
      /* C is untouched; under the authoring policy it publishes again. */
      expect((await projection(active, next(), POLICY)).project().data.price.basePrice).toBe(4_000);
    });

    it("revocation, a suspended Product, and a withdrawn Listing each stop publication as purchasable", async () => {
      const s = await scene();
      const active = await activate(await draft(s), s.promoter);
      expect((await projection(active)).input).not.toBeNull();

      await cycleCall(handleDecidePromotionAuthorizationRequest, s.item.seller, s.item, s.authorizationRef, { decision: "REVOKE" });
      const revoked = await projection(active);
      expect(revoked.input).toBeNull();
      refusedAsNotPurchasable(revoked.project);
      await accept(s.promoter, s.item, await approved(s.promoter, s.item));
      expect((await projection(active)).input).not.toBeNull();

      await suspendProduct(
        {
          internalProductId: s.item.internalProductId,
          reasonCode: "SAFETY_CONCERN",
          actingAccountId: await fx.seedOperator("product:suspend"),
          suspendedAt: next(),
        },
        { db },
      );
      const suspended = await projection(active);
      expect(suspended.input).toBeNull();
      refusedAsNotPurchasable(suspended.project);

      const withdrawn = await withdrawPromotedListing(
        { listingRef: active.listingRef, actingAccountId: s.promoter.accountId, now: next() },
        { db },
      );
      const gone = await projection(withdrawn);
      expect(gone.input).toBeNull();
      refusedAsNotPurchasable(gone.project);
    });

    it("a Seller's resale withdrawal stops publication as purchasable", async () => {
      const s = await scene();
      const active = await activate(await draft(s), s.promoter);
      const w = await handleSetProductResaleAvailabilityRequest(
        {
          productRef: s.item.productRef,
          contentType: "application/json",
          originHeader: ORIGIN,
          cookieHeader: s.item.seller.cookieHeader,
          rawBody: JSON.stringify({ resaleAvailability: "WITHDRAWN" }),
        },
        { db, now: next, appOrigin: ORIGIN },
      );
      expect(w.status, JSON.stringify(w.body)).toBe(200);
      const after = await projection(active);
      expect(after.input).toBeNull();
      refusedAsNotPurchasable(after.project);
    });

    it("projection reads only: no Listing, Offer, notification, or publication row is written", async () => {
      const s = await scene();
      const active = await activate(await draft(s), s.promoter);
      const counts = async () => ({
        listingVersions: await versionCount(active),
        offerVersions: await db.offerSourceRecordVersionRow.count({
          where: { internalOfferId: (await db.offer.findUniqueOrThrow({ where: { offerRef: s.item.offerRef } })).internalOfferId },
        }),
        notices: await db.notificationObligation.count({
          where: { recipientParticipantId: { in: [s.item.seller.participantId, s.promoter.participantId] } },
        }),
      });
      const before = await counts();
      for (let i = 0; i < 2; i += 1) (await projection(active)).project();
      const stricter = { ...POLICY, policyVersion: "2", retainedPercentageBasisPoints: 9_000 };
      await projection(active, next(), stricter);
      expect(await counts()).toEqual(before);
    });
  });

  // — Phase 1.46E — durable promoted Listing availability —

  describe("Phase 1.46E — durable commercial unavailability (Contract §20.4)", () => {
    /* P = $40.00 with a fixed $35.00 commission: W = 3600 under POLICY (7.5% +
       $1.00) prices it; W = 3100 under STRICTER (20% + $1.00) does not. */
    const FIXED_35 = { method: "FIXED_AMOUNT", amount: "35.00" };
    const STRICTER = { ...POLICY, policyVersion: "2", retainedPercentageBasisPoints: 2_000 };
    const evaluate = (snapshot: ListingSnapshot, policy: Policy | null = POLICY, at = next()) =>
      evaluatePromotedListingAvailability({ internalListingId: snapshot.record.internalListingId, at }, { db, policy });
    const rows = (where: Record<string, unknown> = {}) =>
      db.promotedListingCommercialUnavailability.findMany({ where, orderBy: { internalListingId: "asc" } });
    const checkoutInput = (snapshot: ListingSnapshot, placedAt = next()) =>
      ({
        internalListingId: snapshot.record.internalListingId,
        buyerAccountId: null,
        taxAmountMinorUnits: 0,
        shippingAmountMinorUnits: 0,
        otherPassThroughAmountMinorUnits: 0,
        currency: "USD",
        productAvailability: "available",
        placedAt,
      }) as never;
    /** An ACTIVE promoted Listing on a $35.00 fixed commission, then held by an evaluation under STRICTER. */
    async function held() {
      const s = await scene({ terms: terms("40.00", FIXED_35) });
      const active = await activate(await draft(s), s.promoter);
      const evaluation = await evaluate(active, STRICTER);
      return { s, active, evaluation };
    }

    it("1. a valid promoted Listing stays eligible, and an evaluation records nothing", async () => {
      const s = await scene();
      const active = await activate(await draft(s), s.promoter);
      const result = await evaluate(active);
      expect(result).toMatchObject({ evaluated: true, available: true, recorded: false, cleared: 0, sellerActionRequired: false, unavailability: null });
      expect(await rows({ internalListingId: active.record.internalListingId })).toHaveLength(0);
      expect(await conflictNotices(s.item.seller.participantId)).toHaveLength(0);
    });

    it("2. C > W records a durable unavailability with its Offer version, policy version, reason, and notice — and touches nothing else", async () => {
      const { s, active, evaluation } = await held();
      expect(evaluation).toMatchObject({ evaluated: true, available: false, recorded: true, sellerActionRequired: true });
      expect(evaluation.blockers).toEqual(expect.arrayContaining(["COMMISSION_EXCEEDS_WHOLESALE", "COMMERCIALLY_UNAVAILABLE"]));
      const offer = await db.offer.findUniqueOrThrow({ where: { offerRef: s.item.offerRef } });
      const [row] = await rows({ internalListingId: active.record.internalListingId });
      const notices = await conflictNotices(s.item.seller.participantId);
      expect(notices).toHaveLength(1);
      expect(row).toMatchObject({
        internalProductId: s.item.internalProductId,
        internalOfferId: offer.internalOfferId,
        offerSourceRecordId: offer.offerSourceRecordId,
        offerSourceRecordVersion: "1",
        sellerParticipantId: s.item.seller.participantId,
        commercialPolicyId: STRICTER.policyId,
        commercialPolicyVersion: "2",
        reasonCode: "COMMISSION_EXCEEDS_WHOLESALE",
        detectionContext: "EVALUATION",
        notificationObligationId: notices[0]!.id,
        clearedAt: null,
        clearedReasonCode: null,
      });
      /* The Listing keeps its lifecycle and history (DRAFT 1, ACTIVE 2 — no
         version written for this); C, W_ref, and P are untouched. */
      expect(await versionCount(active)).toBe(2);
      expect((await db.listing.findUniqueOrThrow({ where: { internalListingId: active.record.internalListingId } })).lifecycle).toBe("ACTIVE");
      const version = await db.offerSourceRecordVersionRow.findFirstOrThrow({ where: { internalOfferId: offer.internalOfferId } });
      expect(version).toMatchObject({ sellerPriceMinorUnits: 4_000n, calculatedCommissionMinorUnits: 3_500n, referenceWholesaleMinorUnits: 3_600n });
    });

    it("3. repeated evaluations and refused commitments owe one notice and keep one row per Listing", async () => {
      const { s, active } = await held();
      for (let i = 0; i < 3; i += 1) await evaluate(active, STRICTER);
      expect(await rejection(prepareCommittedCheckout(checkoutInput(active), STRICTER.policyId, { db }))).toBeInstanceOf(Error);
      expect(await rows({ internalListingId: active.record.internalListingId })).toHaveLength(1);
      expect(await conflictNotices(s.item.seller.participantId)).toHaveLength(1);
    });

    it("4. concurrent detections converge: one row per Listing, one notice", async () => {
      const s = await scene({ terms: terms("40.00", FIXED_35) });
      const active = await activate(await draft(s), s.promoter);
      const commerce0 = await commerce(active, "TRANSACTION", next(), STRICTER);
      const conflict = commerce0.commissionConflict!;
      expect(conflict).toMatchObject({ reasonCode: "COMMISSION_EXCEEDS_WHOLESALE", commercialPolicyVersion: "2" });
      const at = next();
      const results = await Promise.all([
        ...Array.from({ length: 4 }, () => recordCommercialUnavailability(conflict, at, "CHECKOUT", { db })),
        ...Array.from({ length: 3 }, () => evaluate(active, STRICTER, at)),
      ]);
      expect(results.slice(0, 4).some((r) => r === true)).toBe(true);
      expect(await rows({ internalListingId: active.record.internalListingId })).toHaveLength(1);
      expect(await conflictNotices(s.item.seller.participantId)).toHaveLength(1);
      expect((await evaluate(active)).available).toBe(false);
    });

    it("5. no commitment proceeds while unavailable — even under a policy that would price the version", async () => {
      const { active } = await held();
      const policyId = await configuredPolicy();
      const orders = await db.order.count();
      /* The configured policy (7.5% + $1.00) prices C = 3500 ≤ W = 3600 — the durable state still refuses. */
      const refused = await rejection(prepareCheckout(checkoutInput(active), policyId, { db }));
      expect(refused).toBeInstanceOf(ListingNotPurchasableError);
      expect((refused as ListingNotPurchasableError).blockingReasons).toEqual(["COMMERCIALLY_UNAVAILABLE"]);
      expect(await rejection(prepareCommittedCheckout(checkoutInput(active), policyId, { db }))).toBeInstanceOf(ListingNotPurchasableError);
      expect(await db.order.count()).toBe(orders);
    });

    it("6/7. the public Listing view, the Promoter's panel, the catalog, and the capsule input agree", async () => {
      const { s, active } = await held();
      const policyId = await configuredPolicy();
      const at = next();
      const view = await readListingCheckoutView({ internalListingId: active.record.internalListingId, policyId, now: at }, { db });
      expect(view).toEqual({
        internalListingId: active.record.internalListingId,
        purchasable: false,
        currency: null,
        buyerTotalMinorUnits: null,
        blockingReasons: [],
      });
      const panel = await db.$transaction((tx) =>
        readPromoterListingPanelIn(tx, { productRef: s.item.productRef, promoterParticipantId: s.promoter.participantId, at, policy: POLICY }),
      );
      expect(panel!.listings[0]).toMatchObject({ sellerActionRequired: true, blockers: ["COMMERCIALLY_UNAVAILABLE"] });
      expect(JSON.stringify(panel)).not.toMatch(/3100|3600|"policyVersion"|wholesale/i);
      const other = await fx.readyParticipant(["PROMOTER"]);
      const detail = await readPromotableCatalogDetail(db, { viewerParticipantId: other.participantId }, s.item.productRef, at);
      expect(detail?.commerciallyUnavailable).toBe(true);
      const capsuleInput = await db.$transaction((tx) =>
        readPromotedListingProjectionInputIn(tx, { internalListingId: active.record.internalListingId, at, policy: POLICY }),
      );
      expect(capsuleInput).toBeNull();
      /* Reads record nothing more. */
      expect(await rows({ internalListingId: active.record.internalListingId })).toHaveLength(1);
      expect(await conflictNotices(s.item.seller.participantId)).toHaveLength(1);
    });

    it("8b. the Seller's account shows the unresolved conflict, without economics or reminders, until the Seller's governed revision", async () => {
      const { s, active } = await held();
      const sellerView = async () =>
        (await db.$transaction((tx) =>
          readSellerProductOffersIn(tx, [s.item.internalProductId], { accountId: s.item.seller.accountId, sellerParticipantId: s.item.seller.participantId }, next()),
        )).get(s.item.internalProductId)!.offer!;
      const [row] = await rows({ internalListingId: active.record.internalListingId });
      const shown = await sellerView();
      expect(shown.commercialConflict).toEqual({ reasonCodes: ["COMMISSION_EXCEEDS_WHOLESALE"], heldListings: 1, firstRecordedAt: row!.detectedAt.toISOString() });
      expect(formatOfferCommercialConflict(shown.commercialConflict)).toMatch(/^Action required: 1 promoted listing is unavailable because the promoter commission is more than the wholesale amount/);
      expect(formatOfferCommercialConflict(shown.commercialConflict)).not.toMatch(/\$|\d+\.\d{2}/);

      /* R1: a policy under which the terms would price again neither restores nor hides it. */
      await evaluate(active, POLICY);
      await evaluate(active, POLICY);
      expect((await sellerView()).commercialConflict).toMatchObject({ heldListings: 1 });
      /* No reminder: still one notice. */
      expect(await conflictNotices(s.item.seller.participantId)).toHaveLength(1);
      expect((await commerce(active, "TRANSACTION")).blockers).toContain("COMMERCIALLY_UNAVAILABLE");

      /* The Seller's governed revision supersedes the conflicting version: the Seller's part is done. */
      await confirmed(handleReviseOfferRequest, s.item, {
        expectedVersion: await standingVersion(s.item),
        terms: terms("40.00", { method: "FIXED_AMOUNT", amount: "5.00" }),
      });
      expect((await sellerView()).commercialConflict).toBeNull();
      expect(await conflictNotices(s.item.seller.participantId)).toHaveLength(1);
    });

    it("8. a policy change alone does not restore; the Seller's governed revision, accepted by the Promoter, does", async () => {
      const { s, active } = await held();
      const other = await fx.readyParticipant(["PROMOTER"]);
      /* Back under the policy that prices the version: still held (ruling R1). */
      const still = await evaluate(active, POLICY);
      expect(still).toMatchObject({ available: false, cleared: 0, blockers: ["COMMERCIALLY_UNAVAILABLE"] });

      /* The Seller revises: P $40.00, fixed $5.00. The Promoter has not accepted yet. */
      await confirmed(handleReviseOfferRequest, s.item, {
        expectedVersion: await standingVersion(s.item),
        terms: terms("40.00", { method: "FIXED_AMOUNT", amount: "5.00" }),
      });
      const revised = await evaluate(active, STRICTER);
      expect(revised.cleared).toBe(1);
      expect(revised.available).toBe(false);
      expect(revised.blockers).toEqual(["TERMS_NOT_ACCEPTED"]);
      expect(revised.sellerActionRequired).toBe(false);
      const [row] = await rows({ internalListingId: active.record.internalListingId });
      expect(row).toMatchObject({ offerSourceRecordVersion: "1", clearedReasonCode: "OFFER_VERSION_SUPERSEDED" });
      expect(row!.clearedAt).not.toBeNull();
      expect((await readPromotableCatalogDetail(db, { viewerParticipantId: other.participantId }, s.item.productRef, next()))?.commerciallyUnavailable).toBe(false);

      await accept(s.promoter, s.item, s.authorizationRef);
      const restored = await evaluate(active, STRICTER);
      expect(restored).toMatchObject({ available: true, recorded: false, cleared: 0 });
      /* History: the cleared row is kept, cleared once; no second row, no second notice. */
      expect(await rows({ internalListingId: active.record.internalListingId })).toHaveLength(1);
      expect(await conflictNotices(s.item.seller.participantId)).toHaveLength(1);
      expect((await evaluate(active, STRICTER)).cleared).toBe(0);
    });

    it("9. clearing never overrides revocation or a suspended Product", async () => {
      const { s, active } = await held();
      await confirmed(handleReviseOfferRequest, s.item, {
        expectedVersion: await standingVersion(s.item),
        terms: terms("40.00", { method: "FIXED_AMOUNT", amount: "5.00" }),
      });
      await accept(s.promoter, s.item, s.authorizationRef);
      await cycleCall(handleDecidePromotionAuthorizationRequest, s.item.seller, s.item, s.authorizationRef, { decision: "REVOKE" });
      const revoked = await evaluate(active, STRICTER);
      expect(revoked.cleared).toBe(1);
      expect(revoked.available).toBe(false);
      expect(revoked.blockers).toContain("AUTHORIZATION_NOT_APPROVED");
      expect(revoked.sellerActionRequired).toBe(false);

      await accept(s.promoter, s.item, await approved(s.promoter, s.item));
      expect((await evaluate(active, STRICTER)).available).toBe(true);
      await suspendProduct(
        { internalProductId: s.item.internalProductId, reasonCode: "SAFETY_CONCERN", actingAccountId: await fx.seedOperator("product:suspend"), suspendedAt: next() },
        { db },
      );
      const suspended = await evaluate(active, STRICTER);
      expect(suspended.available).toBe(false);
      expect(suspended.blockers.length).toBeGreaterThan(0);
      expect(await db.$transaction((tx) => readPromotedListingProjectionInputIn(tx, { internalListingId: active.record.internalListingId, at: next(), policy: STRICTER }))).toBeNull();
    });

    it("10. the evidence is durable: a refused activation records it, the notice cannot be deleted from under it, and the codes are bounded", async () => {
      const s = await scene({ terms: terms("40.00", FIXED_35) });
      const d = await draft(s);
      const refused = await rejection(activate(d, s.promoter, STRICTER));
      expect((refused as PromotedListingNotReadyError).blockers).toEqual(["COMMISSION_EXCEEDS_WHOLESALE"]);
      /* The activation rolled back; the unavailability and the notice survive it together. */
      const [row] = await rows({ internalListingId: d.record.internalListingId });
      expect(row).toMatchObject({ detectionContext: "ACTIVATION", reasonCode: "COMMISSION_EXCEEDS_WHOLESALE" });
      expect(await versionCount(d)).toBe(1);
      await expect(db.notificationObligation.delete({ where: { id: row!.notificationObligationId } })).rejects.toThrow();
      await expect(
        db.promotedListingCommercialUnavailability.update({ where: { id: row!.id }, data: { reasonCode: "SOMETHING_ELSE" } }),
      ).rejects.toThrow();
      await expect(
        db.promotedListingCommercialUnavailability.update({ where: { id: row!.id }, data: { clearedAt: new Date() } }),
      ).rejects.toThrow();
      await expect(
        db.promotedListingCommercialUnavailability.create({ data: { ...row!, id: "mon:lcun:DUPLICATE0000000000000000" } }),
      ).rejects.toThrow();
    });

    it("a conflict holds every promoted Listing on the Offer version, and the sweep evaluates them all", async () => {
      const s = await scene({ terms: terms("40.00", FIXED_35) });
      const first = await activate(await draft(s), s.promoter);
      const promoter2 = await fx.readyParticipant(["PROMOTER"]);
      const shop2 = await storefront(promoter2.participantId);
      await accept(promoter2, s.item, await approved(promoter2, s.item));
      const second = await activate(
        await createPromotedListingDraft(
          { productRef: s.item.productRef, storefrontHandle: shop2.handle, actingAccountId: promoter2.accountId, now: next() },
          deps,
        ),
        promoter2,
      );
      const results = await evaluateAllPromotedListingsAvailability({ at: next() }, { db, policy: STRICTER });
      const ours = results.filter((r) => [first.record.internalListingId, second.record.internalListingId].includes(r.internalListingId));
      expect(ours).toHaveLength(2);
      for (const r of ours) expect(r).toMatchObject({ evaluated: true, available: false, sellerActionRequired: true });
      const all = await rows({ internalProductId: s.item.internalProductId });
      expect(all.map((r) => r.internalListingId).sort()).toEqual([first.record.internalListingId, second.record.internalListingId].sort());
      expect(new Set(all.map((r) => r.notificationObligationId)).size).toBe(1);
      expect(await conflictNotices(s.item.seller.participantId)).toHaveLength(1);
      /* Both held under the policy that would price them. */
      for (const l of [first, second]) expect((await commerce(l, "TRANSACTION")).blockers).toEqual(["COMMERCIALLY_UNAVAILABLE"]);
    });
  });

  // — Phase 1.46G — Commercial Policy activation reconciliation —

  describe("Phase 1.46G — Commercial Policy activation reconciliation", () => {
    const FIXED_35 = { method: "FIXED_AMOUNT", amount: "35.00" };
    /* 20% + $1.00: W = 3100 for P = $40.00, below the fixed $35.00 commission. */
    const STRICTER_ECONOMICS = { retainedPercentageBasisPoints: 2_000, retainedFixedAmountMinorUnits: 100 };
    const STANDARD_ECONOMICS = { retainedPercentageBasisPoints: 750, retainedFixedAmountMinorUnits: 100 };
    const run = (env: Record<string, string | undefined> = process.env, maxItems = 10) =>
      /* Reads the shared test instant without advancing it (sessions live 7 days). */
      processCommercialPolicyReconciliations({ maxItems }, { db, env, clock: () => new Date(clock) });
    const runOn = (other: typeof db, env: Record<string, string | undefined> = process.env) =>
      processCommercialPolicyReconciliations({ maxItems: 10 }, { db: other, env, clock: () => new Date(clock) });
    const unreachable = () => new Prisma.PrismaClientKnownRequestError("Can't reach database server", { code: "P1001", clientVersion: Prisma.prismaVersion.client });
    /** The real client, except that listing reads fail: by default a transient communication fault. */
    const flaky = (fault: () => Error = unreachable) => new Proxy(db, {
      get(target, key) {
        if (key === "listing") {
          return new Proxy(target.listing, {
            get(delegate, method) {
              if (method === "findMany") return async () => { throw fault(); };
              return Reflect.get(delegate, method);
            },
          });
        }
        const value = Reflect.get(target, key);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as typeof db;
    const intent = (policyId: string, policyVersion: string) =>
      db.commercialPolicyReconciliation.findUniqueOrThrow({ where: { id: commercialPolicyReconciliationId(policyId, policyVersion) } });
    const openRows = (internalListingId: string) =>
      db.promotedListingCommercialUnavailability.findMany({ where: { internalListingId, clearedAt: null } });

    beforeEach(async () => {
      /* Intents other suites left behind for policies they deleted (no FK). */
      const live = (await db.commercialPolicy.findMany({ select: { id: true } })).map((p) => p.id);
      const orphans = (await db.commercialPolicyReconciliation.findMany({ where: { policyId: { notIn: live } }, select: { id: true } })).map((r) => r.id);
      await db.commercialPolicyReconciliationRecovery.deleteMany({ where: { reconciliationId: { in: orphans } } });
      await db.commercialPolicyReconciliation.deleteMany({ where: { id: { in: orphans } } });
    });

    /** An affected Listing ($35.00 fixed) and an unaffected one (10%), both ACTIVE under the standard policy. */
    async function twoListings() {
      const affected = await scene({ terms: terms("40.00", FIXED_35) });
      const a = await activate(await draft(affected), affected.promoter);
      const unaffected = await scene();
      const u = await activate(await draft(unaffected), unaffected.promoter);
      /* Drain the standard version's own intent, so each test starts quiet. */
      await run();
      return { affected, a, unaffected, u };
    }

    it("1. activation records its reconciliation intent in the same transaction, beside its governance evidence", async () => {
      const policyId = await configuredPolicy();
      const version = await fx.adoptPolicyVersion(STRICTER_ECONOMICS);
      const row = await db.commercialPolicyVersionRow.findUniqueOrThrow({ where: { policyId_policyVersion: { policyId, policyVersion: version } } });
      expect(row.status).toBe("ACTIVE");
      expect(row.activatedAt).not.toBeNull();
      expect(row.activatedByAccountId).not.toBeNull();
      const work = await intent(policyId, version);
      expect(work).toMatchObject({
        policyId,
        policyVersion: version,
        status: "PENDING",
        attemptCount: 0,
        requestedByAccountId: row.activatedByAccountId,
        lockToken: null,
        completedAt: null,
      });
      expect(work.requestedAt.toISOString()).toBe(row.activatedAt!.toISOString());
      expect(await db.commercialPolicyVersionRow.count({ where: { policyId, status: "ACTIVE" } })).toBe(1);
      expect(await db.commercialPolicyReconciliation.count({ where: { policyId } })).toBe(2);
    });

    it("2–3. the sweep holds only the newly invalid Listing, durably, with one Seller notice, and is idempotent", async () => {
      const { affected, a, unaffected, u } = await twoListings();
      const policyId = await configuredPolicy();
      const version = await fx.adoptPolicyVersion(STRICTER_ECONOMICS);
      const offerBefore = await db.offerSourceRecordVersionRow.findMany({ where: { offer: { offerRef: affected.item.offerRef } } });

      const first = await run();
      const mine = first.items.find((i) => i.policyVersion === version && i.policyId === policyId)!;
      expect(mine).toMatchObject({ outcome: "COMPLETED", disposition: "SWEPT", errorCode: null, listingsFailed: 0, attempt: 1 });
      expect(mine.listingsRecorded).toBeGreaterThanOrEqual(1);
      expect(await intent(policyId, version)).toMatchObject({ status: "COMPLETED", disposition: "SWEPT", lockToken: null });

      const held = await openRows(a.record.internalListingId);
      expect(held).toHaveLength(1);
      expect(held[0]).toMatchObject({ commercialPolicyId: policyId, commercialPolicyVersion: version, detectionContext: "EVALUATION", reasonCode: "COMMISSION_EXCEEDS_WHOLESALE" });
      expect(await conflictNotices(affected.item.seller.participantId)).toHaveLength(1);
      expect(await openRows(u.record.internalListingId)).toHaveLength(0);
      expect(await conflictNotices(unaffected.item.seller.participantId)).toHaveLength(0);
      expect((await commerce(u, "TRANSACTION")).eligible).toBe(true);
      expect((await commerce(a, "TRANSACTION")).blockers).toContain("COMMERCIALLY_UNAVAILABLE");
      /* P, C, and W_ref are untouched: the Offer versions are byte-identical. */
      expect(await db.offerSourceRecordVersionRow.findMany({ where: { offer: { offerRef: affected.item.offerRef } } })).toEqual(offerBefore);

      /* Redelivery: the same intent processed again changes nothing. */
      await db.commercialPolicyReconciliation.update({
        where: { id: commercialPolicyReconciliationId(policyId, version) },
        data: { status: "PENDING", completedAt: null, disposition: null },
      });
      const again = await run();
      expect(again.items.find((i) => i.policyVersion === version)).toMatchObject({ outcome: "COMPLETED", listingsRecorded: 1 });
      expect(await openRows(a.record.internalListingId)).toHaveLength(1);
      expect(await conflictNotices(affected.item.seller.participantId)).toHaveLength(1);
      /* Nothing further is due. */
      expect((await run()).claimed).toBe(0);
    });

    it("4. concurrent workers claim an intent once, and overlapping sweeps converge on one row and one notice", async () => {
      const { affected, a } = await twoListings();
      const policyId = await configuredPolicy();
      const version = await fx.adoptPolicyVersion(STRICTER_ECONOMICS);
      /* A second intent for the same checkout policy, so two sweeps overlap. */
      await db.$transaction((tx) =>
        tx.commercialPolicyReconciliation.create({
          data: {
            id: commercialPolicyReconciliationId(policyId, "overlap"),
            policyId,
            policyVersion: "overlap",
            requestedByAccountId: "mon:acct:overlap",
            requestedAt: new Date(NOW),
            status: "PENDING",
            availableAt: new Date(NOW),
          },
        }),
      );
      const results = await Promise.all([run(process.env, 1), run(process.env, 1), run(process.env, 1)]);
      const items = results.flatMap((r) => r.items).filter((i) => i.policyId === policyId);
      expect(items.map((i) => i.policyVersion).sort()).toEqual(["overlap", version].sort());
      for (const i of items) expect(i.outcome).toBe("COMPLETED");
      expect(await openRows(a.record.internalListingId)).toHaveLength(1);
      expect(await conflictNotices(affected.item.seller.participantId)).toHaveLength(1);
    });

    it("5. a transient failure retries boundedly, never touches the activation, and an entitled operator recovers a FAILED intent", async () => {
      const { a } = await twoListings();
      const policyId = await configuredPolicy();
      const version = await fx.adoptPolicyVersion(STRICTER_ECONOMICS);
      const id = commercialPolicyReconciliationId(policyId, version);

      for (let attempt = 1; attempt <= MAX_RECONCILIATION_ATTEMPTS; attempt += 1) {
        const out = await runOn(flaky());
        const item = out.items.find((i) => i.reconciliationId === id)!;
        expect(item).toMatchObject({
          attempt,
          errorCode: "SWEEP_FAILED",
          outcome: attempt < MAX_RECONCILIATION_ATTEMPTS ? "RETRY_SCHEDULED" : "FAILED",
        });
        if (attempt < MAX_RECONCILIATION_ATTEMPTS) {
          /* Not due again until its delay passes. */
          const row = await intent(policyId, version);
          expect(row.status).toBe("RETRYABLE");
          advancePast(row.availableAt.toISOString());
        }
      }
      expect(await intent(policyId, version)).toMatchObject({ status: "FAILED", lastErrorCode: "SWEEP_FAILED", attemptCount: MAX_RECONCILIATION_ATTEMPTS });
      expect((await runOn(flaky())).items.find((i) => i.reconciliationId === id)).toBeUndefined();
      /* The activation stands; nothing was recorded. */
      expect((await db.commercialPolicyVersionRow.findUniqueOrThrow({ where: { policyId_policyVersion: { policyId, policyVersion: version } } })).status).toBe("ACTIVE");
      expect(await openRows(a.record.internalListingId)).toHaveLength(0);

      /* Recovery requires commercial-policy:govern, checked before any read. */
      const stranger = await fx.readyParticipant(["PROMOTER"]);
      expect(await rejection(recoverCommercialPolicyReconciliation({ reconciliationId: id, actingAccountId: stranger.accountId, reasonCode: "DATABASE_RESTORED", at: next() }, { db })))
        .toMatchObject({ code: "COMMERCIAL_POLICY_RECONCILIATION_NOT_AUTHORIZED" });
      expect(await rejection(listCommercialPolicyReconciliations({ actingAccountId: stranger.accountId }, { db })))
        .toMatchObject({ code: "COMMERCIAL_POLICY_RECONCILIATION_NOT_AUTHORIZED" });
      const governor = await fx.seedOperator("commercial-policy:govern");
      const failedView = (await listCommercialPolicyReconciliations({ actingAccountId: governor, statuses: ["FAILED"] }, { db })).find((v) => v.reconciliationId === id);
      expect(failedView).toMatchObject({ status: "FAILED", lastErrorCode: "SWEEP_FAILED", recoveries: 0 });

      const recovered = await recoverCommercialPolicyReconciliation({ reconciliationId: id, actingAccountId: governor, reasonCode: "DATABASE_RESTORED", at: next() }, { db });
      expect(recovered.status).toBe("RETRYABLE");
      expect(await db.commercialPolicyReconciliationRecovery.findMany({ where: { reconciliationId: id } })).toEqual([
        expect.objectContaining({ decidedByAccountId: governor, reasonCode: "DATABASE_RESTORED", priorStatus: "FAILED", priorAttemptCount: MAX_RECONCILIATION_ATTEMPTS, priorErrorCode: "SWEEP_FAILED" }),
      ]);
      /* Only a FAILED intent is recoverable. */
      expect(await rejection(recoverCommercialPolicyReconciliation({ reconciliationId: id, actingAccountId: governor, reasonCode: "AGAIN", at: next() }, { db })))
        .toMatchObject({ code: "COMMERCIAL_POLICY_RECONCILIATION_NOT_RECOVERABLE" });

      const done = await run();
      expect(done.items.find((i) => i.reconciliationId === id)).toMatchObject({ outcome: "COMPLETED", attempt: 1 });
      expect(await openRows(a.record.internalListingId)).toHaveLength(1);
    });

    it("6. an expired claim is reclaimed, and the stale holder cannot write its outcome", async () => {
      await twoListings();
      const policyId = await configuredPolicy();
      const version = await fx.adoptPolicyVersion(STRICTER_ECONOMICS);
      const id = commercialPolicyReconciliationId(policyId, version);
      /* A worker claimed it and crashed: PROCESSING with a lease already past. */
      await db.commercialPolicyReconciliation.update({
        where: { id },
        data: { status: "PROCESSING", lockToken: "mon:lock:crashed", leaseExpiresAt: new Date(NOW), attemptCount: 1 },
      });
      const out = await run();
      expect(out.items.find((i) => i.reconciliationId === id)).toMatchObject({ outcome: "COMPLETED", attempt: 2 });
      /* The crashed worker's token no longer matches anything. */
      const stale = await db.commercialPolicyReconciliation.updateMany({ where: { id, lockToken: "mon:lock:crashed" }, data: { status: "FAILED" } });
      expect(stale.count).toBe(0);
      expect((await intent(policyId, version)).status).toBe("COMPLETED");

      /* Interrupted again on its one retry: terminal, never a third attempt. */
      await db.commercialPolicyReconciliation.update({
        where: { id },
        data: { status: "PROCESSING", lockToken: "mon:lock:crashed-twice", leaseExpiresAt: new Date(NOW), attemptCount: MAX_RECONCILIATION_ATTEMPTS, completedAt: null, disposition: null },
      });
      expect((await run()).items.find((i) => i.reconciliationId === id)).toMatchObject({ outcome: "LEASE_EXPIRED_FAILED", errorCode: "LEASE_EXPIRED" });
      expect(await intent(policyId, version)).toMatchObject({ status: "FAILED", lastErrorCode: "LEASE_EXPIRED", attemptCount: 2, lockToken: null });
    });

    it("7. R1: a later policy that would price the Listing again does not restore it", async () => {
      const { a } = await twoListings();
      await fx.adoptPolicyVersion(STRICTER_ECONOMICS);
      await run();
      expect(await openRows(a.record.internalListingId)).toHaveLength(1);
      const policyId = await configuredPolicy();
      const lenient = await fx.adoptPolicyVersion(STANDARD_ECONOMICS);
      const out = await run();
      expect(out.items.find((i) => i.policyVersion === lenient && i.policyId === policyId)).toMatchObject({ outcome: "COMPLETED", disposition: "SWEPT" });
      expect(await openRows(a.record.internalListingId)).toHaveLength(1);
      expect((await commerce(a, "TRANSACTION")).blockers).toEqual(["COMMERCIALLY_UNAVAILABLE"]);
    });

    it("9. the operator command: status reads, run and recover need the exact phrase, and a non-governor is refused", async () => {
      const { a } = await twoListings();
      const policyId = await configuredPolicy();
      await fx.adoptPolicyVersion(STRICTER_ECONOMICS);
      const governor = await fx.seedOperator("commercial-policy:govern");
      const lines: string[] = [];
      const env = { DATABASE_URL: process.env.DATABASE_URL, MONACADO_CHECKOUT_POLICY_ID: policyId };
      const cmd = (args: string[]) => reconcileCommand(["--target=local", `--actor=${governor}`, ...args], env, (l) => lines.push(l), { db, now: () => new Date(clock).toISOString() });
      const last = () => JSON.parse(lines[lines.length - 1]!) as Record<string, unknown>;

      expect(await cmd(["--action=status", "--status=PENDING"])).toBe(0);
      expect(last()).toMatchObject({ result: "STATUS" });
      expect((last().reconciliations as Array<{ policyId: string }>).some((r) => r.policyId === policyId)).toBe(true);

      expect(await cmd(["--action=run"])).toBe(0);
      const dry = last();
      expect(dry.result).toBe("DRY_RUN");
      expect(await openRows(a.record.internalListingId)).toHaveLength(0);
      expect(await cmd(["--action=run", "--execute", "--confirm=wrong"])).toBe(2);
      expect(await cmd(["--action=run", "--execute", `--confirm=${dry.confirmPhrase as string}`])).toBe(0);
      expect(last()).toMatchObject({ result: "PROCESSED" });
      expect(await openRows(a.record.internalListingId)).toHaveLength(1);

      const stranger = await fx.readyParticipant(["PROMOTER"]);
      const refused = await reconcileCommand(["--target=local", `--actor=${stranger.accountId}`, "--action=status"], env, (l) => lines.push(l), { db });
      expect(refused).toBe(1);
      expect(last()).toMatchObject({ result: "REFUSED", refusal: "COMMERCIAL_POLICY_RECONCILIATION_NOT_AUTHORIZED" });
      expect(lines.join("\n")).not.toContain("DATABASE_URL");
    });

    it("8. an activation of a policy checkout does not price under is completed without evaluating", async () => {
      const { a } = await twoListings();
      const policyId = await configuredPolicy();
      const foreign = "mon:cpol:00000000000000000000000000";
      const id = commercialPolicyReconciliationId(foreign, "v1");
      await db.commercialPolicyReconciliation.create({
        data: { id, policyId: foreign, policyVersion: "v1", requestedByAccountId: "mon:acct:elsewhere", requestedAt: new Date(clock), status: "PENDING", availableAt: new Date(clock) },
      });
      const out = await run({ ...process.env, MONACADO_CHECKOUT_POLICY_ID: policyId });
      expect(out.items.find((i) => i.reconciliationId === id)).toMatchObject({ outcome: "COMPLETED", disposition: "NOT_CHECKOUT_POLICY", listingsExamined: 0 });
      expect(await openRows(a.record.internalListingId)).toHaveLength(0);
    });


    // — Phase 1.46G-1 — scheduled reconciliation and configuration errors —

    describe("Phase 1.46G-1 — scheduled trigger and permanent configuration errors", () => {
      const SECRET = "test-cron-secret-1-46g-1";
      let alerts: string[] = [];
      const scheduled = (header: string | null, env: Record<string, string | undefined> = { ...process.env, CRON_SECRET: SECRET }) =>
        handleScheduledCommercialPolicyReconciliation({ authorizationHeader: header }, { db, env, clock: () => new Date(clock), alert: (l) => alerts.push(l) });
      beforeEach(async () => {
        /* Terminal failures earlier tests left: each would keep the operator alert raised. */
        alerts = [];
        const failed = (await db.commercialPolicyReconciliation.findMany({ where: { status: "FAILED" }, select: { id: true } })).map((r) => r.id);
        await db.commercialPolicyReconciliationRecovery.deleteMany({ where: { reconciliationId: { in: failed } } });
        await db.commercialPolicyReconciliation.deleteMany({ where: { id: { in: failed } } });
      });
      const pendingIntent = async () => {
        const { affected, a } = await twoListings();
        const policyId = await configuredPolicy();
        const version = await fx.adoptPolicyVersion(STRICTER_ECONOMICS);
        return { affected, a, policyId, version, id: commercialPolicyReconciliationId(policyId, version) };
      };

      it("10. a missing CRON_SECRET or a wrong credential is 401 and runs nothing", async () => {
        const { a, policyId, version } = await pendingIntent();
        const unconfigured = { ...process.env, CRON_SECRET: undefined };
        expect(await scheduled(`Bearer ${SECRET}`, unconfigured)).toEqual({ status: 401, body: { error: "UNAUTHORIZED" } });
        expect(await scheduled(`Bearer ${SECRET}`, { ...process.env, CRON_SECRET: "  " })).toEqual({ status: 401, body: { error: "UNAUTHORIZED" } });
        for (const header of [null, "", SECRET, "Bearer", "Bearer wrong", `Basic ${SECRET}`, `Bearer ${SECRET}x`]) {
          expect(await scheduled(header)).toEqual({ status: 401, body: { error: "UNAUTHORIZED" } });
        }
        expect(await intent(policyId, version)).toMatchObject({ status: "PENDING", attemptCount: 0 });
        expect(await openRows(a.record.internalListingId)).toHaveLength(0);
      });

      it("11. a valid scheduled request reconciles and replies with counts only", async () => {
        const { affected, a, policyId, version } = await pendingIntent();
        const res = await scheduled(`Bearer ${SECRET}`);
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ ran: true, checkoutPolicyConfigured: true, failed: 0, retryScheduled: 0, claimLost: 0, errorCodes: [] });
        expect(res.body.completed as number).toBeGreaterThanOrEqual(1);
        expect(Object.keys(res.body).sort()).toEqual(["checkoutPolicyConfigured", "claimLost", "claimed", "completed", "errorCodes", "failed", "ran", "retryScheduled"]);
        /* No intent, policy, Listing or Seller identifier, and no amount. */
        expect(JSON.stringify(res.body)).not.toMatch(/mon:|\d+\.\d{2}/);
        expect(await intent(policyId, version)).toMatchObject({ status: "COMPLETED", disposition: "SWEPT" });
        expect(await openRows(a.record.internalListingId)).toHaveLength(1);
        expect(await conflictNotices(affected.item.seller.participantId)).toHaveLength(1);
        /* The next tick finds nothing due. */
        expect((await scheduled(`Bearer ${SECRET}`)).body).toMatchObject({ claimed: 0, completed: 0 });
      });

      it("12. concurrent scheduled invocations claim each intent once and converge on one row and one notice", async () => {
        const { affected, a, id } = await pendingIntent();
        const results = await Promise.all([scheduled(`Bearer ${SECRET}`), scheduled(`Bearer ${SECRET}`), scheduled(`Bearer ${SECRET}`)]);
        for (const r of results) expect(r.status).toBe(200);
        expect(results.reduce((n, r) => n + (r.body.claimLost as number), 0)).toBe(0);
        expect(await db.commercialPolicyReconciliation.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "COMPLETED", attemptCount: 1 });
        expect(await openRows(a.record.internalListingId)).toHaveLength(1);
        expect(await conflictNotices(affected.item.seller.participantId)).toHaveLength(1);
      });

      it("13. a missing checkout policy id fails at once, durably, without spending the retry budget; the tick succeeds and announces it once", async () => {
        const { a, id } = await pendingIntent();
        const unconfigured = { ...process.env, CRON_SECRET: SECRET, MONACADO_CHECKOUT_POLICY_ID: undefined };
        const res = await scheduled(`Bearer ${SECRET}`, unconfigured);
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ ran: true, checkoutPolicyConfigured: false, errorCodes: ["CHECKOUT_POLICY_UNCONFIGURED"] });
        expect(res.body).not.toHaveProperty("attention");
        expect(alerts.map((l) => JSON.parse(l))).toEqual([
          { event: "commercial_policy_reconciliation.terminal_failure", failures: [{ reconciliationId: id, errorCode: "CHECKOUT_POLICY_UNCONFIGURED" }] },
        ]);
        expect(await db.commercialPolicyReconciliation.findUniqueOrThrow({ where: { id } })).toMatchObject({
          status: "FAILED",
          attemptCount: 1,
          lastErrorCode: "CHECKOUT_POLICY_UNCONFIGURED",
          completedAt: null,
          disposition: null,
          lockToken: null,
        });
        /* A worker two hours later (the shared clock is not moved: sessions live 7 days). */
        const later = await processCommercialPolicyReconciliations({}, { db, clock: () => new Date(clock + 2 * 60 * 60_000) });
        expect(later.items.find((i) => i.reconciliationId === id)).toBeUndefined();
        expect(await openRows(a.record.internalListingId)).toHaveLength(0);
        /* Later ticks: success, nothing re-announced. */
        expect(await scheduled(`Bearer ${SECRET}`, unconfigured)).toMatchObject({ status: 200, body: { claimed: 0, checkoutPolicyConfigured: false } });
        expect(alerts).toHaveLength(1);
      });

      it("14. a malformed checkout policy id is the same permanent error", async () => {
        const { id } = await pendingIntent();
        const out = await run({ ...process.env, MONACADO_CHECKOUT_POLICY_ID: "not-a-policy" });
        expect(out.items.find((i) => i.reconciliationId === id)).toMatchObject({ attempt: 1, outcome: "FAILED", errorCode: "CHECKOUT_POLICY_UNCONFIGURED" });
      });

      it("15. a configured policy with no ACTIVE version, or none at all, fails at once and is never completed as not ours", async () => {
        const { id } = await pendingIntent();
        const empty = `mon:cpol:${"7".repeat(26)}`;
        await db.commercialPolicy.create({ data: { id: empty, label: "1.46G-1 no active version" } });
        try {
          const out = await run({ ...process.env, MONACADO_CHECKOUT_POLICY_ID: empty });
          expect(out.items.find((i) => i.reconciliationId === id)).toMatchObject({ attempt: 1, outcome: "FAILED", errorCode: "CHECKOUT_POLICY_NOT_ACTIVE", disposition: null });
          expect(await db.commercialPolicyReconciliation.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "FAILED", lastErrorCode: "CHECKOUT_POLICY_NOT_ACTIVE", completedAt: null });
        } finally {
          await db.commercialPolicy.delete({ where: { id: empty } });
        }
        /* A configured id naming no policy at all. A fresh activation gives a fresh intent. */
        const second = commercialPolicyReconciliationId(await configuredPolicy(), await fx.adoptPolicyVersion(STANDARD_ECONOMICS));
        const out = await run({ ...process.env, MONACADO_CHECKOUT_POLICY_ID: `mon:cpol:${"8".repeat(26)}` });
        expect(out.items.find((i) => i.reconciliationId === second)).toMatchObject({ attempt: 1, outcome: "FAILED", errorCode: "CHECKOUT_POLICY_NOT_ACTIVE" });
      });

      it("16. after the configuration is corrected, an entitled operator recovers the intent and it completes", async () => {
        const { affected, a, id } = await pendingIntent();
        await run({ ...process.env, MONACADO_CHECKOUT_POLICY_ID: undefined });
        const governor = await fx.seedOperator("commercial-policy:govern");
        const lines: string[] = [];
        /* The operator command refuses to run without a valid id, rather than failing intents. */
        expect(await reconcileCommand(
          ["--target=local", `--actor=${governor}`, "--action=run", "--execute", `--confirm=RECONCILE commercial-policy BY ${governor} ON local`],
          { DATABASE_URL: process.env.DATABASE_URL },
          (l) => lines.push(l),
          { db, now: () => new Date(clock).toISOString() },
        )).toBe(1);
        expect(JSON.parse(lines[lines.length - 1]!)).toMatchObject({ result: "REFUSED", refusal: "CHECKOUT_POLICY_UNCONFIGURED" });

        await recoverCommercialPolicyReconciliation({ reconciliationId: id, actingAccountId: governor, reasonCode: "CONFIG_FIXED", at: next() }, { db });
        expect(await db.commercialPolicyReconciliationRecovery.findMany({ where: { reconciliationId: id } })).toEqual([
          expect.objectContaining({ decidedByAccountId: governor, reasonCode: "CONFIG_FIXED", priorStatus: "FAILED", priorAttemptCount: 1, priorErrorCode: "CHECKOUT_POLICY_UNCONFIGURED" }),
        ]);
        const res = await scheduled(`Bearer ${SECRET}`);
        expect(res.status).toBe(200);
        expect(await db.commercialPolicyReconciliation.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "COMPLETED", disposition: "SWEPT", attemptCount: 1, lastErrorCode: null });
        expect(await openRows(a.record.internalListingId)).toHaveLength(1);
        expect(await conflictNotices(affected.item.seller.participantId)).toHaveLength(1);
      });

      it("18. retry policy: one automatic retry for a transient fault, and it completes when the retry succeeds", async () => {
        expect(MAX_RECONCILIATION_ATTEMPTS).toBe(2);
        const { a, id } = await pendingIntent();
        const first = await runOn(flaky());
        expect(first.items.find((i) => i.reconciliationId === id)).toMatchObject({ attempt: 1, outcome: "RETRY_SCHEDULED", errorCode: "SWEEP_FAILED" });
        const row = await db.commercialPolicyReconciliation.findUniqueOrThrow({ where: { id } });
        expect(row).toMatchObject({ status: "RETRYABLE", attemptCount: 1 });
        /* Not due before its delay. */
        expect((await run()).items.find((i) => i.reconciliationId === id)).toBeUndefined();
        advancePast(row.availableAt.toISOString());
        expect((await run()).items.find((i) => i.reconciliationId === id)).toMatchObject({ attempt: 2, outcome: "COMPLETED", disposition: "SWEPT" });
        expect(await openRows(a.record.internalListingId)).toHaveLength(1);
      });

      it("19. retry policy: a failure that is not a transient communication fault is terminal at once", async () => {
        const { affected, id } = await pendingIntent();
        const schema = () => new Prisma.PrismaClientKnownRequestError("Unknown column", { code: "P2022", clientVersion: Prisma.prismaVersion.client });
        for (const fault of [schema, () => new TypeError("unexpected shape")]) {
          await db.commercialPolicyReconciliation.update({ where: { id }, data: { status: "PENDING", attemptCount: 0, lastErrorCode: null, lastErrorSummary: null, availableAt: new Date(clock) } });
          const out = await runOn(flaky(fault));
          expect(out.items.find((i) => i.reconciliationId === id)).toMatchObject({ attempt: 1, outcome: "FAILED", errorCode: "SWEEP_REJECTED" });
          expect(await db.commercialPolicyReconciliation.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "FAILED", lastErrorCode: "SWEEP_REJECTED", completedAt: null });
        }
        /* A technical failure never reaches the Seller. */
        expect(await conflictNotices(affected.item.seller.participantId)).toHaveLength(0);
      });

      it("20. a terminal technical failure is announced once, never to the Seller; later ticks succeed silently until recovery", async () => {
        const { affected, a, id } = await pendingIntent();
        const broken = await handleScheduledCommercialPolicyReconciliation(
          { authorizationHeader: `Bearer ${SECRET}` },
          { db: flaky(() => new TypeError("unexpected shape")), env: { ...process.env, CRON_SECRET: SECRET }, clock: () => new Date(clock), alert: (l) => alerts.push(l) },
        );
        expect(broken).toMatchObject({ status: 200, body: { failed: 1, errorCodes: ["SWEEP_REJECTED"] } });
        expect(JSON.stringify(broken.body)).not.toContain("mon:");
        expect(alerts.map((l) => JSON.parse(l))).toEqual([
          { event: "commercial_policy_reconciliation.terminal_failure", failures: [{ reconciliationId: id, errorCode: "SWEEP_REJECTED" }] },
        ]);
        /* Historical failure only: success, no repeat, no Seller notice. */
        for (let n = 0; n < 2; n += 1) expect(await scheduled(`Bearer ${SECRET}`)).toMatchObject({ status: 200, body: { claimed: 0, failed: 0 } });
        expect(alerts).toHaveLength(1);
        expect(await conflictNotices(affected.item.seller.participantId)).toHaveLength(0);

        const governor = await fx.seedOperator("commercial-policy:govern");
        await recoverCommercialPolicyReconciliation({ reconciliationId: id, actingAccountId: governor, reasonCode: "DEFECT_FIXED", at: next() }, { db });
        expect(await scheduled(`Bearer ${SECRET}`)).toMatchObject({ status: 200, body: { completed: 1 } });
        expect(alerts).toHaveLength(1);
        expect(await db.commercialPolicyReconciliation.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "COMPLETED" });
        /* The commercial-rule failure itself is the Seller's notice, once. */
        expect(await openRows(a.record.internalListingId)).toHaveLength(1);
        expect(await conflictNotices(affected.item.seller.participantId)).toHaveLength(1);
      });

      it("21. the operator report: governed, read-only, on demand, filterable, and free of economics", async () => {
        const { affected, a, id } = await pendingIntent();
        /* A commercial conflict (Seller action) and a terminal technical failure (operator action). */
        await run();
        const failedPolicyVersion = await fx.adoptPolicyVersion(STANDARD_ECONOMICS);
        await runOn(flaky(() => new TypeError("unexpected shape")));
        const technicalId = commercialPolicyReconciliationId(await configuredPolicy(), failedPolicyVersion);
        const at = new Date(clock).toISOString();
        const { listingRef } = await db.listing.findUniqueOrThrow({ where: { internalListingId: a.record.internalListingId } });

        const stranger = await fx.readyParticipant(["PROMOTER"]);
        expect(await rejection(listUnresolvedReconciliationFailures({ actingAccountId: stranger.accountId, at }, { db })))
          .toMatchObject({ code: "COMMERCIAL_POLICY_RECONCILIATION_NOT_AUTHORIZED" });

        const governor = await fx.seedOperator("commercial-policy:govern");
        const before = { conflicts: await db.promotedListingCommercialUnavailability.count(), intents: await db.commercialPolicyReconciliation.count() };
        const all = await listUnresolvedReconciliationFailures({ actingAccountId: governor, at }, { db });
        const commercial = all.find((r) => r.category === "COMMERCIAL" && r.listingRef === listingRef)!;
        expect(commercial).toMatchObject({
          reasonCode: "COMMISSION_EXCEEDS_WHOLESALE",
          status: "OPEN",
          actionRequired: "SELLER",
          sellerParticipantId: affected.item.seller.participantId,
          offerRef: affected.item.offerRef,
          offerVersion: "1",
          ageDays: 0,
        });
        expect(all.find((r) => r.recordId === technicalId)).toMatchObject({
          category: "TECHNICAL",
          reasonCode: "SWEEP_REJECTED",
          status: "FAILED",
          actionRequired: "MONACADO_OPERATOR",
          policyVersion: failedPolicyVersion,
          sellerParticipantId: null,
        });
        expect(all.find((r) => r.recordId === id)).toBeUndefined();
        /* No economics: no amounts, no rates. */
        for (const r of all) {
          expect(Object.keys(r).sort()).toEqual(["actionRequired", "ageDays", "category", "firstRecordedAt", "lastChangedAt", "listingRef", "offerRef", "offerVersion", "policyId", "policyVersion", "reasonCode", "recordId", "sellerParticipantId", "status"]);
        }

        /* Filters. */
        const bySeller = await listUnresolvedReconciliationFailures({ actingAccountId: governor, at, sellerParticipantId: affected.item.seller.participantId }, { db });
        expect(bySeller.length).toBeGreaterThan(0);
        expect(bySeller.every((r) => r.category === "COMMERCIAL" && r.sellerParticipantId === affected.item.seller.participantId)).toBe(true);
        const technical = await listUnresolvedReconciliationFailures({ actingAccountId: governor, at, categories: ["TECHNICAL"], statuses: ["FAILED"] }, { db });
        expect(technical.every((r) => r.category === "TECHNICAL" && r.status === "FAILED")).toBe(true);
        expect(technical.some((r) => r.recordId === technicalId)).toBe(true);
        const later = new Date(clock + 3 * 86_400_000).toISOString();
        expect((await listUnresolvedReconciliationFailures({ actingAccountId: governor, at: later, minAgeDays: 3, categories: ["COMMERCIAL"] }, { db }))
          .find((r) => r.listingRef === listingRef)).toMatchObject({ ageDays: 3 });
        expect((await listUnresolvedReconciliationFailures({ actingAccountId: governor, at, minAgeDays: 1 }, { db }))
          .find((r) => r.listingRef === listingRef)).toBeUndefined();

        /* Read-only. */
        expect({ conflicts: await db.promotedListingCommercialUnavailability.count(), intents: await db.commercialPolicyReconciliation.count() }).toEqual(before);

        /* The command: governed, one JSON line. */
        const lines: string[] = [];
        expect(await reconcileCommand(["--target=local", `--actor=${governor}`, "--action=report", "--category=TECHNICAL", "--status=FAILED"], { DATABASE_URL: process.env.DATABASE_URL }, (l) => lines.push(l), { db, now: () => at })).toBe(0);
        const report = JSON.parse(lines[lines.length - 1]!) as { result: string; rows: Array<{ recordId: string }> };
        expect(report.result).toBe("REPORT");
        expect(report.rows.some((r) => r.recordId === technicalId)).toBe(true);
        expect(await reconcileCommand(["--target=local", `--actor=${governor}`, "--action=report", "--status=COMPLETED"], { DATABASE_URL: process.env.DATABASE_URL }, (l) => lines.push(l), { db })).toBe(2);
        expect(await reconcileCommand(["--target=local", `--actor=${stranger.accountId}`, "--action=report"], { DATABASE_URL: process.env.DATABASE_URL }, (l) => lines.push(l), { db })).toBe(1);
      });

      it("17. a worker that cannot run is 503; a closed claim window claims nothing", async () => {
        const { id } = await pendingIntent();
        const down = await handleScheduledCommercialPolicyReconciliation(
          { authorizationHeader: `Bearer ${SECRET}` },
          { env: { ...process.env, CRON_SECRET: SECRET }, process: async () => { throw new Error("db down"); } },
        );
        expect(down).toEqual({ status: 503, body: { error: "RECONCILIATION_UNAVAILABLE" } });
        const closed = await processCommercialPolicyReconciliations({ claimUntil: new Date(clock - 1) }, { db, clock: () => new Date(clock) });
        expect(closed.claimed).toBe(0);
        expect((await db.commercialPolicyReconciliation.findUniqueOrThrow({ where: { id } })).status).toBe("PENDING");
      });
    });
  });
});
