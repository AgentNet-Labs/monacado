/**
 * Phase 1.46A — Participant Activation Completion: the participant-facing
 * progress model and the operator decision's browser half. NO DATABASE.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ACTIVATION_STAGES,
  deriveActivationProgress,
  type ActivationProgressInput,
} from "../src/contracts/marketplace/activation-progress";
import {
  ACTIVATION_DECISION_REASON_CODES,
  REASON_CODES_BY_DECISION,
  RETIRED_ACTIVATION_DECISION_REASON_CODES,
} from "../src/contracts/marketplace/activation-review";
import {
  ACTIVATION_DECISION_REASON_LABELS,
  ACTIVATION_STAGE_GUIDANCE,
  ACTIVATION_STAGE_LABELS,
  formatLatestDecision,
} from "../app/account/account-home-copy";
import {
  OPERATOR_DECISION_REASONS,
  activationDecisionEndpoint,
  submitActivationDecision,
} from "../app/operator/activations/activation-decision-submission";
import * as decisionRoute from "../app/api/internal/participants/[participantId]/activation-decision/route";

const READY: ActivationProgressInput = {
  participantStatus: "PROFILE_COMPLETE",
  latestDecision: undefined,
  accountEmailVerified: true,
  checklistComplete: true,
  policyAccepted: true,
  supportContactVerified: true,
};

describe("activation progress — what the participant is shown", () => {
  it("offers submission only when every participant-side prerequisite holds", () => {
    expect(deriveActivationProgress(READY)).toEqual({ stage: "READY_TO_SUBMIT", outstanding: [], canSubmit: true });
    for (const [field, item] of [
      ["accountEmailVerified", "ACCOUNT_EMAIL_UNVERIFIED"],
      ["checklistComplete", "CHECKLIST_INCOMPLETE"],
      ["policyAccepted", "POLICY_NOT_ACCEPTED"],
      ["supportContactVerified", "SUPPORT_EMAIL_UNVERIFIED"],
    ] as const) {
      expect(deriveActivationProgress({ ...READY, [field]: false })).toEqual({
        stage: "SETUP",
        outstanding: [item],
        canSubmit: false,
      });
    }
  });

  it("lists every outstanding item, in step order", () => {
    const out = deriveActivationProgress({
      ...READY,
      participantStatus: "DRAFT",
      accountEmailVerified: false,
      checklistComplete: false,
      policyAccepted: false,
      supportContactVerified: false,
    });
    expect(out.outstanding).toEqual([
      "ACCOUNT_EMAIL_UNVERIFIED",
      "CHECKLIST_INCOMPLETE",
      "POLICY_NOT_ACCEPTED",
      "SUPPORT_EMAIL_UNVERIFIED",
    ]);
  });

  it("reads the decision: a rejection is NOT_APPROVED even though the status stays UNDER_REVIEW", () => {
    expect(deriveActivationProgress({ ...READY, participantStatus: "UNDER_REVIEW", latestDecision: null }).stage).toBe("SUBMITTED");
    expect(deriveActivationProgress({ ...READY, participantStatus: "UNDER_REVIEW", latestDecision: "REJECTED" })).toEqual({
      stage: "NOT_APPROVED",
      outstanding: [],
      canSubmit: false,
    });
    expect(
      deriveActivationProgress({ ...READY, participantStatus: "PROFILE_INCOMPLETE", latestDecision: "MORE_INFORMATION_REQUIRED" }).stage,
    ).toBe("MORE_INFORMATION_REQUIRED");
    /* Once the participant has re-saved, it is ready to submit again. */
    expect(deriveActivationProgress({ ...READY, latestDecision: "MORE_INFORMATION_REQUIRED" }).stage).toBe("READY_TO_SUBMIT");
  });

  it("maps admitted and ended statuses directly, and never offers submission there", () => {
    for (const [status, stage] of [
      ["ACTIVE", "APPROVED"],
      ["RESTRICTED", "RESTRICTED"],
      ["SUSPENDED", "SUSPENDED"],
      ["CLOSED", "CLOSED"],
    ] as const) {
      const out = deriveActivationProgress({ ...READY, participantStatus: status, latestDecision: "APPROVED" });
      expect(out.stage).toBe(stage);
      expect(out.canSubmit).toBe(false);
    }
  });

  it("has a label and guidance for every stage, and words for every decision reason", () => {
    for (const stage of ACTIVATION_STAGES) {
      expect(ACTIVATION_STAGE_LABELS[stage]).toBeTruthy();
      expect(ACTIVATION_STAGE_GUIDANCE[stage]).toBeTruthy();
    }
    for (const code of ACTIVATION_DECISION_REASON_CODES) expect(ACTIVATION_DECISION_REASON_LABELS[code]).toBeTruthy();
    expect(formatLatestDecision({ decision: null, reasonCode: null })).toBe("Submitted — awaiting review");
    expect(formatLatestDecision({ decision: "MORE_INFORMATION_REQUIRED", reasonCode: "PROFILE_SECTION_OUTSTANDING" })).toBe(
      "Last decision: More information needed — Part of your setup needs more detail.",
    );
  });

  it("never mentions payment-provider setup to the participant (Contract §31.7)", () => {
    const text = [...Object.values(ACTIVATION_STAGE_LABELS), ...Object.values(ACTIVATION_STAGE_GUIDANCE)].join(" ").toLowerCase();
    expect(text).not.toMatch(/stripe|connect|payment setup|payout account/);
  });
});

describe("operator decision — browser half and route surface", () => {
  it("offers exactly the governed reasons per decision, and none of the retired provider reasons", () => {
    for (const decision of ["APPROVED", "MORE_INFORMATION_REQUIRED", "REJECTED"] as const) {
      expect(OPERATOR_DECISION_REASONS[decision].map((r) => r.code)).toEqual([...REASON_CODES_BY_DECISION[decision]]);
    }
    const offered = Object.values(OPERATOR_DECISION_REASONS).flat().map((r) => r.code);
    for (const retired of RETIRED_ACTIVATION_DECISION_REASON_CODES) expect(offered).not.toContain(retired);
  });

  it("sends one JSON POST naming only the decision and reason; the participant travels encoded in the path", async () => {
    const seen: Array<{ url: string; init: RequestInit }> = [];
    const outcome = await submitActivationDecision("mon:mpart:ABC", "APPROVED", "PREREQUISITES_SATISFIED", {
      fetchImpl: (async (url: string, init: RequestInit) => {
        seen.push({ url, init });
        return new Response(JSON.stringify({ participantStatus: "ACTIVE" }), { status: 200 });
      }) as unknown as typeof fetch,
    });
    expect(outcome).toEqual({ outcome: "decided" });
    expect(seen).toHaveLength(1);
    expect(seen[0]!.url).toBe(activationDecisionEndpoint("mon:mpart:ABC"));
    expect(seen[0]!.url).toBe("/api/internal/participants/mon%3Ampart%3AABC/activation-decision");
    expect(seen[0]!.init.method).toBe("POST");
    expect(JSON.parse(String(seen[0]!.init.body))).toEqual({ decision: "APPROVED", reasonCode: "PREREQUISITES_SATISFIED" });
  });

  it("turns a refusal into one bounded sentence", async () => {
    const respond = (status: number, body: unknown) =>
      (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
    expect(
      await submitActivationDecision("mon:mpart:ABC", "APPROVED", "PREREQUISITES_SATISFIED", {
        fetchImpl: respond(409, { error: "ACTIVATION_ALREADY_DECIDED" }),
      }),
    ).toEqual({ outcome: "failed", message: "Someone else decided this activation first. Refresh the page." });
    expect(
      await submitActivationDecision("mon:mpart:ABC", "APPROVED", "PREREQUISITES_SATISFIED", {
        fetchImpl: respond(500, { error: "SOMETHING_ELSE", detail: "leak" }),
      }),
    ).toEqual({ outcome: "failed", message: "That didn't go through. Please try again." });
  });

  it("the decision route exports POST only", () => {
    expect(Object.keys(decisionRoute).filter((k) => /^[A-Z]+$/.test(k))).toEqual(["POST"]);
  });

  it("the operator page resolves the queue through the entitlement-checked service and 404s an unentitled account", () => {
    const source = readFileSync("app/operator/activations/page.tsx", "utf8");
    expect(source).toMatch(/listActivationReviewQueue\(\{ reviewerAccountId: session\.accountId \}\)/);
    expect(source).toMatch(/ActivationReviewerNotAuthorizedError\) notFound\(\)/);
    const code = source.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(code).not.toMatch(/getPrisma|email|supportContact/i);
  });
});
