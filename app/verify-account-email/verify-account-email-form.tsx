"use client";

/**
 * The explicit confirmation step (SEC-1). Renders a button; consumes nothing
 * until it is pressed.
 */

import Link from "next/link";
import { useState } from "react";
import {
  submitAccountVerificationConfirm,
  type AccountVerificationConfirmOutcome,
} from "./verify-account-email-submission";

const OUTCOME: Record<
  AccountVerificationConfirmOutcome,
  { headline: string; explanation: string; signIn: boolean }
> = {
  VERIFIED: {
    headline: "Email address confirmed",
    explanation: "Your Monacado account is ready. You can now sign in.",
    signIn: true,
  },
  ALREADY_USED: {
    headline: "This link has already been used",
    explanation:
      "Confirmation links work once. If this address was already confirmed, there is nothing more to do — you can sign in.",
    signIn: true,
  },
  NOT_VALID: {
    headline: "This link is not valid",
    explanation:
      "This confirmation link is not valid, or it has expired. Links expire 24 hours after they are sent, and asking for a new one replaces any earlier link. Sign up again with the same address to receive a fresh link.",
    signIn: false,
  },
  FAILED: {
    headline: "We could not confirm your address right now",
    explanation: "Please try again in a moment.",
    signIn: false,
  },
};

export function VerifyAccountEmailForm({ token }: { token: string }) {
  const [pending, setPending] = useState(false);
  const [outcome, setOutcome] = useState<AccountVerificationConfirmOutcome | undefined>(undefined);

  async function onConfirm(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    const result = await submitAccountVerificationConfirm(token);
    setOutcome(result);
    setPending(false);
  }

  if (outcome !== undefined && outcome !== "FAILED") {
    const shown = OUTCOME[outcome];
    return (
      <div>
        <p className={shown.signIn ? "auth-signed-in" : "auth-error"} role={shown.signIn ? "status" : "alert"}>
          {shown.headline}
        </p>
        <p className="auth-status">{shown.explanation}</p>
        <Link className="auth-button auth-button-link" href={shown.signIn ? "/sign-in" : "/sign-up"}>
          {shown.signIn ? "Go to sign in" : "Back to sign up"}
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onConfirm}>
      {outcome === "FAILED" ? (
        <p className="auth-error" role="alert">
          {OUTCOME.FAILED.headline}. {OUTCOME.FAILED.explanation}
        </p>
      ) : null}
      <p className="auth-status">
        Confirm that this is your email address to finish setting up your Monacado account. If you
        did not create a Monacado account, you can close this page.
      </p>
      <button className="auth-button" type="submit" disabled={pending}>
        {pending ? "Confirming…" : "Confirm email address"}
      </button>
    </form>
  );
}
