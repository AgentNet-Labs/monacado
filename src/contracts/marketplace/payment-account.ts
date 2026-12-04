/**
 * The payment-provider vocabulary Monacado's own merchant payments use.
 *
 * **Phase 1.46B retired the participant payment-account contract** that lived
 * here (Phase 0M.8): the `mon:mpay:` account record, provider account
 * references, readiness observations, requirement codes, and the provider port.
 * Contract §31.7 / G1-14 retired Seller and Promoter Stripe Connect accounts and
 * provider payment readiness; nothing registers, observes, or reads a
 * participant payment account any more. The `ParticipantPaymentAccount` and
 * `ParticipantPaymentRequirementRow` tables are retained, unread except for the
 * legacy Product activation basis, until a governed migration removes them
 * (§31.7: never by rewriting an applied migration).
 *
 * What remains is the one name Buyer-side records carry: which processor
 * Monacado — the Merchant of Record — took the Buyer's payment through (§31.1).
 * Checkout, Orders, refunds, reversals, and transaction accounting use it.
 *
 * Pure data. No database, clock, environment read, randomness, or network.
 */

import { z } from "zod";

/**
 * Which external processor Monacado contracted with for its own merchant
 * account. A closed enum, and deliberately the only place a provider is named:
 * every status and field elsewhere is Monacado's own vocabulary.
 */
export const PAYMENT_PROVIDERS = ["STRIPE"] as const;
export const PaymentProvider = z.enum(PAYMENT_PROVIDERS);
export type PaymentProvider = z.infer<typeof PaymentProvider>;
