/**
 * Authentication security events (SEC-1) — SERVER ONLY.
 *
 * Records, purges, and audits `SecurityEvent` under the interim D21 ruling
 * (2026-11-30): keyed network pseudonym, no raw IP, 90-day retention, automatic
 * auditable purge, operator-only audited reads.
 *
 * ## Recording never affects the request
 *
 * Routes hand reports to a recorder that runs after the response (`after()`),
 * and the recorder swallows every fault. So event recording adds no latency a
 * caller can measure (no new enumeration signal), and a database or
 * configuration problem in the audit path never turns into a refused sign-in.
 * The cost is honest: an instance that dies between response and write loses
 * that event. Evidence is best-effort; enforcement (Redis admission) is not.
 */

import "../server-only";
import { randomBytes } from "node:crypto";
import { normalizeEmail } from "../../contracts/account/account";
import { CROCKFORD_ALPHABET } from "../../contracts/capsule/identity";
import {
  SECURITY_EVENT_RETENTION_DAYS,
  SecurityEventAction,
  SecurityEventOutcome,
  SecurityEventReason,
  type SecurityEventReport,
} from "../../contracts/security/security-event";
import { getPrisma } from "../db/client";
import { AUTH_ADMISSION_POLICY_VERSION } from "./auth-admission";
import {
  keyedPseudonym,
  networkPseudonym,
  resolveNetworkPseudonymSecret,
  type Env,
  type TrustedNetworkObservation,
} from "./trusted-network";

type Db = ReturnType<typeof getPrisma>;

const OPAQUE_BODY_LENGTH = 26;
function opaque(prefix: string): string {
  const bytes = randomBytes(OPAQUE_BODY_LENGTH);
  let out = "";
  for (let i = 0; i < OPAQUE_BODY_LENGTH; i += 1) out += CROCKFORD_ALPHABET[bytes[i]! % CROCKFORD_ALPHABET.length];
  return `${prefix}${out}`;
}

export const SUBJECT_DIGEST_DOMAIN = "monacado.security.subject.v1";

/** The row a report becomes. Exported so tests can prove what is (not) stored. */
export function buildSecurityEventRow(
  report: SecurityEventReport,
  network: TrustedNetworkObservation,
  at: string,
  secret: string | null,
  id: string,
) {
  /* Validate the vocabulary: a report outside it is dropped, never stored as text. */
  const action = SecurityEventAction.parse(report.action);
  const outcome = SecurityEventOutcome.parse(report.outcome);
  const reason = report.reason === null ? null : SecurityEventReason.parse(report.reason);
  const subject = (report.subjectEmail ?? "").trim();
  const a = network.anonymizer;
  return {
    id,
    occurredAt: new Date(at),
    action,
    outcome,
    reason,
    accountRef: report.accountRef ?? null,
    subjectDigest:
      secret !== null && subject !== "" ? keyedPseudonym(secret, SUBJECT_DIGEST_DOMAIN, normalizeEmail(subject)) : null,
    networkPseudonym: secret !== null ? networkPseudonym(network, secret) : null,
    networkSource: network.source,
    networkUnavailableReason: network.unavailableReason,
    networkCountry: network.country,
    classificationSource: a.status === "EVALUATED" ? a.source : null,
    /* Vercel's WAF source header states no confidence; none is invented. */
    classificationConfidence: null,
    anonymizerTor: a.tor,
    anonymizerVpn: a.vpn,
    anonymizerProxy: a.proxy,
    anonymizerResidential: a.residentialProxy,
    anonymizerAbuse: a.abuse,
    policyVersion: AUTH_ADMISSION_POLICY_VERSION,
    createdAt: new Date(at),
  };
}

export type SecurityEventSink = (report: SecurityEventReport) => void;

/**
 * Build the per-request sink a route passes to its handler. Each report is
 * written after the response via `defer`, and every fault is swallowed.
 */
export function securityEventSink(
  network: TrustedNetworkObservation,
  defer: (task: () => Promise<void>) => void,
  deps: { db?: Db; env?: Env; now?: () => string } = {},
): SecurityEventSink {
  return (report) => {
    defer(async () => {
      try {
        let secret: string | null = null;
        try {
          secret = resolveNetworkPseudonymSecret(deps.env ?? process.env);
        } catch {
          /* Without the dedicated secret the event is still recorded, with no
             pseudonyms — never with a raw value in their place. */
        }
        const at = (deps.now ?? (() => new Date().toISOString()))();
        await (deps.db ?? getPrisma()).securityEvent.create({
          data: buildSecurityEventRow(report, network, at, secret, opaque("mon:sevt:")),
        });
      } catch {
        /* Evidence is best-effort; see the module header. */
      }
    });
  };
}

// — Retention (interim D21 ruling: 90 days) —

export const SECURITY_EVENT_PURGE_BATCH = 5000;
export const SECURITY_EVENT_PURGE_MAX_BATCHES = 20;

export function securityEventRetentionCutoff(now: string): Date {
  return new Date(new Date(now).getTime() - SECURITY_EVENT_RETENTION_DAYS * 24 * 3600 * 1000);
}

/**
 * Delete events older than 90 days, in bounded batches, and record the run.
 *
 * SEC-1C — every batch's DELETE commits in ONE transaction with its own PURGE
 * audit row, so no deletion can ever exist without the record of it (a crash or
 * a failed audit insert rolls the batch back). A run that deletes nothing still
 * writes one audit row, so the absence of a purge is distinguishable from a
 * purge that found nothing.
 */
export async function purgeExpiredSecurityEvents(
  input: { now: string },
  deps: { db?: Db } = {},
): Promise<{ deleted: number; complete: boolean; cutoff: string }> {
  const db = deps.db ?? getPrisma();
  const cutoff = securityEventRetentionCutoff(input.now);
  const at = new Date(input.now);
  let deleted = 0;
  let complete = false;
  for (let i = 0; i < SECURITY_EVENT_PURGE_MAX_BATCHES; i += 1) {
    const n = await db.$transaction(async (tx) => {
      const count = await tx.$executeRaw`DELETE FROM SecurityEvent WHERE occurredAt < ${cutoff} ORDER BY occurredAt LIMIT ${SECURITY_EVENT_PURGE_BATCH}`;
      const last = count < SECURITY_EVENT_PURGE_BATCH;
      if (count > 0 || (i === 0 && last)) {
        await tx.securityEventAudit.create({
          data: {
            id: opaque("mon:seva:"),
            kind: "PURGE",
            actor: "SCHEDULER",
            cutoff,
            rowCount: count,
            detail: last ? "complete" : i === SECURITY_EVENT_PURGE_MAX_BATCHES - 1 ? "batch-limit-reached" : "batch",
            at,
          },
        });
      }
      return count;
    });
    deleted += n;
    if (n < SECURITY_EVENT_PURGE_BATCH) {
      complete = true;
      break;
    }
  }
  return { deleted, complete, cutoff: cutoff.toISOString() };
}

/** Record an operator read BEFORE the read happens. */
export async function auditSecurityEventRead(
  input: { actor: string; since: Date; scope: string; now: string },
  deps: { db?: Db } = {},
): Promise<void> {
  await (deps.db ?? getPrisma()).securityEventAudit.create({
    data: {
      id: opaque("mon:seva:"),
      kind: "READ",
      actor: input.actor.slice(0, 191),
      cutoff: input.since,
      rowCount: 0,
      detail: input.scope.slice(0, 191),
      at: new Date(input.now),
    },
  });
}
