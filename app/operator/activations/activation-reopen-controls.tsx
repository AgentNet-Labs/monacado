"use client";

/**
 * One rejected application's REOPEN control (Phase 1.46B).
 *
 * The operator picks a governed reopening reason and confirms; the server
 * checks `activation:review` again, refuses self-review, and reopens the
 * rejection at most once. Reopening admits no one: the participant returns to
 * setup and must submit again for a fresh decision.
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import { OPERATOR_REOPEN_REASONS, submitActivationReopen } from "./activation-decision-submission";

export function ActivationReopenControls({
  participantId,
  marketplaceName,
}: {
  participantId: string;
  marketplaceName: string;
}) {
  const router = useRouter();
  const [reason, setReason] = useState<string>(OPERATOR_REOPEN_REASONS[0]!.code);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (
      !window.confirm(
        `Reopen ${marketplaceName}'s application? The rejection stays on record; they return to setup and must submit again. This is recorded permanently under your account.`,
      )
    ) {
      return;
    }
    setPending(true);
    setError(undefined);
    const result = await submitActivationReopen(participantId, reason);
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
        Reason{" "}
        <select value={reason} onChange={(e) => setReason(e.target.value)} disabled={pending}>
          {OPERATOR_REOPEN_REASONS.map((r) => (
            <option key={r.code} value={r.code}>
              {r.label}
            </option>
          ))}
        </select>
      </label>{" "}
      <button type="submit" disabled={pending}>
        {pending ? "Reopening…" : "Reopen application"}
      </button>
    </form>
  );
}
