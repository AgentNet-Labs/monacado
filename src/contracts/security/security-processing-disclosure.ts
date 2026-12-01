/**
 * SEC-1 — the public disclosure of authentication security processing
 * (interim D21 ruling, condition "privacy disclosures updated before
 * Production activation").
 *
 * Every fact the page states is derived from, or pinned by a test against, the
 * constant that actually governs the behaviour — so the disclosure cannot drift
 * from the code. This is a factual disclosure of one processing activity; it is
 * not Monacado's privacy notice, which remains a LEGAL item in the
 * requirements register (F10, F12).
 */

import { SECURITY_EVENT_RETENTION_DAYS } from "./security-event";

export const SECURITY_PROCESSING_DISCLOSURE_PATH = "/privacy/security";
export const SECURITY_PROCESSING_DISCLOSURE_VERSION = "SEC-1-D21.2026-11-30";

/** The longest a network rate-limit counter lives (interim D21: <= 1 hour). */
export const NETWORK_COUNTER_MAX_SECONDS = 3600;

export const SECURITY_PROCESSING_DISCLOSURE = {
  version: SECURITY_PROCESSING_DISCLOSURE_VERSION,
  retentionDays: SECURITY_EVENT_RETENTION_DAYS,
  counterMaxMinutes: NETWORK_COUNTER_MAX_SECONDS / 60,
  /** Short notice shown on every authentication form. */
  formNotice:
    "To protect accounts from abuse, we process network information (such as your IP address and its approximate country) when you use this form.",
} as const;
