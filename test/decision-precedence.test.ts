/**
 * Owner ruling SEC-1C-2: network security and market eligibility are floors;
 * a D20 risk outcome may add restrictions but never override a floor's DENY.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyDecisionPrecedence, type RiskOutcome } from "../src/contracts/marketplace/decision-precedence";

const NS = (d: "ALLOW" | "DENY") => ({ authority: "NETWORK_SECURITY", decision: d }) as const;
const ME = (d: "ALLOW" | "DENY") => ({ authority: "MARKET_ELIGIBILITY", decision: d }) as const;
const RISKS: RiskOutcome[] = ["ALLOW", "VERIFY", "REVIEW", "DENY"];

describe("decision precedence (SEC-1C-2)", () => {
  it("no D20 outcome can override a floor's DENY", () => {
    for (const risk of [...RISKS, null]) {
      expect(applyDecisionPrecedence([NS("DENY"), ME("ALLOW")], risk)).toEqual({ outcome: "DENY", deniedBy: ["NETWORK_SECURITY"] });
      expect(applyDecisionPrecedence([NS("ALLOW"), ME("DENY")], risk)).toEqual({ outcome: "DENY", deniedBy: ["MARKET_ELIGIBILITY"] });
      expect(applyDecisionPrecedence([NS("DENY"), ME("DENY")], risk).deniedBy).toEqual(["NETWORK_SECURITY", "MARKET_ELIGIBILITY"]);
    }
  });

  it("D20 may add restrictions on top of passing floors", () => {
    for (const risk of RISKS) {
      expect(applyDecisionPrecedence([NS("ALLOW"), ME("ALLOW")], risk)).toEqual({ outcome: risk, deniedBy: [] });
    }
    expect(applyDecisionPrecedence([NS("ALLOW")], null).outcome).toBe("ALLOW");
  });

  it("fails closed when no floor was evaluated, or on an unknown risk outcome", () => {
    expect(applyDecisionPrecedence([], "ALLOW").outcome).toBe("DENY");
    expect(applyDecisionPrecedence([NS("ALLOW")], "MAYBE" as never).outcome).toBe("DENY");
  });

  it("keeps the authorities separate: eligibility knows no anonymizer, and neither knows D20", () => {
    const eligibility = readFileSync("src/contracts/marketplace/market-eligibility.ts", "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    expect(eligibility).not.toMatch(/anonymi[sz]er|vpn|proxy|tor\b|network-security|risk-policy/i);
    const precedence = readFileSync("src/contracts/marketplace/decision-precedence.ts", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(precedence).not.toMatch(/^import /m);
  });
});
