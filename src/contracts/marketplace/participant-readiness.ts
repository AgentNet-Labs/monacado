/**
 * Participant readiness acts (Phase 1.46A).
 *
 * Phase 1.46A gives every activation prerequisite a Production path, and each
 * path goes through the domain service that already owns it. What those services
 * did not all record is WHO acted and ON WHAT AUTHORITY: a profile row has no
 * actor, an activation submission records when but not by whom, a verification
 * request is a delivery row. `ParticipantReadinessAct` is that missing
 * attribution, written in the same transaction as the change wherever the owning
 * service can host it.
 *
 * Where a service's own record already carries the actor — an activation
 * DECISION (`ParticipantActivation.decidedByActorId`), a policy ACCEPTANCE
 * (`ParticipantPolicyAcceptance.acceptedByAccountId` + `mechanism`), a commerce
 * approval — no act is written: a second copy of an attributed fact is a second
 * thing that can disagree with the first.
 *
 * Four properties shape it:
 *
 *   1. **Append-only.** No status, no update, no delete path. An act records
 *      what was done, by whom, and what came of it.
 *   2. **Authority basis is explicit.** `PARTICIPANT_SESSION` — the participant's
 *      own authenticated account acting on its own participant.
 *      `PROFILE_DERIVATION` — a status that followed mechanically
 *      from the derived profile completeness, attributed to the account whose act
 *      caused it.
 *   3. **Evidence is a reference or a bounded code, never content.** An id of the
 *      row the act produced, a policy version, or the short section codes — no
 *      address, name, provider payload, or free text.
 *   4. **No prerequisite is asserted here.** An act attributes a change made by
 *      its owning service; it never carries a gate value of its own.
 *
 * Phase 1.46A Revision (Governance G1-14): the operator payment-account acts
 * (`PAYMENT_ACCOUNT_REGISTERED`, `PAYMENT_READINESS_OBSERVED`) and the
 * `OPERATOR_ENTITLEMENT` basis are removed; Sellers and Promoters hold no
 * provider payment account (Contract §31.7). No row ever carried them outside
 * local development, and the column is free text, so no migration follows.
 *
 * Pure. No I/O.
 */

import { z } from "zod";
import { PARTICIPANT_READINESS_ACT_ID_RE } from "./identity";
import {
  PARTICIPANT_PROFILE_SECTIONS,
  type ParticipantProfileMarkers,
  type ParticipantProfileSection,
} from "./participant-record";
import { MarketplacePolicyVersion, PolicyContentHash } from "./marketplace-policy";

export const ParticipantReadinessActId = z
  .string()
  .regex(PARTICIPANT_READINESS_ACT_ID_RE, "readinessActId must be mon:prdy:<opaque>");

export const PARTICIPANT_READINESS_ACTS = [
  /** The participant asserted (or withdrew) profile sections. */
  "PROFILE_SECTIONS_ASSERTED",
  /** The participant status moved because derived profile completeness changed. */
  "PROFILE_STATUS_RECONCILED",
  /** The participant asked for its primary support address to be verified. */
  "SUPPORT_CONTACT_VERIFICATION_REQUESTED",
  /** The participant submitted itself for activation review. */
  "ACTIVATION_SUBMITTED",
] as const;
export const ParticipantReadinessActKind = z.enum(PARTICIPANT_READINESS_ACTS);
export type ParticipantReadinessActKind = z.infer<typeof ParticipantReadinessActKind>;

export const PARTICIPANT_READINESS_BASES = ["PARTICIPANT_SESSION", "PROFILE_DERIVATION"] as const;
export const ParticipantReadinessBasis = z.enum(PARTICIPANT_READINESS_BASES);
export type ParticipantReadinessBasis = z.infer<typeof ParticipantReadinessBasis>;

/** Short, closed codes for the seven sections — the evidence of an assertion. */
export const PROFILE_SECTION_CODES: Readonly<Record<ParticipantProfileSection, string>> = {
  identity: "ID",
  businessStructure: "BS",
  representatives: "RP",
  commercialProfile: "CP",
  risk: "RK",
  payoutConfiguration: "PC",
  documents: "DC",
};

/**
 * What the participant asserted, as evidence: `+ID+BS-RK`, in the vocabulary's
 * order. A `+` is a section asserted complete, a `-` one withdrawn.
 */
export function profileAssertionEvidence(
  sections: Partial<Record<ParticipantProfileSection, boolean>>,
): string {
  return PARTICIPANT_PROFILE_SECTIONS.filter((s) => sections[s] !== undefined)
    .map((s) => `${sections[s] ? "+" : "-"}${PROFILE_SECTION_CODES[s]}`)
    .join("");
}

/** Section assertions onto the stored marker columns. */
export function sectionsToMarkers(
  sections: Partial<Record<ParticipantProfileSection, boolean>>,
): Partial<ParticipantProfileMarkers> {
  const markers: Partial<ParticipantProfileMarkers> = {};
  for (const section of PARTICIPANT_PROFILE_SECTIONS) {
    const value = sections[section];
    if (value !== undefined) markers[`${section}Complete`] = value;
  }
  return markers;
}

export const ParticipantReadinessActRecord = z.strictObject({
  readinessActId: ParticipantReadinessActId,
  participantId: z.string().min(1).max(191),
  act: ParticipantReadinessActKind,
  basis: ParticipantReadinessBasis,
  actorAccountId: z.string().min(1).max(191),
  evidenceRef: z.string().min(1).max(191).nullable(),
  outcome: z.string().min(1).max(48),
  actedAt: z.iso.datetime(),
});
export type ParticipantReadinessActRecord = z.infer<typeof ParticipantReadinessActRecord>;

// — Participant requests (the bodies of the self-service routes) —

/**
 * Assert or withdraw profile sections. At least one section, booleans only.
 *
 * The participant states which sections it has completed; it never supplies the
 * section's content, which Monacado does not hold (0M.5 profile privacy).
 */
export const AssertProfileSectionsRequest = z
  .strictObject({
    sections: z
      .strictObject(
        Object.fromEntries(PARTICIPANT_PROFILE_SECTIONS.map((s) => [s, z.boolean().optional()])) as Record<
          ParticipantProfileSection,
          z.ZodOptional<z.ZodBoolean>
        >,
      )
      .refine((v) => Object.values(v).some((b) => b !== undefined), { message: "no section" }),
  });
export type AssertProfileSectionsRequest = z.infer<typeof AssertProfileSectionsRequest>;

/**
 * Accept the Marketplace Policy — naming the EXACT version and content hash the
 * participant was shown. Anything but the current ACTIVE version is refused, so
 * an acceptance can never attach to terms the participant did not see.
 */
export const AcceptMarketplacePolicyRequest = z.strictObject({
  policyVersion: MarketplacePolicyVersion,
  contentHash: PolicyContentHash,
});
export type AcceptMarketplacePolicyRequest = z.infer<typeof AcceptMarketplacePolicyRequest>;

/** The two bodiless participant acts: `{}` and nothing else. */
export const EmptyParticipantRequest = z.strictObject({});

// — Refusals —

export const PARTICIPANT_READINESS_REFUSALS = [
  /** The account has no marketplace participant. */
  "PARTICIPANT_REQUIRED",
  /** The participant is past drafting; its profile is no longer self-editable. */
  "PARTICIPANT_NOT_DRAFTING",
  /** The participant holds no SELLER or PROMOTER role to accept terms for. */
  "NO_ACTIVATABLE_ROLE",
  /** No Marketplace Policy version is ACTIVE. */
  "NO_ACTIVE_POLICY",
  /** The named version or content hash is not the ACTIVE one. */
  "POLICY_VERSION_NOT_CURRENT",
] as const;
export type ParticipantReadinessRefusal = (typeof PARTICIPANT_READINESS_REFUSALS)[number];
