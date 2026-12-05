/**
 * A governed Commercial Policy for suites that author Offer versions without
 * `sellerCommerceFixture` (Phase 1.46C).
 *
 * Authoring an Offer version derives its D18 reference wholesale under the
 * ACTIVE version of the policy `MONACADO_CHECKOUT_POLICY_ID` names, and records
 * that exact version behind a RESTRICT foreign key. This creates, records and
 * activates one through the real service — 7.5% + $1.00, half-up — and points
 * the environment at it. Delete it with `deleteReferencePolicy` only AFTER
 * every Offer version that names it.
 */

import type { PrismaClient } from "@prisma/client";
import { grantAccountEntitlement } from "./entitlement-fixture";
import {
  activateCommercialPolicyVersion,
  createCommercialPolicy,
  recordCommercialPolicyVersion,
} from "../../src/server/marketplace/commercial-policy-service";

export async function seedReferencePolicy(
  db: PrismaClient,
  input: { governorAccountId: string; now: string; label: string },
): Promise<string> {
  await grantAccountEntitlement(
    { accountId: input.governorAccountId, capability: "commercial-policy:govern", grantedAt: input.now },
    { db },
  );
  const policy = await createCommercialPolicy({ label: input.label, now: input.now }, { db });
  await recordCommercialPolicyVersion(
    {
      policyId: policy.policyId,
      policyVersion: "1",
      currency: "USD",
      retainedPercentageBasisPoints: 750,
      retainedFixedAmountMinorUnits: 100,
      roundingPolicy: "HALF_UP_TO_MINOR_UNIT",
      effectiveFrom: input.now,
      recordedByAccountId: input.governorAccountId,
      recordedAt: input.now,
    },
    { db },
  );
  await activateCommercialPolicyVersion(
    { policyId: policy.policyId, policyVersion: "1", activatedByAccountId: input.governorAccountId, activatedAt: input.now },
    { db },
  );
  process.env.MONACADO_CHECKOUT_POLICY_ID = policy.policyId;
  return policy.policyId;
}

export async function deleteReferencePolicy(db: PrismaClient, policyId: string | undefined): Promise<void> {
  if (policyId === undefined) return;
  if (process.env.MONACADO_CHECKOUT_POLICY_ID === policyId) delete process.env.MONACADO_CHECKOUT_POLICY_ID;
  /* Phase 1.46G — the activation's reconciliation intents (no FK onto the version). */
  const intents = (await db.commercialPolicyReconciliation.findMany({ where: { policyId }, select: { id: true } })).map((r) => r.id);
  await db.commercialPolicyReconciliationRecovery.deleteMany({ where: { reconciliationId: { in: intents } } });
  await db.commercialPolicyReconciliation.deleteMany({ where: { policyId } });
  await db.commercialPolicyVersionRow.deleteMany({ where: { policyId } });
  await db.commercialPolicy.deleteMany({ where: { id: policyId } });
}
