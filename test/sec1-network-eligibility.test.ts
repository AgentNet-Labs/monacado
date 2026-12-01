/**
 * SEC-1 — network eligibility: deterministic decisions, fail-closed evidence
 * rules, forwarding headers never treated as a proxy, OFF by default, and
 * machine-to-machine routes untouched.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  evaluateNetworkEligibility,
  networkEligibilityRefusal,
  readNetworkEligibilityMode,
  SEC1_DRAFT_NETWORK_ELIGIBILITY_POLICY as POLICY,
} from "../src/server/security/network-eligibility";
import { observeTrustedNetwork, unavailableNetwork } from "../src/server/security/trusted-network";
import { classifyAuthResult } from "../src/server/security/auth-security-events";
import { handleSignUpRequest } from "../src/server/account/sign-up-route-handler";
import { handleSignInRequest } from "../src/server/account/sign-in-route-handler";
import { handlePasswordResetRequest } from "../src/server/account/password-reset-route-handlers";
import { createFakeAuthAdmission } from "./support/auth-admission-fake";
import { createFakeSignUpThrottle } from "./support/sign-up-throttle-fake";
import { createFakeSignInThrottle } from "./support/sign-in-throttle-fake";
import { createFakeAccountDb } from "./support/fake-account-db";

const PRIORITY = { MONACADO_TRUSTED_NETWORK_SOURCE: "VERCEL", VERCEL: "1", MONACADO_VERCEL_WAF_SOURCE_AVAILABLE: "true" };
const NOT_PRIORITY = { MONACADO_TRUSTED_NETWORK_SOURCE: "VERCEL", VERCEL: "1" };
const obs = (extra: Record<string, string>, env: Record<string, string> = PRIORITY) =>
  observeTrustedNetwork(
    new Headers({ "x-vercel-id": "iad1::x", "x-vercel-forwarded-for": "203.0.113.7", "x-forwarded-for": "203.0.113.7", "x-real-ip": "203.0.113.7", ...extra }),
    env,
  );

describe("SEC-1 network eligibility — the decision table", () => {
  const cases: Array<[string, ReturnType<typeof obs>, string]> = [
    ["US, classified clean", obs({ "x-vercel-ip-country": "US" }), "ELIGIBLE"],
    ["non-US", obs({ "x-vercel-ip-country": "CA" }), "COUNTRY_NOT_ELIGIBLE"],
    ["US territory is not implied (D19)", obs({ "x-vercel-ip-country": "PR" }), "COUNTRY_NOT_ELIGIBLE"],
    ["country missing", obs({}), "COUNTRY_EVIDENCE_MISSING"],
    ["country malformed", obs({ "x-vercel-ip-country": "USA" }), "COUNTRY_EVIDENCE_MISSING"],
    ["untrusted network", unavailableNetwork("NOT_ON_VERCEL"), "NETWORK_EVIDENCE_UNAVAILABLE"],
    ["VPN", obs({ "x-vercel-ip-country": "US", "x-vercel-waf-source": "vpn" }), "ANONYMIZER_DETECTED"],
    ["Tor", obs({ "x-vercel-ip-country": "US", "x-vercel-waf-source": "tor" }), "ANONYMIZER_DETECTED"],
    ["open proxy", obs({ "x-vercel-ip-country": "US", "x-vercel-waf-source": "proxy" }), "ANONYMIZER_DETECTED"],
    ["residential proxy", obs({ "x-vercel-ip-country": "US", "x-vercel-waf-source": "res-proxy" }), "ANONYMIZER_DETECTED"],
    ["classification unavailable (not Priority)", obs({ "x-vercel-ip-country": "US" }, NOT_PRIORITY), "ANONYMIZER_EVIDENCE_UNAVAILABLE"],
    ["client-sent waf header on non-Priority is ignored", obs({ "x-vercel-ip-country": "US", "x-vercel-waf-source": "" }, NOT_PRIORITY), "ANONYMIZER_EVIDENCE_UNAVAILABLE"],
  ];
  for (const [name, o, reason] of cases) {
    it(name, () => {
      const d = evaluateNetworkEligibility(o, POLICY);
      expect(d.reason).toBe(reason);
      expect(d.decision).toBe(reason === "ELIGIBLE" ? "ALLOW" : "DENY");
      expect(d.policyVersion).toBe(POLICY.version);
      /* Deterministic: same input, same answer. */
      expect(evaluateNetworkEligibility(o, POLICY)).toEqual(d);
    });
  }

  it("does not treat infrastructure forwarding headers as an end-user proxy", () => {
    const o = obs({ "x-vercel-ip-country": "US", via: "1.1 vercel", forwarded: "for=203.0.113.7;proto=https" });
    expect(evaluateNetworkEligibility(o, POLICY)).toMatchObject({ decision: "ALLOW" });
  });

  it("records but does not deny the 'abuse' source (not in the approved rule)", () => {
    expect(evaluateNetworkEligibility(obs({ "x-vercel-ip-country": "US", "x-vercel-waf-source": "abuse" }), POLICY).decision).toBe("ALLOW");
  });
});

describe("SEC-1 network eligibility — activation", () => {
  it("is OFF unless explicitly set; any other value enforces", () => {
    expect(readNetworkEligibilityMode({})).toBe("OFF");
    expect(readNetworkEligibilityMode({ MONACADO_NETWORK_ELIGIBILITY_MODE: "OFF" })).toBe("OFF");
    expect(readNetworkEligibilityMode({ MONACADO_NETWORK_ELIGIBILITY_MODE: "ENFORCE" })).toBe("ENFORCE");
    expect(readNetworkEligibilityMode({ MONACADO_NETWORK_ELIGIBILITY_MODE: "off" })).toBe("ENFORCE");
  });

  it("OFF never refuses; ENFORCE refuses everything when classification is unavailable", () => {
    const ca = obs({ "x-vercel-ip-country": "CA" });
    expect(networkEligibilityRefusal(ca, {})).toBeNull();
    const usNoClassifier = obs({ "x-vercel-ip-country": "US" }, NOT_PRIORITY);
    expect(networkEligibilityRefusal(usNoClassifier, { MONACADO_NETWORK_ELIGIBILITY_MODE: "ENFORCE" })?.reason).toBe(
      "ANONYMIZER_EVIDENCE_UNAVAILABLE",
    );
  });
});

describe("SEC-1 network eligibility — routes", () => {
  const ENFORCE = { MONACADO_NETWORK_ELIGIBILITY_MODE: "ENFORCE" };
  const body = (o: Record<string, string>) => JSON.stringify(o);
  const base = { contentType: "application/json", originHeader: "https://m.example" };

  it("denies a non-US sign-up with a neutral 403, before any budget or account work", async () => {
    const { admission, backend } = createFakeAuthAdmission();
    const db = createFakeAccountDb();
    const r = await handleSignUpRequest(
      { ...base, rawBody: body({ firstName: "A", lastName: "B", email: "a@example.com", password: "correct horse battery staple" }), network: obs({ "x-vercel-ip-country": "DE" }) },
      { db: db as never, appOrigin: "https://m.example", throttle: createFakeSignUpThrottle(), admission, env: ENFORCE },
    );
    expect(r).toMatchObject({ status: 403, body: { error: "REQUEST_NOT_PERMITTED" } });
    expect(JSON.stringify(r.body)).not.toMatch(/country|DE|vpn|proxy/i);
    expect(db.calls).toEqual([]);
    expect(backend.keys()).toEqual([]);
  });

  it("denies sign-in and reset requests from a detected VPN; the record is specific", async () => {
    const vpn = obs({ "x-vercel-ip-country": "US", "x-vercel-waf-source": "vpn" });
    const { admission } = createFakeAuthAdmission();
    const signIn = await handleSignInRequest(
      { ...base, rawBody: body({ email: "a@example.com", password: "x".repeat(12) }), network: vpn },
      { db: createFakeAccountDb() as never, appOrigin: "https://m.example", throttle: createFakeSignInThrottle(), admission, env: ENFORCE },
    );
    expect(signIn.status).toBe(403);
    const reset = await handlePasswordResetRequest(
      { ...base, rawBody: body({ email: "a@example.com" }), network: vpn },
      { db: createFakeAccountDb() as never, appOrigin: "https://m.example", admission, env: ENFORCE, throttle: { admitAttempt: async () => ({ throttled: false }), clear: async () => undefined } },
    );
    expect(reset.status).toBe(403);
    expect(classifyAuthResult("SIGN_IN", signIn, { network: vpn })).toMatchObject({ outcome: "REFUSED", reason: "ANONYMIZER_DETECTED" });
  });

  it("leaves machine-to-machine routes untouched", () => {
    for (const path of [
      "app/api/internal/operations/email-dispatcher/scheduled/route.ts",
      "app/api/internal/operations/security-events/purge/route.ts",
      "src/server/security/security-event-purge-route-handler.ts",
      "src/server/notifications/email-dispatch-schedule-route-handler.ts",
    ]) {
      expect(readFileSync(path, "utf8")).not.toMatch(/networkEligibility|network-eligibility/);
    }
  });
});
