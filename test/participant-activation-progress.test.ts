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
  ACTIVATION_REOPEN_REASON_CODES,
  REASON_CODES_BY_DECISION,
  RETIRED_ACTIVATION_DECISION_REASON_CODES,
  ReopenParticipantActivationInput,
} from "../src/contracts/marketplace/activation-review";
import {
  ACTIVATION_DECISION_REASON_LABELS,
  ACTIVATION_STAGE_GUIDANCE,
  ACTIVATION_STAGE_LABELS,
  formatLatestDecision,
} from "../app/account/account-home-copy";
import {
  OPERATOR_DECISION_REASONS,
  OPERATOR_REOPEN_REASONS,
  activationDecisionEndpoint,
  activationReopenEndpoint,
  submitActivationDecision,
  submitActivationReopen,
} from "../app/operator/activations/activation-decision-submission";
import * as decisionRoute from "../app/api/internal/participants/[participantId]/activation-decision/route";
import * as reopenRoute from "../app/api/internal/participants/[participantId]/activation-reopen/route";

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
    ] as const) {
      expect(deriveActivationProgress({ ...READY, [field]: false })).toEqual({
        stage: "SETUP",
        outstanding: [item],
        canSubmit: false,
      });
    }
  });

  it("Phase 1.46B ruling — submission may precede support-email verification, which stays outstanding for approval", () => {
    expect(deriveActivationProgress({ ...READY, supportContactVerified: false })).toEqual({
      stage: "READY_TO_SUBMIT",
      outstanding: ["SUPPORT_EMAIL_UNVERIFIED"],
      canSubmit: true,
    });
    /* …but only that item: alongside any other, submission waits. */
    expect(
      deriveActivationProgress({ ...READY, supportContactVerified: false, policyAccepted: false }),
    ).toEqual({ stage: "SETUP", outstanding: ["POLICY_NOT_ACCEPTED", "SUPPORT_EMAIL_UNVERIFIED"], canSubmit: false });
    /* Under review, the item is still shown — approval refuses without it. */
    expect(
      deriveActivationProgress({ ...READY, participantStatus: "UNDER_REVIEW", supportContactVerified: false }).outstanding,
    ).toEqual(["SUPPORT_EMAIL_UNVERIFIED"]);
  });

  it("Phase 1.46B ruling — a REOPENED rejection is shown as its own corrective stage", () => {
    const reopened = { ...READY, latestDecision: "REJECTED" as const };
    expect(deriveActivationProgress({ ...reopened, participantStatus: "PROFILE_INCOMPLETE", checklistComplete: false })).toMatchObject({
      stage: "REOPENED",
      canSubmit: false,
    });
    /* Once corrected, a fresh submission is offered. */
    expect(deriveActivationProgress(reopened)).toMatchObject({ stage: "READY_TO_SUBMIT", canSubmit: true });
    /* While still UNDER_REVIEW (not yet reopened) a rejection reads NOT_APPROVED. */
    expect(deriveActivationProgress({ ...reopened, participantStatus: "UNDER_REVIEW" }).stage).toBe("NOT_APPROVED");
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

describe("Phase 1.46B — operator REOPEN: contract, browser half, and route surface", () => {
  it("offers exactly the reopen vocabulary, and the contract refuses anything else", () => {
    expect(OPERATOR_REOPEN_REASONS.map((r) => r.code)).toEqual([...ACTIVATION_REOPEN_REASON_CODES]);
    const base = {
      participantId: "mon:mpart:01HZZZZZZZZZZZZZZZZZZZZZZZ",
      reasonCode: "CORRECTABLE_DEFICIENCY",
      reviewerAccountId: "mon:acct:01HZZZZZZZZZZZZZZZZZZZZZZZ",
      reopenedAt: "2030-01-01T00:00:00.000Z",
    };
    expect(ReopenParticipantActivationInput.safeParse(base).success).toBe(true);
    for (const bad of [
      { ...base, reasonCode: "PROVIDER_DECLINED" },
      { ...base, reasonCode: "NOT_ELIGIBLE_UNDER_POLICY" },
      { ...base, participantStatus: "ACTIVE" },
      { ...base, reopenedAt: "yesterday" },
    ]) {
      expect(ReopenParticipantActivationInput.safeParse(bad).success).toBe(false);
    }
  });

  it("sends one JSON POST naming only the reason", async () => {
    const seen: Array<{ url: string; init: RequestInit }> = [];
    const outcome = await submitActivationReopen("mon:mpart:ABC", "CORRECTABLE_DEFICIENCY", {
      fetchImpl: (async (url: string, init: RequestInit) => {
        seen.push({ url, init });
        return new Response(JSON.stringify({ participantStatus: "PROFILE_INCOMPLETE" }), { status: 200 });
      }) as unknown as typeof fetch,
    });
    expect(outcome).toEqual({ outcome: "decided" });
    expect(seen[0]!.url).toBe(activationReopenEndpoint("mon:mpart:ABC"));
    expect(seen[0]!.url).toBe("/api/internal/participants/mon%3Ampart%3AABC/activation-reopen");
    expect(JSON.parse(String(seen[0]!.init.body))).toEqual({ reasonCode: "CORRECTABLE_DEFICIENCY" });
  });

  it("turns a reopen refusal into one bounded sentence", async () => {
    const respond = (status: number, body: unknown) =>
      (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
    expect(
      await submitActivationReopen("mon:mpart:ABC", "CORRECTABLE_DEFICIENCY", { fetchImpl: respond(409, { error: "ACTIVATION_ALREADY_REOPENED" }) }),
    ).toEqual({ outcome: "failed", message: "Someone already reopened this application. Refresh the page." });
    expect(
      await submitActivationReopen("mon:mpart:ABC", "CORRECTABLE_DEFICIENCY", { fetchImpl: respond(409, { error: "ACTIVATION_NOT_REOPENABLE" }) }),
    ).toEqual({ outcome: "failed", message: "There's no rejected application to reopen. Refresh the page." });
  });

  it("the reopen route exports POST only, and the page lists through the entitlement-checked service", () => {
    expect(Object.keys(reopenRoute).filter((k) => /^[A-Z]+$/.test(k))).toEqual(["POST"]);
    const source = readFileSync("app/operator/activations/page.tsx", "utf8");
    expect(source).toMatch(/listReopenableActivations\(\{ reviewerAccountId: session\.accountId \}\)/);
  });
});
