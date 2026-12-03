/**
 * What `/account` shows of a participant's activation prerequisites
 * (Phase 1.46A) — SERVER ONLY. Read-only.
 *
 * Each item is read from the record that owns it — the profile's section
 * markers and derived completeness, the ACTIVE Marketplace Policy and this
 * participant's acceptances of it, the support-contact resolver, the latest
 * activation — and each `can…` flag only decides which control to show. The
 * routes decide again.
 *
 * Phase 1.46A Revision: no payment-setup step. Sellers and Promoters hold no
 * provider payment account (Contract §31.7, Governance G1-14).
 *
 * No internal identifier reaches the page: the policy is named by its public
 * version and content hash, which is exactly what an acceptance must quote.
 */

import "../server-only";
import type { Prisma } from "@prisma/client";
import type { ParticipantStatus } from "../../contracts/marketplace/participant";
import {
  PARTICIPANT_PROFILE_SECTIONS,
  isDraftWritableParticipantStatus,
  type ParticipantProfileSection,
} from "../../contracts/marketplace/participant-record";
import { MONACADO_MARKETPLACE_POLICY_ID } from "../../contracts/marketplace/marketplace-policy-content";
import { profileRowToRecord } from "../marketplace/participant-mapper";
import { readActiveMarketplacePolicy } from "../policy/marketplace-policy-service";
import { outstandingAcceptanceAudiences, requiredAcceptanceAudiences } from "../policy/policy-acceptance-service";
import { hasUsableSupportContactIn } from "../policy/support-contact-service";
import { getPrisma } from "../db/client";
import { deriveActivationProgress, type ActivationProgress } from "../../contracts/marketplace/activation-progress";

type Db = ReturnType<typeof getPrisma>;

export interface AccountHomeReadiness {
  sections: Record<ParticipantProfileSection, boolean>;
  profileComplete: boolean;
  /** The ACTIVE policy, with only the sections addressed to the roles held. */
  policy: {
    policyVersion: string;
    contentHash: string;
    title: string;
    sections: Array<{ heading: string; paragraphs: string[] }>;
    accepted: boolean;
  } | null;
  supportContactVerified: boolean;
  latestActivation: { decision: string | null; reasonCode: string | null } | null;
  /** Stage, outstanding items, and whether submission is offered (Phase 1.46A completion). */
  progress: ActivationProgress;
  canEditProfile: boolean;
  canAcceptPolicy: boolean;
  canRequestVerification: boolean;
  canSubmit: boolean;
}

const ACCEPTING: readonly ParticipantStatus[] = ["DRAFT", "PROFILE_INCOMPLETE", "PROFILE_COMPLETE", "UNDER_REVIEW"];

/** `null` unless the participant holds a SELLER or PROMOTER role not revoked. */
export async function readAccountReadiness(
  db: Db | Prisma.TransactionClient,
  participant: { id: string; status: string },
  roles: ReadonlyArray<{ role: string; status: string }>,
  account: { accountEmailVerified: boolean },
): Promise<AccountHomeReadiness | null> {
  const held = roles.filter((r) => r.status !== "REVOKED").map((r) => r.role);
  const audiences = requiredAcceptanceAudiences(held);
  if (audiences.length === 0) return null;
  const status = participant.status as ParticipantStatus;

  const row = await db.participantProfile.findUnique({ where: { participantId: participant.id } });
  const profile = row === null ? null : profileRowToRecord(row);
  const sections = Object.fromEntries(
    PARTICIPANT_PROFILE_SECTIONS.map((s) => [s, profile?.markers[`${s}Complete`] ?? false]),
  ) as Record<ParticipantProfileSection, boolean>;

  let policy: AccountHomeReadiness["policy"] = null;
  try {
    const active = await readActiveMarketplacePolicy(MONACADO_MARKETPLACE_POLICY_ID, { db: db as Db });
    const outstanding = await outstandingAcceptanceAudiences(db, {
      participantId: participant.id,
      policyId: active.version.policyId,
      policyVersion: active.version.policyVersion,
      roles: held,
    });
    policy = {
      policyVersion: active.version.policyVersion,
      contentHash: active.version.contentHash,
      title: active.document.title,
      sections: active.document.sections
        .filter((s) => s.audiences.some((a) => (audiences as readonly string[]).includes(a)))
        .map((s) => ({ heading: s.heading, paragraphs: [...s.paragraphs] })),
      accepted: outstanding.length === 0,
    };
  } catch {
    policy = null;
  }

  const supportContactVerified = await hasUsableSupportContactIn(db, participant.id);
  const latest = await db.participantActivation.findFirst({
    where: { participantId: participant.id },
    orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
    select: { decision: true, decisionReasonCode: true },
  });

  const latestDecision = latest === null ? undefined : (latest.decision as "APPROVED" | "MORE_INFORMATION_REQUIRED" | "REJECTED" | null);
  const progress = deriveActivationProgress({
    participantStatus: status,
    latestDecision,
    accountEmailVerified: account.accountEmailVerified,
    checklistComplete: PARTICIPANT_PROFILE_SECTIONS.every((s) => sections[s]),
    policyAccepted: policy?.accepted === true,
    supportContactVerified,
  });

  return {
    sections,
    profileComplete: profile?.completeness === "COMPLETE",
    policy,
    supportContactVerified,
    latestActivation: latest === null ? null : { decision: latest.decision, reasonCode: latest.decisionReasonCode },
    canEditProfile: isDraftWritableParticipantStatus(status),
    canAcceptPolicy: ACCEPTING.includes(status) && policy !== null && !policy.accepted,
    canRequestVerification: !supportContactVerified && status !== "CLOSED",
    progress,
    canSubmit: progress.canSubmit,
  };
}
