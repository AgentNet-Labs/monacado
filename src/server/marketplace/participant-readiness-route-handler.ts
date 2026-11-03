/**
 * The participant's own activation-prerequisite routes (Phase 1.46A).
 *
 *   POST /api/participant/profile                         `{ sections: { identity?: boolean, … } }`
 *   POST /api/participant/policy-acceptance               `{ policyVersion, contentHash }`
 *   POST /api/participant/support-contact/verification    `{}`
 *   POST /api/participant/activation                      `{}`
 *
 * Same shape as every session-bound route here: origin, then session, then a
 * strict body, then `participant-readiness-service`, then a bounded mapping. No
 * body names a participant or an account — the session decides both — so there
 * is nothing in a request that could act for someone else.
 *
 * | Status | Code                                  | When |
 * |--------|---------------------------------------|------|
 * | 200    | —                                     | done; the act's outcome |
 * | 400    | `INVALID_PARTICIPANT_READINESS_REQUEST` | non-JSON or a body outside the strict shape |
 * | 401    | `UNAUTHENTICATED`                     | no session |
 * | 403    | `CROSS_ORIGIN_REQUEST_REFUSED`        | foreign origin |
 * | 409    | `PARTICIPANT_READINESS_REFUSED`       | refused; `reason` is a closed code |
 * | 409    | `ACTIVATION_SUBMISSION_REFUSED`       | submission refused; `reasons` are closed codes |
 * | 503    | `PARTICIPANT_READINESS_UNAVAILABLE`   | an operator configuration is missing, or a failure |
 */

import "../server-only";
import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import {
  AcceptMarketplacePolicyRequest,
  AssertProfileSectionsRequest,
  EmptyParticipantRequest,
} from "../../contracts/marketplace/participant-readiness";
import { resolveActingAccount, type ActingAccount } from "../account/acting-participant-boundary";
import { normalizeOrigin } from "../payments/checkout-runtime-config";
import { getPrisma } from "../db/client";
import {
  acceptOwnMarketplacePolicyAs,
  assertOwnProfileSectionsAs,
  requestOwnSupportContactVerificationAs,
  submitOwnActivationAs,
} from "./participant-readiness-service";
import { ParticipantReadinessRefusedError } from "./participant-readiness-errors";
import {
  ActivationAlreadyDecidedError,
  ActivationPrerequisitesNotMetError,
  InvalidParticipantTransitionError,
} from "./participant-errors";

type Db = ReturnType<typeof getPrisma>;

export const PARTICIPANT_READINESS_ROUTE_ERROR_CODES = {
  unauthenticated: "UNAUTHENTICATED",
  crossOrigin: "CROSS_ORIGIN_REQUEST_REFUSED",
  invalidRequest: "INVALID_PARTICIPANT_READINESS_REQUEST",
  refused: "PARTICIPANT_READINESS_REFUSED",
  submissionRefused: "ACTIVATION_SUBMISSION_REFUSED",
  unavailable: "PARTICIPANT_READINESS_UNAVAILABLE",
} as const;

export const PARTICIPANT_READINESS_ROUTE_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
});

export const PARTICIPANT_READINESS_ACTIONS = [
  "profile",
  "policy-acceptance",
  "support-contact-verification",
  "activation",
] as const;
export type ParticipantReadinessAction = (typeof PARTICIPANT_READINESS_ACTIONS)[number];

export interface ParticipantReadinessRouteRequest {
  contentType: string | null;
  originHeader: string | null;
  cookieHeader: string | null;
  rawBody: string;
}

export interface ParticipantReadinessRouteResult {
  status: number;
  body: Record<string, unknown>;
  headers: Readonly<Record<string, string>>;
}

export interface ParticipantReadinessRouteDeps {
  db?: Db;
  now?: () => string;
  appOrigin?: string | undefined;
  /** For the verification request: the mail seam and link origin, injectable for tests. */
  verification?: { port?: import("../../contracts/marketplace/notification-delivery").MailPort; origin?: string };
}

function refuse(status: number, code: string, extra: Record<string, unknown> = {}): ParticipantReadinessRouteResult {
  return { status, body: { error: code, ...extra }, headers: PARTICIPANT_READINESS_ROUTE_HEADERS };
}

function ok(body: Record<string, unknown>): ParticipantReadinessRouteResult {
  return { status: 200, body, headers: PARTICIPANT_READINESS_ROUTE_HEADERS };
}

function originAcceptable(originHeader: string | null, appOrigin: string | undefined): boolean {
  if (originHeader === null || originHeader === "" || originHeader === "null") return true;
  const configured = normalizeOrigin(appOrigin ?? "");
  if (configured === undefined) return false;
  return normalizeOrigin(originHeader) === configured;
}

function parseBody<T extends z.ZodType>(schema: T, contentType: string | null, rawBody: string): z.infer<T> | undefined {
  const type = (contentType ?? "").split(";")[0]!.trim().toLowerCase();
  if (type !== "application/json") return undefined;
  try {
    const parsed = schema.safeParse(JSON.parse(rawBody));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

async function perform(
  action: ParticipantReadinessAction,
  actor: ActingAccount,
  request: ParticipantReadinessRouteRequest,
  now: string,
  deps: ParticipantReadinessRouteDeps,
): Promise<ParticipantReadinessRouteResult> {
  const codes = PARTICIPANT_READINESS_ROUTE_ERROR_CODES;
  const service = { ...(deps.db !== undefined ? { db: deps.db } : {}) };
  switch (action) {
    case "profile": {
      const body = parseBody(AssertProfileSectionsRequest, request.contentType, request.rawBody);
      if (body === undefined) return refuse(400, codes.invalidRequest);
      const result = await assertOwnProfileSectionsAs(actor, { sections: body.sections, now }, service);
      return ok({ participantStatus: result.participantStatus, completeness: result.completeness });
    }
    case "policy-acceptance": {
      const body = parseBody(AcceptMarketplacePolicyRequest, request.contentType, request.rawBody);
      if (body === undefined) return refuse(400, codes.invalidRequest);
      const result = await acceptOwnMarketplacePolicyAs(actor, { ...body, now }, service);
      return ok({
        policyVersion: result.policyVersion,
        audiences: result.acceptances.map((a) => a.audience),
        participantStatus: result.participantStatus,
      });
    }
    case "support-contact-verification": {
      if (parseBody(EmptyParticipantRequest, request.contentType, request.rawBody) === undefined) {
        return refuse(400, codes.invalidRequest);
      }
      const result = await requestOwnSupportContactVerificationAs(actor, { now }, deps.verification?.port, {
        ...service,
        ...(deps.verification?.origin !== undefined ? { origin: deps.verification.origin } : {}),
      });
      return ok({ requested: true, deliveryStatus: result.deliveryStatus });
    }
    case "activation": {
      if (parseBody(EmptyParticipantRequest, request.contentType, request.rawBody) === undefined) {
        return refuse(400, codes.invalidRequest);
      }
      const result = await submitOwnActivationAs(actor, { now }, service);
      return ok({ participantStatus: result.participantStatus });
    }
  }
}

export async function handleParticipantReadinessRequest(
  action: ParticipantReadinessAction,
  request: ParticipantReadinessRouteRequest,
  deps: ParticipantReadinessRouteDeps = {},
): Promise<ParticipantReadinessRouteResult> {
  const codes = PARTICIPANT_READINESS_ROUTE_ERROR_CODES;
  const appOrigin = deps.appOrigin ?? process.env.MONACADO_APP_ORIGIN;
  if (!originAcceptable(request.originHeader, appOrigin)) return refuse(403, codes.crossOrigin);

  const now = (deps.now ?? (() => new Date().toISOString()))();
  const resolution = await resolveActingAccount(
    { cookieHeader: request.cookieHeader, now },
    { ...(deps.db !== undefined ? { db: deps.db as Db | Prisma.TransactionClient } : {}) },
  );
  if (resolution.outcome !== "AUTHENTICATED") return refuse(401, codes.unauthenticated);

  try {
    return await perform(action, resolution.actor, request, now, deps);
  } catch (error) {
    if (error instanceof ParticipantReadinessRefusedError) {
      return refuse(409, codes.refused, { reason: error.code });
    }
    if (error instanceof ActivationPrerequisitesNotMetError) {
      return refuse(409, codes.submissionRefused, { reasons: [...error.refusalCodes] });
    }
    if (error instanceof ActivationAlreadyDecidedError || error instanceof InvalidParticipantTransitionError) {
      return refuse(409, codes.submissionRefused, { reasons: ["ACTIVATION_ALREADY_SUBMITTED"] });
    }
    return refuse(503, codes.unavailable);
  }
}
