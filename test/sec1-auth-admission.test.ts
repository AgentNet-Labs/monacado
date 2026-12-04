/**
 * SEC-1 — network and aggregate admission over the shared atomic counter.
 *
 * Pure. The shipped `redisAuthAdmission` and `AUTH_ADMISSION_POLICIES` run over
 * an in-memory backend with the same fixed-window INCR/EXPIRE semantics.
 */

import { describe, expect, it } from "vitest";
import {
  assertAuthChallengeDisabled,
  AUTH_ADMISSION_POLICIES,
  AuthAdmissionUnavailableError,
  AuthChallengeConfigurationError,
  defaultAuthAdmission,
  readContainmentMode,
  redisAuthAdmission,
} from "../src/server/security/auth-admission";
import { observeTrustedNetwork, unavailableNetwork } from "../src/server/security/trusted-network";
import { createFakeCounterBackend, TEST_NETWORK_SECRET } from "./support/auth-admission-fake";

const ON_VERCEL = { MONACADO_TRUSTED_NETWORK_SOURCE: "VERCEL", VERCEL: "1" };
const net = (ip: string) =>
  observeTrustedNetwork(
    new Headers({ "x-vercel-id": "iad1::x", "x-vercel-forwarded-for": ip, "x-forwarded-for": ip }),
    ON_VERCEL,
  );

describe("SEC-1 admission policies", () => {
  it("keeps every network window within the 1-hour ephemeral bound (interim D21)", () => {
    for (const policy of Object.values(AUTH_ADMISSION_POLICIES)) {
      expect(policy.network.windowSeconds).toBeLessThanOrEqual(3600);
      if (policy.aggregate !== null) expect(policy.aggregate.windowSeconds).toBeLessThanOrEqual(3600);
    }
  });

  it("gives sign-in no aggregate cap, so nobody can lock the operator out globally", () => {
    expect(AUTH_ADMISSION_POLICIES.SIGN_IN.aggregate).toBeNull();
  });

  it("uses key prefixes disjoint from the per-email throttles", () => {
    for (const policy of Object.values(AUTH_ADMISSION_POLICIES)) {
      expect(policy.network.keyPrefix).not.toMatch(/credential/);
      expect(policy.network.keyPrefix.startsWith("monacado:net:")).toBe(true);
    }
  });
});

describe("SEC-1 admission — distributed abuse", () => {
  it("throttles one network cycling through different addresses (the incident's shape)", async () => {
    const backend = createFakeCounterBackend();
    const admission = redisAuthAdmission(backend, TEST_NETWORK_SECRET);
    const attacker = net("203.0.113.7");
    const outcomes = [];
    for (let i = 0; i < 5; i += 1) outcomes.push(await admission.admit("SIGN_UP", attacker));
    expect(outcomes.map((o) => o.admitted)).toEqual([true, true, true, false, false]);
    expect(outcomes[3]).toMatchObject({ admitted: false, scope: "NETWORK" });
    expect((outcomes[3] as { retryAfterSeconds?: number }).retryAfterSeconds).toBe(3600);
    /* Another network is unaffected. */
    expect(await admission.admit("SIGN_UP", net("198.51.100.20"))).toEqual({ admitted: true });
  });

  it("caps the aggregate across many networks (rotating IPs)", async () => {
    const backend = createFakeCounterBackend();
    const admission = redisAuthAdmission(backend, TEST_NETWORK_SECRET);
    const limit = AUTH_ADMISSION_POLICIES.SIGN_UP.aggregate!.limit;
    for (let i = 0; i < limit; i += 1) {
      expect((await admission.admit("SIGN_UP", net(`192.0.2.${i + 1}`))).admitted).toBe(true);
    }
    expect(await admission.admit("SIGN_UP", net("192.0.2.200"))).toMatchObject({ admitted: false, scope: "AGGREGATE" });
    /* The window recovers. */
    backend.advanceSeconds(3600);
    expect((await admission.admit("SIGN_UP", net("192.0.2.201"))).admitted).toBe(true);
  });

  it("does not let a network over its own budget spend the shared aggregate", async () => {
    const backend = createFakeCounterBackend();
    const admission = redisAuthAdmission(backend, TEST_NETWORK_SECRET);
    for (let i = 0; i < 10; i += 1) await admission.admit("PASSWORD_RESET_REQUEST", net("203.0.113.9"));
    expect(backend.countOf("monacado:agg:pwreset")).toBe(AUTH_ADMISSION_POLICIES.PASSWORD_RESET_REQUEST.network.limit);
  });

  it("puts every untrusted request into ONE shared bucket — forged headers gain nothing", async () => {
    const backend = createFakeCounterBackend();
    const admission = redisAuthAdmission(backend, TEST_NETWORK_SECRET);
    const forged = (ip: string) =>
      observeTrustedNetwork(new Headers({ "x-vercel-id": "x", "x-vercel-forwarded-for": ip }), {});
    const results = [];
    for (let i = 0; i < 4; i += 1) results.push((await admission.admit("SIGN_UP", forged(`10.0.0.${i}`))).admitted);
    expect(results).toEqual([true, true, true, false]);
    expect((await admission.admit("SIGN_UP", unavailableNetwork("HEADER_INVALID"))).admitted).toBe(false);
  });

  it("never puts an address in a Redis key", async () => {
    const backend = createFakeCounterBackend();
    const admission = redisAuthAdmission(backend, TEST_NETWORK_SECRET);
    await admission.admit("SIGN_IN", net("203.0.113.77"));
    await admission.admit("SIGN_UP", net("2001:db8::77"));
    for (const key of backend.keys()) {
      expect(key).not.toMatch(/203\.0\.113|2001|db8/);
    }
  });
});

describe("SEC-1 admission — fail closed", () => {
  it("throws (route answers 503) when Redis does not answer", async () => {
    const backend = createFakeCounterBackend();
    backend.breakBackend();
    await expect(redisAuthAdmission(backend, TEST_NETWORK_SECRET).admit("SIGN_UP", net("203.0.113.7"))).rejects.toBeInstanceOf(
      AuthAdmissionUnavailableError,
    );
  });

  it("throws when the backend answers malformed", async () => {
    const admission = redisAuthAdmission({ eval: async () => "OK", del: async () => 0 }, TEST_NETWORK_SECRET);
    await expect(admission.admit("SIGN_IN", net("203.0.113.7"))).rejects.toBeInstanceOf(AuthAdmissionUnavailableError);
  });

  it("refuses to build without the dedicated secret or Redis configuration", () => {
    expect(() => defaultAuthAdmission({})).toThrow(AuthAdmissionUnavailableError);
    expect(() =>
      defaultAuthAdmission({ MONACADO_NETWORK_PSEUDONYM_SECRET: "s".repeat(40) }),
    ).toThrow(AuthAdmissionUnavailableError);
  });
});

describe("SEC-1 containment switches and challenge seam", () => {
  it("is OPEN only when unset or exactly OPEN; anything else contains", () => {
    expect(readContainmentMode("SIGN_UP", {})).toBe("OPEN");
    expect(readContainmentMode("SIGN_UP", { MONACADO_SIGN_UP_MODE: "OPEN" })).toBe("OPEN");
    expect(readContainmentMode("SIGN_UP", { MONACADO_SIGN_UP_MODE: "CLOSED" })).toBe("CLOSED");
    expect(readContainmentMode("SIGN_UP", { MONACADO_SIGN_UP_MODE: "open" })).toBe("CLOSED");
    expect(readContainmentMode("PASSWORD_RESET_REQUEST", { MONACADO_PASSWORD_RESET_REQUEST_MODE: "yes" })).toBe("CLOSED");
  });

  it("accepts only OFF for the challenge mode until a provider is approved", () => {
    expect(() => assertAuthChallengeDisabled({})).not.toThrow();
    expect(() => assertAuthChallengeDisabled({ MONACADO_AUTH_CHALLENGE_MODE: "OFF" })).not.toThrow();
    expect(() => assertAuthChallengeDisabled({ MONACADO_AUTH_CHALLENGE_MODE: "TURNSTILE" })).toThrow(
      AuthChallengeConfigurationError,
    );
  });
});
