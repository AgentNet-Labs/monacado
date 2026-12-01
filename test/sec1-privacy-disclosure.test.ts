/**
 * SEC-1 — the security-processing disclosure cannot drift from the behaviour
 * it describes, and is reachable from every authentication form.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  NETWORK_COUNTER_MAX_SECONDS,
  SECURITY_PROCESSING_DISCLOSURE,
  SECURITY_PROCESSING_DISCLOSURE_PATH,
} from "../src/contracts/security/security-processing-disclosure";
import { SECURITY_EVENT_RETENTION_DAYS } from "../src/contracts/security/security-event";
import { AUTH_ADMISSION_POLICIES } from "../src/server/security/auth-admission";
import { securityEventRetentionCutoff } from "../src/server/security/security-event-service";

describe("SEC-1 privacy disclosure", () => {
  it("states the retention the purge enforces (90 days)", () => {
    expect(SECURITY_PROCESSING_DISCLOSURE.retentionDays).toBe(90);
    expect(SECURITY_EVENT_RETENTION_DAYS).toBe(90);
    const now = "2027-01-01T00:00:00.000Z";
    expect(new Date(now).getTime() - securityEventRetentionCutoff(now).getTime()).toBe(90 * 86400 * 1000);
  });

  it("states a counter lifetime no shorter than any real window", () => {
    for (const p of Object.values(AUTH_ADMISSION_POLICIES)) {
      expect(p.network.windowSeconds).toBeLessThanOrEqual(NETWORK_COUNTER_MAX_SECONDS);
      if (p.aggregate) expect(p.aggregate.windowSeconds).toBeLessThanOrEqual(NETWORK_COUNTER_MAX_SECONDS);
    }
    expect(SECURITY_PROCESSING_DISCLOSURE.counterMaxMinutes).toBe(60);
  });

  it("is linked from every authentication form", () => {
    for (const page of [
      "app/sign-up/page.tsx",
      "app/sign-in/page.tsx",
      "app/forgot-password/page.tsx",
      "app/reset-password/page.tsx",
      "app/verify-account-email/page.tsx",
    ]) {
      expect(readFileSync(page, "utf8")).toMatch(/<SecurityProcessingNotice \/>/);
    }
    expect(SECURITY_PROCESSING_DISCLOSURE_PATH).toBe("/privacy/security");
    expect(readFileSync("app/privacy/security/page.tsx", "utf8")).toMatch(/retentionDays/);
  });

  it("makes no claim the code does not support", () => {
    const page = readFileSync("app/privacy/security/page.tsx", "utf8");
    /* Anonymizer indicators are conditional on the platform providing them. */
    expect(page).toMatch(/when our hosting platform provides them/);
    /* No raw IP and no typed address in the record. */
    expect(page).toMatch(/does <strong>not<\/strong> contain your IP/);
    /* Pseudonyms are treated as personal data (D21). */
    expect(page).toMatch(/treat these codes as personal data/);
  });
});
