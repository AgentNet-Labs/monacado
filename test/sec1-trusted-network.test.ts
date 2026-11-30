/**
 * SEC-1 — trusted client network observation and pseudonymisation.
 *
 * Pure. NO DATABASE, NO NETWORK, NO REDIS.
 *
 * The property that matters most here: an IP header is trusted ONLY when the
 * deployment declares Vercel as the source AND the runtime is Vercel AND the
 * platform's headers agree. A forged header in any other situation yields an
 * UNAVAILABLE observation — which callers bucket together, never exempt.
 */

import { describe, expect, it } from "vitest";
import {
  ipv6Prefix64,
  keyedPseudonym,
  networkPseudonym,
  NetworkPseudonymConfigurationError,
  observeTrustedNetwork,
  resolveNetworkPseudonymSecret,
} from "../src/server/security/trusted-network";

const headers = (h: Record<string, string>) => new Headers(h);
const ON_VERCEL = { MONACADO_TRUSTED_NETWORK_SOURCE: "VERCEL", VERCEL: "1" };
const PLATFORM = {
  "x-vercel-id": "iad1::abcde-1234",
  "x-vercel-forwarded-for": "203.0.113.7",
  "x-forwarded-for": "203.0.113.7",
  "x-real-ip": "203.0.113.7",
  "x-vercel-ip-country": "US",
};

describe("SEC-1 trusted network — what is trusted", () => {
  it("trusts Vercel's platform headers on Vercel when configured", () => {
    const n = observeTrustedNetwork(headers(PLATFORM), ON_VERCEL);
    expect(n).toMatchObject({
      source: "VERCEL_EDGE",
      ip: "203.0.113.7",
      ipVersion: 4,
      networkKey: "203.0.113.7",
      country: "US",
      unavailableReason: null,
    });
  });

  it("trusts nothing unless the source is explicitly configured (forged headers locally)", () => {
    expect(observeTrustedNetwork(headers(PLATFORM), { VERCEL: "1" })).toMatchObject({
      source: "UNAVAILABLE",
      ip: null,
      unavailableReason: "SOURCE_NOT_CONFIGURED",
    });
  });

  it("trusts nothing off Vercel even when configured — the header is then client-typed", () => {
    expect(
      observeTrustedNetwork(headers(PLATFORM), { MONACADO_TRUSTED_NETWORK_SOURCE: "VERCEL" }),
    ).toMatchObject({ source: "UNAVAILABLE", unavailableReason: "NOT_ON_VERCEL" });
  });

  it("refuses an address list, garbage, or a missing address rather than choosing one", () => {
    for (const [value, reason] of [
      ["198.51.100.1, 203.0.113.7", "HEADER_INVALID"],
      ["not-an-ip", "HEADER_INVALID"],
      ["", "HEADER_MISSING"],
    ] as const) {
      const n = observeTrustedNetwork(headers({ ...PLATFORM, "x-vercel-forwarded-for": value }), ON_VERCEL);
      expect(n.source).toBe("UNAVAILABLE");
      expect(n.unavailableReason).toBe(reason);
    }
  });

  it("treats disagreeing platform headers as untrustworthy (forged x-forwarded-for / x-real-ip)", () => {
    for (const forged of [{ "x-forwarded-for": "1.2.3.4" }, { "x-real-ip": "1.2.3.4" }]) {
      const n = observeTrustedNetwork(headers({ ...PLATFORM, ...forged }), ON_VERCEL);
      expect(n).toMatchObject({ source: "UNAVAILABLE", unavailableReason: "HEADER_INCONSISTENT" });
    }
  });

  it("requires the platform request id", () => {
    const { "x-vercel-id": _drop, ...rest } = PLATFORM;
    expect(observeTrustedNetwork(headers(rest), ON_VERCEL).unavailableReason).toBe("HEADER_MISSING");
  });

  it("aggregates IPv6 by /64 so rotating within one subscriber prefix shares a bucket", () => {
    const a = observeTrustedNetwork(
      headers({ ...PLATFORM, "x-vercel-forwarded-for": "2001:db8:1:2::1", "x-forwarded-for": "2001:db8:1:2::1", "x-real-ip": "2001:db8:1:2::1" }),
      ON_VERCEL,
    );
    const b = observeTrustedNetwork(
      headers({ ...PLATFORM, "x-vercel-forwarded-for": "2001:db8:1:2:ffff::9", "x-forwarded-for": "2001:db8:1:2:ffff::9", "x-real-ip": "2001:db8:1:2:ffff::9" }),
      ON_VERCEL,
    );
    expect(a.networkKey).toBe("2001:0db8:0001:0002::/64");
    expect(b.networkKey).toBe(a.networkKey);
    expect(ipv6Prefix64("::1")).toBe("0000:0000:0000:0000::/64");
    expect(ipv6Prefix64("::ffff:192.0.2.1")).toBe("0000:0000:0000:0000::/64");
  });

  it("ignores a malformed country instead of recording it", () => {
    expect(observeTrustedNetwork(headers({ ...PLATFORM, "x-vercel-ip-country": "USA" }), ON_VERCEL).country).toBeNull();
  });
});

describe("SEC-1 trusted network — anonymizer classification", () => {
  it("is NOT_EVALUATED unless the operator attests Vercel's WAF source header is available", () => {
    const n = observeTrustedNetwork(headers({ ...PLATFORM, "x-vercel-waf-source": "vpn" }), ON_VERCEL);
    expect(n.anonymizer).toMatchObject({ status: "NOT_EVALUATED", vpn: null, tor: null, proxy: null });
  });

  it("reads the documented vocabulary when attested", () => {
    const n = observeTrustedNetwork(
      headers({ ...PLATFORM, "x-vercel-waf-source": "vpn, res-proxy" }),
      { ...ON_VERCEL, MONACADO_VERCEL_WAF_SOURCE_AVAILABLE: "true" },
    );
    expect(n.anonymizer).toEqual({
      status: "EVALUATED",
      source: "VERCEL_WAF_SOURCE",
      tor: false,
      vpn: true,
      proxy: false,
      residentialProxy: true,
      abuse: false,
    });
  });
});

describe("SEC-1 pseudonymisation (interim D21 ruling)", () => {
  const SECRET = "n".repeat(40);

  it("requires a dedicated secret, distinct from the sign-in throttle secret", () => {
    expect(() => resolveNetworkPseudonymSecret({})).toThrow(NetworkPseudonymConfigurationError);
    expect(() => resolveNetworkPseudonymSecret({ MONACADO_NETWORK_PSEUDONYM_SECRET: "short" })).toThrow(
      NetworkPseudonymConfigurationError,
    );
    expect(() =>
      resolveNetworkPseudonymSecret({ MONACADO_NETWORK_PSEUDONYM_SECRET: SECRET, MONACADO_SIGN_IN_THROTTLE_SECRET: SECRET }),
    ).toThrow(/must differ/);
    expect(resolveNetworkPseudonymSecret({ MONACADO_NETWORK_PSEUDONYM_SECRET: SECRET })).toBe(SECRET);
  });

  it("never contains the address, and is domain-separated", () => {
    const n = observeTrustedNetwork(headers(PLATFORM), ON_VERCEL);
    const p = networkPseudonym(n, SECRET)!;
    expect(p).toMatch(/^[0-9a-f]{64}$/);
    expect(p).not.toContain("203.0.113.7");
    expect(keyedPseudonym(SECRET, "a", "x")).not.toBe(keyedPseudonym(SECRET, "b", "x"));
    expect(networkPseudonym(observeTrustedNetwork(headers(PLATFORM), {}), SECRET)).toBeNull();
  });
});
