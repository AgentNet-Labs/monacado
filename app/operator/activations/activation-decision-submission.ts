/**
 * The browser half of the operator activation decision (Phase 1.46A,
 * Participant Activation Completion) — pure, `fetch` injected.
 *
 * One JSON POST naming the decision and its reason. The reviewer is the session;
 * the participant travels in the path. A refusal reaches the operator as one
 * bounded sentence.
 */

export function activationDecisionEndpoint(participantId: string): string {
  return `/api/internal/participants/${encodeURIComponent(participantId)}/activation-decision`;
}

export type OperatorDecision = "APPROVED" | "MORE_INFORMATION_REQUIRED" | "REJECTED";

/** The reasons an operator may record for each decision — `REASON_CODES_BY_DECISION`, without retired codes. */
export const OPERATOR_DECISION_REASONS: Readonly<Record<OperatorDecision, ReadonlyArray<{ code: string; label: string }>>> = {
  APPROVED: [{ code: "PREREQUISITES_SATISFIED", label: "All prerequisites satisfied" }],
  MORE_INFORMATION_REQUIRED: [
    { code: "PROFILE_SECTION_OUTSTANDING", label: "A profile section needs more detail" },
    { code: "ADDITIONAL_VERIFICATION_REQUESTED", label: "Additional verification requested" },
  ],
  REJECTED: [
    { code: "NOT_ELIGIBLE_UNDER_POLICY", label: "Not eligible under current policy" },
    { code: "SUBMISSION_WITHDRAWN", label: "Submission withdrawn or duplicated" },
  ],
};

const REFUSAL_TEXT: Readonly<Record<string, string>> = {
  UNAUTHENTICATED: "Your session has ended. Please sign in again.",
  ACTIVATION_REVIEW_NOT_AUTHORIZED: "Your account is not authorized to review activations.",
  ACTIVATION_SELF_REVIEW: "You can't review your own participant.",
  PARTICIPANT_NOT_AVAILABLE: "That participant no longer exists.",
  ACTIVATION_NOT_SUBMITTED: "Nothing is awaiting a decision for this participant. Refresh the page.",
  ACTIVATION_ALREADY_DECIDED: "Someone else decided this activation first. Refresh the page.",
  ACTIVATION_PREREQUISITES_NOT_MET: "It can't be approved while prerequisites are outstanding.",
  PARTICIPANT_SUSPENDED: "A suspended participant can't be approved.",
  INVALID_ACTIVATION_DECISION: "That decision and reason don't go together.",
  /* Phase 1.46B — reopening a rejection. */
  INVALID_ACTIVATION_REOPEN: "That reopening reason isn't recognized.",
  ACTIVATION_NOT_REOPENABLE: "There's no rejected application to reopen. Refresh the page.",
  ACTIVATION_ALREADY_REOPENED: "Someone already reopened this application. Refresh the page.",
};
const FAILURE = "That didn't go through. Please try again.";

export type DecisionOutcome = { outcome: "decided" } | { outcome: "failed"; message: string };

export async function submitActivationDecision(
  participantId: string,
  decision: OperatorDecision,
  reasonCode: string,
  deps: { fetchImpl?: typeof fetch } = {},
): Promise<DecisionOutcome> {
  return await postOperatorAct(activationDecisionEndpoint(participantId), { decision, reasonCode }, deps);
}

// — Reopening a rejection (Phase 1.46B) —

export function activationReopenEndpoint(participantId: string): string {
  return `/api/internal/participants/${encodeURIComponent(participantId)}/activation-reopen`;
}

/** `ACTIVATION_REOPEN_REASON_CODES`, with the operator's wording. */
export const OPERATOR_REOPEN_REASONS: ReadonlyArray<{ code: string; label: string }> = [
  { code: "CORRECTABLE_DEFICIENCY", label: "The participant can correct what led to the rejection" },
  { code: "DECISION_RECONSIDERED", label: "Monacado is reconsidering the decision" },
];

export async function submitActivationReopen(
  participantId: string,
  reasonCode: string,
  deps: { fetchImpl?: typeof fetch } = {},
): Promise<DecisionOutcome> {
  return await postOperatorAct(activationReopenEndpoint(participantId), { reasonCode }, deps);
}

async function postOperatorAct(
  endpoint: string,
  body: Record<string, string>,
  deps: { fetchImpl?: typeof fetch },
): Promise<DecisionOutcome> {
  const doFetch = deps.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await doFetch(endpoint, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return { outcome: "failed", message: FAILURE };
  }
  if (response.ok) return { outcome: "decided" };
  let payload: { error?: unknown } = {};
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    payload = {};
  }
  return {
    outcome: "failed",
    message: typeof payload.error === "string" ? (REFUSAL_TEXT[payload.error] ?? FAILURE) : FAILURE,
  };
}
