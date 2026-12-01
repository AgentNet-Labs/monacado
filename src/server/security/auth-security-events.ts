/**
 * SEC-1 — classify an auth route's result as a security event report.
 *
 * Pure. It works from what the route already returned (status, error code) and
 * the containment switches, so the handlers need no change and the event says
 * nothing the response itself did not decide. It never distinguishes "account
 * created" from "address already registered" for sign-up, or "mailed" from
 * "withheld" for reset requests: those differences are deliberately invisible
 * at the response, and the event is recorded from the response.
 */

import type {
  SecurityEventAction,
  SecurityEventReport,
} from "../../contracts/security/security-event";
import { readContainmentMode } from "./auth-admission";
import type { Env } from "./trusted-network";
import { SecurityEventReason } from "../../contracts/security/security-event";
import { REQUEST_NOT_PERMITTED } from "./network-security-policy";

export interface ClassifiableResult {
  status: number;
  body: unknown;
  accountId?: string;
  /** SEC-1B: specific reason behind a neutral refusal; never sent to the caller. */
  securityReason?: string;
}

const MAX_SUBJECT_LENGTH = 320;

/** The submitted `email` field, or null. Hashed by the recorder; never stored. */
export function submittedEmailOf(rawBody: string): string | null {
  try {
    const parsed: unknown = JSON.parse(rawBody);
    if (typeof parsed === "object" && parsed !== null && "email" in parsed) {
      const email = (parsed as { email: unknown }).email;
      if (typeof email === "string" && email.length > 0 && email.length <= MAX_SUBJECT_LENGTH) return email;
    }
  } catch {
    /* Not JSON: no subject. */
  }
  return null;
}

const errorOf = (body: unknown): string | null =>
  typeof body === "object" && body !== null && "error" in body && typeof (body as { error: unknown }).error === "string"
    ? (body as { error: string }).error
    : null;

const outcomeOf = (body: unknown): string | null =>
  typeof body === "object" && body !== null && "outcome" in body && typeof (body as { outcome: unknown }).outcome === "string"
    ? (body as { outcome: string }).outcome
    : null;

const accountIdOf = (result: ClassifiableResult): string | null => {
  if (typeof result.accountId === "string") return result.accountId;
  const b = result.body;
  if (typeof b === "object" && b !== null && "accountId" in b && typeof (b as { accountId: unknown }).accountId === "string") {
    return (b as { accountId: string }).accountId;
  }
  return null;
};

export function classifyAuthResult(
  action: SecurityEventAction,
  result: ClassifiableResult,
  input: { subjectEmail?: string | null; env?: Env } = {},
): SecurityEventReport {
  const env = input.env ?? process.env;
  const subject = { subjectEmail: input.subjectEmail ?? null };
  const error = errorOf(result.body);
  const s = result.status;

  if (s === 403 && error === REQUEST_NOT_PERMITTED) {
    /* The handler's specific reason, carried beside the neutral answer and
       never sent. Anything outside the closed vocabulary is recorded as the
       generic evidence-unavailable code rather than as free text. */
    const parsed = SecurityEventReason.safeParse(result.securityReason);
    return {
      action,
      outcome: "REFUSED",
      reason: parsed.success ? parsed.data : "NETWORK_EVIDENCE_UNAVAILABLE",
      ...subject,
    };
  }
  if (s === 403) return { action, outcome: "REFUSED", reason: "CROSS_ORIGIN", ...subject };
  if (s === 429) return { action, outcome: "THROTTLED", reason: null, ...subject };
  if (s === 503) {
    const containable = action === "SIGN_UP" || action === "PASSWORD_RESET_REQUEST";
    if (containable && readContainmentMode(action, env) === "CLOSED") {
      return { action, outcome: "CONTAINED", reason: "CONTAINMENT_ACTIVE", ...subject };
    }
    return { action, outcome: "UNAVAILABLE", reason: null, ...subject };
  }
  if (s >= 500) return { action, outcome: "UNAVAILABLE", reason: "PERSISTENCE_FAULT", ...subject };

  switch (action) {
    case "SIGN_IN":
      if (s === 200) return { action, outcome: "SUCCEEDED", reason: null, accountRef: accountIdOf(result), ...subject };
      if (s === 401) return { action, outcome: "FAILED", reason: "INVALID_CREDENTIALS", ...subject };
      break;
    case "SIGN_UP":
    case "PASSWORD_RESET_REQUEST":
      if (s === 200) return { action, outcome: "ACCEPTED", reason: null, ...subject };
      break;
    case "PASSWORD_RESET_COMPLETE":
      if (s === 200) return { action, outcome: "SUCCEEDED", reason: null };
      if (error === "PASSWORD_RESET_LINK_INVALID") return { action, outcome: "FAILED", reason: "LINK_INVALID" };
      if (error === "INVALID_PASSWORD") return { action, outcome: "FAILED", reason: "INVALID_PASSWORD" };
      break;
    case "EMAIL_VERIFICATION_CONFIRM": {
      const o = outcomeOf(result.body);
      if (o === "VERIFIED") return { action, outcome: "SUCCEEDED", reason: "VERIFIED", accountRef: accountIdOf(result) };
      if (o === "ALREADY_USED") return { action, outcome: "FAILED", reason: "LINK_ALREADY_USED" };
      if (o === "NOT_VALID") return { action, outcome: "FAILED", reason: "LINK_INVALID" };
      break;
    }
  }
  return { action, outcome: "REFUSED", reason: "INVALID_REQUEST", ...subject };
}
