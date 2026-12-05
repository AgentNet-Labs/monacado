/**
 * Commercial Policy reconciliation intent (Phase 1.46G) — SERVER ONLY.
 *
 * The one write a Commercial Policy activation adds to its own transaction: a
 * durable request that every promoted Listing be re-evaluated under the terms
 * now in force (Contract §20.4). Nothing is swept here — the activation
 * transaction stays as short as it was, and the evaluation runs afterwards in
 * `commercial-policy-reconciliation-service`.
 *
 * Kept apart from the worker so `commercial-policy-service` does not import the
 * promoted-Listing service, which itself imports the policy service.
 *
 * Idempotent: the id is derived from the version key, and the unique
 * (policyId, policyVersion) index plus INSERT IGNORE mean a repeated request
 * leaves exactly one intent, untouched.
 */

import "../server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { CROCKFORD_ALPHABET } from "../../contracts/capsule/identity";

/** Deterministic `mon:cprc:` id for one policy version. */
export function commercialPolicyReconciliationId(policyId: string, policyVersion: string): string {
  const digest = createHash("sha256").update(`${policyId}\n${policyVersion}`).digest();
  let body = "";
  for (let i = 0; i < 26; i += 1) body += CROCKFORD_ALPHABET[digest[i]! % CROCKFORD_ALPHABET.length];
  return `mon:cprc:${body}`;
}

/**
 * Record the reconciliation intent for an activation, inside the caller's
 * transaction. Returns the intent id.
 */
export async function enqueueCommercialPolicyReconciliationIn(
  tx: Prisma.TransactionClient,
  input: { policyId: string; policyVersion: string; requestedByAccountId: string; at: Date },
): Promise<string> {
  const id = commercialPolicyReconciliationId(input.policyId, input.policyVersion);
  await tx.commercialPolicyReconciliation.createMany({
    data: [
      {
        id,
        policyId: input.policyId,
        policyVersion: input.policyVersion,
        requestedByAccountId: input.requestedByAccountId,
        requestedAt: input.at,
        status: "PENDING",
        availableAt: input.at,
      },
    ],
    skipDuplicates: true,
  });
  return id;
}
