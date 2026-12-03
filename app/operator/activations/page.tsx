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
 */

import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { resolvePageSession } from "../../../src/server/account/page-session";
import {
  listActivationReviewQueue,
  type ActivationReviewQueueEntry,
} from "../../../src/server/marketplace/activation-service";
import { ActivationReviewerNotAuthorizedError } from "../../../src/server/marketplace/participant-errors";
import { ActivationDecisionControls } from "./activation-decision-controls";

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

function QueueEntry({ entry }: { entry: ActivationReviewQueueEntry }) {
  const name = entry.marketplaceName ?? "(no mName)";
  const outstanding = [...entry.approvalRefusals.map((r) => REFUSAL_LABELS[r] ?? r), ...(entry.suspended ? ["Suspended"] : [])];
  return (
    <li className="operator-activation-entry">
      <p>
        <strong className="account-mname">{name}</strong>
        {" — "}
        {entry.roles
          .filter((r) => r.role !== "BUYER")
          .map((r) => ROLE_LABELS[r.role] ?? r.role)
          .join(" + ")}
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
  try {
    queue = await listActivationReviewQueue({ reviewerAccountId: session.accountId });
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
      </div>
    </main>
  );
}
