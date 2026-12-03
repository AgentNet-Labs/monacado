"use client";

/**
 * One queue entry's decision controls (Phase 1.46A, operator review UI).
 *
 * The operator picks a decision and one of its governed reasons; the server
 * decides again under the same rules as the CLI. "Approve" is offered only when
 * the page's evaluation found nothing outstanding — the route still refuses an
 * approval with outstanding prerequisites. Each decision asks for confirmation:
 * it is recorded permanently against the operator's account.
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  OPERATOR_DECISION_REASONS,
  submitActivationDecision,
  type OperatorDecision,
} from "./activation-decision-submission";

const DECISION_LABELS: Readonly<Record<OperatorDecision, string>> = {
  APPROVED: "Approve",
  MORE_INFORMATION_REQUIRED: "Request more information",
  REJECTED: "Reject",
};

export function ActivationDecisionControls({
  participantId,
  marketplaceName,
  approvable,
}: {
  participantId: string;
  marketplaceName: string;
  approvable: boolean;
}) {
  const router = useRouter();
  const decisions: OperatorDecision[] = approvable
    ? ["APPROVED", "MORE_INFORMATION_REQUIRED", "REJECTED"]
    : ["MORE_INFORMATION_REQUIRED", "REJECTED"];
  const [decision, setDecision] = useState<OperatorDecision>(decisions[0]!);
  const [reason, setReason] = useState<string>(OPERATOR_DECISION_REASONS[decisions[0]!][0]!.code);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  function choose(next: OperatorDecision) {
    setDecision(next);
    setReason(OPERATOR_DECISION_REASONS[next][0]!.code);
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!window.confirm(`${DECISION_LABELS[decision]} ${marketplaceName}? This is recorded permanently under your account.`)) return;
    setPending(true);
    setError(undefined);
    const result = await submitActivationDecision(participantId, decision, reason);
    if (result.outcome === "decided") {
      router.refresh();
    } else {
      setError(result.message);
    }
    setPending(false);
  }

  return (
    <form className="operator-activation-decision" onSubmit={onSubmit} noValidate>
      {error !== undefined ? (
        <p className="auth-error" role="alert">
          {error}
        </p>
      ) : null}
      <label>
        Decision{" "}
        <select value={decision} onChange={(e) => choose(e.target.value as OperatorDecision)} disabled={pending}>
          {decisions.map((d) => (
            <option key={d} value={d}>
              {DECISION_LABELS[d]}
            </option>
          ))}
        </select>
      </label>{" "}
      <label>
        Reason{" "}
        <select value={reason} onChange={(e) => setReason(e.target.value)} disabled={pending}>
          {OPERATOR_DECISION_REASONS[decision].map((r) => (
            <option key={r.code} value={r.code}>
              {r.label}
            </option>
          ))}
        </select>
      </label>{" "}
      <button type="submit" disabled={pending}>
        {pending ? "Recording…" : "Record decision"}
      </button>
    </form>
  );
}
