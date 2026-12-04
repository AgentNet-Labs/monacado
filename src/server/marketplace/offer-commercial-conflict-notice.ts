/**
 * Seller notice of an Offer commercial conflict (Phase 1.46C; Contract §20.4,
 * §18, D18) — SERVER ONLY.
 *
 * When, at a transaction commitment or a promoted Listing's activation, the
 * commission FROZEN on the governing Offer version exceeds the wholesale `W`
 * derived under the Commercial Policy then in force, the promotion is
 * unavailable (the gate refuses) and the Seller is owed notice. The commission
 * is never adjusted; the Seller decides whether to revise.
 *
 * ## The obligation IS the notice
 *
 * As every other notice (0M.N1): an obligation records that Monacado owes the
 * Seller notice, in their own account. No email, body, or amounts — the
 * obligation model cannot carry them, and the Seller's own Offer view shows
 * their terms.
 *
 * ## Written OUTSIDE the refused transaction
 *
 * The conflict is discovered by a gate that then refuses, which rolls its
 * transaction back. A notice written inside it would roll back with it, so the
 * caller records it afterwards in its own short transaction. Idempotent by the
 * derived obligation key — (Seller, OFFER_COMMERCIAL_CONFLICT, the exact Offer
 * version, the code) — so every refused attempt against the same version owes
 * ONE notice, and an acknowledged one is not returned to unread. A conflict on
 * a later version (e.g. a promotion) is a separate notice.
 *
 * A failure to record the notice never turns the refusal into something else:
 * the buyer or Promoter still receives the original refusal.
 */

import "../server-only";
import type { Prisma } from "@prisma/client";
import { getPrisma } from "../db/client";
import { upsertObligationInTx } from "./notification-obligation-service";
import { cryptoParticipantIdProvider, type ParticipantIdProvider } from "./participant-ids";

/** The exact Offer version whose frozen commission exceeded `W`, and its Seller. */
export interface OfferCommissionConflict {
  sellerParticipantId: string;
  offerSourceRecordId: string;
  offerSourceRecordVersion: string;
}

export async function recordOfferCommissionConflictNoticeInTx(
  tx: Prisma.TransactionClient,
  conflict: OfferCommissionConflict,
  input: { obligationId: string; at: string },
): Promise<void> {
  await upsertObligationInTx(tx, {
    id: input.obligationId,
    recipientParticipantId: conflict.sellerParticipantId,
    category: "OFFER_COMMERCIAL_CONFLICT",
    subject: { kind: "OFFER", ref: conflict.offerSourceRecordId, versionRef: conflict.offerSourceRecordVersion },
    contextCode: "COMMISSION_EXCEEDS_WHOLESALE",
    createdAt: input.at,
  });
}

/**
 * Record the notice in its own transaction, after the refusal. Swallows its own
 * failure (logged by the caller's error path, never surfaced in place of the
 * refusal) and reports whether the notice is recorded.
 */
export async function recordOfferCommissionConflictNotice(
  conflict: OfferCommissionConflict,
  at: string,
  deps: { db?: ReturnType<typeof getPrisma>; ids?: ParticipantIdProvider } = {},
): Promise<boolean> {
  const db = deps.db ?? getPrisma();
  const ids = deps.ids ?? cryptoParticipantIdProvider;
  try {
    await db.$transaction(async (tx) => {
      await recordOfferCommissionConflictNoticeInTx(tx, conflict, { obligationId: ids.nextObligationId(), at });
    });
    return true;
  } catch {
    return false;
  }
}
