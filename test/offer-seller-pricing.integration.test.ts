/**
 * Phase 1.46C — Seller-defined Offer pricing and the D18 commission basis,
 * against a real database.
 *
 * Run ONLY against the identified disposable local MySQL database:
 *   RUN_DB_TESTS=1  (npm run db:test)
 *
 * Proves, through the real service and routes:
 *   - G1-D1: the Seller authors P; Monacado derives W_ref under the ACTIVE
 *     Commercial Policy version and records P, W_ref, the policy identity and
 *     version, the rounding basis, the rate, and the frozen C on the version.
 *     A Seller-entered wholesale is refused at the edge.
 *   - D18: a percentage commission is computed on W_ref, half-up; a fixed
 *     commission is recorded as entered; C > W_ref and a P that does not cover
 *     retention are refused, naming the field.
 *   - FREEZING: a later governed policy change rewrites no version; the next
 *     version is derived under the new policy and records it.
 *   - FAIL CLOSED: no policy in force refuses authoring (503 at the route).
 *   - LEGACY (D18-5): a pre-1.46C wholesale version stays readable, cannot go
 *     live, cannot mint a promotion, and never appears in the catalog — and a
 *     revision with the Seller's price makes the Offer compliant.
 *   - THE DATABASE: the all-or-nothing provenance CHECK and the RESTRICT
 *     foreign key onto the exact policy version.
 */

import "dotenv/config";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { disconnectPrisma, getPrisma } from "../src/server/db/client";
import {
  activateOfferAs,
  createOfferAs,
  getOffer,
  reviseOfferTermsAs,
  schedulePromotionAs,
} from "../src/server/marketplace/offer-service";
import {
  InvalidOfferInputError,
  OfferCommercialPolicyUnavailableError,
  OfferConfirmationRequiredError,
  OfferNotReadyError,
} from "../src/server/marketplace/offer-errors";
import { handleCreateOfferRequest, OFFER_ROUTE_ERROR_CODES } from "../src/server/marketplace/offer-route-handler";
import { readSellerProductOffersIn } from "../src/server/marketplace/offer-read-service";
import { handleSetProductResaleAvailabilityRequest } from "../src/server/product/product-resale-availability-route-handler";
import { parsePromotableCatalogQuery } from "../src/contracts/marketplace/promotable-catalog";
import { toWholesaleAcquisitionPolicy } from "../src/contracts/marketplace/commercial-policy";
import {
  readPromotableCatalogDetail,
  readPromotableCatalogPage,
  resolvePromotableCatalogAccess,
} from "../src/server/marketplace/promotable-catalog-read-service";
import { getCommercialPolicyVersion } from "../src/server/marketplace/commercial-policy-service";
import { verifyOfferReferencePricing } from "../src/contracts/marketplace/offer-pricing";
import { seedOffer, usdTerms } from "./support/offer-fixture";
import { sellerCommerceFixture, type FixtureActor, type FixtureProduct } from "./support/seller-commerce-fixture";

const RUN = process.env.RUN_DB_TESTS === "1";
const db = RUN ? getPrisma() : (undefined as unknown as ReturnType<typeof getPrisma>);

const NOW = "2030-01-01T09:00:00.000Z";
const ORIGIN = "https://monacado.test";
const PREFIX = "p146csp";
const fx = sellerCommerceFixture({ db, emailPrefix: PREFIX, now: NOW, origin: ORIGIN });

let minute = 0;
const next = (): string => new Date(Date.parse("2030-01-01T10:00:00.000Z") + (minute += 1) * 60_000).toISOString();
const plus = (from: string, hours: number): string => new Date(Date.parse(from) + hours * 3_600_000).toISOString();
const as = (actor: { accountId: string }) => ({ accountId: actor.accountId });
const rejection = async (p: Promise<unknown>) => await p.then(() => undefined, (e: unknown) => e);

const pct = (percent: string) => ({ method: "PERCENT_OF_WHOLESALE", percent });
const fixed = (amount: string) => ({ method: "FIXED_AMOUNT", amount });
const terms = (price: string, commission: Record<string, string>) => ({ price, currency: "USD", commission });

/** Ask, read the disclosure, confirm it — the two-step a Seller takes. */
async function confirmed<T>(write: (confirmation: unknown) => Promise<T>): Promise<T> {
  const asked = await rejection(
    write({
      version: "999",
      calculatedCommissionMinorUnits: 0,
      calculatedSellerGrossProceedsMinorUnits: 0,
      commissionCalculationPolicyVersion: "REFERENCE_WHOLESALE_COMMISSION_V1",
    }),
  );
  if (!(asked instanceof OfferConfirmationRequiredError)) throw asked ?? new Error("expected a disclosure");
  return await write(asked.disclosure);
}

async function created(seller: FixtureActor, product: FixtureProduct, offerTerms: ReturnType<typeof terms>) {
  const r = await createOfferAs(as(seller), { productRef: product.productRef, terms: offerTerms, now: next() }, { db });
  const offer = await db.offer.findUniqueOrThrow({ where: { offerRef: r.offerRef } });
  return { offerRef: r.offerRef, internalOfferId: offer.internalOfferId, offerSourceRecordId: offer.offerSourceRecordId };
}

const versionRow = (internalOfferId: string, label: string) =>
  db.offerSourceRecordVersionRow.findFirstOrThrow({ where: { internalOfferId, sourceRecordVersion: label } });

const describeDb = RUN ? describe : describe.skip;

describeDb("Phase 1.46C — Seller-defined Offer pricing and the D18 commission basis", () => {
  beforeEach(async () => {
    await fx.cleanup();
    minute += 10;
  });
  afterAll(async () => {
    await fx.cleanup();
    await disconnectPrisma();
  });

  describe("G1-D1 / D18 — authoring records P, W_ref, its provenance, and the frozen C", () => {
    it("a percentage commission is computed on W_ref, half-up, and every input to it is recorded", async () => {
      const seller = await fx.readySeller();
      const product = await fx.activeProduct(seller);
      /* P = $45.00 under 7.5% + $1.00: retention = round(337.5) + 100 = 438
         (half-up), so W_ref = 4062; 10% of 4062 = 406.2 → C = 406. */
      const offer = await created(seller, product, terms("45.00", pct("10")));
      const row = await versionRow(offer.internalOfferId, "1");
      const policyId = process.env.MONACADO_CHECKOUT_POLICY_ID!;
      expect(row).toMatchObject({
        priceType: "SELLER_DEFINED",
        sellerPriceMinorUnits: 4_500n,
        sellerPriceCurrency: "USD",
        referenceWholesaleMinorUnits: 4_062n,
        referencePolicyId: policyId,
        referencePolicyVersion: "1",
        commissionRoundingBasis: "HALF_UP_TO_MINOR_UNIT",
        commissionMethod: "PERCENT_OF_WHOLESALE",
        commissionBasisPoints: 1_000,
        calculatedCommissionMinorUnits: 406n,
        calculatedCreatorGrossProceedsMinorUnits: 3_656n,
        commissionCalculationPolicyVersion: "REFERENCE_WHOLESALE_COMMISSION_V1",
        /* A Seller-defined version names no wholesale of its own. */
        wholesalePriceMinorUnits: null,
        wholesalePriceCurrency: null,
      });
      /* The recorded reference audits against the exact policy version it names. */
      const snapshot = await getOffer(offer.internalOfferId, { db });
      const policy = toWholesaleAcquisitionPolicy(await getCommercialPolicyVersion(policyId, "1", { db }));
      expect(
        verifyOfferReferencePricing({
          terms: snapshot.currentVersion.terms,
          referencePricing: snapshot.currentVersion.referencePricing!,
          policy,
        }),
      ).toBe(true);
    });

    it("a fixed commission is frozen as entered, beside the W_ref it was checked against", async () => {
      const seller = await fx.readySeller();
      const product = await fx.activeProduct(seller);
      const offer = await created(seller, product, terms("40.00", fixed("5.00")));
      expect(await versionRow(offer.internalOfferId, "1")).toMatchObject({
        sellerPriceMinorUnits: 4_000n,
        referenceWholesaleMinorUnits: 3_600n,
        commissionMethod: "FIXED_AMOUNT",
        fixedCommissionMinorUnits: 500n,
        calculatedCommissionMinorUnits: 500n,
        calculatedCreatorGrossProceedsMinorUnits: 3_100n,
      });
    });

    it("refuses C above W_ref, and a P that does not cover retention — naming the field, writing nothing", async () => {
      const seller = await fx.readySeller();
      const product = await fx.activeProduct(seller);
      /* W_ref(5000) = 4525: a fixed $45.26 is one cent over; $45.25 fits exactly. */
      const over = await rejection(
        createOfferAs(as(seller), { productRef: product.productRef, terms: terms("50.00", fixed("45.26")), now: next() }, { db }),
      );
      expect(over).toBeInstanceOf(InvalidOfferInputError);
      expect((over as InvalidOfferInputError).fields).toEqual(["terms.commission"]);
      /* P = $1.00: retention = 8 + 100 = 108 > 100. */
      const tooLow = await rejection(
        createOfferAs(as(seller), { productRef: product.productRef, terms: terms("1.00", pct("10")), now: next() }, { db }),
      );
      expect(tooLow).toBeInstanceOf(InvalidOfferInputError);
      expect((tooLow as InvalidOfferInputError).fields).toEqual(["terms.price"]);
      expect(await db.offer.count({ where: { internalProductId: product.internalProductId } })).toBe(0);

      const exact = await created(seller, product, terms("50.00", fixed("45.25")));
      expect(await versionRow(exact.internalOfferId, "1")).toMatchObject({ calculatedCommissionMinorUnits: 4_525n, calculatedCreatorGrossProceedsMinorUnits: 0n });
    });

    it("refuses a Seller-entered wholesale at the route — it is never read as a price", async () => {
      const seller = await fx.readySeller();
      const product = await fx.activeProduct(seller);
      const r = await handleCreateOfferRequest(
        {
          productRef: product.productRef,
          contentType: "application/json",
          originHeader: ORIGIN,
          cookieHeader: seller.cookieHeader,
          rawBody: JSON.stringify({ terms: { wholesalePrice: "40.00", currency: "USD", commission: pct("10") } }),
        },
        { db, now: next, appOrigin: ORIGIN },
      );
      expect(r.status).toBe(400);
      expect(r.body.error).toBe(OFFER_ROUTE_ERROR_CODES.invalidRequest);
      expect(await db.offer.count({ where: { internalProductId: product.internalProductId } })).toBe(0);
    });

    it("fails closed with no Commercial Policy in force — a platform condition, never a fallback rate", async () => {
      const seller = await fx.readySeller();
      const product = await fx.activeProduct(seller);
      delete process.env.MONACADO_CHECKOUT_POLICY_ID;
      expect(
        await rejection(createOfferAs(as(seller), { productRef: product.productRef, terms: terms("40.00", pct("10")), now: next() }, { db })),
      ).toBeInstanceOf(OfferCommercialPolicyUnavailableError);
      const r = await handleCreateOfferRequest(
        {
          productRef: product.productRef,
          contentType: "application/json",
          originHeader: ORIGIN,
          cookieHeader: seller.cookieHeader,
          rawBody: JSON.stringify({ terms: terms("40.00", pct("10")) }),
        },
        { db, now: next, appOrigin: ORIGIN },
      );
      expect(r).toMatchObject({ status: 503, body: { error: OFFER_ROUTE_ERROR_CODES.pricingUnavailable } });
      expect(await db.offer.count({ where: { internalProductId: product.internalProductId } })).toBe(0);
    });
  });

  describe("version freezing (D18-3)", () => {
    it("a later governed policy change rewrites no version; the next version is derived under the new one", async () => {
      const seller = await fx.readySeller();
      const product = await fx.activeProduct(seller);
      const offer = await created(seller, product, terms("40.00", pct("10")));
      const before = await versionRow(offer.internalOfferId, "1");

      await fx.adoptPolicyVersion({ retainedPercentageBasisPoints: 2_000, retainedFixedAmountMinorUnits: 100 });
      expect(await versionRow(offer.internalOfferId, "1")).toEqual(before);

      await reviseOfferTermsAs(
        as(seller),
        { productRef: product.productRef, offerRef: offer.offerRef, expectedVersion: "1", terms: terms("50.00", pct("10")), now: next() },
        { db },
      );
      /* Under version 2: W_ref(5000) = 5000 − (1000 + 100) = 3900; 10% → 390. */
      expect(await versionRow(offer.internalOfferId, "2")).toMatchObject({
        sellerPriceMinorUnits: 5_000n,
        referenceWholesaleMinorUnits: 3_900n,
        referencePolicyVersion: "2",
        calculatedCommissionMinorUnits: 390n,
      });
      expect(await versionRow(offer.internalOfferId, "1")).toEqual(before);
    });

    it("a stale disclosure from before a policy change does not confirm the version minted after it", async () => {
      const seller = await fx.readySeller();
      const product = await fx.activeProduct(seller);
      const offer = await created(seller, product, terms("40.00", pct("10")));
      const sel = { productRef: product.productRef, offerRef: offer.offerRef };
      await confirmed((confirmation) => activateOfferAs(as(seller), { ...sel, confirmation, now: next() } as never, { db }));

      const revise = (confirmation: unknown) =>
        reviseOfferTermsAs(as(seller), { ...sel, expectedVersion: "1", terms: terms("50.00", pct("10")), confirmation, now: next() } as never, { db });
      const asked = (await rejection(revise(null))) as OfferConfirmationRequiredError;
      expect(asked).toBeInstanceOf(OfferConfirmationRequiredError);
      expect(asked.disclosure).toMatchObject({ calculatedCommissionMinorUnits: 453, referenceWholesaleMinorUnits: 4_525, referencePolicyVersion: "1" });

      /* The policy moves between the Seller's look and their click. */
      await fx.adoptPolicyVersion({ retainedPercentageBasisPoints: 2_000, retainedFixedAmountMinorUnits: 100 });
      expect(await rejection(revise(asked.disclosure))).toBeInstanceOf(OfferConfirmationRequiredError);
      expect(await db.offerSourceRecordVersionRow.count({ where: { internalOfferId: offer.internalOfferId } })).toBe(1);
    });
  });

  describe("legacy wholesale versions (D18-5)", () => {
    async function legacyOffer(state: "DRAFT" | "ACTIVE" = "DRAFT") {
      const seller = await fx.readySeller();
      const product = await fx.activeProduct(seller);
      const offer = await seedOffer(
        {
          internalProductId: product.internalProductId,
          sellerParticipantId: seller.participantId,
          terms: usdTerms(4_000, 1_000),
          actingAccountId: seller.accountId,
          now: next(),
          state,
        },
        { db },
      );
      return { seller, product, offer };
    }

    it("stays readable exactly as recorded, with no invented Seller price or provenance", async () => {
      const { seller, product, offer } = await legacyOffer();
      const snapshot = await getOffer(offer.record.internalOfferId, { db });
      expect(snapshot.currentVersion.terms.price).toEqual({ type: "PAID", wholesalePriceMinorUnits: 4_000, wholesalePriceCurrency: "USD" });
      expect(snapshot.currentVersion.referencePricing).toBeNull();
      expect(snapshot.currentVersion.economics.commissionCalculationPolicyVersion).toBe("WHOLESALE_COMMISSION_V1");
      expect(await versionRow(offer.record.internalOfferId, "1")).toMatchObject({
        priceType: "PAID",
        sellerPriceMinorUnits: null,
        referenceWholesaleMinorUnits: null,
        referencePolicyId: null,
      });

      const views = await db.$transaction((tx) => readSellerProductOffersIn(tx, [product.internalProductId], { accountId: seller.accountId, sellerParticipantId: seller.participantId }, next()));
      const view = views.get(product.internalProductId)!.offer!;
      expect(view.standing).toMatchObject({ pricingModel: "LEGACY_WHOLESALE", priceMinorUnits: null, legacyWholesaleMinorUnits: 4_000 });
      expect(view.blockers).toContain("OFFER_PRICING_PROVENANCE_MISSING");
    });

    it("cannot go live, cannot mint a promotion — and a revision with the Seller's price makes it compliant", async () => {
      const { seller, product, offer } = await legacyOffer();
      const sel = { productRef: product.productRef, offerRef: offer.record.offerRef };
      const refused = await rejection(
        confirmed((confirmation) => activateOfferAs(as(seller), { ...sel, confirmation, now: next() } as never, { db })),
      );
      expect(refused).toBeInstanceOf(OfferNotReadyError);
      expect((refused as OfferNotReadyError).blockers).toEqual(["OFFER_PRICING_PROVENANCE_MISSING"]);

      await reviseOfferTermsAs(as(seller), { ...sel, expectedVersion: "1", terms: terms("45.00", pct("10")), now: next() }, { db });
      await confirmed((confirmation) => activateOfferAs(as(seller), { ...sel, confirmation, now: next() } as never, { db }));
      /* Version 1 is untouched history; version 2 is the Seller's price. */
      expect(await versionRow(offer.record.internalOfferId, "1")).toMatchObject({ priceType: "PAID", wholesalePriceMinorUnits: 4_000n });
      expect(await versionRow(offer.record.internalOfferId, "2")).toMatchObject({ priceType: "SELLER_DEFINED", sellerPriceMinorUnits: 4_500n });
    });

    it("a legacy ACTIVE Offer mints no promotion and never appears in the catalog", async () => {
      const { seller, product, offer } = await legacyOffer("ACTIVE");
      const set = await handleSetProductResaleAvailabilityRequest(
        {
          productRef: product.productRef,
          contentType: "application/json",
          originHeader: ORIGIN,
          cookieHeader: seller.cookieHeader,
          rawBody: JSON.stringify({ resaleAvailability: "AVAILABLE" }),
        },
        { db, now: next, appOrigin: ORIGIN },
      );
      expect(set.status).toBe(200);

      const at = next();
      const promotion = await rejection(
        confirmed((confirmation) =>
          schedulePromotionAs(
            as(seller),
            {
              productRef: product.productRef,
              offerRef: offer.record.offerRef,
              expectedVersion: "1",
              price: "30.00",
              effectiveFrom: plus(at, 1),
              effectiveUntil: plus(at, 2),
              confirmation,
              now: at,
            } as never,
            { db },
          ),
        ),
      );
      expect(promotion).toBeInstanceOf(OfferNotReadyError);
      expect((promotion as OfferNotReadyError).blockers).toContain("OFFER_PRICING_PROVENANCE_MISSING");

      const promoter = await fx.readyParticipant(["PROMOTER"]);
      const access = await resolvePromotableCatalogAccess(db, promoter.accountId);
      if (access.outcome !== "ALLOWED") throw new Error("viewer may not browse");
      const { query } = parsePromotableCatalogQuery(() => null);
      const page = await readPromotableCatalogPage(db, access, query, next());
      expect(page.cards.map((c) => c.productRef)).not.toContain(product.productRef);
      expect(await readPromotableCatalogDetail(db, access, product.productRef, next())).toBeNull();
    });
  });

  describe("the database enforces the provenance and its policy binding", () => {
    it("refuses a SELLER_DEFINED row missing any provenance, and a legacy row carrying any", async () => {
      const seller = await fx.readySeller();
      const product = await fx.activeProduct(seller);
      const offer = await created(seller, product, terms("40.00", pct("10")));
      const where = { internalOfferId: offer.internalOfferId };
      for (const missing of [
        { referencePolicyId: null, referencePolicyVersion: null },
        { referenceWholesaleMinorUnits: null },
        { commissionRoundingBasis: null },
        { sellerPriceMinorUnits: null },
      ]) {
        await expect(db.offerSourceRecordVersionRow.updateMany({ where, data: missing })).rejects.toThrow();
      }
      await expect(
        db.offerSourceRecordVersionRow.updateMany({ where, data: { priceType: "PAID", wholesalePriceMinorUnits: 3_600n, wholesalePriceCurrency: "USD" } }),
      ).rejects.toThrow();
      /* Nothing moved. */
      expect(await versionRow(offer.internalOfferId, "1")).toMatchObject({ priceType: "SELLER_DEFINED", referenceWholesaleMinorUnits: 3_600n });
    });

    it("binds the exact policy version: it can be neither deleted nor named falsely beneath an Offer version", async () => {
      const seller = await fx.readySeller();
      const product = await fx.activeProduct(seller);
      const offer = await created(seller, product, terms("40.00", pct("10")));
      const policyId = process.env.MONACADO_CHECKOUT_POLICY_ID!;
      await expect(db.commercialPolicyVersionRow.deleteMany({ where: { policyId, policyVersion: "1" } })).rejects.toMatchObject({
        code: "P2003",
      });
      await expect(
        db.offerSourceRecordVersionRow.updateMany({ where: { internalOfferId: offer.internalOfferId }, data: { referencePolicyVersion: "99" } }),
      ).rejects.toThrow();
    });
  });
});
