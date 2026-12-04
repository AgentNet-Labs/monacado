/**
 * `/operator/activations` — the activation review queue (Phase 1.46A,
 * Participant Activation Completion; Contract gap "an operator review UI").
 *
 * STAFF ONLY. Signed-out visitors go to sign-in. A signed-in account without a
 * persisted `activation:review` grant gets the ordinary not-found page: the
 * queue is resolved through `listActivationReviewQueue`, which checks the grant
 * before reading anything about a participant, so the page discloses neither
 * the queue nor that it exists.
 *
 * Each entry shows the participant's mName, roles, submission instant, and the
 * SAME approval evaluation the decision runs. No name, email, profile content,
 * or support address is shown. The decision goes through
 * `POST /api/internal/participants/{id}/activation-decision`, which calls the
 * one decision path (`decideParticipantActivation`) the CLI also uses.
 *
 * Phase 1.46B adds the rejected applications an operator may REOPEN — the
 * latest decision `REJECTED` and not yet reopened, newest first — each with
 * its mName, roles, and the rejection's reason. A reopening goes through
 * `POST /api/internal/participants/{id}/activation-reopen`
 * (`reopenParticipantActivation`).
 */

import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { resolvePageSession } from "../../../src/server/account/page-session";
import {
  listActivationReviewQueue,
  listReopenableActivations,
  type ActivationReviewQueueEntry,
  type ReopenableActivationEntry,
} from "../../../src/server/marketplace/activation-service";
import { ActivationReviewerNotAuthorizedError } from "../../../src/server/marketplace/participant-errors";
import { ActivationDecisionControls } from "./activation-decision-controls";
import { ActivationReopenControls } from "./activation-reopen-controls";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const REFUSAL_LABELS: Readonly<Record<string, string>> = {
  NO_ACTIVATION_UNDER_REVIEW: "Not under review",
  PROFILE_NOT_COMPLETE: "Profile not complete",
  NO_ACTIVATABLE_ROLE: "No Seller or Promoter role",
  MARKETPLACE_POLICY_NOT_ACCEPTED: "Marketplace Policy not accepted for every role",
  NO_VERIFIED_SUPPORT_CONTACT: "No verified support contact",
};

const ROLE_LABELS: Readonly<Record<string, string>> = { SELLER: "Seller", PROMOTER: "Promoter", BUYER: "Buyer" };

const REJECTION_REASON_LABELS: Readonly<Record<string, string>> = {
  NOT_ELIGIBLE_UNDER_POLICY: "Not eligible under current policy",
  SUBMISSION_WITHDRAWN: "Submission withdrawn or duplicated",
};

const roleList = (roles: ReadonlyArray<{ role: string }>): string =>
  roles
    .filter((r) => r.role !== "BUYER")
    .map((r) => ROLE_LABELS[r.role] ?? r.role)
    .join(" + ");

function ReopenableEntry({ entry }: { entry: ReopenableActivationEntry }) {
  const name = entry.marketplaceName ?? "(no mName)";
  return (
    <li className="operator-activation-entry">
      <p>
        <strong className="account-mname">{name}</strong>
        {" — "}
        {roleList(entry.roles)}
      </p>
      <p className="auth-hint">
        {`Rejected ${entry.decidedAt.replace("T", " ").slice(0, 16)} UTC — ${
          REJECTION_REASON_LABELS[entry.decisionReasonCode] ?? entry.decisionReasonCode
        } · ${entry.participantId}`}
      </p>
      <ActivationReopenControls participantId={entry.participantId} marketplaceName={name} />
    </li>
  );
}

function QueueEntry({ entry }: { entry: ActivationReviewQueueEntry }) {
  const name = entry.marketplaceName ?? "(no mName)";
  const outstanding = [...entry.approvalRefusals.map((r) => REFUSAL_LABELS[r] ?? r), ...(entry.suspended ? ["Suspended"] : [])];
  return (
    <li className="operator-activation-entry">
      <p>
        <strong className="account-mname">{name}</strong>
        {" — "}
        {roleList(entry.roles)}
      </p>
      <p className="auth-hint">{`Submitted ${entry.submittedAt.replace("T", " ").slice(0, 16)} UTC · ${entry.participantId}`}</p>
      {outstanding.length === 0 ? (
        <p className="auth-hint">All approval prerequisites hold.</p>
      ) : (
        <>
          <p className="auth-hint">Outstanding — cannot be approved yet:</p>
          <ul>
            {outstanding.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </>
      )}
      <ActivationDecisionControls
        participantId={entry.participantId}
        marketplaceName={name}
        approvable={outstanding.length === 0}
      />
    </li>
  );
}

export default async function OperatorActivationsPage() {
  const session = await resolvePageSession((await headers()).get("cookie"));
  if (session === undefined) redirect("/sign-in");

  let queue: ActivationReviewQueueEntry[];
  let reopenable: ReopenableActivationEntry[];
  try {
    queue = await listActivationReviewQueue({ reviewerAccountId: session.accountId });
    reopenable = await listReopenableActivations({ reviewerAccountId: session.accountId });
  } catch (error) {
    if (error instanceof ActivationReviewerNotAuthorizedError) notFound();
    throw error;
  }

  return (
    <main className="auth-main">
      <div className="auth-card">
        <h1>Activation review</h1>
        <p className="auth-status">
          Sellers and Promoters awaiting a decision, oldest first. Your own participant is never listed.
          Every decision is recorded with your account, the reason, and the time.
        </p>
        {queue.length === 0 ? (
          <p className="auth-hint">Nothing is awaiting review.</p>
        ) : (
          <ul className="operator-activation-queue">
            {queue.map((entry) => (
              <QueueEntry key={entry.participantId} entry={entry} />
            ))}
          </ul>
        )}
        <h2>Rejected applications</h2>
        <p className="auth-status">
          A rejected participant can&apos;t resubmit on its own. Reopening keeps the rejection on record and
          returns them to setup; they must submit again, and the new submission needs a new decision.
        </p>
        {reopenable.length === 0 ? (
          <p className="auth-hint">No rejected applications are waiting.</p>
        ) : (
          <ul className="operator-activation-queue">
            {reopenable.map((entry) => (
              <ReopenableEntry key={entry.participantId} entry={entry} />
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
