/**
 * Trusted network observation (SEC-1) — SERVER ONLY.
 *
 * Contract §8.2: Monacado reads "the public client IP address visible to its
 * trusted application infrastructure ... An arbitrary client-supplied IP header
 * is never trusted." This module is the one place that decision is made.
 *
 * ## What is trusted, and why
 *
 * Vercel documents (docs/headers/request-headers) that it **overwrites**
 * `x-forwarded-for` and does not forward external IPs "to prevent IP spoofing",
 * and that `x-vercel-forwarded-for` and `x-real-ip` are identical to it. Those
 * headers are therefore platform evidence — but only when the request actually
 * arrived through Vercel's edge. Off Vercel (local development, a test, a
 * self-hosted run) the same header names are whatever the client typed.
 *
 * So trust is granted only when BOTH hold:
 *
 *   1. the operator has declared the source: `MONACADO_TRUSTED_NETWORK_SOURCE=VERCEL`;
 *   2. the runtime is Vercel: `VERCEL=1`, which the platform sets.
 *
 * and the request then passes a consistency check: `x-vercel-forwarded-for` must
 * be exactly one syntactically valid IP, `x-vercel-id` must be present, and every
 * other platform IP header that is present must agree with it. A disagreement is
 * not resolved by picking one — the observation becomes UNAVAILABLE.
 *
 * ## UNAVAILABLE is not a bypass
 *
 * A request without a trusted address is not "unknown, so unthrottled". Callers
 * put every such request into ONE shared bucket (`UNATTRIBUTED_NETWORK_KEY`), so
 * a misconfiguration or a header anomaly degrades to a single aggregate limit,
 * never to no limit.
 *
 * ## Network abuse evidence is not identity
 *
 * An address locates a network interface. It is used here to bound how much one
 * network can make Monacado do, and as pseudonymous evidence. It never
 * authenticates anybody, never authorizes anything, and is never a tax
 * jurisdiction (Contract §8.2, §21).
 *
 * ## Raw addresses never leave this request
 *
 * `ip` exists on the observation so the pseudonymiser can key it. Nothing
 * durable stores it: Redis keys and `SecurityEvent` rows carry an HMAC under a
 * dedicated secret (interim D21 ruling), never the address.
 */

import "../server-only";
import { createHmac } from "node:crypto";
import { isIP } from "node:net";

export type Env = Record<string, string | undefined>;

export interface HeaderReader {
  get(name: string): string | null;
}

export const NETWORK_SOURCES = ["VERCEL_EDGE", "UNAVAILABLE"] as const;
export type NetworkSource = (typeof NETWORK_SOURCES)[number];

export const NETWORK_UNAVAILABLE_REASONS = [
  "SOURCE_NOT_CONFIGURED",
  "NOT_ON_VERCEL",
  "HEADER_MISSING",
  "HEADER_INVALID",
  "HEADER_INCONSISTENT",
] as const;
export type NetworkUnavailableReason = (typeof NETWORK_UNAVAILABLE_REASONS)[number];

/**
 * Vercel's traffic-source classification (`x-vercel-waf-source`). Documented as
 * set ONLY for Priority projects, and stripped from client requests. Its absence
 * is ambiguous — "no classification" and "not a Priority project" look the same —
 * so it is read only when the operator attests availability.
 */
export const WAF_SOURCE_VALUES = ["tor", "vpn", "proxy", "res-proxy", "abuse"] as const;
export type WafSourceValue = (typeof WAF_SOURCE_VALUES)[number];

export interface AnonymizerClassification {
  /** NOT_EVALUATED when no trusted classifier is available for this request. */
  status: "EVALUATED" | "NOT_EVALUATED";
  /** Which classifier answered. Null when NOT_EVALUATED. */
  source: "VERCEL_WAF_SOURCE" | null;
  tor: boolean | null;
  vpn: boolean | null;
  proxy: boolean | null;
  residentialProxy: boolean | null;
  abuse: boolean | null;
}

export interface TrustedNetworkObservation {
  source: NetworkSource;
  /** Present only while the request is in flight. NEVER persisted. */
  ip: string | null;
  ipVersion: 4 | 6 | null;
  /**
   * The aggregation identity: the full address for IPv4, the /64 prefix for
   * IPv6 (one subscriber routinely holds a whole /64, so a per-address IPv6
   * counter is trivially rotated). Null when UNAVAILABLE.
   */
  networkKey: string | null;
  /** ISO 3166-1 alpha-2 from `x-vercel-ip-country`. Geolocation, not location. */
  country: string | null;
  anonymizer: AnonymizerClassification;
  unavailableReason: NetworkUnavailableReason | null;
}

/** The single shared bucket for every request without a trusted address. */
export const UNATTRIBUTED_NETWORK_KEY = "unattributed";

const NOT_EVALUATED: AnonymizerClassification = Object.freeze({
  status: "NOT_EVALUATED",
  source: null,
  tor: null,
  vpn: null,
  proxy: null,
  residentialProxy: null,
  abuse: null,
}) as AnonymizerClassification;

export function unavailableNetwork(reason: NetworkUnavailableReason): TrustedNetworkObservation {
  return {
    source: "UNAVAILABLE",
    ip: null,
    ipVersion: null,
    networkKey: null,
    country: null,
    anonymizer: { ...NOT_EVALUATED },
    unavailableReason: reason,
  };
}

/** Expand an IPv6 address to 8 groups and return its /64 prefix. */
export function ipv6Prefix64(address: string): string {
  const [head, tail] = address.toLowerCase().split("::") as [string, string | undefined];
  const left = head === "" ? [] : head.split(":");
  const right = tail === undefined || tail === "" ? [] : tail.split(":");
  /* An embedded IPv4 tail (::ffff:1.2.3.4) occupies two groups. */
  const expandV4 = (groups: string[]): string[] =>
    groups.flatMap((g) => {
      if (!g.includes(".")) return [g];
      const o = g.split(".").map((n) => Number(n));
      return [((o[0]! << 8) | o[1]!).toString(16), ((o[2]! << 8) | o[3]!).toString(16)];
    });
  const l = expandV4(left);
  const r = expandV4(right);
  const fill = tail === undefined ? [] : Array(8 - l.length - r.length).fill("0");
  const groups = [...l, ...fill, ...r].map((g) => g.padStart(4, "0"));
  return `${groups.slice(0, 4).join(":")}::/64`;
}

function singleIp(raw: string | null): { ok: true; ip: string; version: 4 | 6 } | { ok: false; missing: boolean } {
  if (raw === null || raw.trim() === "") return { ok: false, missing: true };
  const value = raw.trim();
  /* A list here means something upstream appended to a header the platform
     says it overwrites. That is an anomaly, not a choice to make. */
  if (value.includes(",")) return { ok: false, missing: false };
  const version = isIP(value);
  if (version !== 4 && version !== 6) return { ok: false, missing: false };
  return { ok: true, ip: value, version };
}

function parseWafSource(raw: string | null): AnonymizerClassification {
  const values = new Set(
    (raw ?? "")
      .split(",")
      .map((v) => v.trim().toLowerCase())
      .filter((v) => v !== ""),
  );
  /* Unknown tokens are ignored rather than trusted or rejected: the documented
     vocabulary is what is read. */
  return {
    status: "EVALUATED",
    source: "VERCEL_WAF_SOURCE",
    tor: values.has("tor"),
    vpn: values.has("vpn"),
    proxy: values.has("proxy"),
    residentialProxy: values.has("res-proxy"),
    abuse: values.has("abuse"),
  };
}

const COUNTRY_RE = /^[A-Z]{2}$/;

/**
 * Observe the request's network, trusting only what the configuration and the
 * runtime together entitle this deployment to trust.
 */
export function observeTrustedNetwork(
  headers: HeaderReader,
  env: Env = process.env,
): TrustedNetworkObservation {
  if ((env.MONACADO_TRUSTED_NETWORK_SOURCE ?? "").trim() !== "VERCEL") {
    return unavailableNetwork("SOURCE_NOT_CONFIGURED");
  }
  if (env.VERCEL !== "1") return unavailableNetwork("NOT_ON_VERCEL");
  if ((headers.get("x-vercel-id") ?? "").trim() === "") return unavailableNetwork("HEADER_MISSING");

  const primary = singleIp(headers.get("x-vercel-forwarded-for"));
  if (!primary.ok) return unavailableNetwork(primary.missing ? "HEADER_MISSING" : "HEADER_INVALID");

  /* Every other platform-set IP header that is present must say the same thing. */
  for (const name of ["x-forwarded-for", "x-real-ip"]) {
    const raw = headers.get(name);
    if (raw === null || raw.trim() === "") continue;
    const other = singleIp(raw);
    if (!other.ok || other.ip !== primary.ip) return unavailableNetwork("HEADER_INCONSISTENT");
  }

  const countryRaw = (headers.get("x-vercel-ip-country") ?? "").trim().toUpperCase();
  const wafAttested = (env.MONACADO_VERCEL_WAF_SOURCE_AVAILABLE ?? "").trim() === "true";

  return {
    source: "VERCEL_EDGE",
    ip: primary.ip,
    ipVersion: primary.version,
    networkKey: primary.version === 4 ? primary.ip : ipv6Prefix64(primary.ip),
    country: COUNTRY_RE.test(countryRaw) ? countryRaw : null,
    anonymizer: wafAttested ? parseWafSource(headers.get("x-vercel-waf-source")) : { ...NOT_EVALUATED },
    unavailableReason: null,
  };
}

// — Pseudonymisation (interim D21 ruling) —

export const NETWORK_PSEUDONYM_SECRET_ENV = "MONACADO_NETWORK_PSEUDONYM_SECRET";

export class NetworkPseudonymConfigurationError extends Error {
  constructor(readonly issue: string) {
    super(`network pseudonym secret unusable: ${issue}`);
    this.name = "NetworkPseudonymConfigurationError";
  }
}

/**
 * The dedicated secret. Deliberately NOT the sign-in throttle secret: the
 * interim D21 ruling requires network pseudonyms to be keyed independently of
 * email-throttling credentials, so disclosure of one does not unmask the other.
 */
export function resolveNetworkPseudonymSecret(env: Env = process.env): string {
  const secret = (env[NETWORK_PSEUDONYM_SECRET_ENV] ?? "").trim();
  if (secret === "") throw new NetworkPseudonymConfigurationError(`${NETWORK_PSEUDONYM_SECRET_ENV} is not set`);
  if (secret.length < 32) throw new NetworkPseudonymConfigurationError(`${NETWORK_PSEUDONYM_SECRET_ENV} is too short`);
  if (secret === (env.MONACADO_SIGN_IN_THROTTLE_SECRET ?? "").trim()) {
    throw new NetworkPseudonymConfigurationError(
      `${NETWORK_PSEUDONYM_SECRET_ENV} must differ from the sign-in throttle secret`,
    );
  }
  return secret;
}

/**
 * HMAC-SHA256 under the dedicated secret with a mandatory domain label, so the
 * durable pseudonym, each Redis counter, and the subject digest are
 * cryptographically independent even though one secret keys them all.
 *
 * Treated as POTENTIALLY PERSONAL DATA (interim D21 ruling): it is stable for a
 * given network while the secret is unchanged, so it links events.
 */
export function keyedPseudonym(secret: string, domain: string, value: string): string {
  return createHmac("sha256", secret).update(`${domain}:${value}`).digest("hex");
}

export const NETWORK_PSEUDONYM_DOMAIN = "monacado.security.network.v1";

/** The durable network pseudonym, or null when there is no trusted network. */
export function networkPseudonym(
  observation: TrustedNetworkObservation,
  secret: string,
): string | null {
  return observation.networkKey === null
    ? null
    : keyedPseudonym(secret, NETWORK_PSEUDONYM_DOMAIN, observation.networkKey);
}
