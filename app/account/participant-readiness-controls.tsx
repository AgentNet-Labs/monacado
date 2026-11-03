"use client";

/**
 * The participant's own activation prerequisites (Phase 1.46A).
 *
 * Four acts the participant takes itself — confirm its setup checklist, accept
 * the Marketplace Policy it is shown, ask for its support email to be verified,
 * and submit for review — and two it can only watch: payment setup (the
 * provider's answer) and the review decision (Monacado's). Each act refreshes
 * the page so the server renders the new state; nothing here holds a copy of
 * what the participant has done.
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AccountHomeReadiness } from "../../src/server/account/account-readiness-home";
import {
  POLICY_ACCEPTED_LABEL,
  POLICY_UNAVAILABLE,
  PROFILE_COMPLETE_LABEL,
  PROFILE_EMAIL_NOTE,
  PROFILE_INCOMPLETE_LABEL,
  PROFILE_SECTION_LABELS,
  SUPPORT_REQUESTED,
  SUPPORT_UNVERIFIED_NOTE,
  SUPPORT_VERIFIED_LABEL,
} from "./account-home-copy";
import {
  requestSupportContactVerification,
  submitActivation,
  submitPolicyAcceptance,
  submitProfileSections,
  type ReadinessOutcome,
} from "./participant-readiness-submission";

function useAct() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  async function run(act: () => Promise<ReadinessOutcome>, onDone?: () => void) {
    if (pending) return;
    setPending(true);
    setError(undefined);
    const result = await act();
    if (result.outcome === "done") {
      onDone?.();
      router.refresh();
    } else {
      setError(result.message);
    }
    setPending(false);
  }
  return { pending, error, run };
}

function ErrorLine({ error }: { error: string | undefined }) {
  return error === undefined ? null : (
    <p className="auth-error" role="alert">
      {error}
    </p>
  );
}

export function ProfileChecklistForm({
  sections,
  emailVerified,
  profileComplete,
}: {
  sections: AccountHomeReadiness["sections"];
  emailVerified: boolean;
  profileComplete: boolean;
}) {
  const [values, setValues] = useState<Record<string, boolean>>({ ...sections });
  const { pending, error, run } = useAct();
  return (
    <form
      className="account-readiness-profile"
      onSubmit={(event) => {
        event.preventDefault();
        void run(() => submitProfileSections(values));
      }}
      noValidate
    >
      <ErrorLine error={error} />
      <p className="auth-hint">{profileComplete ? PROFILE_COMPLETE_LABEL : PROFILE_INCOMPLETE_LABEL}</p>
      {emailVerified ? null : <p className="auth-hint">{PROFILE_EMAIL_NOTE}</p>}
      <fieldset>
        {Object.keys(PROFILE_SECTION_LABELS).map((key) => (
          <label key={key} className="account-readiness-section">
            <input
              type="checkbox"
              checked={values[key] === true}
              onChange={(event) => setValues((v) => ({ ...v, [key]: event.target.checked }))}
            />
            {` ${PROFILE_SECTION_LABELS[key]}`}
          </label>
        ))}
      </fieldset>
      <button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save checklist"}
      </button>
    </form>
  );
}

export function PolicyAcceptanceControl({ policy, canAccept }: { policy: AccountHomeReadiness["policy"]; canAccept: boolean }) {
  const { pending, error, run } = useAct();
  if (policy === null) return <p className="auth-hint">{POLICY_UNAVAILABLE}</p>;
  return (
    <div className="account-readiness-policy">
      <ErrorLine error={error} />
      <details>
        <summary>{`${policy.title} (version ${policy.policyVersion})`}</summary>
        {policy.sections.map((section, i) => (
          <section key={i}>
            <h4>{section.heading}</h4>
            {section.paragraphs.map((p, j) => (
              <p key={j}>{p}</p>
            ))}
          </section>
        ))}
      </details>
      {policy.accepted ? (
        <p className="auth-hint">{POLICY_ACCEPTED_LABEL}</p>
      ) : canAccept ? (
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            void run(() => submitPolicyAcceptance({ policyVersion: policy.policyVersion, contentHash: policy.contentHash }))
          }
        >
          {pending ? "Recording…" : `I have read and accept the Marketplace Policy (version ${policy.policyVersion})`}
        </button>
      ) : null}
    </div>
  );
}

export function SupportContactControl({ verified, canRequest }: { verified: boolean; canRequest: boolean }) {
  const [requested, setRequested] = useState(false);
  const { pending, error, run } = useAct();
  if (verified) return <p className="auth-hint">{SUPPORT_VERIFIED_LABEL}</p>;
  return (
    <div className="account-readiness-support">
      <ErrorLine error={error} />
      <p className="auth-hint">{requested ? SUPPORT_REQUESTED : SUPPORT_UNVERIFIED_NOTE}</p>
      {canRequest ? (
        <button type="button" disabled={pending} onClick={() => void run(() => requestSupportContactVerification(), () => setRequested(true))}>
          {pending ? "Sending…" : "Email me a verification link"}
        </button>
      ) : null}
    </div>
  );
}

export function SubmitForReviewButton() {
  const { pending, error, run } = useAct();
  return (
    <>
      <ErrorLine error={error} />
      <button type="button" disabled={pending} onClick={() => void run(() => submitActivation())}>
        {pending ? "Submitting…" : "Submit for review"}
      </button>
    </>
  );
}
