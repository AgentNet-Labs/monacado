/**
 * `POST /api/internal/participants/{participantId}/activation-decision` — a
 * Monacado operator decides one submitted participant activation (Phase 1.46A,
 * Participant Activation Completion: the operator review UI).
 *
 * ```json
 * { "decision": "APPROVED", "reasonCode": "PREREQUISITES_SATISFIED" }
 * ```
 *
 * A STAFF route, shaped like the Product tax-classification route: origin,
 * session, strict body, then the existing domain decision, then a bounded error
 * mapping. It adds no rule of its own. `decideParticipantActivation` is the one
 * decision path — the CLI (`operator:activation-decide`) and this route both
 * call it, so the entitlement check, self-review refusal, suspension refusal,
 * prerequisite evaluation, reason coherence, and the single-claim concurrency
 * guard are the same on both.
 *
 * ## The body names only the decision
 *
 * The reviewer is the session's account — never a body field — so the
 * authorization principal and the audit actor (`decidedByActorId`) are one
 * identity. The instant is the server's. Strict: `reviewerAccountId`,
 * `decidedAt`, a status, or anything else is a 400.
 *
 * ## Refusals
 *
 * | Status | `error`                                  | When                                                  |
 * | ------ | ---------------------------------------- | ----------------------------------------------------- |
 * | 403    | `CROSS_ORIGIN_REQUEST_REFUSED`           | a foreign origin                                      |
 * | 401    | `UNAUTHENTICATED`                        | no session                                            |
 * | 400    | `INVALID_ACTIVATION_DECISION`            | malformed body, unknown decision or reason, or a reason incoherent with the decision (incl. the retired provider reasons) |
 * | 403    | `ACTIVATION_REVIEW_NOT_AUTHORIZED`       | no `activation:review` grant — answered before any participant lookup |
 * | 404    | `PARTICIPANT_NOT_AVAILABLE`              | no such participant                                   |
 * | 403    | `ACTIVATION_SELF_REVIEW`                 | the participant is the reviewer's own                 |
 * | 409    | `ACTIVATION_NOT_SUBMITTED`               | nothing is awaiting a decision                        |
 * | 409    | `ACTIVATION_ALREADY_DECIDED`             | a concurrent decision claimed it first                |
 * | 409    | `ACTIVATION_PREREQUISITES_NOT_MET` + `reasons` | an approval with outstanding prerequisites      |
 * | 409    | `PARTICIPANT_SUSPENDED`                  | an approval of a suspended participant                |
 * | 503    | `ACTIVATION_DECISION_UNAVAILABLE`        | anything unexpected                                   |
 */

import "../server-only";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { resolveActingAccount } from "../account/acting-participant-boundary";
import { normalizeOrigin } from "../payments/checkout-runtime-config";
import { getPrisma } from "../db/client";
import { decideParticipantActivation, reopenParticipantActivation } from "./activation-service";
import {
  ActivationAlreadyDecidedError,
  ActivationAlreadyReopenedError,
  ActivationNotReopenableError,
  ActivationNotSubmittedError,
  ActivationPrerequisitesNotMetError,
  ActivationReviewerNotAuthorizedError,
  ActivationSelfReviewNotPermittedError,
  IncoherentActivationDecisionError,
  InvalidParticipantInputError,
  ParticipantNotFoundError,
  ParticipantSuspendedError,
} from "./participant-errors";

type Db = ReturnType<typeof getPrisma>;

export const ACTIVATION_DECISION_ROUTE_ERROR_CODES = {
  crossOrigin: "CROSS_ORIGIN_REQUEST_REFUSED",
  unauthenticated: "UNAUTHENTICATED",
  invalidRequest: "INVALID_ACTIVATION_DECISION",
  notAuthorized: "ACTIVATION_REVIEW_NOT_AUTHORIZED",
  notAvailable: "PARTICIPANT_NOT_AVAILABLE",
  selfReview: "ACTIVATION_SELF_REVIEW",
  notSubmitted: "ACTIVATION_NOT_SUBMITTED",
  alreadyDecided: "ACTIVATION_ALREADY_DECIDED",
  prerequisites: "ACTIVATION_PREREQUISITES_NOT_MET",
  suspended: "PARTICIPANT_SUSPENDED",
  unavailable: "ACTIVATION_DECISION_UNAVAILABLE",
} as const;

export const ACTIVATION_DECISION_ROUTE_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
});

export interface ActivationDecisionRouteResult {
  status: number;
  body: Record<string, unknown>;
  headers: Readonly<Record<string, string>>;
}

export interface ActivationDecisionRouteRequest {
  /** The `{participantId}` path segment, exactly as routed (URL-decoded). */
  participantId: string;
  contentType: string | null;
  originHeader: string | null;
  cookieHeader: string | null;
  rawBody: string;
}

export interface ActivationDecisionRouteDeps {
  db?: Db;
  now?: () => string;
  appOrigin?: string | undefined;
}

const DecisionRequest = z.strictObject({
  /** Membership and coherence are the domain's to check. */
  decision: z.string().max(32),
  reasonCode: z.string().max(48),
});

function refuse(status: number, code: string, extra: Record<string, unknown> = {}): ActivationDecisionRouteResult {
  return { status, body: { error: code, ...extra }, headers: ACTIVATION_DECISION_ROUTE_HEADERS };
}

/** A present origin must match; a missing one is permitted, as on the other routes. */
function originAcceptable(originHeader: string | null, appOrigin: string | undefined): boolean {
  if (originHeader === null || originHeader === "" || originHeader === "null") return true;
  const configured = normalizeOrigin(appOrigin ?? "");
  if (configured === undefined) return false;
  return normalizeOrigin(originHeader) === configured;
}

function parseBody<T extends z.ZodType>(schema: T, contentType: string | null, rawBody: string): z.infer<T> | null {
  const type = (contentType ?? "").split(";")[0]!.trim().toLowerCase();
  if (type !== "application/json") return null;
  let candidate: unknown;
  try {
    candidate = JSON.parse(rawBody);
  } catch {
    return null;
  }
  const parsed = schema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

export async function handleActivationDecisionRequest(
  request: ActivationDecisionRouteRequest,
  deps: ActivationDecisionRouteDeps = {},
): Promise<ActivationDecisionRouteResult> {
  const codes = ACTIVATION_DECISION_ROUTE_ERROR_CODES;
  const appOrigin = deps.appOrigin ?? process.env.MONACADO_APP_ORIGIN;
  if (!originAcceptable(request.originHeader, appOrigin)) return refuse(403, codes.crossOrigin);

  const now = (deps.now ?? (() => new Date().toISOString()))();
  const resolution = await resolveActingAccount(
    { cookieHeader: request.cookieHeader, now },
    { ...(deps.db !== undefined ? { db: deps.db as Db | Prisma.TransactionClient } : {}) },
  );
  if (resolution.outcome !== "AUTHENTICATED") return refuse(401, codes.unauthenticated);

  const body = parseBody(DecisionRequest, request.contentType, request.rawBody);
  if (body === null) return refuse(400, codes.invalidRequest);

  try {
    const snapshot = await decideParticipantActivation(
      {
        participantId: request.participantId,
        decision: body.decision,
        decisionReasonCode: body.reasonCode,
        reviewerAccountId: resolution.actor.accountId,
        decidedAt: now,
      },
      { ...(deps.db !== undefined ? { db: deps.db } : {}) },
    );
    return {
      status: 200,
      body: {
        participantStatus: snapshot.participantStatus,
        decision: snapshot.activation.decision,
        reasonCode: snapshot.activation.decisionReasonCode,
      },
      headers: ACTIVATION_DECISION_ROUTE_HEADERS,
    };
  } catch (error) {
    if (error instanceof InvalidParticipantInputError) return refuse(400, codes.invalidRequest);
    if (error instanceof IncoherentActivationDecisionError) return refuse(400, codes.invalidRequest);
    if (error instanceof ActivationReviewerNotAuthorizedError) return refuse(403, codes.notAuthorized);
    if (error instanceof ParticipantNotFoundError) return refuse(404, codes.notAvailable);
    if (error instanceof ActivationSelfReviewNotPermittedError) return refuse(403, codes.selfReview);
    if (error instanceof ActivationNotSubmittedError) return refuse(409, codes.notSubmitted);
    if (error instanceof ActivationAlreadyDecidedError) return refuse(409, codes.alreadyDecided);
    if (error instanceof ActivationPrerequisitesNotMetError) {
      return refuse(409, codes.prerequisites, { reasons: [...error.refusalCodes] });
    }
    if (error instanceof ParticipantSuspendedError) return refuse(409, codes.suspended);
    return refuse(503, codes.unavailable);
  }
}

// — Reopening a rejection (Phase 1.46B) —

/**
 * `POST /api/internal/participants/{participantId}/activation-reopen` — an
 * operator reopens one `REJECTED` activation so the participant can correct and
 * submit again.
 *
 * ```json
 * { "reasonCode": "CORRECTABLE_DEFICIENCY" }
 * ```
 *
 * The same staff-route discipline as the decision: origin, session, strict
 * body (`reasonCode` only — the reviewer is the session's account and the
 * instant is the server's), then `reopenParticipantActivation`, the one
 * reopening path, which checks `activation:review` before reading the
 * participant, refuses self-review, and claims the rejection at most once.
 *
 * | Status | `error`                              | When                                              |
 * | ------ | ------------------------------------ | ------------------------------------------------- |
 * | 403    | `CROSS_ORIGIN_REQUEST_REFUSED`       | a foreign origin                                  |
 * | 401    | `UNAUTHENTICATED`                    | no session                                        |
 * | 400    | `INVALID_ACTIVATION_REOPEN`          | malformed body or unknown reason code             |
 * | 403    | `ACTIVATION_REVIEW_NOT_AUTHORIZED`   | no `activation:review` grant                      |
 * | 404    | `PARTICIPANT_NOT_AVAILABLE`          | no such participant                               |
 * | 403    | `ACTIVATION_SELF_REVIEW`             | the participant is the reviewer's own             |
 * | 409    | `ACTIVATION_NOT_REOPENABLE`          | no unreopened rejection is the latest decision    |
 * | 409    | `ACTIVATION_ALREADY_REOPENED`        | an earlier or concurrent reopening claimed it     |
 * | 503    | `ACTIVATION_REOPEN_UNAVAILABLE`      | anything unexpected                               |
 */
export const ACTIVATION_REOPEN_ROUTE_ERROR_CODES = {
  crossOrigin: "CROSS_ORIGIN_REQUEST_REFUSED",
  unauthenticated: "UNAUTHENTICATED",
  invalidRequest: "INVALID_ACTIVATION_REOPEN",
  notAuthorized: "ACTIVATION_REVIEW_NOT_AUTHORIZED",
  notAvailable: "PARTICIPANT_NOT_AVAILABLE",
  selfReview: "ACTIVATION_SELF_REVIEW",
  notReopenable: "ACTIVATION_NOT_REOPENABLE",
  alreadyReopened: "ACTIVATION_ALREADY_REOPENED",
  unavailable: "ACTIVATION_REOPEN_UNAVAILABLE",
} as const;

const ReopenRequest = z.strictObject({
  /** Membership is the domain's to check. */
  reasonCode: z.string().max(48),
});

export async function handleActivationReopenRequest(
  request: ActivationDecisionRouteRequest,
  deps: ActivationDecisionRouteDeps = {},
): Promise<ActivationDecisionRouteResult> {
  const codes = ACTIVATION_REOPEN_ROUTE_ERROR_CODES;
  const appOrigin = deps.appOrigin ?? process.env.MONACADO_APP_ORIGIN;
  if (!originAcceptable(request.originHeader, appOrigin)) return refuse(403, codes.crossOrigin);

  const now = (deps.now ?? (() => new Date().toISOString()))();
  const resolution = await resolveActingAccount(
    { cookieHeader: request.cookieHeader, now },
    { ...(deps.db !== undefined ? { db: deps.db as Db | Prisma.TransactionClient } : {}) },
  );
  if (resolution.outcome !== "AUTHENTICATED") return refuse(401, codes.unauthenticated);

  const body = parseBody(ReopenRequest, request.contentType, request.rawBody);
  if (body === null) return refuse(400, codes.invalidRequest);

  try {
    const snapshot = await reopenParticipantActivation(
      {
        participantId: request.participantId,
        reasonCode: body.reasonCode,
        reviewerAccountId: resolution.actor.accountId,
        reopenedAt: now,
      },
      { ...(deps.db !== undefined ? { db: deps.db } : {}) },
    );
    return {
      status: 200,
      body: {
        participantStatus: snapshot.participantStatus,
        reopenReasonCode: snapshot.activation.reopenReasonCode,
      },
      headers: ACTIVATION_DECISION_ROUTE_HEADERS,
    };
  } catch (error) {
    if (error instanceof InvalidParticipantInputError) return refuse(400, codes.invalidRequest);
    if (error instanceof ActivationReviewerNotAuthorizedError) return refuse(403, codes.notAuthorized);
    if (error instanceof ParticipantNotFoundError) return refuse(404, codes.notAvailable);
    if (error instanceof ActivationSelfReviewNotPermittedError) return refuse(403, codes.selfReview);
    if (error instanceof ActivationNotReopenableError) return refuse(409, codes.notReopenable);
    if (error instanceof ActivationAlreadyReopenedError) return refuse(409, codes.alreadyReopened);
    return refuse(503, codes.unavailable);
  }
}
