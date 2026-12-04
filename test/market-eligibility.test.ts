/**
 * Market Eligibility Policy (Contract §8.1) — the pure evaluator and the
 * content shape. The permitted values come from a version (here, the operator
 * input file the US-only ruling is recorded from); none is compiled in.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canonicalHash } from "../src/contracts/integrity/hash";
import {
  evaluateMarketEligibility,
  MarketEligibilityPolicyContent,
  normalizeMarketEligibilityContent,
  permittedShippingDestinationCountries,
  type MarketEligibilityPolicyState,
} from "../src/contracts/marketplace/market-eligibility";

const proposal = JSON.parse(readFileSync("docs/market-eligibility/1.0.0.json", "utf8")) as { basis: string; content: unknown };
const US_ONLY = normalizeMarketEligibilityContent(MarketEligibilityPolicyContent.parse(proposal.content));
const ACTIVE: MarketEligibilityPolicyState = { kind: "ACTIVE", policyVersion: "1.0.0", content: US_ONLY };
const deny = (...reasons: string[]) => ({ decision: "DENY", reasons, policyVersion: "1.0.0" });
const allow = { decision: "ALLOW", policyVersion: "1.0.0" };

describe("Market Eligibility Policy — the recorded US-only proposal", () => {
  it("is a valid, canonical version with a stable hash", () => {
    expect(US_ONLY).toEqual({
      countries: ["US"],
      participantTypes: ["BUYER", "PROMOTER", "SELLER"],
      shippingOrigins: ["US"],
      shippingDestinations: ["US"],
      currencies: ["USD"],
      usTerritoriesAuthorized: [],
      militaryAddressesAuthorized: false,
    });
    const shuffled = { ...US_ONLY, participantTypes: ["SELLER", "BUYER", "PROMOTER", "BUYER"] as never };
    expect(canonicalHash(normalizeMarketEligibilityContent(shuffled))).toBe(canonicalHash(US_ONLY));
    expect(proposal.basis).toMatch(/SEC-1B-2/);
  });

  it("rejects unknown fields and malformed codes", () => {
    expect(MarketEligibilityPolicyContent.safeParse({ ...US_ONLY, extra: 1 }).success).toBe(false);
    expect(MarketEligibilityPolicyContent.safeParse({ ...US_ONLY, countries: ["usa"] }).success).toBe(false);
    expect(MarketEligibilityPolicyContent.safeParse({ ...US_ONLY, countries: [] }).success).toBe(false);
  });
});

describe("Market Eligibility Policy — evaluation", () => {
  const cases: Array<[string, Parameters<typeof evaluateMarketEligibility>[1], unknown]> = [
    ["US seller", { participant: { type: "SELLER", country: "US" } }, allow],
    ["Canadian seller", { participant: { type: "SELLER", country: "CA" } }, deny("PARTICIPANT_COUNTRY_NOT_ELIGIBLE")],
    ["seller with no country", { participant: { type: "SELLER", country: null } }, deny("PARTICIPANT_COUNTRY_MISSING")],
    ["unknown participant type", { participant: { type: "AFFILIATE", country: "US" } }, deny("PARTICIPANT_TYPE_NOT_ELIGIBLE")],
    ["USD", { currency: "usd" }, allow],
    ["EUR", { currency: "EUR" }, deny("CURRENCY_NOT_ELIGIBLE")],
    ["no currency", { currency: null }, deny("CURRENCY_MISSING")],
    ["ship to California", { shippingDestination: { country: "US", region: "CA" } }, allow],
    ["ship to the UK", { shippingDestination: { country: "GB", region: null } }, deny("DESTINATION_NOT_ELIGIBLE")],
    ["US with no region", { shippingDestination: { country: "US" } }, deny("DESTINATION_REGION_MISSING")],
    ["Puerto Rico as a region", { shippingDestination: { country: "US", region: "PR" } }, deny("DESTINATION_TERRITORY_NOT_AUTHORIZED")],
    ["Puerto Rico as a country", { shippingDestination: { country: "PR" } }, deny("DESTINATION_NOT_ELIGIBLE")],
    ["Guam", { shippingDestination: { country: "US", region: "gu" } }, deny("DESTINATION_TERRITORY_NOT_AUTHORIZED")],
    ["APO (AE)", { shippingDestination: { country: "US", region: "AE" } }, deny("DESTINATION_MILITARY_NOT_AUTHORIZED")],
    ["origin abroad", { shippingOrigin: { country: "MX", region: null } }, deny("ORIGIN_NOT_ELIGIBLE")],
    ["no destination country", { shippingDestination: { country: null } }, deny("DESTINATION_COUNTRY_MISSING")],
    [
      "every failing facet, in fixed order",
      { participant: { type: "SELLER", country: "CA" }, currency: "CAD", shippingOrigin: { country: "CA" }, shippingDestination: { country: "US", region: "AP" } },
      deny("PARTICIPANT_COUNTRY_NOT_ELIGIBLE", "CURRENCY_NOT_ELIGIBLE", "ORIGIN_NOT_ELIGIBLE", "DESTINATION_MILITARY_NOT_AUTHORIZED"),
    ],
    ["a question that asks nothing", {}, deny("NOTHING_EVALUATED")],
  ];
  for (const [name, query, expected] of cases) {
    it(name, () => {
      expect(evaluateMarketEligibility(ACTIVE, query)).toEqual(expected);
      expect(evaluateMarketEligibility(ACTIVE, query)).toEqual(expected);
    });
  }

  it("fails closed without a usable version", () => {
    const q = { currency: "USD" };
    expect(evaluateMarketEligibility({ kind: "NONE" }, q)).toEqual({ decision: "DENY", reasons: ["NO_ACTIVE_POLICY"], policyVersion: null });
    expect(evaluateMarketEligibility({ kind: "INTEGRITY_FAILURE", policyVersion: "1.0.0" }, q)).toEqual(deny("POLICY_INTEGRITY_FAILURE"));
  });

  it("authorizes a territory or APO only when a version says so", () => {
    const wider: MarketEligibilityPolicyState = {
      kind: "ACTIVE",
      policyVersion: "9.9.9",
      content: { ...US_ONLY, shippingDestinations: ["PR", "US"], usTerritoriesAuthorized: ["PR"], militaryAddressesAuthorized: true },
    };
    expect(evaluateMarketEligibility(wider, { shippingDestination: { country: "PR" } }).decision).toBe("ALLOW");
    expect(evaluateMarketEligibility(wider, { shippingDestination: { country: "US", region: "PR" } }).decision).toBe("ALLOW");
    expect(evaluateMarketEligibility(wider, { shippingDestination: { country: "US", region: "AE" } }).decision).toBe("ALLOW");
    expect(evaluateMarketEligibility(wider, { shippingDestination: { country: "US", region: "GU" } }).decision).toBe("DENY");
  });

  it("derives the checkout destination list from the version, empty when there is none", () => {
    expect(permittedShippingDestinationCountries(ACTIVE)).toEqual(["US"]);
    expect(permittedShippingDestinationCountries({ kind: "NONE" })).toEqual([]);
    const listedNotAuthorized: MarketEligibilityPolicyState = { ...ACTIVE, content: { ...US_ONLY, shippingDestinations: ["PR", "US"] } } as never;
    expect(permittedShippingDestinationCountries(listedNotAuthorized)).toEqual(["US"]);
  });
});

describe("Market Eligibility Policy — no compiled authority (§8.1)", () => {
  it("names no permitted country or currency in code", () => {
    for (const path of ["src/contracts/marketplace/market-eligibility.ts", "src/server/policy/market-eligibility-policy-service.ts"]) {
      const code = readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      expect(code).not.toMatch(/"USD"/);
      /* The only "US" in code classifies US postal regions; it permits nothing. */
      expect(code.match(/"US"/g) ?? []).toHaveLength(path.includes("contracts") ? 1 : 0);
      expect(code).toMatch(path.includes("contracts") ? /country !== "US"/ : /./);
    }
  });

  it("is not read by authentication or network security code", () => {
    for (const path of [
      "src/server/account/sign-up-route-handler.ts",
      "src/server/account/sign-in-route-handler.ts",
      "src/server/account/password-reset-route-handlers.ts",
    ]) {
      expect(readFileSync(path, "utf8")).not.toMatch(/market-eligibility/);
    }
  });
});
