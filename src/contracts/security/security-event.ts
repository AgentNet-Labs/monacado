/**
 * Authentication security event vocabulary (SEC-1).
 *
 * Closed lists. A `SecurityEvent` row carries only these codes — never free
 * text, a provider message, an address, or a credential — so the table cannot
 * accumulate personal data beyond the pseudonyms the interim D21 ruling permits.
 */

import { z } from "zod";

export const SECURITY_EVENT_ACTIONS = [
  "SIGN_UP",
  "SIGN_IN",
  "PASSWORD_RESET_REQUEST",
  "PASSWORD_RESET_COMPLETE",
  "EMAIL_VERIFICATION_CONFIRM",
] as const;
export const SecurityEventAction = z.enum(SECURITY_EVENT_ACTIONS);
export type SecurityEventAction = z.infer<typeof SecurityEventAction>;

export const SECURITY_EVENT_OUTCOMES = [
  /** Accepted for processing; the caller got the uniform success answer. */
  "ACCEPTED",
  /** Authenticated, reset, or verified. */
  "SUCCEEDED",
  /** Wrong credentials, invalid link, invalid password. */
  "FAILED",
  /** A rate limit refused it. */
  "THROTTLED",
  /** A containment switch refused it. */
  "CONTAINED",
  /** A dependency (Redis, configuration, database) could not answer. */
  "UNAVAILABLE",
  /** Refused for transport or shape (origin, content type, body). */
  "REFUSED",
] as const;
export const SecurityEventOutcome = z.enum(SECURITY_EVENT_OUTCOMES);
export type SecurityEventOutcome = z.infer<typeof SecurityEventOutcome>;

export const SECURITY_EVENT_REASONS = [
  "CROSS_ORIGIN",
  "INVALID_REQUEST",
  "CONTAINMENT_ACTIVE",
  "CHALLENGE_MISCONFIGURED",
  "ADMISSION_UNAVAILABLE",
  "NETWORK_LIMIT",
  "AGGREGATE_LIMIT",
  "IDENTIFIER_LIMIT",
  "IDENTIFIER_THROTTLE_UNAVAILABLE",
  "INVALID_CREDENTIALS",
  "ACCOUNT_CREATED",
  "ADDRESS_ALREADY_REGISTERED",
  "INVALID_ACCOUNT_INPUT",
  "PERSISTENCE_FAULT",
  "RESET_ISSUED",
  "RESET_WITHHELD_NEW_UNVERIFIED",
  "NO_ELIGIBLE_ACCOUNT",
  "LINK_INVALID",
  "LINK_ALREADY_USED",
  "INVALID_PASSWORD",
  "VERIFIED",
  /* Network eligibility denials (SEC-1; specific in the record, neutral in public). */
  "NETWORK_EVIDENCE_UNAVAILABLE",
  "COUNTRY_EVIDENCE_MISSING",
  "COUNTRY_NOT_ELIGIBLE",
  "ANONYMIZER_EVIDENCE_UNAVAILABLE",
  "ANONYMIZER_DETECTED",
] as const;
export const SecurityEventReason = z.enum(SECURITY_EVENT_REASONS);
export type SecurityEventReason = z.infer<typeof SecurityEventReason>;

/** What a route reports. The recorder adds time, network evidence, and policy version. */
export interface SecurityEventReport {
  action: SecurityEventAction;
  outcome: SecurityEventOutcome;
  reason: SecurityEventReason | null;
  /** The opaque account id, ONLY where the request itself established it. */
  accountRef?: string | null;
  /** The submitted address. Hashed by the recorder; never stored. */
  subjectEmail?: string | null;
}

/** Interim D21 ruling: 90 days. */
export const SECURITY_EVENT_RETENTION_DAYS = 90;

export const SECURITY_EVENT_AUDIT_KINDS = ["PURGE", "READ"] as const;
