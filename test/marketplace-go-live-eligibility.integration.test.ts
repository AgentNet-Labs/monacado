/**
 * Phase 1.46B — Marketplace Go-Live Eligibility, against a real database.
 *
 * The functional acceptance of the phase: an approved Seller and an approved
 * Promoter take a Storefront live, activate a Product, publish an Offer, enroll,
 * and publish a promoted Listing that the catalog and the public Listing view
 * recognize — with **no payment account anywhere** (Contract §31.7: Sellers and
 * Promoters hold no Stripe account). And the converse: everything provider
 * readiness used to gate is still gated by what the Contract actually requires —
 * Monacado's activation decision, commerce approval, standing, and Product and
 * Offer validity.
 *
 * Both participants reach ACTIVE through the governed Phase 1.46A sequence —
 * their own readiness routes, an entitled operator's decision through the
 * decision route — never a direct status write. Commerce approval is recorded
 * through its governed service (the `operator:commerce-approve` CLI's path).
 *
 * **Pricing (not changed here).** The promoted Listing below is priced by the
 * Promoter through the existing Phase 1.45 route. That is the pre-G1-D1 path the
 * traceability record already lists as unbuilt (Contract §15); this phase is
 * barred from changing checkout economics, so it is exercised as it stands and
 * reported, not reshaped.
 *
 * Run ONLY against the local MySQL database (RUN_DB_TESTS=1). Every identity is
 * created here under the `p146bgl` address prefix and removed afterwards; every
 * value is synthetic.
 */

import "dotenv/config";
import { randomInt } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { disconnectPrisma, getPrisma } from "../src/server/db/client";
import {
  handleActivateOfferRequest,
  handleCreateOfferRequest,
  type OfferRouteResult,
} from "../src/server/marketplace/offer-route-handler";
import { handleSetProductResaleAvailabilityRequest } from "../src/server/product/product-resale-availability-route-handler";
import {
  handleAcceptOfferPackageRequest,
  handleDecidePromotionAuthorizationRequest,
  handleRequestPromotionAuthorizationRequest,
  type PromotionAuthorizationRouteResult,
} from "../src/server/marketplace/promotion-authorization-route-handler";
import {
  readPromoterOfferPackageByRefIn,
  type PromoterOfferPackageView,
} from "../src/server/marketplace/promotion-offer-acceptance-read-service";
import {
  handleActivatePromotedListingRequest,
  handleCreatePromotedListingRequest,
} from "../src/server/marketplace/promoted-listing-route-handler";
import { openOwnedDraftStorefront } from "../src/server/marketplace/storefront-service";
import { handleGoLiveStorefrontRequest } from "../src/server/marketplace/storefront-go-live-route-handler";
import {
  readPromotableCatalogDetail,
  resolvePromotableCatalogAccess,
} from "../src/server/marketplace/promotable-catalog-read-service";
import { readListingCheckoutView } from "../src/server/payments/listing-checkout-view";
import {
  activateCommercialPolicyVersion,
  createCommercialPolicy,
  recordCommercialPolicyVersion,
} from "../src/server/marketplace/commercial-policy-service";
import { recordCommerceApproval } from "../src/server/marketplace/participant-commerce-approval-service";
import { materializeMarketplaceSubject } from "../src/server/marketplace/participant-service";
import { handleParticipantReadinessRequest } from "../src/server/marketplace/participant-readiness-route-handler";
import {
  handleActivationDecisionRequest,
  handleActivationReopenRequest,
} from "../src/server/marketplace/activation-decision-route-handler";
import {
  StorefrontNotAuthorizedError,
  StorefrontUpgradeRequiredError,
} from "../src/server/marketplace/storefront-errors";
import { handleCreateDraftProductRequest } from "../src/server/product/product-draft-route-handler";
import { readProductLifecycleIn } from "../src/server/product/product-lifecycle-service";
import { readSellerProductOffersIn } from "../src/server/marketplace/offer-read-service";
import { isPromotionAuthorizationApprovedIn } from "../src/server/marketplace/promotion-authorization-read-service";
import { canReceivePayout } from "../src/contracts/marketplace/capability";
import { PARTICIPANT_PROFILE_SECTIONS } from "../src/contracts/marketplace/participant-record";
import { createCapturingMailAdapter } from "../src/server/notifications/mail-port";
import { readActiveMarketplacePolicy } from "../src/server/policy/marketplace-policy-service";
import {
  MARKETPLACE_POLICY_VERSION_1,
  MONACADO_MARKETPLACE_POLICY_ID,
} from "../src/contracts/marketplace/marketplace-policy-content";
import {
  ensureSellerRefundPolicy,
  ensureShippedMarketplacePolicyActive,
  verifyPrimarySupportContact,
} from "./support/marketplace-policy-fixture";
import { sellerCommerceFixture, type FixtureActor } from "./support/seller-commerce-fixture";

const RUN = process.env.RUN_DB_TESTS === "1";
const db = RUN ? getPrisma() : (undefined as unknown as ReturnType<typeof getPrisma>);

const NOW = "2030-06-01T09:00:00.000Z";
const ORIGIN = "https://monacado.test";
const PREFIX = "p146bgl";

const fx = sellerCommerceFixture({ db, emailPrefix: PREFIX, now: NOW, origin: ORIGIN });
/** Every instant after NOW, strictly increasing, inside the fixture sessions' lifetime. */
const next = fx.tick;

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const opaque = (): string => Array.from({ length: 26 }, () => CROCKFORD[randomInt(32)]).join("");
const ALL_SECTIONS = Object.fromEntries(PARTICIPANT_PROFILE_SECTIONS.map((s) => [s, true]));
const seededCommercialPolicies: string[] = [];
let handles = 0;

// — Governed participant activation (the Phase 1.46A sequence) —

let reviewer: { accountId: string; cookieHeader: string };

function readinessAct(action: "profile" | "policy-acceptance" | "activation", actor: FixtureActor, body: unknown) {
  return handleParticipantReadinessRequest(
    action,
    { contentType: "application/json", originHeader: ORIGIN, cookieHeader: actor.cookieHeader, rawBody: JSON.stringify(body) },
    { db, now: next, appOrigin: ORIGIN, verification: { port: createCapturingMailAdapter(), origin: ORIGIN } },
  );
}

function decide(participantId: string, decision: string, reasonCode: string) {
  return handleActivationDecisionRequest(
    { participantId, contentType: "application/json", originHeader: ORIGIN, cookieHeader: reviewer.cookieHeader, rawBody: JSON.stringify({ decision, reasonCode }) },
    { db, now: next, appOrigin: ORIGIN },
  );
}

/** Setup and submission through the participant's own routes; nothing decided yet. */
async function submitted(roles: Array<"SELLER" | "PROMOTER">): Promise<FixtureActor> {
  const actor = await fx.draftParticipant(roles);
  expect((await readinessAct("profile", actor, { sections: ALL_SECTIONS })).status).toBe(200);
  const active = await readActiveMarketplacePolicy(MONACADO_MARKETPLACE_POLICY_ID, { db });
  const accepted = await readinessAct("policy-acceptance", actor, {
    policyVersion: active.version.policyVersion,
    contentHash: active.version.contentHash,
  });
  expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
  /* The support contact, through the real challenge flow. */
  await verifyPrimarySupportContact(db, { participantId: actor.participantId, accountId: actor.accountId, now: next() });
  const sent = await readinessAct("activation", actor, {});
  expect(sent.status, JSON.stringify(sent.body)).toBe(200);
  return actor;
}

async function commerceDecision(participantId: string, decision: "APPROVED" | "NOT_APPROVED") {
  await recordCommerceApproval(
    {
      participantId,
      decision,
      reasonCode: decision === "APPROVED" ? "REQUIREMENTS_MET" : "REQUIREMENTS_OUTSTANDING",
      actingAccountId: await fx.seedOperator("participant:commerce-approve"),
      decidedAt: next(),
    },
    { db },
  );
}

/** Approved by Monacado's activation decision, and — unless told otherwise — commerce-approved. */
async function approved(roles: Array<"SELLER" | "PROMOTER">, opts: { commerce?: boolean } = {}): Promise<FixtureActor> {
  const actor = await submitted(roles);
  const decided = await decide(actor.participantId, "APPROVED", "PREREQUISITES_SATISFIED");
  expect(decided.status, JSON.stringify(decided.body)).toBe(200);
  if (opts.commerce !== false) await commerceDecision(actor.participantId, "APPROVED");
  return actor;
}

const paymentAccounts = (participantId: string) => db.participantPaymentAccount.count({ where: { participantId } });

/** Derived state, read the way the application reads it — never a stored column. */
const productLifecycle = async (internalProductId: string) =>
  (await readProductLifecycleIn(db, internalProductId))?.lifecycle.lifecycle;
async function offerLifecycle(seller: FixtureActor, internalProductId: string) {
  const read = await readSellerProductOffersIn(
    db,
    [internalProductId],
    { accountId: seller.accountId, sellerParticipantId: seller.participantId },
    next(),
  );
  return read.get(internalProductId)?.offer?.lifecycle ?? null;
}

// — Storefront —

const goLive = (actor: FixtureActor, publicHandle: string) =>
  handleGoLiveStorefrontRequest(
    { publicHandle, contentType: "application/json", originHeader: ORIGIN, cookieHeader: actor.cookieHeader, rawBody: "{}" },
    { db, now: next, appOrigin: ORIGIN },
  );

async function draftStorefront(owner: FixtureActor): Promise<string> {
  handles += 1;
  const publicHandle = `p146b-shop-${handles}-${randomInt(1_000_000)}`;
  await openOwnedDraftStorefront(
    { publicHandle, presentation: { displayName: "Go-Live Shop", tagline: null, summary: null }, actingAccountId: owner.accountId, now: next() },
    { db },
  );
  return publicHandle;
}

// — Offer —

const STALE_CONFIRMATION = {
  version: "9",
  calculatedCommissionMinorUnits: 0,
  calculatedSellerGrossProceedsMinorUnits: 0,
  commissionCalculationPolicyVersion: "WHOLESALE_COMMISSION_V1",
};
const TERMS = { wholesalePrice: "40.00", currency: "USD", commission: { method: "PERCENT_OF_WHOLESALE", percent: "10" } };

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

async function resaleAvailable(seller: FixtureActor, productRef: string) {
  return await handleSetProductResaleAvailabilityRequest(
    { productRef, contentType: "application/json", originHeader: ORIGIN, cookieHeader: seller.cookieHeader, rawBody: JSON.stringify({ resaleAvailability: "AVAILABLE" }) },
    { db, now: next, appOrigin: ORIGIN },
  );
}

/** Draft an Offer, then activate it through the disclose-and-confirm exchange. Returns the final response. */
async function publishOffer(seller: FixtureActor, productRef: string): Promise<{ offerRef: string | null; result: OfferRouteResult }> {
  const created = await offerCall(handleCreateOfferRequest, seller, { productRef }, { terms: TERMS });
  if (created.status !== 201) return { offerRef: null, result: created };
  const offerRef = created.body.offerRef as string;
  const refs = { productRef, offerRef };
  const asked = await offerCall(handleActivateOfferRequest, seller, refs, { confirmation: STALE_CONFIRMATION });
  if (asked.status !== 409 || asked.body.disclosure === undefined) return { offerRef, result: asked };
  return { offerRef, result: await offerCall(handleActivateOfferRequest, seller, refs, { confirmation: asked.body.disclosure }) };
}

// — Promotion —

function cycleCall(
  handler: typeof handleAcceptOfferPackageRequest,
  actor: FixtureActor,
  productRef: string,
  authorizationRef: string,
  body: unknown,
  now = next(),
): Promise<PromotionAuthorizationRouteResult> {
  return handler(
    { productRef, authorizationRef, contentType: "application/json", originHeader: ORIGIN, cookieHeader: actor.cookieHeader, rawBody: JSON.stringify(body) },
    { db, now: () => now, appOrigin: ORIGIN },
  );
}

async function enroll(promoter: FixtureActor, seller: FixtureActor, productRef: string): Promise<string> {
  const requested = await handleRequestPromotionAuthorizationRequest(
    { productRef, contentType: "application/json", originHeader: ORIGIN, cookieHeader: promoter.cookieHeader, rawBody: "{}" },
    { db, now: next, appOrigin: ORIGIN },
  );
  expect(requested.status, JSON.stringify(requested.body)).toBe(201);
  const ref = requested.body.authorizationRef as string;
  expect((await cycleCall(handleDecidePromotionAuthorizationRequest, seller, productRef, ref, { decision: "APPROVE" })).status).toBe(200);
  const at = next();
  const view: PromoterOfferPackageView | null = await db.$transaction((tx) =>
    readPromoterOfferPackageByRefIn(tx, { authorizationRef: ref, promoterParticipantId: promoter.participantId }, at),
  );
  expect(view).not.toBeNull();
  const promotion = view!.promotion === null ? null : (({ inForce: _d, ...rest }) => rest)(view!.promotion);
  const accepted = await cycleCall(handleAcceptOfferPackageRequest, promoter, productRef, ref, { offerRef: view!.offerRef, standing: view!.standing, promotion }, at);
  expect(accepted.status, JSON.stringify(accepted.body)).toBeLessThan(300);
  return ref;
}

const listingCall = (
  handler: (r: never, d: never) => Promise<{ status: number; body: Record<string, unknown> }>,
  actor: FixtureActor,
  ref: { productRef: string } | { listingRef: string },
  body: unknown,
) =>
  handler(
    { ...ref, contentType: "application/json", originHeader: ORIGIN, cookieHeader: actor.cookieHeader, rawBody: JSON.stringify(body) } as never,
    { db, now: next, appOrigin: ORIGIN } as never,
  );

async function configuredPolicy(): Promise<string> {
  const governor = await fx.seedOperator("commercial-policy:govern");
  const policy = await createCommercialPolicy({ label: `P146B policy ${opaque()}`, now: NOW }, { db });
  seededCommercialPolicies.push(policy.policyId);
  await recordCommercialPolicyVersion(
    {
      policyId: policy.policyId,
      policyVersion: "1",
      currency: "USD",
      retainedPercentageBasisPoints: 750,
      retainedFixedAmountMinorUnits: 100,
      roundingPolicy: "HALF_UP_TO_MINOR_UNIT",
      effectiveFrom: NOW,
      recordedByAccountId: governor,
      recordedAt: NOW,
    },
    { db },
  );
  await activateCommercialPolicyVersion(
    { policyId: policy.policyId, policyVersion: "1", activatedByAccountId: governor, activatedAt: NOW },
    { db },
  );
  process.env.MONACADO_CHECKOUT_POLICY_ID = policy.policyId;
  return policy.policyId;
}

// — Cleanup: only this suite's rows, children first —

async function cleanup(): Promise<void> {
  delete process.env.MONACADO_CHECKOUT_POLICY_ID;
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
  await db.storefrontSourceRecordVersionRow.deleteMany({ where: { internalStorefrontId: { in: storefrontIds } } });
  await db.storefront.deleteMany({ where: { internalStorefrontId: { in: storefrontIds } } });
  await db.sellerRefundPolicyVersionRow.deleteMany({ where: { sellerParticipantId: { in: participantIds } } });
  await db.sellerRefundPolicy.deleteMany({ where: { sellerParticipantId: { in: participantIds } } });
  await db.commercialPolicyVersionRow.deleteMany({ where: { policyId: { in: seededCommercialPolicies } } });
  await db.commercialPolicy.deleteMany({ where: { id: { in: seededCommercialPolicies } } });
  seededCommercialPolicies.length = 0;

  const owned = { participantId: { in: participantIds } };
  await db.notificationDelivery.deleteMany({ where: { recipientParticipantId: { in: participantIds } } });
  await db.outboundEmailDelivery.deleteMany({ where: { recipientParticipantId: { in: participantIds } } });
  await db.participantReadinessAct.deleteMany({ where: owned });
  await db.participantActivation.deleteMany({ where: owned });
  await db.participantProfile.deleteMany({ where: owned });
  await db.emailVerificationChallenge.deleteMany({ where: owned });
  await db.participantEmailContact.deleteMany({ where: owned });
  await db.participantPolicyAcceptance.deleteMany({ where: owned });
  await fx.cleanup();
}

const describeDb = RUN ? describe : describe.skip;

describeDb("Phase 1.46B — Marketplace Go-Live Eligibility", () => {
  beforeAll(async () => {
    await cleanup();
    await ensureShippedMarketplacePolicyActive(db, { recordedByAccountId: await fx.seedOperator("marketplace-policy:govern"), now: NOW });
  });
  beforeEach(async () => {
    await cleanup();
    const accountId = await fx.seedOperator("activation:review");
    reviewer = { accountId, cookieHeader: await fx.session(accountId) };
  });
  afterAll(async () => {
    await cleanup();
    await disconnectPrisma();
  });

  it("acceptance 1–6: Storefront, Product, Offer, enrollment, promoted Listing, and catalog — with no payment account", async () => {
    const policyId = await configuredPolicy();

    /* 1 · An approved Seller activates a Storefront without Connect. */
    const seller = await approved(["SELLER"]);
    const sellerShop = await draftStorefront(seller);
    const live = await goLive(seller, sellerShop);
    expect(live.status, JSON.stringify(live.body)).toBe(200);
    expect(live.body).toMatchObject({ publicHandle: sellerShop, lifecycle: "ACTIVE", visibility: "PUBLIC" });

    /* 2 · The Seller activates a Product. */
    const product = await fx.activeProduct(seller);
    expect(await productLifecycle(product.internalProductId)).toBe("ACTIVE");
    const activation = await db.productActivation.findFirstOrThrow({ where: { internalProductId: product.internalProductId } });
    expect(activation.basisPaymentEnabledSince).toBeNull();

    /* 3 · The Seller publishes an Offer. */
    expect((await resaleAvailable(seller, product.productRef)).status).toBe(200);
    const offer = await publishOffer(seller, product.productRef);
    expect(offer.result.status, JSON.stringify(offer.result.body)).toBeLessThan(300);
    expect(await offerLifecycle(seller, product.internalProductId)).toBe("ACTIVE");

    /* 6a · The promotable catalog recognizes the Product for an approved Promoter. */
    const promoter = await approved(["PROMOTER"]);
    const access = await db.$transaction((tx) => resolvePromotableCatalogAccess(tx, promoter.accountId));
    expect(access).toMatchObject({ outcome: "ALLOWED", canRequest: true, requestRefusals: [] });
    const detail = await db.$transaction((tx) =>
      readPromotableCatalogDetail(tx, { viewerParticipantId: promoter.participantId }, product.productRef, next()),
    );
    expect(detail?.productRef).toBe(product.productRef);

    /* 4 · The approved Promoter enrolls: authorization requested, approved, and the package accepted. */
    await enroll(promoter, seller, product.productRef);
    expect(
      await isPromotionAuthorizationApprovedIn(db, {
        internalProductId: product.internalProductId,
        promoterParticipantId: promoter.participantId,
      }),
    ).toBe(true);

    /* 5 · The Promoter takes its own Storefront live and publishes the promoted Listing. */
    const promoterShop = await draftStorefront(promoter);
    expect((await goLive(promoter, promoterShop)).status).toBe(200);
    const created = await listingCall(handleCreatePromotedListingRequest as never, promoter, { productRef: product.productRef }, {
      storefrontHandle: promoterShop,
      retail: { amount: "59.00", currency: "USD" },
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const listingRef = created.body.listingRef as string;
    const activated = await listingCall(handleActivatePromotedListingRequest as never, promoter, { listingRef }, {
      expectedVersion: created.body.version,
    });
    expect(activated.status, JSON.stringify(activated.body)).toBe(200);

    /* 6b · The public Listing resolver offers it to a Buyer. Checkout's own
       Seller prerequisites (refund policy, a reachable support contact — the
       latter satisfied by approval) are settlement-side and unchanged. */
    await ensureSellerRefundPolicy(db, {
      sellerParticipantId: seller.participantId,
      recordedByAccountId: seller.accountId,
      now: NOW,
      policyId: `mon:srpol:${seller.participantId.slice(-26)}`,
    });
    const listing = await db.listing.findUniqueOrThrow({ where: { listingRef } });
    expect(listing.lifecycle).toBe("ACTIVE");
    const view = await readListingCheckoutView({ internalListingId: listing.internalListingId, policyId, now: next() }, { db });
    expect(view).toMatchObject({ purchasable: true, currency: "USD", blockingReasons: [] });

    /* No payment account exists, for either party, at any step. */
    expect(await paymentAccounts(seller.participantId)).toBe(0);
    expect(await paymentAccounts(promoter.participantId)).toBe(0);

    /* Audit: every act is attributable — the activation decisions, the
       commerce approvals, the Storefront versions, the Offer acts. */
    for (const p of [seller, promoter]) {
      const decisionRow = await db.participantActivation.findFirstOrThrow({ where: { participantId: p.participantId } });
      expect([decisionRow.decision, decisionRow.decidedByActorId]).toEqual(["APPROVED", reviewer.accountId]);
      expect(await db.participantCommerceApproval.count({ where: { participantId: p.participantId, decision: "APPROVED" } })).toBe(1);
    }
    const shop = await db.storefront.findFirstOrThrow({ where: { publicHandle: sellerShop } });
    expect(await db.storefrontSourceRecordVersionRow.count({ where: { internalStorefrontId: shop.internalStorefrontId } })).toBeGreaterThanOrEqual(2);
    const offerRow = await db.offer.findUniqueOrThrow({ where: { offerRef: offer.offerRef! } });
    expect(await db.offerAct.count({ where: { internalOfferId: offerRow.internalOfferId } })).toBeGreaterThanOrEqual(1);

    /* 10 · Payout stays refused: settlement is independent of publication (§31.4). */
    const subject = await materializeMarketplaceSubject(seller.accountId, { db });
    expect(canReceivePayout(subject)).toMatchObject({ decision: "DENY", reasonCodes: ["PAYOUT_NOT_AVAILABLE"] });
  });

  describe("acceptance 7: unapproved, rejected, or suspended participants cannot publish", () => {
    async function refusedEverywhere(
      actor: FixtureActor,
      expectProductBlocker: string,
      prepared?: { productRef: string; internalProductId: string },
    ) {
      /* Refused at go-live — or already at opening a draft: a suspended owner may
         not open one, and a participant already holding its one draft (the plan
         limit) is refused a second. */
      const shop = await draftStorefront(actor).catch((e: unknown) => {
        expect([StorefrontNotAuthorizedError, StorefrontUpgradeRequiredError].some((E) => e instanceof E)).toBe(true);
        return null;
      });
      if (shop !== null) {
        const live = await goLive(actor, shop);
        expect(live.status, JSON.stringify(live.body)).toBe(403);
        expect((await db.storefront.findFirstOrThrow({ where: { publicHandle: shop } })).lifecycle).toBe("DRAFT");
      }

      const product = prepared ?? (await fx.completeProduct(actor));
      const activated = await fx.activateProduct(actor, product.productRef);
      expect(activated.status).toBe(403);
      expect(activated.body.blockers as string[]).toContain(expectProductBlocker);
      expect(await db.productActivation.count({ where: { internalProductId: product.internalProductId } })).toBe(0);

      /* An Offer cannot go live on a Product that is not ACTIVE. */
      const offer = await publishOffer(actor, product.productRef);
      expect(offer.result.status).toBeGreaterThanOrEqual(400);
      expect(await offerLifecycle(actor, product.internalProductId)).not.toBe("ACTIVE");
    }

    it("a submitted but undecided Seller", async () => {
      const seller = await submitted(["SELLER"]);
      await refusedEverywhere(seller, "PARTICIPANT_NOT_ACTIVE");
    });

    it("a rejected Seller — and still after a reopening, until a fresh approval", async () => {
      const seller = await submitted(["SELLER"]);
      expect((await decide(seller.participantId, "REJECTED", "NOT_ELIGIBLE_UNDER_POLICY")).status).toBe(200);
      await refusedEverywhere(seller, "PARTICIPANT_NOT_ACTIVE");

      /* A reopening returns the Seller to setup — it grants nothing. */
      const reopened = await handleActivationReopenRequest(
        {
          participantId: seller.participantId,
          contentType: "application/json",
          originHeader: ORIGIN,
          cookieHeader: reviewer.cookieHeader,
          rawBody: JSON.stringify({ reasonCode: "CORRECTABLE_DEFICIENCY" }),
        },
        { db, now: next, appOrigin: ORIGIN },
      );
      expect(reopened.status).toBe(200);
      await refusedEverywhere(seller, "PARTICIPANT_NOT_ACTIVE");
    });

    it("an approved Seller without commerce approval", async () => {
      const seller = await approved(["SELLER"], { commerce: false });
      await refusedEverywhere(seller, "COMMERCE_APPROVAL_MISSING");
    });

    it("a Seller whose commerce approval was withdrawn", async () => {
      const seller = await approved(["SELLER"]);
      await commerceDecision(seller.participantId, "NOT_APPROVED");
      await refusedEverywhere(seller, "COMMERCE_APPROVAL_MISSING");
    });

    it("a suspended Seller — and its live Product lapses", async () => {
      const seller = await approved(["SELLER"]);
      const live = await fx.activeProduct(seller);
      const waiting = await fx.completeProduct(seller);
      /* Exactly what `suspendParticipant` writes for an admitted participant —
         an ACTIVE suspension and the status move. Written directly, as the Offer
         suite does: the shipped policy 1.0.0 does not authorize mitigation, and
         re-pointing the shared active policy would disturb parallel suites. The
         governed act itself is proven by the participant-mitigation suite. */
      await db.participantSuspension.create({
        data: {
          id: `mon:psus:${opaque()}`,
          participantId: seller.participantId,
          reasonCode: "ADVERSE_OUTCOME_LEVEL_UNSUSTAINABLE",
          status: "ACTIVE",
          statusBeforeSuspension: "ACTIVE",
          imposedAt: new Date(next()),
          imposedByAccountId: await fx.seedOperator("participant:suspend"),
          marketplacePolicyId: MONACADO_MARKETPLACE_POLICY_ID,
          marketplacePolicyVersion: MARKETPLACE_POLICY_VERSION_1,
          activeForParticipantId: seller.participantId,
        },
      });
      await db.marketplaceParticipant.update({ where: { id: seller.participantId }, data: { status: "SUSPENDED" } });
      expect(await productLifecycle(live.internalProductId)).not.toBe("ACTIVE");
      await refusedEverywhere(seller, "PARTICIPANT_SUSPENDED", waiting);
      /* …and a suspended Seller may not even draft a new Product. */
      const drafted = await handleCreateDraftProductRequest(
        {
          contentType: "application/json",
          originHeader: ORIGIN,
          cookieHeader: seller.cookieHeader,
          rawBody: JSON.stringify({ name: "Another mug", description: null, promotable: false, generalAvailabilityState: "available", deliveryMode: "PHYSICAL" }),
        },
        { db, now: next, appOrigin: ORIGIN },
      );
      expect(drafted.status).toBe(403);
    });

    it("a Promoter without commerce approval may not publish a promoted Listing", async () => {
      await configuredPolicy();
      const seller = await approved(["SELLER"]);
      const product = await fx.activeProduct(seller);
      expect((await resaleAvailable(seller, product.productRef)).status).toBe(200);
      expect((await publishOffer(seller, product.productRef)).result.status).toBeLessThan(300);

      const promoter = await approved(["PROMOTER"]);
      await enroll(promoter, seller, product.productRef);
      const shop = await draftStorefront(promoter);
      expect((await goLive(promoter, shop)).status).toBe(200);
      await commerceDecision(promoter.participantId, "NOT_APPROVED");

      const created = await listingCall(handleCreatePromotedListingRequest as never, promoter, { productRef: product.productRef }, {
        storefrontHandle: shop,
        retail: { amount: "59.00", currency: "USD" },
      });
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      const refused = await listingCall(handleActivatePromotedListingRequest as never, promoter, { listingRef: created.body.listingRef as string }, {
        expectedVersion: created.body.version,
      });
      expect(refused.status).toBeGreaterThanOrEqual(400);
      expect(JSON.stringify(refused.body)).toContain("COMMERCE_APPROVAL_MISSING");
      expect((await db.listing.findUniqueOrThrow({ where: { listingRef: created.body.listingRef as string } })).lifecycle).toBe("DRAFT");
    });
  });

  describe("acceptance 8: invalid or ineligible Products and Offers cannot publish", () => {
    it("an incomplete Product cannot activate, and an Offer on it cannot go live", async () => {
      const seller = await approved(["SELLER"]);
      const draft = await fx.draftProduct(seller);
      const refused = await fx.activateProduct(seller, draft.productRef);
      expect(refused.status).toBeGreaterThanOrEqual(400);
      expect(JSON.stringify(refused.body)).toContain("PRODUCT_INCOMPLETE");
      const offer = await publishOffer(seller, draft.productRef);
      expect(offer.result.status).toBeGreaterThanOrEqual(400);
    });

    it("an unclassified Product cannot activate", async () => {
      const seller = await approved(["SELLER"]);
      const draft = await fx.draftProduct(seller);
      /* A draft has neither complete content nor Monacado's classification. */
      const refused = await fx.activateProduct(seller, draft.productRef);
      expect(refused.status).toBeGreaterThanOrEqual(400);
      expect(JSON.stringify(refused.body)).toContain("TAX_CLASSIFICATION_NOT_READY");
    });

    it("a promoted Listing cannot go live on a Product the Seller has not made resale-AVAILABLE", async () => {
      /* Requesting authorization does not need resale availability (Contract §14:
         separate requirements); the Listing's activation does. */
      await configuredPolicy();
      const seller = await approved(["SELLER"]);
      const product = await fx.activeProduct(seller);
      expect((await resaleAvailable(seller, product.productRef)).status).toBe(200);
      expect((await publishOffer(seller, product.productRef)).result.status).toBeLessThan(300);
      const promoter = await approved(["PROMOTER"]);
      await enroll(promoter, seller, product.productRef);
      const shop = await draftStorefront(promoter);
      expect((await goLive(promoter, shop)).status).toBe(200);
      const created = await listingCall(handleCreatePromotedListingRequest as never, promoter, { productRef: product.productRef }, {
        storefrontHandle: shop,
        retail: { amount: "59.00", currency: "USD" },
      });
      expect(created.status, JSON.stringify(created.body)).toBe(201);

      const paused = await handleSetProductResaleAvailabilityRequest(
        { productRef: product.productRef, contentType: "application/json", originHeader: ORIGIN, cookieHeader: seller.cookieHeader, rawBody: JSON.stringify({ resaleAvailability: "PAUSED" }) },
        { db, now: next, appOrigin: ORIGIN },
      );
      expect(paused.status).toBe(200);
      const refused = await listingCall(handleActivatePromotedListingRequest as never, promoter, { listingRef: created.body.listingRef as string }, {
        expectedVersion: created.body.version,
      });
      expect(refused.status).toBeGreaterThanOrEqual(400);
      expect((await db.listing.findUniqueOrThrow({ where: { listingRef: created.body.listingRef as string } })).lifecycle).toBe("DRAFT");
    });
  });
});
