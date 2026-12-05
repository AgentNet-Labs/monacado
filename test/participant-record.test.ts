/**
 * Participant record contracts, privacy guard, and scope boundaries (Phase 0M.5).
 *
 * Offline: no database, no network, no clock. The database-backed behaviour
 * lives in `participant-persistence.integration.test.ts`.
 *
 * The privacy assertions here are deliberately structural — they read the Prisma
 * schema and the committed source files rather than exercising a function. A test
 * that only checks "the projector does not emit an email" passes right up until
 * someone writes a second projector; a test that checks "there is no column an
 * email could be stored in" keeps holding.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ACTIVATION_DECISIONS,
  DRAFT_WRITABLE_PARTICIPANT_STATUSES,
  PARTICIPANT_PROFILE_SECTIONS,
  PRIVATE_PARTICIPANT_KEY_FRAGMENT_LIST,
  PUBLIC_PARTICIPANT_PROJECTION_FIELDS,
  ParticipantOnboardingGates,
  ParticipantProfileMarkers,
  ParticipantProfileRecord,
  CreateDraftParticipantInput,
  UpdateParticipantProfileInput,
  deriveProfileCompleteness,
  findParticipantPrivacyViolations,
  isDraftWritableParticipantStatus,
} from "../src/contracts/marketplace/participant-record";
import {
  PARTICIPANT_STATUSES,
  MARKETPLACE_ROLES,
} from "../src/contracts/marketplace/participant";
import { MARKETPLACE_CAPABILITIES } from "../src/contracts/marketplace/capability";

const source = (path: string): string =>
  readFileSync(new URL(path, import.meta.url).pathname, "utf8");

/**
 * Strip comments so a scan asserts about CODE, not prose.
 *
 * Necessary rather than fastidious: these modules document what they refuse, so
 * the words "capsule", "process.env", and "address" all appear legitimately in
 * doc comments explaining their own absence. A scan that could not tell the two
 * apart would force the documentation to be deleted to make the test pass, which
 * is exactly backwards.
 */
const codeOnly = (text: string): string =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n");

const SCHEMA = source("../prisma/schema.prisma");
const SCHEMA_CODE = codeOnly(SCHEMA);

const ALL_MARKERS_DONE: ParticipantProfileMarkers = {
  identityComplete: true,
  businessStructureComplete: true,
  representativesComplete: true,
  commercialProfileComplete: true,
  riskComplete: true,
  payoutConfigurationComplete: true,
  documentsComplete: true,
};

const ALL_GATES_PASSED: ParticipantOnboardingGates = {
  emailVerifiedAt: "2027-05-01T10:00:00.000Z",
  termsAcceptedAt: "2027-05-01T10:01:00.000Z",
  termsVersion: "terms/2027-01",
};

describe("participant profile completeness (derived, never stored)", () => {
  it("is COMPLETE only when every section and both gates are satisfied", () => {
    expect(deriveProfileCompleteness(ALL_MARKERS_DONE, ALL_GATES_PASSED)).toBe("COMPLETE");
  });

  it("is INCOMPLETE when any single section is outstanding", () => {
    for (const key of Object.keys(ALL_MARKERS_DONE) as (keyof ParticipantProfileMarkers)[]) {
      const markers = { ...ALL_MARKERS_DONE, [key]: false };
      expect(deriveProfileCompleteness(markers, ALL_GATES_PASSED)).toBe("INCOMPLETE");
    }
  });

  it("is INCOMPLETE without email verification", () => {
    const gates = { ...ALL_GATES_PASSED, emailVerifiedAt: null };
    expect(deriveProfileCompleteness(ALL_MARKERS_DONE, gates)).toBe("INCOMPLETE");
  });

  it("is INCOMPLETE without terms acceptance", () => {
    const gates = { ...ALL_GATES_PASSED, termsAcceptedAt: null };
    expect(deriveProfileCompleteness(ALL_MARKERS_DONE, gates)).toBe("INCOMPLETE");
  });

  it("refuses terms acceptance with no recorded version", () => {
    // "They agreed" without "to what" is not an enforceable record.
    const gates = { ...ALL_GATES_PASSED, termsVersion: null };
    expect(deriveProfileCompleteness(ALL_MARKERS_DONE, gates)).toBe("INCOMPLETE");
  });

  it("has no stored completeness column in the schema", () => {
    const profileModel = SCHEMA.slice(
      SCHEMA.indexOf("model ParticipantProfile {"),
      SCHEMA.indexOf("model ParticipantActivation {"),
    );
    expect(profileModel).not.toMatch(/^\s+completeness\s/m);
  });
});

describe("draft-only scope", () => {
  it("permits writing only DRAFT, PROFILE_INCOMPLETE, and PROFILE_COMPLETE", () => {
    expect([...DRAFT_WRITABLE_PARTICIPANT_STATUSES]).toEqual([
      "DRAFT",
      "PROFILE_INCOMPLETE",
      "PROFILE_COMPLETE",
    ]);
  });

  /* PHASE 1.17 ADDED `CLOSED` TO THIS LOOP, and it is the assertion the phase
     turns on. 0M.5 admitted CLOSED to the writable set for the one case that
     needs no decision — a draft giving up — but the gate reads only the TARGET
     status, and the 0M.1 table reaches CLOSED from ACTIVE, RESTRICTED,
     SUSPENDED, and UNDER_REVIEW too. So the member admitted for the narrow case
     authorised the wide one: the single irreversible act in this subsystem was
     also the only one reachable with no actor, no authorization, and no record.
     Closure is now `closeParticipant`, on the participant's own authority. */
  it("refuses every status that requires a governed decision, closure included", () => {
    for (const status of [
      "UNDER_REVIEW",
      "ACTIVE",
      "RESTRICTED",
      "SUSPENDED",
      "CLOSED",
    ] as const) {
      expect(isDraftWritableParticipantStatus(status)).toBe(false);
    }
  });

  it("classifies every participant status as writable or not, with none unaccounted for", () => {
    for (const status of PARTICIPANT_STATUSES) {
      expect(typeof isDraftWritableParticipantStatus(status)).toBe("boolean");
    }
    expect(DRAFT_WRITABLE_PARTICIPANT_STATUSES.length).toBeLessThan(PARTICIPANT_STATUSES.length);
  });

  it("keeps payment readiness off every participant table", () => {
    /* Phase 0M.5 had no payment storage at all, so nothing could report ENABLED.
       Phase 0M.8 added `ParticipantPaymentAccount` — narrowed here rather than
       deleted, on the same reasoning as the Order/Review assertion below: what
       0M.5 actually claims is that *it* added none, and the separation it was
       protecting is the one that still holds.

       That separation is the axis boundary. Readiness lives on a table of its
       own, never as a column on the participant, so disabling a provider account
       and suspending a participant stay different writes. There is still no
       `paymentReadiness` column anywhere. */
    expect(SCHEMA_CODE).not.toMatch(/paymentReadiness/);

    const participantModel = SCHEMA_CODE.match(/model MarketplaceParticipant \{[\s\S]*?\n\}/)?.[0];
    expect(participantModel).toBeDefined();
    /* Phase 1.46A narrows this by exactly one line: the back-relation to the
       append-only `ParticipantReadinessAct` audit, which Prisma requires on both
       sides. It is a list of attribution rows on their own table, not a column
       — the axis boundary above is unchanged. */
    const participantColumns = participantModel!
      .split("\n")
      .filter((line) => !/^\s*readinessActs\s+ParticipantReadinessAct\[\]\s*$/.test(line))
      .join("\n");
    expect(participantColumns).not.toMatch(/readiness/i);
    expect(participantModel).not.toMatch(/providerAccountRef/);
  });

  it("creates no participant Node or participant capsule model", () => {
    expect(SCHEMA_CODE).not.toMatch(/model ParticipantNode/);
    expect(SCHEMA_CODE).not.toMatch(/model MarketplaceParticipantCapsule/);
  });

  it("keeps the participant's own tables free of order and review facts", () => {
    /* Storefront persistence arrived in Phase 0M.3C, Offer persistence in 0M.6,
       Listing persistence in 0M.7, and Order plus review-submission authority in
       0M.9 — this assertion was narrowed at each rather than deleted. With 0M.9
       every model it named now legitimately exists, so narrowing once more would
       leave a loop over nothing. It is restated instead in the durable form the
       neighbouring Offer assertion already uses: the boundary 0M.5 guards is not
       "no Order table exists anywhere" but that a PARTICIPANT table never carries
       a purchase or a review. An Order references a participant; a participant
       restates no order fact. */
    const participantTables = codeOnly(
      SCHEMA.slice(
        SCHEMA.indexOf("model MarketplaceParticipant {"),
        SCHEMA.indexOf("model Storefront {"),
      ),
    );
    for (const field of [
      "orderId",
      "purchasedAt",
      "quotedCommercialRetailAmountMinorUnits",
      "buyerKind",
      "guestClaimCodeDigest",
      "reviewSubmissionId",
      "reviewKind",
      "purchaseEvidenceId",
      "amountMinorUnits",
    ]) {
      expect(participantTables, field).not.toContain(field);
    }
  });

  it("keeps the participant's own tables free of Offer facts", () => {
    /* The boundary 0M.5 guards is not "no Offer table exists anywhere" — 0M.6
       built one — but that a PARTICIPANT table never carries commercial terms.
       An Offer references a participant; a participant restates no Offer fact. */
    /* Back-relation lists (`field Model[]`) name another model, not a stored
       fact; they are skipped so a relation onto, e.g., the Phase 1.46E
       `PromotedListingCommercialUnavailability` model (whose name contains
       "availability") is not mistaken for an Offer fact column. */
    const participantTables = codeOnly(
      SCHEMA.slice(
        SCHEMA.indexOf("model MarketplaceParticipant {"),
        SCHEMA.indexOf("model Storefront {"),
      ),
    )
      .split("\n")
      .filter((line) => !/^\s*\w+\s+\w+\[\]/.test(line))
      .join("\n");
    for (const field of [
      "wholesalePrice",
      "commissionBasisPoints",
      "fixedCommission",
      "priceType",
      "availability",
      "calculatedCommission",
      "retailPrice",
      "salePrice",
    ]) {
      expect(participantTables).not.toContain(field);
    }
  });
});

describe("private profile has no storage for private content", () => {
  const profileModel = codeOnly(
    SCHEMA.slice(
      SCHEMA.indexOf("model ParticipantProfile {"),
      SCHEMA.indexOf("model ParticipantActivation {"),
    ),
  );

  it("declares only markers, gates, identifiers, and timestamps", () => {
    const declared = profileModel
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => /^[a-zA-Z]\w*\s+\w/.test(line))
      .map((line) => line.split(/\s+/)[0]!)
      // The `model ParticipantProfile {` header line itself.
      .filter((name) => name !== "model");

    expect(declared.sort()).toEqual(
      [
        "businessStructureComplete",
        "commercialProfileComplete",
        "createdAt",
        "documentsComplete",
        "emailVerifiedAt",
        "id",
        "identityComplete",
        "participant",
        "participantId",
        "payoutConfigurationComplete",
        "representativesComplete",
        "riskComplete",
        "termsAcceptedAt",
        "termsVersion",
        "updatedAt",
      ].sort(),
    );
  });

  it("has no column for any private identity, contact, payment, or moderation value", () => {
    for (const forbidden of [
      "legalName",
      "tradingName",
      "address",
      "dateOfBirth",
      "taxId",
      "ssn",
      "phone",
      "bankAccount",
      "iban",
      "routingNumber",
      "stripeAccountId",
      "providerAccountRef",
      "documentRef",
      "moderationNote",
      "internalNote",
      "riskScore",
    ]) {
      expect(profileModel).not.toContain(forbidden);
    }
  });

  it("stores the email VERIFICATION INSTANT but never an email address", () => {
    expect(profileModel).toContain("emailVerifiedAt");
    // No column that could hold the address itself.
    expect(profileModel).not.toMatch(/^\s+email\s+String/m);
    expect(profileModel).not.toContain("verifiedEmail");
  });

  it("keeps the profile record contract closed against unknown keys", () => {
    const valid = {
      profileId: "mon:mprof:0123456789ABCDEFGHJKMNPQRS",
      participantId: "mon:mpart:0123456789ABCDEFGHJKMNPQRS",
      markers: ALL_MARKERS_DONE,
      gates: ALL_GATES_PASSED,
      completeness: "COMPLETE" as const,
      createdAt: "2027-05-01T10:00:00.000Z",
      updatedAt: "2027-05-01T10:00:00.000Z",
    };
    expect(ParticipantProfileRecord.safeParse(valid).success).toBe(true);
    expect(
      ParticipantProfileRecord.safeParse({ ...valid, legalName: "Ada Lovelace" }).success,
    ).toBe(false);
  });

  it("refuses a private field smuggled into a profile update input", () => {
    const base = {
      participantId: "mon:mpart:0123456789ABCDEFGHJKMNPQRS",
      now: "2027-05-01T10:00:00.000Z",
    };
    expect(UpdateParticipantProfileInput.safeParse(base).success).toBe(true);
    expect(
      UpdateParticipantProfileInput.safeParse({ ...base, residentialAddress: "1 Main St" })
        .success,
    ).toBe(false);
    expect(
      UpdateParticipantProfileInput.safeParse({
        ...base,
        markers: { identityComplete: true, legalName: "Ada" },
      }).success,
    ).toBe(false);
  });
});

describe("participant privacy guard", () => {
  it("finds a private key at any depth", () => {
    const findings = findParticipantPrivacyViolations({
      participantStatus: "DRAFT",
      nested: { deeper: [{ emailAddress: "person@example.com" }] },
    });
    expect(findings).toHaveLength(1);
    expect(findings[0]!.path).toBe("nested.deeper[0].emailAddress");
    expect(findings[0]!.fragment).toBe("email");
  });

  it("refuses credentials, session data, payment identifiers, and moderation notes", () => {
    for (const key of [
      "passwordHash",
      "sessionToken",
      "stripeAccountId",
      "payoutBankAccount",
      "underwritingStatus",
      "residentialAddress",
      "phoneNumber",
      "internalNote",
      "moderationFlag",
    ]) {
      expect(findParticipantPrivacyViolations({ [key]: "x" })).toHaveLength(1);
    }
  });

  it("Phase 1.46B withdrew the paymentReadiness exception — the scan is strict for every payment key", () => {
    // The field was retired (Contract §31.7), so its exception went with it.
    expect(findParticipantPrivacyViolations({ paymentReadiness: "NOT_STARTED" })).toHaveLength(1);
    expect(findParticipantPrivacyViolations({ paymentMethodToken: "x" })).toHaveLength(1);
    expect(findParticipantPrivacyViolations({ paymentProviderAccountId: "acct_1" })).toHaveLength(1);
  });

  it("permits the approved public projection field set", () => {
    const projection = {
      publicParticipantRef: "an:node:0123456789ABCDEFGHJKMNPQRS",
      roles: [{ role: "SELLER", active: true }],
      participantStatus: "ACTIVE",
    };
    expect(findParticipantPrivacyViolations(projection)).toEqual([]);
  });

  it("covers every category the phase brief names", () => {
    for (const fragment of [
      "email",
      "password",
      "session",
      "stripe",
      "payment",
      "underwriting",
      "address",
      "phone",
      "moderation",
    ]) {
      expect(PRIVATE_PARTICIPANT_KEY_FRAGMENT_LIST).toContain(fragment);
    }
  });
});

describe("public participant projection ruling (0M.1 decision 4)", () => {
  it("names a closed field set that excludes private, credential, and payment data", () => {
    expect([...PUBLIC_PARTICIPANT_PROJECTION_FIELDS]).toEqual([
      "publicParticipantRef",
      "roles",
      "participantStatus",
    ]);
  });

  it("emits no projection function in this phase", () => {
    const contract = source("../src/contracts/marketplace/participant-record.ts");
    expect(contract).not.toContain("export function projectPublicParticipant");
  });

  it("carries no display name, because none is stored", () => {
    expect(PUBLIC_PARTICIPANT_PROJECTION_FIELDS as readonly string[]).not.toContain("displayName");
    expect(SCHEMA_CODE.slice(SCHEMA_CODE.indexOf("model MarketplaceParticipant {"))).not.toContain(
      "displayName",
    );
  });
});

describe("Creator vs Seller ruling (0M.1 decision 1)", () => {
  it("keeps one neutral participant identity with additive roles", () => {
    expect([...MARKETPLACE_ROLES]).toEqual(["SELLER", "PROMOTER", "BUYER"]);
    /* No second IDENTITY table competing with MarketplaceParticipant.
     *
     * Matched on the declaration itself rather than a prefix. Phase 1.9 added
     * `SellerRefundPolicy` — a policy a participant OWNS, with a foreign key to
     * them — and a prefix match would read that as a rival identity. What the
     * ruling forbids is a `Seller` or `Creator` entity standing beside
     * `MarketplaceParticipant`, which is what these now check for exactly. */
    expect(SCHEMA_CODE).not.toContain("model Creator {");
    expect(SCHEMA_CODE).not.toContain("model Seller {");
  });
});

describe("service and contract boundaries", () => {
  it("keeps the participant service free of clocks, randomness, and env reads", () => {
    const service = codeOnly(source("../src/server/marketplace/participant-service.ts"));
    expect(service).not.toContain("Date.now(");
    expect(service).not.toContain("Math.random(");
    expect(service).not.toContain("process.env");
  });

  it("adds no HTTP route or UI", () => {
    const service = codeOnly(source("../src/server/marketplace/participant-service.ts"));
    for (const forbidden of ["NextRequest", "NextResponse", "export async function GET", "export async function POST"]) {
      expect(service).not.toContain(forbidden);
    }
  });

  it("does not export marketplace contracts through the browser-facing barrel", () => {
    const barrel = source("../src/contracts/index.ts");
    expect(barrel).not.toContain("marketplace/participant");
  });

  it("never reads the profile while materializing a subject", () => {
    const mapper = codeOnly(source("../src/server/marketplace/participant-mapper.ts"));
    const fn = mapper.slice(mapper.indexOf("export function toMarketplaceSubject"));
    expect(fn).not.toContain("profile");
    expect(fn).not.toContain("ProfileRow");
  });

  it("touches no Registrar, Publisher, Node, or capsule code", () => {
    for (const file of [
      "../src/server/marketplace/participant-service.ts",
      "../src/server/marketplace/participant-mapper.ts",
      "../src/contracts/marketplace/participant-record.ts",
    ]) {
      // Precise tokens, not the bare word "capsule": these modules legitimately
      // import identifier regexes from `contracts/capsule/identity`, which is
      // the shared identity vocabulary and not capsule generation.
      const code = codeOnly(source(file));
      for (const forbidden of [
        "Registrar",
        "registrar",
        "@context",
        "CapsuleProjection",
        "finalize",
        "publishedBy",
        "an:node:",
        "AnsNodeId",
      ]) {
        expect(code).not.toContain(forbidden);
      }
    }
  });
});

describe("vocabularies", () => {
  it("names seven onboarding sections and three activation decisions", () => {
    expect(PARTICIPANT_PROFILE_SECTIONS).toHaveLength(7);
    expect([...ACTIVATION_DECISIONS]).toEqual([
      "APPROVED",
      "MORE_INFORMATION_REQUIRED",
      "REJECTED",
    ]);
  });

  it("still exposes exactly fourteen marketplace capabilities", () => {
    /* Twelve until Phase 0M.7 added `listing:seller_direct:create`, which 0M.1's
       vocabulary lacked because it predates 0M.4A splitting Listings into
       SELLER_DIRECT and PROMOTED; fourteen since Phase 1.39 added
       `product:activate`. The count is pinned rather than loosened. */
    expect(MARKETPLACE_CAPABILITIES).toHaveLength(14);
    expect(MARKETPLACE_CAPABILITIES).toContain("product:activate");
    expect(MARKETPLACE_CAPABILITIES).toContain("listing:seller_direct:create");
  });

  it("accepts at most three initial roles on a draft participant", () => {
    const base = { accountId: "mon:acct:0123456789ABCDEFGHJKMNPQRS", now: "2027-05-01T10:00:00.000Z" };
    expect(
      CreateDraftParticipantInput.safeParse({
        ...base,
        initialRoles: ["SELLER", "PROMOTER", "BUYER"],
      }).success,
    ).toBe(true);
    expect(
      CreateDraftParticipantInput.safeParse({ ...base, initialRoles: ["INTERNAL_OPERATOR"] })
        .success,
    ).toBe(false);
  });
});
