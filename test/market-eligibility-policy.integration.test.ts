/**
 * Market Eligibility Policy (Contract §8.1, §28) against MySQL: governed
 * record and activation, at most one ACTIVE version, integrity checking on
 * read, and the operator command's dry run / confirm discipline.
 */

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getPrisma } from "../src/server/db/client";
import { createAccount } from "../src/server/account/account-service";
import {
  activateMarketEligibilityPolicyVersion,
  MARKET_ELIGIBILITY_POLICY_ID,
  MarketEligibilityPolicyError,
  readMarketEligibilityPolicyState,
  recordMarketEligibilityPolicyVersion,
} from "../src/server/policy/market-eligibility-policy-service";
import { evaluateMarketEligibility } from "../src/contracts/marketplace/market-eligibility";
import { main as policyCommand } from "../scripts/market-eligibility-policy";
import { grantAccountEntitlement } from "./support/entitlement-fixture";

const RUN = process.env.RUN_DB_TESTS === "1";
const db = RUN ? getPrisma() : (undefined as unknown as ReturnType<typeof getPrisma>);
const describeDb = RUN ? describe : describe.skip;
const NOW = "2027-05-01T09:00:00.000Z";
const LOCAL_ENV = { DATABASE_URL: process.env.DATABASE_URL };
const US = {
  countries: ["US"],
  participantTypes: ["SELLER", "PROMOTER", "BUYER"],
  shippingOrigins: ["US"],
  shippingDestinations: ["US"],
  currencies: ["USD"],
  usTerritoriesAuthorized: [],
  militaryAddressesAuthorized: false,
};
let seq = 0;

async function seedAccount(govern: boolean): Promise<string> {
  seq += 1;
  const a = await createAccount(
    { name: "Op", email: `mep${Date.now()}${seq}@example.com`, password: "correct-horse-battery-staple-1", createdAt: NOW, emailVerification: "UNVERIFIED" },
    { db },
  );
  if (govern) await grantAccountEntitlement({ accountId: a.accountId, capability: "marketplace-policy:govern", grantedAt: NOW }, { db });
  return a.accountId;
}
async function cleanup() {
  await db.marketEligibilityPolicyVersionRow.deleteMany({});
  await db.marketEligibilityPolicy.deleteMany({});
}
const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (e instanceof MarketEligibilityPolicyError) return e.code;
    throw e;
  }
  return "NO_ERROR";
};

describeDb("Market Eligibility Policy — governed versions (MySQL)", () => {
  beforeEach(cleanup);
  afterAll(async () => {
    if (RUN) await cleanup();
  });

  it("is NONE until a version is activated, and evaluation then fails closed", async () => {
    expect(await readMarketEligibilityPolicyState({ db })).toEqual({ kind: "NONE" });
    expect(evaluateMarketEligibility(await readMarketEligibilityPolicyState({ db }), { currency: "USD" }).decision).toBe("DENY");
  });

  it("refuses an account without marketplace-policy:govern, before writing anything", async () => {
    const outsider = await seedAccount(false);
    expect(await code(recordMarketEligibilityPolicyVersion({ policyVersion: "1.0.0", content: US, basis: "test", recordedByAccountId: outsider, recordedAt: NOW }, { db }))).toBe("ACTOR_NOT_AUTHORIZED");
    expect(await db.marketEligibilityPolicyVersionRow.count()).toBe(0);
  });

  it("refuses activation by an ungoverned account without retiring the standing version", async () => {
    const op = await seedAccount(true);
    const outsider = await seedAccount(false);
    await recordMarketEligibilityPolicyVersion({ policyVersion: "1.0.0", content: US, basis: "a", recordedByAccountId: op, recordedAt: NOW }, { db });
    await recordMarketEligibilityPolicyVersion({ policyVersion: "1.1.0", content: { ...US, militaryAddressesAuthorized: true }, basis: "b", recordedByAccountId: op, recordedAt: NOW }, { db });
    await activateMarketEligibilityPolicyVersion({ policyVersion: "1.0.0", activatedByAccountId: op, activatedAt: NOW }, { db });
    expect(await code(activateMarketEligibilityPolicyVersion({ policyVersion: "1.1.0", activatedByAccountId: outsider, activatedAt: NOW }, { db }))).toBe("ACTOR_NOT_AUTHORIZED");
    const rows = await db.marketEligibilityPolicyVersionRow.findMany({ orderBy: { policyVersion: "asc" } });
    expect(rows.map((r) => [r.policyVersion, r.status, r.activatedByAccountId, r.retiredAt])).toEqual([
      ["1.0.0", "ACTIVE", op, null],
      ["1.1.0", "DRAFT", null, null],
    ]);
  });

  it("records who retired the incumbent, at the successor's activation instant", async () => {
    const op = await seedAccount(true);
    const later = "2027-05-02T09:00:00.000Z";
    await recordMarketEligibilityPolicyVersion({ policyVersion: "1.0.0", content: US, basis: "a", recordedByAccountId: op, recordedAt: NOW }, { db });
    await recordMarketEligibilityPolicyVersion({ policyVersion: "2.0.0", content: { ...US, currencies: ["USD"] }, basis: "b", recordedByAccountId: op, recordedAt: NOW }, { db });
    await activateMarketEligibilityPolicyVersion({ policyVersion: "1.0.0", activatedByAccountId: op, activatedAt: NOW }, { db });
    await activateMarketEligibilityPolicyVersion({ policyVersion: "2.0.0", activatedByAccountId: op, activatedAt: later }, { db });
    const old = await db.marketEligibilityPolicyVersionRow.findFirstOrThrow({ where: { policyVersion: "1.0.0" } });
    expect([old.status, old.retiredByAccountId, old.retiredAt?.toISOString(), old.activatedAt?.toISOString()]).toEqual(["RETIRED", op, later, NOW]);
  });

  it("records DRAFT, activates under a governed act, and then evaluates from the row", async () => {
    const op = await seedAccount(true);
    const draft = await recordMarketEligibilityPolicyVersion({ policyVersion: "1.0.0", content: US, basis: "Owner ruling SEC-1B-2", recordedByAccountId: op, recordedAt: NOW }, { db });
    expect(draft.status).toBe("DRAFT");
    expect(draft.content.participantTypes).toEqual(["BUYER", "PROMOTER", "SELLER"]);
    expect(await readMarketEligibilityPolicyState({ db })).toEqual({ kind: "NONE" });

    const active = await activateMarketEligibilityPolicyVersion({ policyVersion: "1.0.0", activatedByAccountId: op, activatedAt: NOW }, { db });
    expect(active).toMatchObject({ status: "ACTIVE", activatedByAccountId: op });
    const state = await readMarketEligibilityPolicyState({ db });
    expect(evaluateMarketEligibility(state, { shippingDestination: { country: "US", region: "NY" } })).toEqual({ decision: "ALLOW", policyVersion: "1.0.0" });
    expect(evaluateMarketEligibility(state, { shippingDestination: { country: "CA", region: "ON" } }).decision).toBe("DENY");
  });

  it("keeps exactly one ACTIVE version; a retired one never returns", async () => {
    const op = await seedAccount(true);
    await recordMarketEligibilityPolicyVersion({ policyVersion: "1.0.0", content: US, basis: "a", recordedByAccountId: op, recordedAt: NOW }, { db });
    await recordMarketEligibilityPolicyVersion({ policyVersion: "1.1.0", content: { ...US, militaryAddressesAuthorized: true }, basis: "b", recordedByAccountId: op, recordedAt: NOW }, { db });
    await activateMarketEligibilityPolicyVersion({ policyVersion: "1.0.0", activatedByAccountId: op, activatedAt: NOW }, { db });
    await activateMarketEligibilityPolicyVersion({ policyVersion: "1.1.0", activatedByAccountId: op, activatedAt: NOW }, { db });
    expect(await db.marketEligibilityPolicyVersionRow.count({ where: { status: "ACTIVE" } })).toBe(1);
    expect(await code(activateMarketEligibilityPolicyVersion({ policyVersion: "1.0.0", activatedByAccountId: op, activatedAt: NOW }, { db }))).toBe("VERSION_RETIRED");
    await expect(
      db.marketEligibilityPolicyVersionRow.updateMany({ where: { policyVersion: "1.0.0" }, data: { activeMarker: MARKET_ELIGIBILITY_POLICY_ID } }),
    ).rejects.toThrow();
    expect(await code(recordMarketEligibilityPolicyVersion({ policyVersion: "1.1.0", content: US, basis: "dup", recordedByAccountId: op, recordedAt: NOW }, { db }))).toBe("VERSION_EXISTS");
  });

  it("fails closed when stored content is altered under an unchanged hash", async () => {
    const op = await seedAccount(true);
    await recordMarketEligibilityPolicyVersion({ policyVersion: "1.0.0", content: US, basis: "a", recordedByAccountId: op, recordedAt: NOW }, { db });
    await activateMarketEligibilityPolicyVersion({ policyVersion: "1.0.0", activatedByAccountId: op, activatedAt: NOW }, { db });
    await db.marketEligibilityPolicyVersionRow.updateMany({ data: { content: { ...US, countries: ["CA", "US"] } } });
    const state = await readMarketEligibilityPolicyState({ db });
    expect(state).toEqual({ kind: "INTEGRITY_FAILURE", policyVersion: "1.0.0" });
    expect(evaluateMarketEligibility(state, { participant: { type: "SELLER", country: "CA" } }).decision).toBe("DENY");
  });

  it("operator command: dry run by default; executes only with the exact phrase pinning the content hash", async () => {
    const op = await seedAccount(true);
    const lines: string[] = [];
    const args = ["record", "--target=local", `--actor=${op}`, "--version=1.0.0", "--file=docs/market-eligibility/1.0.0.json"];
    expect(await policyCommand(args, LOCAL_ENV, (l) => lines.push(l), { db, now: () => NOW })).toBe(0);
    const dry = JSON.parse(lines.at(-1)!);
    expect(dry.result).toBe("DRY_RUN");
    expect(await db.marketEligibilityPolicyVersionRow.count()).toBe(0);
    expect(await policyCommand([...args, "--execute", "--confirm=wrong"], LOCAL_ENV, (l) => lines.push(l), { db, now: () => NOW })).toBe(2);
    expect(await policyCommand([...args, "--execute", `--confirm=${dry.confirmPhrase}`], LOCAL_ENV, (l) => lines.push(l), { db, now: () => NOW })).toBe(0);
    const act = ["activate", "--target=local", `--actor=${op}`, "--version=1.0.0"];
    expect(await policyCommand([...act, "--execute", `--confirm=ACTIVATE market-eligibility 1.0.0 BY ${op} ON local`], LOCAL_ENV, (l) => lines.push(l), { db, now: () => NOW })).toBe(0);
    const row = await db.marketEligibilityPolicyVersionRow.findFirstOrThrow({ where: { status: "ACTIVE" } });
    expect(row.basis).toMatch(/SEC-1B-2/);
    expect(row.recordedByAccountId).toBe(op);
  });
});
