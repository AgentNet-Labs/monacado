/**
 * SEC-1B — the network security policy: deny detected anonymizers, fail
 * closed on missing evidence, OFF until its evidence source is operational,
 * no country logic, forwarding headers never read as proxy evidence, and
 * machine-to-machine routes untouched.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  evaluateNetworkSecurity,
  NETWORK_SECURITY_POLICY,
  networkSecurityRefusal,
  readNetworkSecurityMode,
} from "../src/server/security/network-security-policy";
import { observeTrustedNetwork, unavailableNetwork } from "../src/server/security/trusted-network";
import { classifyAuthResult } from "../src/server/security/auth-security-events";
import { handleSignUpRequest } from "../src/server/account/sign-up-route-handler";
import { handleSignInRequest } from "../src/server/account/sign-in-route-handler";
import { handlePasswordResetRequest } from "../src/server/account/password-reset-route-handlers";
import { createFakeAuthAdmission } from "./support/auth-admission-fake";
import { createFakeSignUpThrottle } from "./support/sign-up-throttle-fake";
import { createFakeSignInThrottle } from "./support/sign-in-throttle-fake";
import { createFakeAccountDb } from "./support/fake-account-db";

const ATTESTED = { MONACADO_TRUSTED_NETWORK_SOURCE: "VERCEL", VERCEL: "1", MONACADO_VERCEL_WAF_SOURCE_AVAILABLE: "true" };
const UNATTESTED = { MONACADO_TRUSTED_NETWORK_SOURCE: "VERCEL", VERCEL: "1" };
const obs = (extra: Record<string, string> = {}, env: Record<string, string> = ATTESTED) =>
  observeTrustedNetwork(
    new Headers({ "x-vercel-id": "iad1::x", "x-vercel-forwarded-for": "203.0.113.7", "x-forwarded-for": "203.0.113.7", "x-real-ip": "203.0.113.7", ...extra }),
    env,
  );

describe("SEC-1B network security policy — decisions", () => {
  const table: Array<[string, ReturnType<typeof obs>, string | null]> = [
    ["classified, no anonymizer", obs(), null],
    ["VPN", obs({ "x-vercel-waf-source": "vpn" }), "ANONYMIZER_DETECTED"],
    ["Tor", obs({ "x-vercel-waf-source": "tor" }), "ANONYMIZER_DETECTED"],
    ["open proxy", obs({ "x-vercel-waf-source": "proxy" }), "ANONYMIZER_DETECTED"],
    ["residential proxy", obs({ "x-vercel-waf-source": "res-proxy" }), "ANONYMIZER_DETECTED"],
    ["several at once", obs({ "x-vercel-waf-source": "vpn, res-proxy" }), "ANONYMIZER_DETECTED"],
    ["classification unavailable (no attested source)", obs({}, UNATTESTED), "ANONYMIZER_EVIDENCE_UNAVAILABLE"],
    ["untrusted network", unavailableNetwork("HEADER_INCONSISTENT"), "NETWORK_EVIDENCE_UNAVAILABLE"],
  ];
  for (const [name, o, reason] of table) {
    it(name, () => {
      const d = evaluateNetworkSecurity(o);
      expect(d).toEqual(
        reason === null
          ? { decision: "ALLOW", policyVersion: NETWORK_SECURITY_POLICY.version }
          : { decision: "DENY", reason, policyVersion: NETWORK_SECURITY_POLICY.version },
      );
      expect(evaluateNetworkSecurity(o)).toEqual(d);
    });
  }

  it("never reads infrastructure forwarding headers as an end-user proxy", () => {
    const o = obs({ via: "1.1 vercel", forwarded: "for=203.0.113.7;proto=https" });
    expect(evaluateNetworkSecurity(o).decision).toBe("ALLOW");
  });

  it("is not market eligibility: country plays no part", () => {
    expect(evaluateNetworkSecurity(obs({ "x-vercel-ip-country": "FR" })).decision).toBe("ALLOW");
    expect(evaluateNetworkSecurity(obs({})).decision).toBe("ALLOW");
    const source = readFileSync("src/server/security/network-security-policy.ts", "utf8");
    expect(source).not.toMatch(/\.country\b|"US"|allowedCountries/);
  });

  it("does not deny the 'abuse' list (outside the ruling)", () => {
    expect(evaluateNetworkSecurity(obs({ "x-vercel-waf-source": "abuse" })).decision).toBe("ALLOW");
  });
});

describe("SEC-1B network security policy — activation", () => {
  it("is OFF unless set; any other value enforces", () => {
    expect(readNetworkSecurityMode({})).toBe("OFF");
    expect(readNetworkSecurityMode({ MONACADO_NETWORK_SECURITY_MODE: "OFF" })).toBe("OFF");
    expect(readNetworkSecurityMode({ MONACADO_NETWORK_SECURITY_MODE: "ENFORCE" })).toBe("ENFORCE");
    expect(readNetworkSecurityMode({ MONACADO_NETWORK_SECURITY_MODE: "off" })).toBe("ENFORCE");
  });

  it("OFF never refuses; ENFORCE without an operational source refuses (fail closed)", () => {
    expect(networkSecurityRefusal(obs({ "x-vercel-waf-source": "vpn" }), {})).toBeNull();
    expect(networkSecurityRefusal(obs({}, UNATTESTED), { MONACADO_NETWORK_SECURITY_MODE: "ENFORCE" })?.reason).toBe(
      "ANONYMIZER_EVIDENCE_UNAVAILABLE",
    );
  });
});

describe("SEC-1B network security policy — routes", () => {
  const ENFORCE = { MONACADO_NETWORK_SECURITY_MODE: "ENFORCE" };
  const base = { contentType: "application/json", originHeader: "https://m.example" };
  const vpn = obs({ "x-vercel-waf-source": "vpn" });

  it("refuses sign-up neutrally, before any budget or account work, and keeps the reason private", async () => {
    const { admission, backend } = createFakeAuthAdmission();
    const db = createFakeAccountDb();
    const r = await handleSignUpRequest(
      { ...base, rawBody: JSON.stringify({ firstName: "A", lastName: "B", email: "a@example.com", password: "correct horse battery staple" }), network: vpn },
      { db: db as never, appOrigin: "https://m.example", throttle: createFakeSignUpThrottle(), admission, env: ENFORCE },
    );
    expect(r).toMatchObject({ status: 403, body: { error: "REQUEST_NOT_PERMITTED" }, securityReason: "ANONYMIZER_DETECTED" });
    expect(JSON.stringify(r.body) + JSON.stringify(r.headers)).not.toMatch(/ANONYMIZER|vpn|proxy/i);
    expect(db.calls).toEqual([]);
    expect(backend.keys()).toEqual([]);
    expect(classifyAuthResult("SIGN_UP", r)).toMatchObject({ outcome: "REFUSED", reason: "ANONYMIZER_DETECTED" });
  });

  it("refuses sign-in and reset requests the same way", async () => {
    const { admission } = createFakeAuthAdmission();
    const signIn = await handleSignInRequest(
      { ...base, rawBody: JSON.stringify({ email: "a@example.com", password: "x".repeat(12) }), network: vpn },
      { db: createFakeAccountDb() as never, appOrigin: "https://m.example", throttle: createFakeSignInThrottle(), admission, env: ENFORCE },
    );
    const reset = await handlePasswordResetRequest(
      { ...base, rawBody: JSON.stringify({ email: "a@example.com" }), network: vpn },
      { db: createFakeAccountDb() as never, appOrigin: "https://m.example", admission, env: ENFORCE, throttle: { admitAttempt: async () => ({ throttled: false }), clear: async () => undefined } },
    );
    expect([signIn.status, reset.status]).toEqual([403, 403]);
    expect(signIn.body).toEqual(reset.body);
  });

  it("an unknown internal reason is recorded as a closed code, never as text", () => {
    expect(classifyAuthResult("SIGN_IN", { status: 403, body: { error: "REQUEST_NOT_PERMITTED" }, securityReason: "free text" }).reason).toBe(
      "NETWORK_EVIDENCE_UNAVAILABLE",
    );
  });

  it("leaves machine-to-machine routes untouched", () => {
    for (const path of [
      "app/api/internal/operations/email-dispatcher/scheduled/route.ts",
      "app/api/internal/operations/email-dispatcher/route.ts",
      "app/api/internal/operations/security-events/purge/route.ts",
      "src/server/security/security-event-purge-route-handler.ts",
      "src/server/notifications/email-dispatch-schedule-route-handler.ts",
      "src/server/notifications/email-dispatcher-route-handler.ts",
    ]) {
      expect(readFileSync(path, "utf8")).not.toMatch(/networkSecurity|network-security-policy/);
    }
  });
});
