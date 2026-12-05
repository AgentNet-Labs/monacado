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
  readPromotedListingProjectionInputIn,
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
import { prepareCheckout } from "../src/server/marketplace/checkout-service";
import { findParticipantPrivacyViolations } from "../src/contracts/marketplace/participant-record";
import { syntheticListingRef } from "./support/listing-ref-fixture";
import { sellerCommerceFixture, type FixtureActor } from "./support/seller-commerce-fixture";

const RUN = process.env.RUN_DB_TESTS === "1";
const db = RUN ? getPrisma() : (undefined as unknown as ReturnType<typeof getPrisma>);

const NOW = "2029-11-01T09:00:00.000Z";
const ORIGIN = "https://monacado.test";
const PREFIX = "p145pl";

const fx = sellerCommerceFixture({ db, emailPrefix: PREFIX, now: NOW, origin: ORIGIN });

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

      /* The policy that authored the version still prices it: the conflict is
         the policy change's, not the Offer's. */
      expect((await activate(d, s.promoter, POLICY)).currentVersion.lifecycle).toBe("ACTIVE");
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
});
