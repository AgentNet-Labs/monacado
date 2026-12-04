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
    /* Anonymizer indicators are conditional on a source providing them. */
    expect(page).toMatch(/when an IP-intelligence source provides them/);
    /* No raw IP and no typed address — scoped to the SECURITY record. */
    expect(page).toMatch(/security record does <strong>not<\/strong> contain your\s+IP/);
    /* Pseudonyms are treated as personal data (D21). */
    expect(page).toMatch(/treat these codes as personal data/);
  });

  it("does not overstate its scope (SEC-1B ruling 6)", () => {
    const page = readFileSync("app/privacy/security/page.tsx", "utf8");
    const text = page.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
    /* Account emails ARE stored; say so. */
    expect(text).toMatch(/we store its email address/);
    expect(text).toMatch(/not our full privacy notice/);
    /* Providers DO process IP addresses and emails; say so. */
    expect(text).toMatch(/hosting provider receives every request, including your IP address/);
    expect(text).toMatch(/email provider receives your email address/);
    /* Any "does not contain" claim is about the security record only. */
    for (const m of text.matchAll(/(\S+ \S+) does not contain/g)) expect(m[1]).toBe("security record");
    expect(text).not.toMatch(/never (store|keep|process)[^.]*(email|IP)/i);
  });
});
