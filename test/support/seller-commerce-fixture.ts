/**
 * A ready Seller and an ACTIVE Product, through the real paths (Phase 1.42).
 *
 * Offer activation and resumption require an ACTIVE Product and full Seller
 * readiness — verified email, declared names, participant and SELLER role
 * ACTIVE, commerce APPROVED. The Offer suites must prove the acts against
 * exactly that, so this builds it the way Phase 1.40/1.41 suites do: the draft,
 * revision, tax-classification, and activation route handlers and the
 * commerce-approval service. Phase 1.46B removed the payment-account step:
 * no participant holds a provider payment account (Contract §31.7), so every
 * suite built on this fixture proves its flow without one. Participant and role
 * status are set directly, as those suites do — no service activates them yet.
 *
 * Phase 1.46C (D18) — authoring an Offer version derives its reference
 * wholesale under the ACTIVE Commercial Policy that `MONACADO_CHECKOUT_POLICY_ID`
 * names, and records that exact version (RESTRICT foreign key). A ready Seller
 * therefore comes with the fixture's own governed policy — created, recorded and
 * activated through the real service, 7.5% + $1.00 half-up — and `cleanup`
 * removes it only after every Offer version that names it.
 *
 * Synthetic data only, scoped by an email prefix; `cleanup` deletes exactly
 * what a suite created, children first, Offer rows included.
 */

import { expect } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createAccount } from "../../src/server/account/account-service";
import { createAccountSession } from "../../src/server/account/account-session-service";
import { grantAccountEntitlement } from "./entitlement-fixture";
import { SESSION_COOKIE_NAME } from "../../src/server/account/session-cookie";
import { createDraftParticipant } from "../../src/server/marketplace/participant-service";
import { recordCommerceApproval } from "../../src/server/marketplace/participant-commerce-approval-service";
import { handleCreateDraftProductRequest } from "../../src/server/product/product-draft-route-handler";
import { handleReviseProductRequest } from "../../src/server/product/product-revision-route-handler";
import { handleActivateProductRequest } from "../../src/server/product/product-activation-route-handler";
import { handleClassifyProductTaxRequest } from "../../src/server/product/product-tax-classification-route-handler";
import { productRevisionToken } from "../../src/server/product/product-revision-token";
import {
  activateCommercialPolicyVersion,
  createCommercialPolicy,
  recordCommercialPolicyVersion,
} from "../../src/server/marketplace/commercial-policy-service";

export interface FixtureActor {
  accountId: string;
  participantId: string;
  cookieHeader: string;
}

export interface FixtureProduct {
  productRef: string;
  internalProductId: string;
}

const COMPLETE_BODY = {
  name: "Hand-thrown mug",
  description: "Stoneware, 350 ml.",
  deliveryMode: "PHYSICAL",
  shippingPolicy: { method: "FREE" },
};

export function sellerCommerceFixture(config: {
  db: PrismaClient;
  emailPrefix: string;
  now: string;
  origin: string;
  /** Session lifetime from `now`; 7 days unless a suite's clock runs longer. */
  sessionTtlSeconds?: number;
}) {
  const { db, emailPrefix, now: NOW, origin: ORIGIN } = config;
  const sessionTtlSeconds = config.sessionTtlSeconds ?? 7 * 24 * 3_600;
  let seq = 0;
  let clock = 0;
  /** A strictly increasing instant after NOW, one minute per call. */
  const tick = (): string => new Date(Date.parse(NOW) + (clock += 1) * 60_000).toISOString();
  let classifier: { accountId: string; cookieHeader: string } | undefined;
  /** The fixture's governed Commercial Policy (Phase 1.46C), until `cleanup`. */
  let policy: { policyId: string; governor: string; versions: number } | undefined;

  async function session(accountId: string): Promise<string> {
    const { token } = await createAccountSession({ accountId, createdAt: NOW, ttlSeconds: sessionTtlSeconds }, { db });
    return `${SESSION_COOKIE_NAME}=${token}`;
  }

  async function seedOperator(capability: string): Promise<string> {
    seq += 1;
    const account = await createAccount(
      { name: "Operator", email: `${emailPrefix}op${seq}@example.com`, password: "correct horse battery staple", createdAt: NOW },
      { db },
    );
    await grantAccountEntitlement({ accountId: account.accountId, capability, grantedAt: NOW }, { db });
    return account.accountId;
  }

  /** A DRAFT participant holding `roles` in DRAFT, with verified email and declared names. */
  async function draftParticipant(roles: Array<"SELLER" | "PROMOTER">, opts: { verified?: boolean } = {}): Promise<FixtureActor> {
    seq += 1;
    const account = await createAccount(
      {
        name: `Participant ${seq}`,
        firstName: "Sam",
        lastName: "Seller",
        email: `${emailPrefix}${seq}@example.com`,
        password: "correct horse battery staple",
        createdAt: NOW,
        ...(opts.verified === false ? {} : { emailVerification: "ADMINISTRATIVE" as const }),
      },
      { db },
    );
    const snapshot = await createDraftParticipant({ accountId: account.accountId, initialRoles: roles, now: NOW }, { db });
    return {
      accountId: account.accountId,
      participantId: snapshot.participant.participantId,
      cookieHeader: await session(account.accountId),
    };
  }

  /**
   * Phase 1.46C — the ACTIVE Commercial Policy Offer authoring derives `W_ref`
   * under, created once per cleanup cycle and named by
   * `MONACADO_CHECKOUT_POLICY_ID`. Version "1": 7.5% + $1.00, half-up.
   */
  async function referencePolicy(): Promise<string> {
    if (policy === undefined) {
      const governor = await seedOperator("commercial-policy:govern");
      const created = await createCommercialPolicy({ label: `${emailPrefix} reference policy`, now: NOW }, { db });
      policy = { policyId: created.policyId, governor, versions: 0 };
      await adoptPolicyVersion({ retainedPercentageBasisPoints: 750, retainedFixedAmountMinorUnits: 100 });
    }
    process.env.MONACADO_CHECKOUT_POLICY_ID = policy.policyId;
    return policy.policyId;
  }

  /**
   * Record and activate the next version of the fixture's policy, retiring the
   * incumbent — a later governed policy change (§20.4, D12). Returns its label.
   */
  async function adoptPolicyVersion(economics: {
    retainedPercentageBasisPoints: number;
    retainedFixedAmountMinorUnits: number;
  }): Promise<string> {
    if (policy === undefined) {
      await referencePolicy();
      if (economics.retainedPercentageBasisPoints === 750 && economics.retainedFixedAmountMinorUnits === 100) return "1";
    }
    const p = policy!;
    p.versions += 1;
    const policyVersion = String(p.versions);
    const at = p.versions === 1 ? NOW : tick();
    await recordCommercialPolicyVersion(
      {
        policyId: p.policyId,
        policyVersion,
        currency: "USD",
        ...economics,
        roundingPolicy: "HALF_UP_TO_MINOR_UNIT",
        effectiveFrom: at,
        recordedByAccountId: p.governor,
        recordedAt: at,
      },
      { db },
    );
    await activateCommercialPolicyVersion(
      { policyId: p.policyId, policyVersion, activatedByAccountId: p.governor, activatedAt: at },
      { db },
    );
    return policyVersion;
  }

  /** A Seller meeting every activation gate (the Phase 1.40 fixture). */
  async function readySeller(): Promise<FixtureActor> {
    return await readyParticipant(["SELLER"]);
  }

  /**
   * A participant meeting every readiness gate for `roles` — every role ACTIVE,
   * commerce APPROVED (Phase 1.45 uses it for a ready Promoter). No payment
   * account (Phase 1.46B).
   */
  async function readyParticipant(roles: Array<"SELLER" | "PROMOTER">): Promise<FixtureActor> {
    /* A ready Seller can author Offer versions, which need the policy (1.46C). */
    if (roles.includes("SELLER")) await referencePolicy();
    const seller = await draftParticipant(roles);
    await db.marketplaceParticipant.update({ where: { id: seller.participantId }, data: { status: "ACTIVE" } });
    await db.marketplaceRoleAssignment.updateMany({
      where: { participantId: seller.participantId, role: { in: roles } },
      data: { status: "ACTIVE", activatedAt: new Date(NOW) },
    });
    await recordCommerceApproval(
      {
        participantId: seller.participantId,
        decision: "APPROVED",
        reasonCode: "REQUIREMENTS_MET",
        actingAccountId: await seedOperator("participant:commerce-approve"),
        decidedAt: tick(),
      },
      { db },
    );
    return seller;
  }

  async function currentToken(productRef: string): Promise<string> {
    const row = await db.product.findUniqueOrThrow({ where: { productRef } });
    return productRevisionToken(row.sourceRecordId, row.currentSourceRecordVersion);
  }

  /** A private draft Product through the real draft route. */
  async function draftProduct(seller: FixtureActor): Promise<FixtureProduct> {
    const drafted = await handleCreateDraftProductRequest(
      {
        contentType: "application/json",
        originHeader: ORIGIN,
        cookieHeader: seller.cookieHeader,
        rawBody: JSON.stringify({
          name: "Hand-thrown mug",
          description: null,
          promotable: false,
          generalAvailabilityState: "available",
          deliveryMode: "PHYSICAL",
        }),
      },
      { db, now: () => NOW, appOrigin: ORIGIN },
    );
    expect(drafted.status).toBe(201);
    const productRef = drafted.body.productRef as string;
    const { internalProductId } = await db.product.findUniqueOrThrow({ where: { productRef } });
    return { productRef, internalProductId };
  }

  /**
   * An ACTIVE Product: complete, Monacado-classified, activated by its ready
   * Seller. `content` (Phase 1.43) varies the name, description, and delivery
   * mode — a DIGITAL Product is classified `DIGITAL_GOOD` and has no shipping.
   */
  async function activeProduct(
    seller: FixtureActor,
    content: { name?: string; description?: string; deliveryMode?: "PHYSICAL" | "DIGITAL" } = {},
  ): Promise<FixtureProduct> {
    const product = await completeProduct(seller, content);
    const activated = await activateProduct(seller, product.productRef);
    expect(activated.status).toBe(200);
    return product;
  }

  /** The Seller's activation act, through the real route — the response is the caller's to judge. */
  async function activateProduct(seller: FixtureActor, productRef: string) {
    return await handleActivateProductRequest(
      {
        productRef,
        contentType: "application/json",
        originHeader: ORIGIN,
        cookieHeader: seller.cookieHeader,
        rawBody: JSON.stringify({ expectedRevision: await currentToken(productRef) }),
      },
      { db, now: tick, appOrigin: ORIGIN },
    );
  }

  /**
   * A complete, Monacado-classified Product that has NOT been activated
   * (Phase 1.46B) — what a negative case needs to reach the activation gate.
   */
  async function completeProduct(
    seller: FixtureActor,
    content: { name?: string; description?: string; deliveryMode?: "PHYSICAL" | "DIGITAL" } = {},
  ): Promise<FixtureProduct> {
    const product = await draftProduct(seller);
    const digital = content.deliveryMode === "DIGITAL";
    const body = {
      ...COMPLETE_BODY,
      ...(content.name !== undefined ? { name: content.name } : {}),
      ...(content.description !== undefined ? { description: content.description } : {}),
      ...(digital ? { deliveryMode: "DIGITAL", shippingPolicy: null } : {}),
    };
    const revised = await handleReviseProductRequest(
      {
        productRef: product.productRef,
        contentType: "application/json",
        originHeader: ORIGIN,
        cookieHeader: seller.cookieHeader,
        rawBody: JSON.stringify({ expectedRevision: await currentToken(product.productRef), ...body }),
      },
      { db, now: tick, appOrigin: ORIGIN },
    );
    expect(revised.status).toBe(200);
    if (classifier === undefined) {
      const accountId = await seedOperator("product:tax-classify");
      classifier = { accountId, cookieHeader: await session(accountId) };
    }
    const classified = await handleClassifyProductTaxRequest(
      {
        productRef: product.productRef,
        contentType: "application/json",
        originHeader: ORIGIN,
        cookieHeader: classifier.cookieHeader,
        rawBody: JSON.stringify({ taxClassification: digital ? "DIGITAL_GOOD" : "PHYSICAL_GOOD" }),
      },
      { db, now: tick, appOrigin: ORIGIN },
    );
    expect(classified.status).toBe(200);
    return product;
  }

  /** Delete exactly what this suite created, children first. */
  async function cleanup(): Promise<void> {
    classifier = undefined;
    const ownPolicy = policy;
    policy = undefined;
    const accountIds = (
      await db.account.findMany({ where: { email: { startsWith: emailPrefix } }, select: { id: true } })
    ).map((a) => a.id);
    if (accountIds.length === 0) {
      await deletePolicy(ownPolicy?.policyId);
      return;
    }
    const participantIds = (
      await db.marketplaceParticipant.findMany({ where: { accountId: { in: accountIds } }, select: { id: true } })
    ).map((p) => p.id);
    const productIds = (
      await db.productSourceRecordVersionRow.findMany({
        where: { authorityCreatorParticipantId: { in: participantIds } },
        select: { internalProductId: true },
      })
    ).map((v) => v.internalProductId);
    const offerIds = (
      await db.offer.findMany({
        where: { OR: [{ internalProductId: { in: productIds } }, { sellerParticipantId: { in: participantIds } }] },
        select: { internalOfferId: true },
      })
    ).map((o) => o.internalOfferId);
    const cycleIds = (
      await db.promotionAuthorization.findMany({
        where: { OR: [{ internalProductId: { in: productIds } }, { promoterParticipantId: { in: participantIds } }] },
        select: { id: true },
      })
    ).map((c) => c.id);
    /* Phase 1.44 — acceptances reference both the cycles and the Offer versions. */
    await db.promotionOfferAcceptance.deleteMany({ where: { authorizationId: { in: cycleIds } } });
    await db.offerAct.deleteMany({ where: { internalOfferId: { in: offerIds } } });
    await db.offerSourceRecordVersionRow.deleteMany({ where: { internalOfferId: { in: offerIds } } });
    await db.offer.deleteMany({ where: { internalOfferId: { in: offerIds } } });
    /* After every Offer version that names it (RESTRICT), and after the suite's
       own Orders and snapshots, which its cleanup removes before this one. */
    await deletePolicy(ownPolicy?.policyId);
    await db.promotionAuthorizationAct.deleteMany({ where: { authorizationId: { in: cycleIds } } });
    await db.promotionAuthorization.deleteMany({ where: { id: { in: cycleIds } } });
    await db.productResaleAvailabilityAct.deleteMany({ where: { internalProductId: { in: productIds } } });
    await db.productSuspension.deleteMany({ where: { internalProductId: { in: productIds } } });
    await db.productTaxClassificationAct.deleteMany({ where: { internalProductId: { in: productIds } } });
    await db.productActivation.deleteMany({ where: { internalProductId: { in: productIds } } });
    await db.productSourceRecordVersionRow.deleteMany({ where: { internalProductId: { in: productIds } } });
    await db.product.deleteMany({ where: { internalProductId: { in: productIds } } });
    const owned = { participantId: { in: participantIds } };
    /* Phase 1.46E — durable unavailabilities reference the Seller's notice (RESTRICT). */
    await db.promotedListingCommercialUnavailability.deleteMany({ where: { sellerParticipantId: { in: participantIds } } });
    await db.notificationObligation.deleteMany({ where: { recipientParticipantId: { in: participantIds } } });
    await db.participantRestriction.deleteMany({ where: owned });
    await db.participantSuspension.deleteMany({ where: owned });
    await db.participantCommerceApproval.deleteMany({ where: owned });
    await db.participantPaymentRequirementRow.deleteMany({ where: { paymentAccount: { is: owned } } });
    await db.participantPaymentAccount.deleteMany({ where: owned });
    await db.marketplaceRoleAssignment.deleteMany({ where: owned });
    await db.marketplaceParticipant.deleteMany({ where: { id: { in: participantIds } } });
    await db.accountEntitlement.deleteMany({ where: { accountId: { in: accountIds } } });
    await db.accountSession.deleteMany({ where: { accountId: { in: accountIds } } });
    await db.account.deleteMany({ where: { id: { in: accountIds } } });
  }

  async function deletePolicy(policyId: string | undefined): Promise<void> {
    if (policyId === undefined) return;
    if (process.env.MONACADO_CHECKOUT_POLICY_ID === policyId) delete process.env.MONACADO_CHECKOUT_POLICY_ID;
    /* Phase 1.46G — the activation's reconciliation intents (no FK onto the version). */
    const intents = (await db.commercialPolicyReconciliation.findMany({ where: { policyId }, select: { id: true } })).map((r) => r.id);
    await db.commercialPolicyReconciliationRecovery.deleteMany({ where: { reconciliationId: { in: intents } } });
    await db.commercialPolicyReconciliation.deleteMany({ where: { policyId } });
    await db.commercialPolicyVersionRow.deleteMany({ where: { policyId } });
    await db.commercialPolicy.deleteMany({ where: { id: policyId } });
  }

  return {
    tick,
    session,
    referencePolicy,
    adoptPolicyVersion,
    seedOperator,
    draftParticipant,
    readySeller,
    readyParticipant,
    draftProduct,
    completeProduct,
    activateProduct,
    activeProduct,
    cleanup,
  };
}
