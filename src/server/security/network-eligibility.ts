/**
 * SEC-1 — network eligibility (US-only; no detected VPN / Tor / proxy).
 *
 * A deterministic, pure decision over the trusted network observation and a
 * versioned policy passed in as data. Same observation + same policy = same
 * decision, always.
 *
 * ## Not active by default — and why
 *
 * `MONACADO_NETWORK_ELIGIBILITY_MODE` is OFF unless set. Two things stand
 * between this code and enforcement, and neither is a code problem:
 *
 *  1. AUTHORITY. Contract §8.1 requires eligibility to come from a versioned,
 *     database-backed Market Eligibility Policy ("No value is compiled into
 *     code as the authority"), and the per-action Risk Policy content is open
 *     decision D20. The policy object below is a DRAFT proposal, not the
 *     authority; enforcement needs an explicit ruling.
 *  2. EVIDENCE. Anonymizer classification on Vercel exists only for Priority
 *     projects (`x-vercel-waf-source`). On any other project the header is
 *     absent for every request, which is indistinguishable from "not an
 *     anonymizer". Unless the operator attests availability
 *     (`MONACADO_VERCEL_WAF_SOURCE_AVAILABLE=true`), the observation is
 *     NOT_EVALUATED — and this policy DENIES on missing evidence. Enabling
 *     enforcement on a non-Priority project therefore refuses every request.
 *     That is the intended fail-closed behaviour, not a bug.
 *
 * ## What is never evidence of an end-user proxy
 *
 * Infrastructure forwarding headers (`x-forwarded-for`, `via`, `forwarded`,
 * `x-real-ip`) are set by Vercel's edge for every request. The decision reads
 * only the trusted classification, never their presence or shape.
 *
 * Scope: user-originated authentication requests. Machine-to-machine routes
 * (cron, internal operator endpoints, provider webhooks) authenticate with
 * their own secrets and never call this.
 */

import type { TrustedNetworkObservation, Env } from "./trusted-network";

export interface NetworkEligibilityPolicy {
  readonly version: string;
  /** ISO 3166-1 alpha-2 codes. */
  readonly allowedCountries: readonly string[];
  readonly deniedTrafficSources: readonly ("tor" | "vpn" | "proxy" | "residentialProxy" | "abuse")[];
}

/** DRAFT — a proposal awaiting a ruling (see header). Not the authority. */
export const SEC1_DRAFT_NETWORK_ELIGIBILITY_POLICY: NetworkEligibilityPolicy = Object.freeze({
  version: "SEC-1-NE.draft-1",
  allowedCountries: Object.freeze(["US"]),
  deniedTrafficSources: Object.freeze(["tor", "vpn", "proxy", "residentialProxy"] as const),
});

export type NetworkEligibilityReason =
  | "ELIGIBLE"
  | "NETWORK_EVIDENCE_UNAVAILABLE"
  | "COUNTRY_EVIDENCE_MISSING"
  | "COUNTRY_NOT_ELIGIBLE"
  | "ANONYMIZER_EVIDENCE_UNAVAILABLE"
  | "ANONYMIZER_DETECTED";

export interface NetworkEligibilityDecision {
  decision: "ALLOW" | "DENY";
  reason: NetworkEligibilityReason;
  policyVersion: string;
}

export function evaluateNetworkEligibility(
  network: TrustedNetworkObservation,
  policy: NetworkEligibilityPolicy,
): NetworkEligibilityDecision {
  const deny = (reason: NetworkEligibilityReason): NetworkEligibilityDecision => ({
    decision: "DENY",
    reason,
    policyVersion: policy.version,
  });
  if (network.source !== "VERCEL_EDGE") return deny("NETWORK_EVIDENCE_UNAVAILABLE");
  if (network.country === null) return deny("COUNTRY_EVIDENCE_MISSING");
  if (!policy.allowedCountries.includes(network.country)) return deny("COUNTRY_NOT_ELIGIBLE");
  const a = network.anonymizer;
  if (a.status !== "EVALUATED") return deny("ANONYMIZER_EVIDENCE_UNAVAILABLE");
  for (const source of policy.deniedTrafficSources) {
    if (a[source] === true) return deny("ANONYMIZER_DETECTED");
  }
  return { decision: "ALLOW", reason: "ELIGIBLE", policyVersion: policy.version };
}

export type NetworkEligibilityMode = "OFF" | "ENFORCE";

/** Unset or exactly OFF = OFF. Any other value enforces (a typo fails closed). */
export function readNetworkEligibilityMode(env: Env = process.env): NetworkEligibilityMode {
  const raw = (env.MONACADO_NETWORK_ELIGIBILITY_MODE ?? "").trim();
  return raw === "" || raw === "OFF" ? "OFF" : "ENFORCE";
}

/**
 * The route-facing check. Returns null to proceed, or the decision to refuse.
 * The public answer is neutral (Contract §8.3: refusals are neutral in public,
 * specific in the record).
 */
export function networkEligibilityRefusal(
  network: TrustedNetworkObservation,
  env: Env = process.env,
  policy: NetworkEligibilityPolicy = SEC1_DRAFT_NETWORK_ELIGIBILITY_POLICY,
): NetworkEligibilityDecision | null {
  if (readNetworkEligibilityMode(env) === "OFF") return null;
  const d = evaluateNetworkEligibility(network, policy);
  return d.decision === "DENY" ? d : null;
}

export const NETWORK_NOT_ELIGIBLE_ERROR = "REQUEST_NOT_PERMITTED";
