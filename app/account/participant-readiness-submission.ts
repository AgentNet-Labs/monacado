/**
 * The browser half of the participant's own activation prerequisites
 * (Phase 1.46A) — pure, `fetch` injected.
 *
 * Four acts, four endpoints, each a JSON body the route checks strictly. No body
 * names a participant or an account: the session decides both. A refusal
 * reaches the person as one bounded sentence.
 */

export const READINESS_ENDPOINTS = {
  profile: "/api/participant/profile",
  policyAcceptance: "/api/participant/policy-acceptance",
  supportContactVerification: "/api/participant/support-contact/verification",
  activation: "/api/participant/activation",
} as const;

export const READINESS_SIGNED_OUT = "Your session has ended. Please sign in again.";
export const READINESS_FAILURE = "That didn't go through. Please try again.";

const REFUSAL_TEXT: Readonly<Record<string, string>> = {
  PARTICIPANT_REQUIRED: "Start Seller or Promoter setup first.",
  PARTICIPANT_NOT_DRAFTING: "Your setup has been submitted, so it can no longer be changed here.",
  NO_ACTIVATABLE_ROLE: "Set up as a Seller or a Promoter first.",
  NO_ACTIVE_POLICY: "The Marketplace Policy isn't available right now. Please try again later.",
  POLICY_VERSION_NOT_CURRENT: "The Marketplace Policy has changed. Refresh the page to read the current version.",
};

const SUBMISSION_TEXT: Readonly<Record<string, string>> = {
  PROFILE_NOT_COMPLETE: "your setup checklist is not complete",
  ACTIVATION_ALREADY_SUBMITTED: "it has already been submitted",
  ACTIVATION_ALREADY_COMPLETE: "it has already been approved",
  NO_ACTIVATABLE_ROLE: "you hold no Seller or Promoter role",
};

export type ReadinessOutcome = { outcome: "done" } | { outcome: "failed"; message: string };

async function post(path: string, body: unknown, fetchImpl: typeof fetch | undefined): Promise<ReadinessOutcome> {
  const doFetch = fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await doFetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return { outcome: "failed", message: READINESS_FAILURE };
  }
  if (response.ok) return { outcome: "done" };
  if (response.status === 401) return { outcome: "failed", message: READINESS_SIGNED_OUT };

  let payload: { error?: unknown; reason?: unknown; reasons?: unknown } = {};
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    payload = {};
  }
  if (payload.error === "PARTICIPANT_READINESS_REFUSED" && typeof payload.reason === "string") {
    return { outcome: "failed", message: REFUSAL_TEXT[payload.reason] ?? READINESS_FAILURE };
  }
  if (payload.error === "ACTIVATION_SUBMISSION_REFUSED" && Array.isArray(payload.reasons)) {
    const clauses = Array.from(
      new Set(payload.reasons.filter((r): r is string => typeof r === "string").map((r) => SUBMISSION_TEXT[r] ?? "it isn't ready yet")),
    );
    return { outcome: "failed", message: `This can't be submitted yet: ${clauses.join("; ")}.` };
  }
  return { outcome: "failed", message: READINESS_FAILURE };
}

export function submitProfileSections(
  sections: Record<string, boolean>,
  deps: { fetchImpl?: typeof fetch } = {},
): Promise<ReadinessOutcome> {
  return post(READINESS_ENDPOINTS.profile, { sections }, deps.fetchImpl);
}

export function submitPolicyAcceptance(
  policy: { policyVersion: string; contentHash: string },
  deps: { fetchImpl?: typeof fetch } = {},
): Promise<ReadinessOutcome> {
  return post(
    READINESS_ENDPOINTS.policyAcceptance,
    { policyVersion: policy.policyVersion, contentHash: policy.contentHash },
    deps.fetchImpl,
  );
}

export function requestSupportContactVerification(deps: { fetchImpl?: typeof fetch } = {}): Promise<ReadinessOutcome> {
  return post(READINESS_ENDPOINTS.supportContactVerification, {}, deps.fetchImpl);
}

export function submitActivation(deps: { fetchImpl?: typeof fetch } = {}): Promise<ReadinessOutcome> {
  return post(READINESS_ENDPOINTS.activation, {}, deps.fetchImpl);
}
