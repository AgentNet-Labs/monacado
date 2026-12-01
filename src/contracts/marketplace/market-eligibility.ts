/**
 * The Market Eligibility Policy (Contract §8.1, §28; G1-M) — content shape and
 * the deterministic evaluator.
 *
 * ## Where the authority lives
 *
 * Which countries, participant types, shipping origins, destinations and
 * currencies Monacado trades in is decided by an operator and recorded as a
 * versioned database row (`MarketEligibilityPolicyVersionRow`). **No permitted
 * value is compiled into this module.** It holds only the shape a version must
 * have, and the pure function that applies a version to a question.
 *
 * The one fixed vocabulary here is classification, not permission: which
 * postal regions ARE US territories or military addresses. Contract §8.1 (D19)
 * says none of them is implicitly authorized, so the evaluator must be able to
 * recognise them. Whether any is authorized is, again, the version's data.
 *
 * ## Not security, not D20
 *
 * This is commercial market eligibility. It is separate from the network
 * security policy (`src/server/security/network-security-policy.ts`), which
 * refuses anonymizers on authentication, and from the per-action Risk Policies
 * (§8.3, open decision D20). IP geolocation is network evidence for D20; it is
 * not an input here.
 *
 * ## Fail closed
 *
 * No active version, a version whose stored content no longer matches its
 * hash, a question that asks nothing, or a missing fact are all DENY, with a
 * specific reason for the record (refusals are neutral in public, §8.3).
 */

import { z } from "zod";
import { CountryCode } from "./order-buyer-snapshot";
import { CurrencyCode } from "./offer-source";
import { MarketplaceRole } from "./participant";

/**
 * USPS regions that are not states: US territories and possessions, plus the
 * freely associated states USPS serves. An address can carry one either as its
 * own ISO country code (`PR`) or as a region under `US`. Classification only.
 */
export const US_NON_STATE_POSTAL_REGIONS = ["AS", "FM", "GU", "MH", "MP", "PR", "PW", "UM", "VI"] as const;
export const UsNonStatePostalRegion = z.enum(US_NON_STATE_POSTAL_REGIONS);
export type UsNonStatePostalRegion = z.infer<typeof UsNonStatePostalRegion>;

/** APO / FPO / DPO "states" (Armed Forces Americas, Europe, Pacific). */
export const US_MILITARY_POSTAL_REGIONS = ["AA", "AE", "AP"] as const;

const sortedUnique = <T extends string>(values: readonly T[]): T[] => [...new Set(values)].sort() as T[];

export const MarketEligibilityPolicyContent = z.strictObject({
  /** Countries in which a participant may reside or be established. */
  countries: z.array(CountryCode).min(1),
  participantTypes: z.array(MarketplaceRole).min(1),
  shippingOrigins: z.array(CountryCode),
  shippingDestinations: z.array(CountryCode),
  currencies: z.array(CurrencyCode).min(1),
  /** Territories explicitly authorized (D19). Empty = none. */
  usTerritoriesAuthorized: z.array(UsNonStatePostalRegion),
  militaryAddressesAuthorized: z.boolean(),
});
export type MarketEligibilityPolicyContent = z.infer<typeof MarketEligibilityPolicyContent>;

/** One canonical form per meaning, so equal policies hash equally. */
export function normalizeMarketEligibilityContent(
  content: MarketEligibilityPolicyContent,
): MarketEligibilityPolicyContent {
  return {
    countries: sortedUnique(content.countries),
    participantTypes: sortedUnique(content.participantTypes),
    shippingOrigins: sortedUnique(content.shippingOrigins),
    shippingDestinations: sortedUnique(content.shippingDestinations),
    currencies: sortedUnique(content.currencies),
    usTerritoriesAuthorized: sortedUnique(content.usTerritoriesAuthorized),
    militaryAddressesAuthorized: content.militaryAddressesAuthorized,
  };
}

/** What the reader hands the evaluator. Never a bare `null`. */
export type MarketEligibilityPolicyState =
  | { kind: "ACTIVE"; policyVersion: string; content: MarketEligibilityPolicyContent }
  | { kind: "NONE" }
  | { kind: "INTEGRITY_FAILURE"; policyVersion: string };

export interface PostalLocation {
  country: string | null;
  /** State / province code where the address has one (e.g. `CA`, `PR`, `AE`). */
  region?: string | null;
}

/** Ask only what applies. At least one facet is required. */
export interface MarketEligibilityQuery {
  participant?: { type: string; country: string | null };
  currency?: string | null;
  shippingOrigin?: PostalLocation | null;
  shippingDestination?: PostalLocation | null;
}

export const MARKET_ELIGIBILITY_REASONS = [
  "NO_ACTIVE_POLICY",
  "POLICY_INTEGRITY_FAILURE",
  "NOTHING_EVALUATED",
  "PARTICIPANT_TYPE_NOT_ELIGIBLE",
  "PARTICIPANT_COUNTRY_MISSING",
  "PARTICIPANT_COUNTRY_NOT_ELIGIBLE",
  "CURRENCY_MISSING",
  "CURRENCY_NOT_ELIGIBLE",
  "ORIGIN_COUNTRY_MISSING",
  "ORIGIN_NOT_ELIGIBLE",
  "ORIGIN_REGION_MISSING",
  "ORIGIN_TERRITORY_NOT_AUTHORIZED",
  "ORIGIN_MILITARY_NOT_AUTHORIZED",
  "DESTINATION_COUNTRY_MISSING",
  "DESTINATION_NOT_ELIGIBLE",
  "DESTINATION_REGION_MISSING",
  "DESTINATION_TERRITORY_NOT_AUTHORIZED",
  "DESTINATION_MILITARY_NOT_AUTHORIZED",
] as const;
export type MarketEligibilityReason = (typeof MARKET_ELIGIBILITY_REASONS)[number];

export type MarketEligibilityDecision =
  | { decision: "ALLOW"; policyVersion: string }
  | { decision: "DENY"; reasons: MarketEligibilityReason[]; policyVersion: string | null };

const upper = (v: string | null | undefined): string | null => {
  const t = (v ?? "").trim().toUpperCase();
  return t === "" ? null : t;
};

function locationReasons(
  side: "ORIGIN" | "DESTINATION",
  location: PostalLocation | null,
  permitted: readonly string[],
  content: MarketEligibilityPolicyContent,
): MarketEligibilityReason[] {
  const country = upper(location?.country);
  if (country === null) return [`${side}_COUNTRY_MISSING`];
  const territories = US_NON_STATE_POSTAL_REGIONS as readonly string[];
  const authorizedTerritories = content.usTerritoriesAuthorized as readonly string[];

  /* A territory addressed by its own ISO code. Listing the code is not enough:
     it must also be explicitly authorized as a territory (D19). */
  if (territories.includes(country)) {
    if (!permitted.includes(country)) return [`${side}_NOT_ELIGIBLE`];
    return authorizedTerritories.includes(country) ? [] : [`${side}_TERRITORY_NOT_AUTHORIZED`];
  }
  if (!permitted.includes(country)) return [`${side}_NOT_ELIGIBLE`];
  if (country !== "US") return [];

  /* A US address must say which region, or a territory / APO could pass as
     "US" by omitting it. */
  const region = upper(location?.region);
  if (region === null) return [`${side}_REGION_MISSING`];
  if (territories.includes(region)) {
    return authorizedTerritories.includes(region) ? [] : [`${side}_TERRITORY_NOT_AUTHORIZED`];
  }
  if ((US_MILITARY_POSTAL_REGIONS as readonly string[]).includes(region)) {
    return content.militaryAddressesAuthorized ? [] : [`${side}_MILITARY_NOT_AUTHORIZED`];
  }
  return [];
}

/**
 * Apply a policy version to a question. Pure: the same state and query always
 * give the same decision. Every failing facet is reported, in a fixed order.
 */
export function evaluateMarketEligibility(
  state: MarketEligibilityPolicyState,
  query: MarketEligibilityQuery,
): MarketEligibilityDecision {
  if (state.kind === "NONE") return { decision: "DENY", reasons: ["NO_ACTIVE_POLICY"], policyVersion: null };
  if (state.kind === "INTEGRITY_FAILURE") {
    return { decision: "DENY", reasons: ["POLICY_INTEGRITY_FAILURE"], policyVersion: state.policyVersion };
  }
  const { content, policyVersion } = state;
  const reasons: MarketEligibilityReason[] = [];
  let evaluated = 0;

  if (query.participant !== undefined) {
    evaluated += 1;
    if (!(content.participantTypes as readonly string[]).includes(query.participant.type)) {
      reasons.push("PARTICIPANT_TYPE_NOT_ELIGIBLE");
    }
    const country = upper(query.participant.country);
    if (country === null) reasons.push("PARTICIPANT_COUNTRY_MISSING");
    else if (!content.countries.includes(country)) reasons.push("PARTICIPANT_COUNTRY_NOT_ELIGIBLE");
  }
  if (query.currency !== undefined) {
    evaluated += 1;
    const currency = upper(query.currency);
    if (currency === null) reasons.push("CURRENCY_MISSING");
    else if (!content.currencies.includes(currency)) reasons.push("CURRENCY_NOT_ELIGIBLE");
  }
  if (query.shippingOrigin !== undefined) {
    evaluated += 1;
    reasons.push(...locationReasons("ORIGIN", query.shippingOrigin, content.shippingOrigins, content));
  }
  if (query.shippingDestination !== undefined) {
    evaluated += 1;
    reasons.push(...locationReasons("DESTINATION", query.shippingDestination, content.shippingDestinations, content));
  }

  if (evaluated === 0) return { decision: "DENY", reasons: ["NOTHING_EVALUATED"], policyVersion };
  return reasons.length === 0 ? { decision: "ALLOW", policyVersion } : { decision: "DENY", reasons, policyVersion };
}

/**
 * The destination country list a checkout provider may offer, derived from the
 * active version. A territory code is offered only when also authorized.
 * Empty when there is no usable version — the caller must then not collect a
 * shipping address at all, which refuses physical checkout (fail closed).
 */
export function permittedShippingDestinationCountries(state: MarketEligibilityPolicyState): string[] {
  if (state.kind !== "ACTIVE") return [];
  const territories = US_NON_STATE_POSTAL_REGIONS as readonly string[];
  return state.content.shippingDestinations.filter(
    (c) => !territories.includes(c) || (state.content.usTerritoriesAuthorized as readonly string[]).includes(c),
  );
}
