/**
 * Where a participant stands in its own activation (Phase 1.46A, Participant
 * Activation Completion) — the participant-facing summary `/account` renders.
 *
 * A pure READ of facts other records already own: the participant's status,
 * its latest activation decision, the account's email verification, the profile
 * checklist, the Marketplace Policy acceptance, and the support contact. It
 * decides nothing. Every act it points at is decided again by its own route and
 * service; nothing here can admit, submit, or verify.
 *
 * Two properties matter:
 *
 *   1. **A rejection is visible.** `REJECTED` leaves the participant
 *      `UNDER_REVIEW` (the 0M.1 lifecycle has no rejected state — see
 *      `participantStatusAfterDecision`), so the status alone would read "under
 *      review" forever. The stage reads the decision too.
 *   2. **Outstanding means outstanding for approval.** The list names every
 *      participant-side prerequisite an approval checks (profile completeness —
 *      account email, checklist, terms — policy acceptance for every role's
 *      audience, and a verified support contact), so the participant is not
 *      sent to review with something an approval would refuse.
 *
 * Pure: no database, clock, environment, or network.
 */

import type { ParticipantStatus } from "./participant";

export const ACTIVATION_STAGES = [
  /** Steps outstanding; nothing submitted, or a request for more information answered. */
  "SETUP",
  /** Every participant-side prerequisite holds; the participant may submit. */
  "READY_TO_SUBMIT",
  /** Submitted; Monacado has not decided. */
  "SUBMITTED",
  /** Monacado asked for more information; the participant edits and resubmits. */
  "MORE_INFORMATION_REQUIRED",
  /** Monacado decided not to approve this submission. */
  "NOT_APPROVED",
  /** Admitted: the participant is ACTIVE. */
  "APPROVED",
  /** Admitted, with a capability withheld by a separate governed act. */
  "RESTRICTED",
  /** Admission withdrawn by a separate governed act. */
  "SUSPENDED",
  /** The participant closed its own participation. */
  "CLOSED",
] as const;
export type ActivationStage = (typeof ACTIVATION_STAGES)[number];

export const ACTIVATION_OUTSTANDING_ITEMS = [
  "ACCOUNT_EMAIL_UNVERIFIED",
  "CHECKLIST_INCOMPLETE",
  "POLICY_NOT_ACCEPTED",
  "SUPPORT_EMAIL_UNVERIFIED",
] as const;
export type ActivationOutstandingItem = (typeof ACTIVATION_OUTSTANDING_ITEMS)[number];

export interface ActivationProgressInput {
  participantStatus: ParticipantStatus;
  /** The latest activation's decision; `null` while undecided; absent when never submitted. */
  latestDecision: "APPROVED" | "MORE_INFORMATION_REQUIRED" | "REJECTED" | null | undefined;
  accountEmailVerified: boolean;
  /** Every profile section marker asserted. */
  checklistComplete: boolean;
  /** The ACTIVE policy is accepted for every audience the roles require; false when none is ACTIVE. */
  policyAccepted: boolean;
  supportContactVerified: boolean;
}

export interface ActivationProgress {
  stage: ActivationStage;
  /** Participant-side prerequisites still outstanding, in the order the steps appear. */
  outstanding: ActivationOutstandingItem[];
  /** Whether the page offers "Submit for review" (the route decides again). */
  canSubmit: boolean;
}

export function deriveActivationProgress(input: ActivationProgressInput): ActivationProgress {
  const outstanding: ActivationOutstandingItem[] = [];
  if (!input.accountEmailVerified) outstanding.push("ACCOUNT_EMAIL_UNVERIFIED");
  if (!input.checklistComplete) outstanding.push("CHECKLIST_INCOMPLETE");
  if (!input.policyAccepted) outstanding.push("POLICY_NOT_ACCEPTED");
  if (!input.supportContactVerified) outstanding.push("SUPPORT_EMAIL_UNVERIFIED");

  const stage = stageOf(input, outstanding.length === 0);
  return {
    stage,
    outstanding: stage === "APPROVED" || stage === "CLOSED" ? [] : outstanding,
    canSubmit: stage === "READY_TO_SUBMIT",
  };
}

function stageOf(input: ActivationProgressInput, ready: boolean): ActivationStage {
  switch (input.participantStatus) {
    case "ACTIVE":
      return "APPROVED";
    case "RESTRICTED":
      return "RESTRICTED";
    case "SUSPENDED":
      return "SUSPENDED";
    case "CLOSED":
      return "CLOSED";
    case "UNDER_REVIEW":
      return input.latestDecision === "REJECTED" ? "NOT_APPROVED" : "SUBMITTED";
    case "PROFILE_COMPLETE":
      /* Submission is the route's to allow from PROFILE_COMPLETE; the page offers
         it only once nothing an approval checks is still outstanding. */
      return ready ? "READY_TO_SUBMIT" : "SETUP";
    case "DRAFT":
    case "PROFILE_INCOMPLETE":
      return input.latestDecision === "MORE_INFORMATION_REQUIRED" ? "MORE_INFORMATION_REQUIRED" : "SETUP";
  }
}
