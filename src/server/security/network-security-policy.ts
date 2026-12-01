/**
 * SEC-1B — the NETWORK SECURITY policy: deny detected anonymizers (VPN, Tor,
 * open and residential proxies) on user-originated authentication requests.
 *
 * ## What this is, and what it is deliberately NOT (owner ruling 2026-12-01)
 *
 *  - It is a SECURITY control, versioned here like the SEC-1 admission
 *    policies, and owned by the security programme.
 *  - It is NOT commercial market eligibility. Which countries Monacado trades
 *    in is Contract §8.1, governed by the versioned, database-backed Market
 *    Eligibility Policy. No country appears in this module.
 *  - It is NOT a D20 per-action Risk Policy (ALLOW / VERIFY / REVIEW / DENY by
 *    action). It has one outcome, DENY, for one fact: the request arrives
 *    through an anonymizer, or that cannot be established. D20 stays open.
 *
 * ## Fail closed, and inactive until its evidence is real
 *
 * When ENFORCEd, missing evidence is a denial: an untrusted network, or a
 * classification that is not available. The control is OFF unless
 * `MONACADO_NETWORK_SECURITY_MODE` is set, and the ruling is that it must not
 * be enabled until its evidence source is operational and tested. Today no
 * source is: Vercel's `x-vercel-waf-source` exists only on Priority projects
 * (not purchased), and no independent IP-intelligence provider is integrated.
 * Enabling ENFORCE now would therefore refuse every request — the fail-closed
 * answer, and the reason the switch stays off.
 *
 * Infrastructure forwarding headers (`x-forwarded-for`, `via`, `forwarded`,
 * `x-real-ip`) are never read as evidence of an end-user proxy.
 * Machine-to-machine routes (cron, internal operator endpoints) never call it.
 */

import type { Env, TrustedNetworkObservation } from "./trusted-network";

export type AnonymizerKind = "tor" | "vpn" | "proxy" | "residentialProxy";

export interface NetworkSecurityPolicy {
  readonly version: string;
  readonly deniedAnonymizers: readonly AnonymizerKind[];
}

export const NETWORK_SECURITY_POLICY: NetworkSecurityPolicy = Object.freeze({
  version: "SEC-1B-NS.v1",
  deniedAnonymizers: Object.freeze(["tor", "vpn", "proxy", "residentialProxy"] as const),
});

export type NetworkSecurityReason =
  | "NETWORK_EVIDENCE_UNAVAILABLE"
  | "ANONYMIZER_EVIDENCE_UNAVAILABLE"
  | "ANONYMIZER_DETECTED";

export type NetworkSecurityDecision =
  | { decision: "ALLOW"; policyVersion: string }
  | { decision: "DENY"; reason: NetworkSecurityReason; policyVersion: string };

/** Pure and deterministic: same observation + same policy = same decision. */
export function evaluateNetworkSecurity(
  network: TrustedNetworkObservation,
  policy: NetworkSecurityPolicy = NETWORK_SECURITY_POLICY,
): NetworkSecurityDecision {
  const deny = (reason: NetworkSecurityReason): NetworkSecurityDecision => ({
    decision: "DENY",
    reason,
    policyVersion: policy.version,
  });
  if (network.source !== "VERCEL_EDGE") return deny("NETWORK_EVIDENCE_UNAVAILABLE");
  if (network.anonymizer.status !== "EVALUATED") return deny("ANONYMIZER_EVIDENCE_UNAVAILABLE");
  for (const kind of policy.deniedAnonymizers) {
    if (network.anonymizer[kind] === true) return deny("ANONYMIZER_DETECTED");
  }
  return { decision: "ALLOW", policyVersion: policy.version };
}

export type ControlMode = "OFF" | "ENFORCE";

/** Unset or exactly OFF = OFF. Any other value enforces (a typo fails closed). */
export function readNetworkSecurityMode(env: Env = process.env): ControlMode {
  const raw = (env.MONACADO_NETWORK_SECURITY_MODE ?? "").trim();
  return raw === "" || raw === "OFF" ? "OFF" : "ENFORCE";
}

/** Route-facing: null to proceed, or the denial (specific reason for the record). */
export function networkSecurityRefusal(
  network: TrustedNetworkObservation,
  env: Env = process.env,
): Extract<NetworkSecurityDecision, { decision: "DENY" }> | null {
  if (readNetworkSecurityMode(env) === "OFF") return null;
  const d = evaluateNetworkSecurity(network);
  return d.decision === "DENY" ? d : null;
}

/** The neutral public answer for any network-based refusal (Contract §8.3). */
export const REQUEST_NOT_PERMITTED = "REQUEST_NOT_PERMITTED";
