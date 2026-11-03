/**
 * Identity, session, and entitlement contracts (Phase 0E.7.4.2A).
 *
 * The minimum honest foundation for authenticating a human account and proving an
 * explicit internal operational entitlement. It is **not** a role system, not an
 * onboarding flow, and not a profile.
 *
 * Four properties shape everything below:
 *
 *   1. **The account id is the only authorization key.** Opaque, durable, and
 *      never derived from the email — an address is a mutable contact detail that
 *      a person may change or that may be reassigned, so binding an entitlement to
 *      it would make authorization follow the mailbox rather than the person.
 *
 *   2. **Capabilities are a closed vocabulary**, not free-form strings. One
 *      capability exists in this phase. Generalized RBAC is deliberately absent:
 *      an unbounded permission language is a much larger security surface than the
 *      single question this foundation has to answer.
 *
 *   3. **Nothing secret survives projection.** No schema here carries a password,
 *      a password hash, a raw session token, a token hash, or a cookie — so a
 *      projection cannot leak one by accident.
 *
 *   4. **Every instant is explicit.** No schema or function here reads a clock or
 *      generates randomness; both are injected at the service boundary.
 *
 * Pure data. Not exported through the browser-facing contracts barrel.
 */

import { z } from "zod";
import {
  ACCOUNT_EMAIL_CHALLENGE_ID_RE,
  ACCOUNT_ENTITLEMENT_ID_RE,
  ACCOUNT_ID_RE,
  ACCOUNT_PASSWORD_RESET_CHALLENGE_ID_RE,
  ACCOUNT_SESSION_ID_RE,
} from "../capsule/identity";

// — Identity —

export const AccountId = z.string().regex(ACCOUNT_ID_RE, "accountId must be mon:acct:<opaque>");
export type AccountId = z.infer<typeof AccountId>;

export const AccountSessionId = z
  .string()
  .regex(ACCOUNT_SESSION_ID_RE, "sessionId must be mon:asess:<opaque>");
export type AccountSessionId = z.infer<typeof AccountSessionId>;

export const AccountEntitlementId = z
  .string()
  .regex(ACCOUNT_ENTITLEMENT_ID_RE, "entitlementId must be mon:aent:<opaque>");
export type AccountEntitlementId = z.infer<typeof AccountEntitlementId>;

// — Email —

/** Bounded by RFC 5321's practical maximum. */
export const MAX_EMAIL_LENGTH = 320;

/**
 * A deliberately conservative address shape: one `@`, no whitespace, no angle
 * brackets or commas, and a dotted domain. This is a *storage* guard, not an
 * attempt to implement RFC 5322 — deliverability is proven by sending mail, which
 * this phase does not do.
 */
export const EMAIL_RE = /^[^\s@<>,;"]{1,64}@[^\s@<>,;".]+(\.[^\s@<>,;".]+)+$/;

export const AccountEmail = z
  .string()
  .min(3)
  .max(MAX_EMAIL_LENGTH)
  .regex(EMAIL_RE, "must be a plausible email address");

/**
 * Deterministic normalisation: trim, then lowercase.
 *
 * Provider-specific canonicalisation is deliberately **not** performed. Stripping
 * dots or `+tags` is a Gmail convention, not a rule of email, and applying it
 * would merge `a.b@example.com` and `ab@example.com` into one account at
 * providers where those are genuinely different mailboxes — silently handing one
 * person's account to another. Case-folding is the only transformation the
 * standard actually supports treating as equivalent in practice.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

// — Password —

/**
 * Twelve, not eight. These accounts gate internal operational data, and the
 * cheapest meaningful defence against credential stuffing is length.
 */
export const MIN_PASSWORD_LENGTH = 12;

/**
 * An upper bound so a single request cannot hand the hasher an arbitrarily large
 * input. Argon2id has no bcrypt-style 72-byte truncation, so this is purely an
 * abuse bound, not a security ceiling.
 */
export const MAX_PASSWORD_LENGTH = 256;

export const AccountPassword = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `password must be at least ${MIN_PASSWORD_LENGTH} characters`)
  .max(MAX_PASSWORD_LENGTH, `password must be at most ${MAX_PASSWORD_LENGTH} characters`);

// — Account —

/** ACTIVE may authenticate; DISABLED may not, and its sessions stop resolving. */
export const ACCOUNT_STATUSES = ["ACTIVE", "DISABLED"] as const;
export const AccountStatus = z.enum(ACCOUNT_STATUSES);
export type AccountStatus = z.infer<typeof AccountStatus>;

export const AccountName = z.string().trim().min(1).max(191);

/**
 * A declared first or last name (Phase 1.37; Contract §4).
 *
 * **What the account holder says their name is — nothing more.** It is not KYC,
 * not a legal-name check, and not proof of identity, and no rule here pretends
 * otherwise: surrounding whitespace is trimmed, a value that is empty after
 * trimming is refused, and the length is bounded by the column. No character
 * set, casing, or format rule is imposed, because none is governed and any such
 * rule would refuse real names.
 */
export const AccountDeclaredName = z.string().trim().min(1).max(191);

/**
 * How an account's address stands at the moment it is created (Phase 1.27).
 *
 * Explicit on the creation contract rather than implied by the caller, because
 * the two dispositions have opposite security postures and the difference must
 * be visible at every call site:
 *
 *   UNVERIFIED     — nobody has proved control of this address. The account
 *                    may authenticate and do onboarding work, but cannot take a
 *                    Storefront public until a verification challenge is
 *                    consumed. This is what **public sign-up** uses, and it is
 *                    the default precisely so that a caller who does not think
 *                    about it gets the unproved state rather than a vouched one.
 *   ADMINISTRATIVE — created already usable by an operator, a fixture, or
 *                    `scripts/db-check.ts`. The operator vouches for the
 *                    address; no link is sent and none is expected. It is NOT a
 *                    claim that the address was ever proved, which is why the
 *                    provenance is recorded rather than collapsed into a boolean.
 */
export const ACCOUNT_EMAIL_VERIFICATION_DISPOSITIONS = ["UNVERIFIED", "ADMINISTRATIVE"] as const;
export const AccountEmailVerificationDisposition = z.enum(
  ACCOUNT_EMAIL_VERIFICATION_DISPOSITIONS,
);
export type AccountEmailVerificationDisposition = z.infer<
  typeof AccountEmailVerificationDisposition
>;

/**
 * How an account's `emailVerifiedAt` came to be set. Durable provenance, because
 * a timestamp alone cannot distinguish proof from convenience.
 *
 * `PRE_VERIFICATION_BACKFILL` marks an account that predates Phase 1.27 and was
 * grandfathered by the migration so it could still sign in. It is a
 * **compatibility state transition, not evidence** that the address was ever
 * proved, and it is a distinct value so that a later reader can tell.
 */
export const ACCOUNT_EMAIL_VERIFICATION_SOURCES = [
  "SELF_SERVICE_TOKEN",
  "ADMINISTRATIVE",
  "PRE_VERIFICATION_BACKFILL",
] as const;
export const AccountEmailVerificationSource = z.enum(ACCOUNT_EMAIL_VERIFICATION_SOURCES);
export type AccountEmailVerificationSource = z.infer<typeof AccountEmailVerificationSource>;

export const CreateAccountInput = z
  .strictObject({
    name: AccountName,
    /**
     * Phase 1.37. Optional HERE because administrative creation — an operator, a
     * fixture, `scripts/db-check.ts` — may have nobody to declare a name, and an
     * absent declaration must stay absent rather than be invented. Public sign-up
     * always supplies both: `SignUpRequest` requires them. Declared together or
     * not at all (refined below), so a half-declared identity cannot be stored.
     */
    firstName: AccountDeclaredName.optional(),
    lastName: AccountDeclaredName.optional(),
    email: AccountEmail,
    password: AccountPassword,
    createdAt: z.iso.datetime(),
    /** Defaults to ACTIVE; present so a disabled account can be seeded in a test. */
    status: AccountStatus.optional(),
    /**
     * Defaults to `UNVERIFIED` — the fail-closed direction. A caller that needs an
     * immediately-usable account says so, and the one caller that must never say so
     * is public sign-up.
     */
    emailVerification: AccountEmailVerificationDisposition.optional(),
  })
  .refine((input) => (input.firstName === undefined) === (input.lastName === undefined), {
    message: "firstName and lastName are declared together or not at all",
    path: ["lastName"],
  });
export type CreateAccountInput = z.infer<typeof CreateAccountInput>;

export const AuthenticateAccountInput = z.strictObject({
  email: z.string().min(1).max(MAX_EMAIL_LENGTH),
  password: z.string().min(1).max(MAX_PASSWORD_LENGTH),
});
export type AuthenticateAccountInput = z.infer<typeof AuthenticateAccountInput>;

/**
 * The safe view of an account.
 *
 * `passwordHash` is absent by construction, not by filtering — there is no field
 * for it, so no projection can carry one.
 */
export const AccountRecord = z.strictObject({
  accountId: AccountId,
  name: z.string(),
  /**
   * The declared first / last name (Phase 1.37), or `null` when none was
   * declared. A declaration, never a verification — see `AccountDeclaredName`.
   */
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  email: z.string(),
  normalizedEmail: z.string(),
  status: AccountStatus,
  createdAt: z.iso.datetime(),
  /**
   * When the address was proved, or `null` if it has not been (Phase 1.27).
   *
   * Safe to carry here: it describes the account's own state to code that has
   * already resolved the account, and it is never returned to an unauthenticated
   * caller — `handleSignUpRequest` answers `{ registered: true }` and nothing
   * else, precisely so this cannot become an enumeration signal.
   */
  emailVerifiedAt: z.iso.datetime().nullable(),
  /** Provenance for the above. `null` exactly when `emailVerifiedAt` is null. */
  emailVerifiedVia: AccountEmailVerificationSource.nullable(),
});
export type AccountRecord = z.infer<typeof AccountRecord>;

// — Account email verification (Phase 1.27) —

export const AccountEmailChallengeId = z
  .string()
  .regex(ACCOUNT_EMAIL_CHALLENGE_ID_RE, "challengeId must be mon:aevc:<opaque>");
export type AccountEmailChallengeId = z.infer<typeof AccountEmailChallengeId>;

/**
 * How long a verification link lives. Twenty-four hours, matching the
 * participant-contact challenge — a person who registers in the evening should
 * still be able to click the link the next morning, and a link that outlived that
 * is a link sitting in an inbox long after it stopped being expected.
 */
export const ACCOUNT_VERIFICATION_TOKEN_TTL_SECONDS = 24 * 60 * 60;

/** 256 bits. The token is the only secret in the link and is never stored raw. */
export const ACCOUNT_VERIFICATION_TOKEN_BYTES = 32;

export const ACCOUNT_EMAIL_CHALLENGE_STATES = [
  "PENDING",
  "CONSUMED",
  "EXPIRED",
  "SUPERSEDED",
] as const;
export const AccountEmailChallengeState = z.enum(ACCOUNT_EMAIL_CHALLENGE_STATES);
export type AccountEmailChallengeState = z.infer<typeof AccountEmailChallengeState>;

/** Hex SHA-256. The shape of both the token digest and the address digest. */
export const AccountVerificationDigest = z.string().regex(/^[0-9a-f]{64}$/);

/**
 * The safe view of one challenge.
 *
 * There is no field for the raw token, so no projection can carry one — the same
 * construction that keeps `passwordHash` off `AccountRecord`.
 */
export const AccountEmailChallengeRecord = z.strictObject({
  challengeId: AccountEmailChallengeId,
  accountId: AccountId,
  addressDigest: AccountVerificationDigest,
  tokenDigest: AccountVerificationDigest,
  state: AccountEmailChallengeState,
  issuedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  consumedAt: z.iso.datetime().nullable(),
});
export type AccountEmailChallengeRecord = z.infer<typeof AccountEmailChallengeRecord>;

/**
 * Names that must never be persisted on an account verification challenge.
 *
 * Stated so a test can enumerate it. The raw token is first for the obvious
 * reason; the network fields are there because a challenge row is not a log and
 * an address in it would defeat the point of storing only a digest.
 */
export const NEVER_ON_ACCOUNT_EMAIL_CHALLENGE = [
  "token",
  "rawToken",
  "email",
  "address",
  "password",
  "passwordHash",
  "ipAddress",
  "userAgent",
  "attemptCount",
] as const;

// — Account password reset (Phase 1.28) —

export const AccountPasswordResetChallengeId = z
  .string()
  .regex(ACCOUNT_PASSWORD_RESET_CHALLENGE_ID_RE, "challengeId must be mon:aprc:<opaque>");
export type AccountPasswordResetChallengeId = z.infer<typeof AccountPasswordResetChallengeId>;

/**
 * How long a reset link lives. One hour — a twenty-fourth of a verification
 * link's life, because what this link grants is not "this address is yours" but
 * "choose this account's password". A person who asked for one is waiting for it;
 * a link still valid the next day is a credential sitting in an inbox.
 */
export const ACCOUNT_PASSWORD_RESET_TOKEN_TTL_SECONDS = 60 * 60;

/** 256 bits, as for verification. Never stored raw. */
export const ACCOUNT_PASSWORD_RESET_TOKEN_BYTES = 32;

/** The same bounded lifecycle as a verification challenge. */
export const ACCOUNT_PASSWORD_RESET_CHALLENGE_STATES = ACCOUNT_EMAIL_CHALLENGE_STATES;
export const AccountPasswordResetChallengeState = z.enum(ACCOUNT_PASSWORD_RESET_CHALLENGE_STATES);
export type AccountPasswordResetChallengeState = z.infer<
  typeof AccountPasswordResetChallengeState
>;

/** The safe view of one reset challenge. No field can carry the raw token. */
export const AccountPasswordResetChallengeRecord = z.strictObject({
  challengeId: AccountPasswordResetChallengeId,
  accountId: AccountId,
  addressDigest: AccountVerificationDigest,
  tokenDigest: AccountVerificationDigest,
  state: AccountPasswordResetChallengeState,
  issuedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  consumedAt: z.iso.datetime().nullable(),
});
export type AccountPasswordResetChallengeRecord = z.infer<
  typeof AccountPasswordResetChallengeRecord
>;

// — Capabilities —

/**
 * The closed **internal** capability vocabulary.
 *
 * A closed enum rather than a string means an unrecognised capability is a
 * validation failure at the boundary, so a typo grants nothing and an attacker
 * cannot invent one.
 *
 * Every member answers a question about **Monacado's own operations**, never
 * about marketplace participation:
 *
 *   - `publication-worker:status:read` (0E.7.4.1) — may this internal account
 *     read publication-worker operational health?
 *   - `activation:review` (0M.8) — may this internal account make the governed
 *     participant-activation decision?
 *   - `participant:restrict` (0M.R1) — may this internal account impose or lift a
 *     governed participant restriction?

 * `participant:restrict` is separate from `activation:review` rather than folded
 * into it, because a restriction reaches capabilities an activation review never
 * touches: taking a storefront live, publishing an Offer, receiving a payout,
 * accruing commission, submitting reviews. Reusing `activation:review` would
 * silently widen a grant whose holder was approved to decide one admission
 * review — the same one-enum-two-questions drift 0M.1 §1 refuses. It is also
 * deliberately narrow: not `admin`, not `risk:*`, not a wildcard.
 *
 * **This vocabulary and `MARKETPLACE_CAPABILITIES` are disjoint, permanently.**
 * `activation:review` is here and not there because activation review is
 * Monacado's operational act; `activation:submit` is there and not here because
 * submitting is a participant's act. The two answer different questions about
 * different subjects, and a single enum serving both is the drift 0M.1 §1 exists
 * to prevent — `marketplaceCapabilitiesGrantedByInternalEntitlement` and
 * `internalCapabilitiesGrantedByMarketplaceRoles` both return the empty array
 * permanently, in both directions.
 *
 * Membership is granted **only** by an explicit active `AccountEntitlement`.
 * Nothing about holding a marketplace role, owning a participant, or owning the
 * account grants a member of this list.
 */
export const ACCOUNT_CAPABILITIES = [
  "publication-worker:status:read",
  "activation:review",
  "participant:restrict",
  "participant:commerce-approve",
  /**
   * Phase 1.13. A FIFTH NARROW GRANT, minted rather than folded in, for the
   * reason 0M.9 gave when it minted the fourth: an existing internal capability
   * is not a place to put a new authority merely because it is also internal.
   *
   * This one is narrow in an unusually important direction. It authorises
   * READING risk analytics and RECORDING what a reviewer decided. It authorises
   * NOTHING else — in particular it does not authorise imposing a restriction,
   * which remains `participant:restrict` and is checked separately. That
   * separation is the whole safeguard: a reviewer who concludes
   * `SUSPENSION_RECOMMENDED` still cannot act on their own conclusion, so a
   * recommendation can never become its own execution.
   */
  "participant:risk-review",
  /**
   * Phase 1.14. A SIXTH NARROW GRANT, and the widest-reaching one yet, which is
   * precisely why it is minted rather than folded into `participant:restrict`.
   *
   * A restriction withholds a named commercial capability and is structurally
   * forbidden from reaching drafting or `activation:submit` — a participant must
   * be able to answer a restriction. A suspension withholds those too. Reusing
   * the restrict grant would silently hand every current restrictor the power to
   * remove a participant's ability to answer their own case, which is the exact
   * "silent widening" this vocabulary was split to prevent.
   *
   * It authorises suspending AND reinstating, on the precedent
   * `participant:restrict` sets by authorising both imposing and lifting: an
   * authority that can start an adverse action but not end it is worse than one
   * that can do neither.
   */
  "participant:suspend",
  /**
   * Phase 1.19. A SEVENTH NARROW GRANT, and the first that is not about a
   * participant at all.
   *
   * It authorises **starting a refund on a buyer's behalf**. Every capability
   * above it acts on a participant's standing; this one acts on a buyer's
   * Order, which is a different subject entirely — and the subject is why it is
   * minted rather than folded into `participant:commerce-approve`, the only
   * existing grant framed as a commercial operations authority. Clearing a
   * seller to take money and returning a buyer's money are opposite acts on
   * opposite parties.
   *
   * It authorises the **request** and nothing further. Approving a refund and
   * executing one against the provider are separate acts under separate
   * governance, and the refund processor remains the only thing that contacts
   * a provider.
   */
  "refund:initiate",
  /**
   * Phase 1.19. AN EIGHTH NARROW GRANT, for the one-shot act.
   *
   * It authorises approving an assembled dispute-evidence package for
   * submission. Submission is effectively irreversible — a dispute may
   * typically be answered once — and part of what is sent is supplied by the
   * seller, an interested party. So the approval is a named decision by an
   * entitled internal account, and until Phase 1.19 the account was whatever
   * string the caller passed.
   *
   * Not `participant:risk-review`, whose own note scopes it to reading metrics
   * and recording a conclusion and explicitly authorises nothing executable —
   * approving evidence IS the execution authority. Not
   * `participant:commerce-approve`, which would hand every commerce approver
   * the power to spend a dispute's single response window.
   *
   * It authorises the approval decision only. It does not authorise the
   * provider call, which `submitDisputeEvidence` performs as a separate act.
   */
  "dispute:evidence:approve",
  /**
   * Phase 1.20. A NINTH GRANT, and the first whose subject is not one named
   * party but **every future transaction on the platform**.
   *
   * It authorises recording and activating the versioned commercial terms
   * Monacado itself publishes: the commercial policy that sets retention on
   * every sale, and the seller chargeback fee policy that sets what a finalized
   * lost chargeback costs. Both answer the same question — what Monacado
   * charges a seller — so one grant governs both. The two policies are separate
   * *records* for a version-binding reason (sale time versus finalization
   * time), which is not an authority reason.
   *
   * Minted rather than folded in, because every one of the eight grants above
   * acts on a single subject: one participant's standing, one buyer's Order,
   * one dispute, one worker. `participant:commerce-approve` is the nearest by
   * flavour and the worst by fit — it clears one seller to transact; this sets
   * the rate card for all of them.
   *
   * It authorises the policy version. It does not authorise an individual
   * commercial decision, and it confers nothing over a seller's own documents.
   */
  "commercial-policy:govern",
  /**
   * Phase 1.20. A TENTH GRANT, deliberately NOT folded into the ninth.
   *
   * A risk policy version is not a commercial term, it is a safety control:
   * `RiskPolicyVersionRow` carries `requireSellerCommerceApproval` and
   * `requireSellerPaymentReadiness`, so activating a version with those false
   * switches off the commerce-approval and payment-readiness gates
   * marketplace-wide, and `maxSingleOrderCommercialAmountMinorUnits` sets the
   * ceiling on a single sale.
   *
   * Sharing one grant with `commercial-policy:govern` would hand everyone who
   * may set the commission rate the power to disable the pre-live controls.
   * That is the exact silent widening this vocabulary has been split to prevent
   * five times already.
   */
  "risk-policy:govern",
  /**
   * Phase 1.20. AN ELEVENTH GRANT, for the terms the marketplace itself
   * operates under.
   *
   * It authorises putting a Marketplace Policy version in force — the document
   * participants accept, that governs refund rights, dispute duties, and what
   * Monacado may do. Activating one supersedes the standing terms for everybody
   * on the platform.
   *
   * Not `commercial-policy:govern`: that grant sets what Monacado charges, a
   * commercial term. This one changes the rules of participation. They are
   * different governance domains, and an operator trusted to publish a rate is
   * not thereby trusted to republish the terms of service.
   *
   * Bootstrap may still RECORD a draft under the weaker existing rule — a draft
   * governs nobody. Only activation requires this.
   */
  "marketplace-policy:govern",
  /**
   * Phase 1.39. A NARROW GRANT whose subject is one PRODUCT, not a participant.
   *
   * It authorises imposing and lifting a Monacado Product suspension — the
   * administrative commerce block of Contract §9.1 — on the precedent
   * `participant:suspend` sets by authorising both the act and its undo.
   *
   * Minted rather than folded into `participant:suspend`: withdrawing a
   * participant's admission and blocking one Product are different acts with
   * different reach, and reusing the participant grant would silently hand every
   * participant suspender a Product-level authority nobody scoped (and the
   * reverse). Lifting may restore `ACTIVE` only where it existed immediately
   * before the suspension; it never creates it.
   */
  "product:suspend",
  /**
   * Phase 1.39. A NARROW GRANT authorising Monacado to assign or change one
   * Product's tax classification — a Monacado fiscal control fact (Phase 1.6),
   * never a Seller statement.
   *
   * Its own grant rather than a reuse of `product:suspend`,
   * `participant:commerce-approve`, or any role capability: classifying what is
   * sold for tax is neither a commerce block nor an approval of a participant,
   * and no marketplace role, Product authority, or ownership confers it.
   * Classification makes a Product eligible to pass the activation tax gate; it
   * never activates one.
   */
  "product:tax-classify",
  /**
   * Phase 1.46A. A NARROW GRANT authorising Monacado staff to link a participant
   * to its payment-provider account and to record the provider's readiness
   * answer for it — the operator half of provider onboarding.
   *
   * Its own grant rather than a reuse of `activation:review` or
   * `participant:commerce-approve`: linking an account and asking the provider
   * where it stands decides nothing about admission or commerce. It never
   * confers readiness either — an account is linked `NOT_STARTED`, and every
   * later value is the provider's observed answer (`recordObservedProviderState`).
   * The holder may not act on the participant their own account owns.
   */
  "participant:payment-account",
  /**
   * The first-operator governance phase. The only META capability: it governs
   * who holds other capabilities rather than any marketplace act.
   *
   * Deliberately NOT a grant-any-capability authority. Its holder may grant and
   * revoke exactly the capabilities `ENTITLEMENT_GOVERNED_CAPABILITIES` names
   * (`commercial-policy:govern` and `marketplace-policy:govern`), and nothing
   * else — not itself, and not any participant-facing or money-moving grant.
   * It is also the ONLY capability that may be first-bootstrapped, once ever,
   * by `operator:bootstrap`. See `entitlement-governance.ts`.
   */
  "entitlement:govern",
] as const;
export const AccountCapability = z.enum(ACCOUNT_CAPABILITIES);
export type AccountCapability = z.infer<typeof AccountCapability>;

export const ENTITLEMENT_STATUSES = ["ACTIVE", "REVOKED"] as const;
export const EntitlementStatus = z.enum(ENTITLEMENT_STATUSES);
export type EntitlementStatus = z.infer<typeof EntitlementStatus>;

export const GrantAccountEntitlementInput = z.strictObject({
  accountId: AccountId,
  capability: AccountCapability,
  grantedAt: z.iso.datetime(),
});
export type GrantAccountEntitlementInput = z.infer<typeof GrantAccountEntitlementInput>;

export const RevokeAccountEntitlementInput = z.strictObject({
  accountId: AccountId,
  capability: AccountCapability,
  revokedAt: z.iso.datetime(),
});
export type RevokeAccountEntitlementInput = z.infer<typeof RevokeAccountEntitlementInput>;

export const AccountEntitlementRecord = z.strictObject({
  entitlementId: AccountEntitlementId,
  accountId: AccountId,
  capability: AccountCapability,
  status: EntitlementStatus,
  grantedAt: z.iso.datetime(),
  revokedAt: z.iso.datetime().nullable(),
});
export type AccountEntitlementRecord = z.infer<typeof AccountEntitlementRecord>;

// — Session —

/** Bounds on a session's lifetime. */
export const MIN_SESSION_TTL_SECONDS = 60;
export const MAX_SESSION_TTL_SECONDS = 2_592_000; // 30 days
/**
 * Twelve hours. Long enough that an operator is not re-authenticating through an
 * incident, short enough that a forgotten session is not a standing key.
 */
export const DEFAULT_SESSION_TTL_SECONDS = 43_200;

export const CreateAccountSessionInput = z.strictObject({
  accountId: AccountId,
  createdAt: z.iso.datetime(),
  ttlSeconds: z.int().min(MIN_SESSION_TTL_SECONDS).max(MAX_SESSION_TTL_SECONDS),
});
export type CreateAccountSessionInput = z.infer<typeof CreateAccountSessionInput>;

/**
 * The safe view of a session. There is no `tokenHash` field and no `token` field:
 * the raw token is returned exactly once, from `createAccountSession`, as a value
 * separate from this record.
 */
export const AccountSessionRecord = z.strictObject({
  sessionId: AccountSessionId,
  accountId: AccountId,
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  revokedAt: z.iso.datetime().nullable(),
  lastSeenAt: z.iso.datetime().nullable(),
});
export type AccountSessionRecord = z.infer<typeof AccountSessionRecord>;

// — Authenticated principal —

/**
 * Actor types a resolved session may produce.
 *
 * `INTERNAL_OPERATOR` is reached **only** through an active persisted
 * entitlement. An ordinary authenticated account is `ACCOUNT` — a perfectly valid
 * authenticated principal that simply holds no internal capability. Keeping the
 * two distinct is what stops "logged in" from drifting into "authorized".
 */
export const PRINCIPAL_ACTOR_TYPES = ["ACCOUNT", "INTERNAL_OPERATOR"] as const;
export const PrincipalActorType = z.enum(PRINCIPAL_ACTOR_TYPES);
export type PrincipalActorType = z.infer<typeof PrincipalActorType>;

/**
 * What a resolved session hands to a route adapter.
 *
 * Enumerated field by field, with no email, name, password hash, token, token
 * hash, cookie, database row, or claims bag. A later route translates this into
 * the Phase 0E.7.4.1 caller context; it must never need anything more than this.
 */
export const AuthenticatedPrincipal = z.strictObject({
  /** Stable and opaque; equal to the account id. */
  actorId: AccountId,
  actorType: PrincipalActorType,
  accountId: AccountId,
  sessionId: AccountSessionId,
  /** Allow-listed from active persisted entitlements. Never from a token claim. */
  capabilities: z.array(AccountCapability).max(ACCOUNT_CAPABILITIES.length),
});
export type AuthenticatedPrincipal = z.infer<typeof AuthenticatedPrincipal>;
