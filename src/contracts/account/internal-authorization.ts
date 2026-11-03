/**
 * Internal operational authorization decisions (Phase 0M.8).
 *
 * The counterpart to `marketplace/capability.ts`, kept deliberately apart from
 * it. That module answers "may this **participant** do this marketplace thing";
 * this one answers "may this **internal Monacado account** perform this
 * operational act". Two questions, two subjects, two closed vocabularies.
 *
 * Five properties shape everything below:
 *
 *   1. **Authority comes from a persisted entitlement, never from an
 *      assertion.** The subject carries the capabilities a caller *resolved from
 *      the database*, and the resolver is the only thing that can put one there.
 *      There is no parameter through which a caller declares itself authorized.
 *
 *   2. **The subject has no marketplace shape at all.** No role, no participant,
 *      no ownership, no storefront, no offer. Marketplace roles cannot confer an
 *      internal capability here because there is nowhere to put one — structural,
 *      not a convention, and the same reasoning that keeps private profile data
 *      out of `toMarketplaceSubject`.
 *
 *   3. **Decisions are bounded, never booleans.** `ALLOW`/`DENY` with a closed
 *      set of reason codes, matching `CapabilityDecision`. A stub returning
 *      `undefined` cannot be mistaken for consent by a truthiness check.
 *
 *   4. **Reason codes are classifications, never values.** No email, account id,
 *      capability grant record, or free text appears in one.
 *
 *   5. **No I/O.** No database, clock, environment read, randomness, or network.
 *      Every fact a decision needs is in its argument; resolving those facts is
 *      the server-side resolver's job.
 *
 * Pure. Not exported through the browser-facing contracts barrel.
 */

import { z } from "zod";
import { ACCOUNT_CAPABILITIES, AccountCapability, AccountId, AccountStatus } from "./account";

/**
 * The capability that authorizes the governed participant-activation decision.
 *
 * Named once, here, so the string appears in the service, the tests, and the
 * documentation by reference rather than by repetition.
 */
export const ACTIVATION_REVIEW_CAPABILITY = "activation:review" as const satisfies AccountCapability;

/**
 * The capability that authorizes imposing or lifting a governed participant
 * restriction (Phase 0M.R1).
 *
 * **Separate from `activation:review`, not folded into it.** A restriction
 * reaches capabilities an activation review never touches — taking a storefront
 * live, publishing an Offer, receiving a payout, accruing commission, submitting
 * reviews — so reusing the review grant would silently widen the authority of
 * someone approved to decide one admission. Narrow by construction: not `admin`,
 * not `risk:*`, not a wildcard.
 */
export const PARTICIPANT_RESTRICT_CAPABILITY =
  "participant:restrict" as const satisfies AccountCapability;

/**
 * The capability that authorizes Monacado's governed **commerce approval** — the
 * determination that a participant may transact (Phase 0M.9).
 *
 * **A third independent grant, deliberately neither of the other two.**
 *
 *   - Not `activation:review`. That authorizes deciding one *admission*: whether
 *     a participant is admitted to the marketplace at all. A participant may be
 *     admitted and still not cleared to take money — 0M.3A calls go-live approval
 *     "Monacado's resolved determination that a Storefront satisfies every
 *     go-live requirement", which is a later and different question. Folding the
 *     two would mean everyone who could admit a participant could also clear them
 *     to sell.
 *   - Not `participant:restrict`. That authorizes **withholding** a capability
 *     from someone who already has it. This authorizes **granting** the clearance
 *     in the first place. They point in opposite directions, and "may take
 *     commerce away" is not "may hand commerce out" — reusing the restrict grant
 *     would widen it into exactly the authority nobody scoped.
 *
 * Narrow by construction: not `admin`, not `commerce:*`, not a wildcard.
 */
/**
 * The capability that authorizes reading seller risk analytics and recording a
 * Staff risk-review disposition (Phase 1.13).
 *
 * **Separate from `participant:restrict`, and the separation is the safeguard.**
 * A risk reviewer inspects metrics and records a conclusion — including, at the
 * far end, `SUSPENSION_RECOMMENDED`. Imposing anything on a participant remains
 * a different act under a different grant, checked independently. Folding the
 * two together would make recording a recommendation indistinguishable from
 * having the power to carry it out, and a review that can execute its own
 * finding is not a review.
 *
 * Narrow by construction: not `admin`, not `risk:*`, not a wildcard.
 */
export const PARTICIPANT_RISK_REVIEW_CAPABILITY =
  "participant:risk-review" as const satisfies AccountCapability;

export const PARTICIPANT_COMMERCE_APPROVE_CAPABILITY =
  "participant:commerce-approve" as const satisfies AccountCapability;

/** The capability that authorizes payment-account linkage and readiness sync (Phase 1.46A). */
export const PARTICIPANT_PAYMENT_ACCOUNT_CAPABILITY =
  "participant:payment-account" as const satisfies AccountCapability;

// — Reason codes —

export const INTERNAL_AUTHORIZATION_REASON_CODES = [
  /** No authenticated internal account was supplied. */
  "INTERNAL_ACCOUNT_REQUIRED",
  /** The account exists but is DISABLED at the identity level. */
  "INTERNAL_ACCOUNT_DISABLED",
  /** No active entitlement grants the required internal capability. */
  "INTERNAL_CAPABILITY_NOT_GRANTED",
] as const;
export const InternalAuthorizationReasonCode = z.enum(INTERNAL_AUTHORIZATION_REASON_CODES);
export type InternalAuthorizationReasonCode = z.infer<typeof InternalAuthorizationReasonCode>;

// — Subject —

/**
 * Everything an internal authorization decision may consider.
 *
 * An allow-list of three fields, and the omissions are the point. There is no
 * field for a marketplace role, a participant id, a storefront, an ownership
 * relation, an email, a display name, or a session — so no decision below can
 * come to depend on one, and "this account owns the participant" is not a fact
 * this function is capable of learning.
 *
 * `capabilities` must be the **active persisted** set. The server-side resolver
 * reads `AccountEntitlement` on every evaluation, never a token claim and never
 * a cache, so a revocation fails closed on the very next call.
 */
export const InternalAuthorizationSubject = z.strictObject({
  accountId: AccountId,
  /** Identity-level status only — ACTIVE or DISABLED. Never marketplace state. */
  accountStatus: AccountStatus,
  capabilities: z.array(AccountCapability).max(ACCOUNT_CAPABILITIES.length),
});
export type InternalAuthorizationSubject = z.infer<typeof InternalAuthorizationSubject>;

// — Decision —

export const InternalAuthorizationDecision = z
  .strictObject({
    /** Which internal capability was being decided. Always reported. */
    capability: AccountCapability,
    decision: z.enum(["ALLOW", "DENY"]),
    reasonCodes: z
      .array(InternalAuthorizationReasonCode)
      .max(INTERNAL_AUTHORIZATION_REASON_CODES.length),
  })
  .refine(
    (d) => (d.decision === "ALLOW" ? d.reasonCodes.length === 0 : d.reasonCodes.length > 0),
    "ALLOW carries no reason codes; DENY carries at least one",
  );
export type InternalAuthorizationDecision = z.infer<typeof InternalAuthorizationDecision>;

function evaluateInternalCapability(
  capability: AccountCapability,
  subject: InternalAuthorizationSubject | null,
): InternalAuthorizationDecision {
  if (subject === null) {
    return { capability, decision: "DENY", reasonCodes: ["INTERNAL_ACCOUNT_REQUIRED"] };
  }
  const parsed = InternalAuthorizationSubject.parse(subject);

  if (parsed.accountStatus !== "ACTIVE") {
    return { capability, decision: "DENY", reasonCodes: ["INTERNAL_ACCOUNT_DISABLED"] };
  }
  if (!parsed.capabilities.includes(capability)) {
    return { capability, decision: "DENY", reasonCodes: ["INTERNAL_CAPABILITY_NOT_GRANTED"] };
  }
  return { capability, decision: "ALLOW", reasonCodes: [] };
}

/**
 * May this internal account make the governed participant-activation decision?
 *
 * **Requires an explicit active `activation:review` entitlement.** Nothing else
 * grants it:
 *
 *   - not holding SELLER, PROMOTER, or BUYER — those are marketplace roles, and
 *     this function has no parameter that could carry one;
 *   - not owning the participant under review, nor owning the account that owns
 *     it — ownership is likewise not a field here;
 *   - not `publication-worker:status:read`, which answers an unrelated question;
 *   - not merely being authenticated. A session proves who is asking, never what
 *     they may decide (0M.1 §3.1).
 *
 * One human may legitimately hold both a marketplace participant identity and
 * this entitlement. The entitlement is still granted explicitly and checked
 * independently — the two identities never imply each other in either direction.
 */
export function canReviewParticipantActivation(
  subject: InternalAuthorizationSubject | null,
): InternalAuthorizationDecision {
  return evaluateInternalCapability(ACTIVATION_REVIEW_CAPABILITY, subject);
}

/**
 * May this internal account impose or lift a governed participant restriction?
 *
 * Requires an explicit active `participant:restrict` entitlement, on exactly the
 * terms `canReviewParticipantActivation` requires its own. **Holding
 * `activation:review` is not enough** — the two are independent grants, and a
 * reviewer of admissions is not automatically a restrictor of commerce.
 *
 * Marketplace roles, participant ownership, and account ownership confer nothing
 * here either, and could not: the subject has no field capable of carrying one.
 */
export function canRestrictParticipant(
  subject: InternalAuthorizationSubject | null,
): InternalAuthorizationDecision {
  return evaluateInternalCapability(PARTICIPANT_RESTRICT_CAPABILITY, subject);
}

/**
 * May this internal account record Monacado's governed commerce approval?
 *
 * Requires an explicit active `participant:commerce-approve` entitlement, on
 * exactly the terms the two decisions above require their own. **Holding
 * `activation:review` or `participant:restrict` is not enough** — all three are
 * independent grants, and the subject has no field capable of carrying a
 * marketplace role, a participant, or an ownership relation, so none of those can
 * confer it either.
 *
 * This is the authority behind the one determination that makes a Listing
 * sellable. It is checked against persisted entitlement state on every call, so a
 * revocation fails closed on the very next decision.
 */
export function canApproveParticipantCommerce(
  subject: InternalAuthorizationSubject | null,
): InternalAuthorizationDecision {
  return evaluateInternalCapability(PARTICIPANT_COMMERCE_APPROVE_CAPABILITY, subject);
}

/**
 * May this internal account link a participant to its payment-provider account,
 * or record the provider's readiness answer for it (Phase 1.46A)?
 *
 * Requires an explicit active `participant:payment-account` entitlement. Holding
 * `activation:review` or `participant:commerce-approve` is not enough. The grant
 * decides who may ask the provider and record its answer; it can never supply
 * the answer, which only the provider gives.
 */
export function canManageParticipantPaymentAccount(
  subject: InternalAuthorizationSubject | null,
): InternalAuthorizationDecision {
  return evaluateInternalCapability(PARTICIPANT_PAYMENT_ACCOUNT_CAPABILITY, subject);
}

/**
 * May this internal account read seller risk analytics and record a Staff
 * risk-review disposition?
 *
 * Requires an explicit active `participant:risk-review` entitlement, on exactly
 * the terms the three decisions above require their own. **Holding
 * `participant:restrict` is not enough, and neither is this enough to restrict.**
 * The two are independent grants in both directions, which is what keeps a
 * recorded `SUSPENSION_RECOMMENDED` a recommendation: the reviewer who wrote it
 * cannot also impose it without a second, separately-granted authority being
 * checked against persisted state.
 */
/**
 * The capability that authorizes suspending a participant and reinstating them
 * (Phase 1.14).
 *
 * **Separate from `participant:restrict`, and strictly wider.** A restriction
 * withholds one named commercial capability and may never reach drafting or
 * `activation:submit`, because a participant has to be able to answer it. A
 * suspension withholds those as well. Folding the two together would widen every
 * existing restrictor's authority to include removing somebody's ability to
 * respond — a change nobody scoped.
 *
 * **Separate from `participant:risk-review` in both directions.** The reviewer
 * who records `SUSPENSION_RECOMMENDED` still cannot carry it out, which is what
 * keeps a recommendation a recommendation.
 *
 * It authorizes the undo as well as the act, on `participant:restrict`'s
 * precedent: an authority that can suspend but not reinstate would leave an
 * adverse action nobody can reverse.
 */
export const PARTICIPANT_SUSPEND_CAPABILITY =
  "participant:suspend" as const satisfies AccountCapability;

/**
 * May this internal account suspend a participant, or reinstate a suspended one?
 *
 * Requires an explicit active `participant:suspend` entitlement, on exactly the
 * terms every decision above requires its own. **Holding `participant:restrict`
 * is not enough, and neither is `participant:risk-review`** — all three are
 * independent grants, and the subject has no field capable of carrying a
 * marketplace role, a participant, or an ownership relation, so none of those can
 * confer it either.
 */
export function canSuspendParticipant(
  subject: InternalAuthorizationSubject | null,
): InternalAuthorizationDecision {
  return evaluateInternalCapability(PARTICIPANT_SUSPEND_CAPABILITY, subject);
}

export function canReviewParticipantRisk(
  subject: InternalAuthorizationSubject | null,
): InternalAuthorizationDecision {
  return evaluateInternalCapability(PARTICIPANT_RISK_REVIEW_CAPABILITY, subject);
}

/**
 * The capability that authorizes starting a refund on a buyer's behalf
 * (Phase 1.19).
 *
 * **The first internal grant whose subject is not a participant.** Every
 * capability before it withholds or confers something about a participant's
 * standing; this one reaches a buyer's Order. That is why it is minted rather
 * than folded into `participant:commerce-approve` — clearing a seller to take
 * money and returning a buyer's money are opposite acts on opposite parties,
 * and reusing the commerce grant would hand every commerce approver the power
 * to move money back out.
 *
 * **It authorizes the request, not the money.** A refund request commits a
 * `PENDING` obligation and contacts no provider; the processor executes it. So
 * this grant is narrow in the direction that matters: it is the authority to
 * say a refund is owed, checked once, at the only point where an operator's
 * identity is known.
 *
 * Narrow by construction: not `admin`, not `refund:*`, not a wildcard.
 */
export const REFUND_INITIATE_CAPABILITY =
  "refund:initiate" as const satisfies AccountCapability;

/**
 * May this internal account start a refund on a buyer's behalf?
 *
 * Requires an explicit active `refund:initiate` entitlement, on exactly the
 * terms every decision above requires its own. **No marketplace role confers
 * it, and neither does being the buyer** — a buyer proves themselves with their
 * own account or their claim code, through a different path entirely, and this
 * subject has no field capable of carrying either.
 */
export function canInitiateRefundForBuyer(
  subject: InternalAuthorizationSubject | null,
): InternalAuthorizationDecision {
  return evaluateInternalCapability(REFUND_INITIATE_CAPABILITY, subject);
}

/**
 * The capability that authorizes approving a dispute-evidence package for
 * submission (Phase 1.19).
 *
 * **The grant behind a one-shot, irreversible act.** A dispute may typically be
 * answered once, the provider's own finality flag defaults to *yes*, and part
 * of what is sent is supplied by the seller — an interested party in the
 * outcome. Phase 1.12 built the approval state for exactly that reason and then
 * accepted the approving account as a caller-supplied string, so the state
 * recorded *that* somebody approved without establishing *who could*.
 *
 * **Separate from `participant:risk-review` in the direction that matters.**
 * That grant's own note scopes it to reading analytics and recording a
 * conclusion, and says it authorizes nothing executable. Approving evidence is
 * the execution authority: it is what makes `submitDisputeEvidence` willing to
 * call a provider at all.
 *
 * **It does not authorize the provider call.** Approval and submission stay two
 * acts, and this grant reaches only the first.
 *
 * Narrow by construction: not `admin`, not `dispute:*`, not a wildcard.
 */
export const DISPUTE_EVIDENCE_APPROVE_CAPABILITY =
  "dispute:evidence:approve" as const satisfies AccountCapability;

/**
 * May this internal account approve a dispute-evidence package for submission?
 *
 * Requires an explicit active `dispute:evidence:approve` entitlement. **A
 * seller cannot hold it in any capacity that matters**: it is an internal
 * capability, the two vocabularies are permanently disjoint, and this subject
 * has no field for a marketplace role, a participant, or an ownership relation.
 * Supplying the evidence and authorizing its transmission stay different
 * authorities held by different parties, which is the whole point of the
 * Phase 1.12 review stage.
 */
export function canApproveDisputeEvidence(
  subject: InternalAuthorizationSubject | null,
): InternalAuthorizationDecision {
  return evaluateInternalCapability(DISPUTE_EVIDENCE_APPROVE_CAPABILITY, subject);
}

/**
 * The capability that authorizes governing Monacado's own published commercial
 * policy versions (Phase 1.20).
 *
 * Covers the commercial policy — retention on every sale — and the seller
 * chargeback fee policy. Both are Monacado's published terms, and both answer
 * what Monacado charges a seller.
 *
 * **Required for recording as well as activating.** Recording alone governs
 * nobody, and the repo's own note says so: publishing is two decisions, not
 * one. But a DRAFT row is the thing an activation later points at, and its
 * numbers are exactly what the activating operator relies on. Requiring the
 * grant at both ends keeps the draft an entitled act rather than an open
 * inbox, and costs nothing — the same person does both today.
 *
 * **Seller refund policy is deliberately NOT covered.** The Marketplace Policy
 * text every participant has accepted says "Monacado does not author a
 * seller's refund terms", and `MARKETPLACE_REFUND_POSTURE.policyOwner` is
 * `SELLER`. That document is a seller's own; authority over it is seller
 * ownership, not an internal grant.
 */
export const COMMERCIAL_POLICY_GOVERN_CAPABILITY =
  "commercial-policy:govern" as const satisfies AccountCapability;

/**
 * May this internal account record or activate a Monacado commercial policy
 * version?
 *
 * Requires an explicit active `commercial-policy:govern` entitlement, resolved
 * from persisted state on every call. **No marketplace role confers it**, and
 * knowing a policy id is not authorization — until Phase 1.20 the only thing
 * standing between a caller and the marketplace's retention rate was knowing
 * that id.
 */
export function canGovernCommercialPolicy(
  subject: InternalAuthorizationSubject | null,
): InternalAuthorizationDecision {
  return evaluateInternalCapability(COMMERCIAL_POLICY_GOVERN_CAPABILITY, subject);
}

/**
 * The capability that authorizes governing transaction risk policy versions
 * (Phase 1.20).
 *
 * Separate from `commercial-policy:govern` because a risk version is a control,
 * not a price: it decides whether a sale needs commerce approval and payment
 * readiness at all, and what a single Order may be worth. Setting the
 * commission rate and disabling the pre-live gates are not the same authority.
 */
export const RISK_POLICY_GOVERN_CAPABILITY =
  "risk-policy:govern" as const satisfies AccountCapability;

/**
 * May this internal account record or activate a transaction risk policy
 * version?
 *
 * Requires an explicit active `risk-policy:govern` entitlement. **Holding
 * `commercial-policy:govern` is not enough, and neither is this enough to set a
 * commercial term** — the two are independent in both directions, which is what
 * stops a rate change from carrying the power to switch off a safety gate.
 *
 * It is also not `participant:risk-review`: that grant reads analytics about
 * one participant and records a conclusion, and its own note says it authorises
 * nothing executable. This one sets the thresholds every checkout is measured
 * against.
 */
export function canGovernRiskPolicy(
  subject: InternalAuthorizationSubject | null,
): InternalAuthorizationDecision {
  return evaluateInternalCapability(RISK_POLICY_GOVERN_CAPABILITY, subject);
}

/**
 * The capability that authorizes putting a Marketplace Policy version in force
 * (Phase 1.20).
 *
 * Distinct from `commercial-policy:govern` because the subject is different in
 * kind: a commercial policy sets a price, a Marketplace Policy version sets the
 * rules every participant accepted. Reusing the commercial grant would let
 * whoever may change the commission rate also republish the terms of service.
 */
export const MARKETPLACE_POLICY_GOVERN_CAPABILITY =
  "marketplace-policy:govern" as const satisfies AccountCapability;

/**
 * May this internal account activate a Marketplace Policy version?
 *
 * Requires an explicit active `marketplace-policy:govern` entitlement. An
 * existing, enabled account is not sufficient authority to change the terms a
 * marketplace operates under — which is precisely what bootstrap could do
 * before Phase 1.20 on nothing more than a configured id.
 *
 * Scoped to activation. Recording a draft version governs nobody and keeps the
 * weaker rule, so a bootstrap that only records is not made harder than the act
 * warrants.
 */
export function canGovernMarketplacePolicy(
  subject: InternalAuthorizationSubject | null,
): InternalAuthorizationDecision {
  return evaluateInternalCapability(MARKETPLACE_POLICY_GOVERN_CAPABILITY, subject);
}

/** The capability that authorizes suspending and reinstating a Product (Phase 1.39). */
export const PRODUCT_SUSPEND_CAPABILITY = "product:suspend" as const satisfies AccountCapability;

/**
 * May this internal account suspend a Product, or lift a Product suspension?
 *
 * Requires an explicit active `product:suspend` entitlement. Holding
 * `participant:suspend` is not enough — the two are independent grants — and no
 * marketplace role, Product authority, or ownership relation can confer it.
 */
export function canSuspendProduct(
  subject: InternalAuthorizationSubject | null,
): InternalAuthorizationDecision {
  return evaluateInternalCapability(PRODUCT_SUSPEND_CAPABILITY, subject);
}

/** The capability that authorizes assigning or changing a Product tax classification (Phase 1.39). */
export const PRODUCT_TAX_CLASSIFY_CAPABILITY =
  "product:tax-classify" as const satisfies AccountCapability;

/**
 * May this internal account assign or change a Product's tax classification?
 *
 * Requires an explicit active `product:tax-classify` entitlement. Owning or
 * authoring the Product confers nothing — the classification is Monacado's
 * fiscal fact, not the Seller's.
 */
export function canClassifyProductTax(
  subject: InternalAuthorizationSubject | null,
): InternalAuthorizationDecision {
  return evaluateInternalCapability(PRODUCT_TAX_CLASSIFY_CAPABILITY, subject);
}

/** The meta-capability that authorizes governed entitlement changes (first-operator governance phase). */
export const ENTITLEMENT_GOVERN_CAPABILITY =
  "entitlement:govern" as const satisfies AccountCapability;

/**
 * May this internal account grant or revoke a governed capability?
 *
 * Requires an explicit active `entitlement:govern` entitlement. This answers
 * only WHO may act; WHICH capabilities the act may touch is a separate, closed
 * surface (`ENTITLEMENT_GOVERNED_CAPABILITIES`), so holding this grant never
 * becomes authority over a capability that surface does not name.
 */
export function canGovernEntitlements(
  subject: InternalAuthorizationSubject | null,
): InternalAuthorizationDecision {
  return evaluateInternalCapability(ENTITLEMENT_GOVERN_CAPABILITY, subject);
}

/** May this internal account read publication-worker operational health? */
export function canReadPublicationWorkerStatus(
  subject: InternalAuthorizationSubject | null,
): InternalAuthorizationDecision {
  return evaluateInternalCapability("publication-worker:status:read", subject);
}

export function isInternallyAuthorized(decision: InternalAuthorizationDecision): boolean {
  return decision.decision === "ALLOW";
}
