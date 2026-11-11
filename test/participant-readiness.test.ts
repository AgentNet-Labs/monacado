/**
 * Phase 1.46A (revised) — the pure halves of participant readiness: the act
 * vocabulary and strict request shapes, the removal of the payment-account
 * grant, the browser submission helper, and the operator CLI's argument and
 * confirmation rules. The database flows are
 * `participant-readiness.integration.test.ts`.
 */

import { describe, expect, it } from "vitest";
import {
  AcceptMarketplacePolicyRequest,
  AssertProfileSectionsRequest,
  EmptyParticipantRequest,
  PARTICIPANT_READINESS_ACTS,
  PARTICIPANT_READINESS_BASES,
  profileAssertionEvidence,
} from "../src/contracts/marketplace/participant-readiness";
import { PARTICIPANT_READINESS_ACT_ID_RE } from "../src/contracts/marketplace/identity";
import { ACCOUNT_CAPABILITIES } from "../src/contracts/account/account";
import { ENTITLEMENT_GOVERNED_CAPABILITIES } from "../src/contracts/account/entitlement-governance";
import {
  READINESS_ENDPOINTS,
  READINESS_FAILURE,
  READINESS_SIGNED_OUT,
  submitActivation,
  submitPolicyAcceptance,
  submitProfileSections,
} from "../app/account/participant-readiness-submission";
import {
  operatorReadinessConfirmPhrase,
  parseOperatorReadinessOptions,
} from "../scripts/operator-readiness";
import { OperatorUsageError } from "../scripts/operator-target";

const HASH = `sha256:${"a".repeat(64)}`;

describe("readiness act vocabulary", () => {
  it("is closed and names every basis an act may rest on", () => {
    expect(PARTICIPANT_READINESS_ACTS).toEqual([
      "PROFILE_SECTIONS_ASSERTED",
      "PROFILE_STATUS_RECONCILED",
      "SUPPORT_CONTACT_VERIFICATION_REQUESTED",
      "ACTIVATION_SUBMITTED",
    ]);
    expect(PARTICIPANT_READINESS_BASES).toEqual(["PARTICIPANT_SESSION", "PROFILE_DERIVATION"]);
    expect(PARTICIPANT_READINESS_ACT_ID_RE.test("mon:prdy:01J0000000000000000000000A")).toBe(true);
    expect(PARTICIPANT_READINESS_ACT_ID_RE.test("mon:mpart:01J0000000000000000000000A")).toBe(false);
  });

  it("records an assertion as closed section codes, set or withdrawn", () => {
    expect(profileAssertionEvidence({ identity: true, businessStructure: true, risk: false })).toBe("+ID+BS-RK");
  });
});

describe("participant request shapes", () => {
  it("accept only the session-scoped fields — nothing can name a participant or an actor", () => {
    expect(AssertProfileSectionsRequest.safeParse({ sections: { identity: true } }).success).toBe(true);
    expect(AssertProfileSectionsRequest.safeParse({ sections: {} }).success).toBe(false);
    expect(AssertProfileSectionsRequest.safeParse({ sections: { identity: "yes" } }).success).toBe(false);
    expect(AssertProfileSectionsRequest.safeParse({ sections: { identity: true }, participantId: "x" }).success).toBe(false);
    expect(AssertProfileSectionsRequest.safeParse({ sections: { emailVerifiedAt: true } }).success).toBe(false);

    expect(AcceptMarketplacePolicyRequest.safeParse({ policyVersion: "1.3.0", contentHash: HASH }).success).toBe(true);
    for (const extra of ["acceptedByAccountId", "mechanism", "audience", "acceptedAt"]) {
      expect(AcceptMarketplacePolicyRequest.safeParse({ policyVersion: "1.3.0", contentHash: HASH, [extra]: "x" }).success).toBe(false);
    }
    expect(AcceptMarketplacePolicyRequest.safeParse({ policyVersion: "1.3.0", contentHash: "abc" }).success).toBe(false);

    expect(EmptyParticipantRequest.safeParse({}).success).toBe(true);
    expect(EmptyParticipantRequest.safeParse({ token: "x" }).success).toBe(false);
  });
});

describe("1.46A Revision — no participant payment-account grant (G1-14)", () => {
  it("is not a capability, and not governable", () => {
    expect(ACCOUNT_CAPABILITIES as readonly string[]).not.toContain("participant:payment-account");
    expect(ENTITLEMENT_GOVERNED_CAPABILITIES as readonly string[]).not.toContain("participant:payment-account");
    expect(ENTITLEMENT_GOVERNED_CAPABILITIES as readonly string[]).toContain("activation:review");
  });
});

describe("browser submission", () => {
  function fakeFetch(status: number, body: unknown) {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const impl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(body), { status });
    }) as unknown as typeof fetch;
    return { calls, impl };
  }

  it("posts only the session-scoped body to the fixed endpoint", async () => {
    const f = fakeFetch(200, {});
    expect(await submitPolicyAcceptance({ policyVersion: "1.3.0", contentHash: HASH }, { fetchImpl: f.impl })).toEqual({ outcome: "done" });
    expect(f.calls[0]!.url).toBe(READINESS_ENDPOINTS.policyAcceptance);
    expect(JSON.parse(f.calls[0]!.init.body as string)).toEqual({ policyVersion: "1.3.0", contentHash: HASH });
    expect(f.calls[0]!.init.credentials).toBe("same-origin");
  });

  it("maps refusals to bounded sentences, never the server's text", async () => {
    expect(await submitProfileSections({ identity: true }, { fetchImpl: fakeFetch(401, {}).impl })).toEqual({
      outcome: "failed",
      message: READINESS_SIGNED_OUT,
    });
    const notDrafting = await submitProfileSections({}, {
      fetchImpl: fakeFetch(409, { error: "PARTICIPANT_READINESS_REFUSED", reason: "PARTICIPANT_NOT_DRAFTING" }).impl,
    });
    expect(notDrafting).toMatchObject({ outcome: "failed", message: expect.stringContaining("submitted") });
    const unknown = await submitProfileSections({}, {
      fetchImpl: fakeFetch(409, { error: "PARTICIPANT_READINESS_REFUSED", reason: "<script>" }).impl,
    });
    expect(unknown).toEqual({ outcome: "failed", message: READINESS_FAILURE });
    const submission = await submitActivation({
      fetchImpl: fakeFetch(409, { error: "ACTIVATION_SUBMISSION_REFUSED", reasons: ["PROFILE_NOT_COMPLETE", "PROFILE_NOT_COMPLETE"] }).impl,
    });
    expect(submission).toEqual({ outcome: "failed", message: "This can't be submitted yet: your setup checklist is not complete." });
  });
});

describe("operator-readiness arguments", () => {
  const A = "--actor=mon:acct:OPERATOR";
  const P = "--participant=mon:mpart:SELLER";

  it("requires an actor and a participant, and offers only the activation decision", () => {
    expect(() => parseOperatorReadinessOptions(["activation-decide", P, "--target=local"])).toThrow(OperatorUsageError);
    expect(() => parseOperatorReadinessOptions(["activation-decide", A, "--target=local"])).toThrow(OperatorUsageError);
    /* The removed payment commands are unknown, not silently accepted. */
    for (const removed of ["payment-register", "payment-onboarding-link", "payment-sync"]) {
      expect(() => parseOperatorReadinessOptions([removed, A, P, "--target=local"])).toThrow(OperatorUsageError);
    }
    expect(() => parseOperatorReadinessOptions(["activation-decide", A, P, "--create", "--target=local"])).toThrow(
      OperatorUsageError,
    );
  });

  it("binds the confirmation to the decision, the subject, the actor, and the target", () => {
    const decide = parseOperatorReadinessOptions(["activation-decide", A, P, "--target=production"]);
    expect(operatorReadinessConfirmPhrase(decide)).toBe(
      "ACTIVATION APPROVED mon:mpart:SELLER (PREREQUISITES_SATISFIED) BY mon:acct:OPERATOR ON production",
    );
    const reject = parseOperatorReadinessOptions([
      "activation-decide", A, P, "--decision=REJECTED", "--reason=PROFILE_INSUFFICIENT", "--target=local",
    ]);
    expect(operatorReadinessConfirmPhrase(reject)).toBe(
      "ACTIVATION REJECTED mon:mpart:SELLER (PROFILE_INSUFFICIENT) BY mon:acct:OPERATOR ON local",
    );
  });
});
