/**
 * Decision precedence across separate authorities (owner ruling SEC-1C-2).
 *
 * Network security (authentication anonymizer denial) and market eligibility
 * (Contract §8.1) are MANDATORY FLOORS. A D20 per-action Risk Policy (§8.3)
 * may add restrictions — VERIFY, REVIEW, or DENY — but may never turn a
 * floor's DENY into anything else. Any future D20 implementation combines its
 * outcome with the floors through this function and nothing else.
 *
 * Pure and authority-neutral: it knows nothing about countries, anonymizers,
 * or risk signals, only the ordering of outcomes. Each authority's own reason
 * is preserved for the record.
 */

export type FloorOutcome = "ALLOW" | "DENY";
export type RiskOutcome = "ALLOW" | "VERIFY" | "REVIEW" | "DENY";

export interface FloorDecision {
  /** Which floor decided, e.g. "NETWORK_SECURITY" or "MARKET_ELIGIBILITY". */
  readonly authority: string;
  readonly decision: FloorOutcome;
}

const SEVERITY: Record<RiskOutcome, number> = { ALLOW: 0, VERIFY: 1, REVIEW: 2, DENY: 3 };

export interface PrecedenceResult {
  readonly outcome: RiskOutcome;
  /** The authorities whose DENY decided it, in the order given. Empty if none. */
  readonly deniedBy: readonly string[];
}

/**
 * Combine the floors with an optional D20 outcome. With no floors at all the
 * answer is DENY: a decision taken without its mandatory floors is not a
 * decision (fail closed).
 */
export function applyDecisionPrecedence(
  floors: readonly FloorDecision[],
  risk: RiskOutcome | null,
): PrecedenceResult {
  if (floors.length === 0) return { outcome: "DENY", deniedBy: ["NO_FLOOR_EVALUATED"] };
  const deniedBy = floors.filter((f) => f.decision !== "ALLOW").map((f) => f.authority);
  if (deniedBy.length > 0) return { outcome: "DENY", deniedBy };
  const outcome = risk === null ? "ALLOW" : risk;
  return { outcome: SEVERITY[outcome] === undefined ? "DENY" : outcome, deniedBy: [] };
}
