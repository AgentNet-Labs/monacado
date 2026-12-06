/**
 * `/account` wording (Phase 1.29) — pure, so it can be tested without a render.
 *
 * Each status gets a plain-language label rather than its enum name. The labels
 * describe where setup stands; none of them promises an outcome, because every
 * step past DRAFT is Monacado's decision, not the page's.
 *
 * Type-only imports: the setup form is a client component and imports this
 * module, so a runtime import from the zod contracts here would ship them to the
 * browser.
 */

import type {
  MarketplaceRole,
  ParticipantStatus,
  RoleAssignmentStatus,
} from "../../src/contracts/marketplace/participant";
import type {
  StorefrontLifecycleState,
  StorefrontVisibility,
} from "../../src/contracts/marketplace/storefront-source";
import type {
  DeliveryMode,
  GeneralAvailabilityState,
} from "../../src/contracts/product/product.capsule";
import type { ActivationOutstandingItem, ActivationStage } from "../../src/contracts/marketplace/activation-progress";
import type { ProductCompletenessGap } from "../../src/contracts/product/product-completeness";
import type {
  ProductActivationBlocker,
  ProductLifecycleState,
} from "../../src/contracts/product/product-lifecycle";
import type { ProductResaleAvailability } from "../../src/contracts/product/product-resale-availability";
import type {
  OfferActivationBlocker,
  OfferLifecycleState,
  OfferPromotionStatus,
} from "../../src/contracts/marketplace/offer-source";
import type {
  PromotionAuthorizationRequestRefusal,
  PromotionAuthorizationState,
} from "../../src/contracts/marketplace/promotion-authorization";

export const EMAIL_VERIFIED_LABEL = "Verified";
export const EMAIL_UNVERIFIED_LABEL = "Email not verified";

/** Shown only while unverified. Setup is open; going live is what waits. */
export const EMAIL_UNVERIFIED_NOTE =
  "You can start setting up now. Your email address must be verified before anything you set up can go live.";

export const ROLE_LABELS: Readonly<Record<MarketplaceRole, string>> = {
  SELLER: "Seller",
  PROMOTER: "Promoter",
  BUYER: "Buyer",
};

export const ROLE_STATUS_LABELS: Readonly<Record<RoleAssignmentStatus, string>> = {
  DRAFT: "Setup in progress",
  PENDING_ACTIVATION: "Awaiting approval",
  ACTIVE: "Active",
  SUSPENDED: "Suspended",
  REVOKED: "Ended",
};

export const PARTICIPANT_STATUS_LABELS: Readonly<Record<ParticipantStatus, string>> = {
  DRAFT: "Setup in progress",
  PROFILE_INCOMPLETE: "Setup in progress",
  PROFILE_COMPLETE: "Ready to submit for approval",
  UNDER_REVIEW: "Under review",
  ACTIVE: "Approved",
  RESTRICTED: "Restricted",
  SUSPENDED: "Suspended",
  CLOSED: "Closed",
};

// — Storefronts (Phase 1.30) —

export const STOREFRONT_LIFECYCLE_LABELS: Readonly<Record<StorefrontLifecycleState, string>> = {
  DRAFT: "Draft",
  ACTIVE: "Live",
  SUSPENDED: "Suspended",
  CLOSED: "Closed",
};

export const STOREFRONT_VISIBILITY_LABELS: Readonly<Record<StorefrontVisibility, string>> = {
  PRIVATE: "Private",
  UNLISTED: "Unlisted",
  PUBLIC: "Public",
};

/** Shown before the first Storefront. Drafting is open; going live is what waits. */
export const STOREFRONT_INTRO =
  "Create a private draft storefront. Nothing is public until your storefront is approved to go live.";

/** Shown once the included Storefront exists. No price, plan, or link — the upgrade is not built yet. */
export const STOREFRONT_UPGRADE_NOTE = "Additional storefronts require an upgrade.";

export const STOREFRONT_HANDLE_HINT =
  "3–63 characters: lowercase letters, numbers, and single hyphens. It will be part of your storefront's web address once it goes live.";

// — Storefront presentation (Phase 1.31) —

export const STOREFRONT_OPTIONAL_FIELD_HINT =
  "Tagline and summary are optional. Leave one blank to remove it.";

export const STOREFRONT_HANDLE_FIXED_NOTE = "The handle can't be changed yet.";

// — Products (Phase 1.32) —

export const PRODUCT_INTRO =
  "Add a product as a private draft. Drafts are not listed and not for sale.";

export const DELIVERY_MODE_LABELS: Readonly<Record<DeliveryMode, string>> = {
  DIGITAL: "Digital",
  PHYSICAL: "Physical (shipped)",
};

export const AVAILABILITY_LABELS: Readonly<Record<GeneralAvailabilityState, string>> = {
  available: "Available",
  "pre-release": "Pre-release",
  unavailable: "Unavailable",
  discontinued: "Discontinued",
};

// — Product revision and completeness (Phase 1.38) —

/**
 * Content completeness, in the Seller's words. Deliberately not "Active",
 * "Ready", or anything that sounds like the Product may be sold: completeness
 * is about the Product's own description only.
 */
export const PRODUCT_COMPLETENESS_LABELS = {
  complete: "Details complete",
  incomplete: "Details incomplete",
} as const;

/** Each missing requirement, as a short phrase listed after "Missing:". */
export const PRODUCT_COMPLETENESS_GAP_LABELS: Readonly<Record<ProductCompletenessGap, string>> = {
  NAME_MISSING: "name",
  DESCRIPTION_MISSING: "description",
  DELIVERY_MODE_MISSING: "delivery type",
  SHIPPING_POLICY_MISSING: "shipping charge",
};

export const PRODUCT_EDIT_LABEL = "Edit product";

export const SHIPPING_POLICY_LABELS = {
  FREE: "Free shipping",
  FIXED: "Fixed shipping charge",
} as const;

/** Shown when a shipped Product has no shipping decision yet. Never "free". */
export const SHIPPING_POLICY_NONE = "No shipping charge chosen";

/** USD is the only currency this phase charges shipping in. */
export const SHIPPING_CHARGE_CURRENCY = "USD";

export const SHIPPING_CHARGE_HINT = "In US dollars, for example 4.50. For no charge, choose free shipping.";

/** One line, e.g. "Missing: description, shipping charge". */
export function formatCompletenessGaps(missing: readonly ProductCompletenessGap[]): string {
  return `Missing: ${missing.map((gap) => PRODUCT_COMPLETENESS_GAP_LABELS[gap]).join(", ")}`;
}

// — Product lifecycle and activation (Phase 1.39) —

/** The lifecycle badge. Derived on the server; never stored, never chosen here. */
export const PRODUCT_LIFECYCLE_LABELS: Readonly<Record<ProductLifecycleState, string>> = {
  INCOMPLETE: "Incomplete",
  COMPLETE: "Complete",
  ACTIVE: "Active",
  SUSPENDED: "Suspended",
};

/**
 * Follows the badge on every Product. ACTIVE means eligible to sell, not
 * listed: no Listing or Storefront is activated in this phase (Contract §9.1).
 */
export const PRODUCT_NOT_LISTED = "Not listed for sale";

export const PRODUCT_ACTIVATE_LABEL = "Activate product";

/** Beside the button: what activation does, and what it does not. */
export const PRODUCT_ACTIVATE_HINT =
  "Activating makes this product eligible to sell. It does not list it in a storefront.";

/** Why activation is not available yet — one concise reason per blocker. */
export const PRODUCT_ACTIVATION_BLOCKER_LABELS: Readonly<Record<ProductActivationBlocker, string>> = {
  PRODUCT_SUSPENDED: "This product is suspended by Monacado.",
  PRODUCT_INCOMPLETE: "Complete the product details first.",
  EMAIL_UNVERIFIED: "Verify your email address first.",
  FIRST_NAME_MISSING: "Your account has no first name on record.",
  LAST_NAME_MISSING: "Your account has no last name on record.",
  PARTICIPANT_MISSING: "Set up your seller account first.",
  PARTICIPANT_SUSPENDED: "Your account is suspended.",
  PRODUCT_ACTIVATION_RESTRICTED: "Product activation is restricted on your account.",
  PARTICIPANT_NOT_ACTIVE: "Your account has not been approved to sell yet.",
  SELLER_ROLE_NOT_ACTIVE: "Your seller role is not active yet.",
  COMMERCE_APPROVAL_MISSING: "Monacado has not approved your account for selling yet.",
  TAX_CLASSIFICATION_NOT_READY: "Monacado has not classified this product for tax yet.",
};

/** One line naming the first thing in the way, e.g. "Can't activate yet: Verify your email address first." */
export function formatActivationBlocker(blockers: readonly ProductActivationBlocker[]): string | null {
  const first = blockers[0];
  return first === undefined ? null : `Can't activate yet: ${PRODUCT_ACTIVATION_BLOCKER_LABELS[first]}`;
}

// — Resale availability (Phase 1.40) —

/**
 * The Seller's recorded resale choice, stated as a choice — a separate line from
 * the lifecycle badge, never merged into it. `AVAILABLE` on a Product that is
 * not active is shown as a preference that is not in effect, never as resale.
 */
export function formatResaleAvailability(
  resaleAvailability: ProductResaleAvailability,
  resaleEffective: boolean,
): string {
  switch (resaleAvailability) {
    case "NOT_OFFERED":
      return "Not offered for resale";
    case "AVAILABLE":
      return resaleEffective
        ? "Resale available"
        : "Resale preference: Available, currently ineffective because the product is not active";
    case "PAUSED":
      return "Resale paused";
    case "WITHDRAWN":
      return "Withdrawn from resale";
  }
}

/** What resale availability is, and what it is not. */
export const RESALE_AVAILABILITY_HINT =
  "Resale availability is your product-wide permission for third-party resale. It does not create an offer, approve any promoter, or list anything for sale.";

/** The button for each governed target, worded from where the Product stands. */
export function resaleActionLabel(
  current: ProductResaleAvailability,
  target: ProductResaleAvailability,
): string {
  if (target === "AVAILABLE") return current === "PAUSED" ? "Resume resale" : "Make available for resale";
  if (target === "PAUSED") return "Pause resale";
  if (target === "WITHDRAWN") return "Withdraw from resale";
  return "Not offered for resale";
}

/** Why `AVAILABLE` cannot be newly chosen while the Product is not active. */
export const RESALE_REQUIRES_ACTIVE =
  "Resale can be made available only while the product is active.";

/** Shown beside the withdrawal confirmation — it has no way back here. */
export const RESALE_WITHDRAW_WARNING =
  "Withdrawing ends resale availability for this product. Reopening a withdrawn product is not available.";

export const RESALE_WITHDRAW_CONFIRM = "Confirm withdrawal";

/** Shown once withdrawn, where no control remains. */
export const RESALE_WITHDRAWN_NOTE = "Reopening a withdrawn product is not available.";

// — Placements (Phase 1.34) —

/** Shown above the placement control. Placement is not pricing, and says so. */
export const PLACEMENT_INTRO =
  "Add one of your products to one of your storefronts. The listing stays a private draft — no price is set and nothing goes on sale.";

/** The state every placement this phase can create is in. */
export const PLACEMENT_DRAFT_STATUS = "Draft · Not live · Not for sale";

/** A Seller with products but nowhere to put them. No redirect, no upsell. */
export const PLACEMENT_NEEDS_STOREFRONT =
  "Create a storefront to add your products to.";

/** A Seller with a storefront and nothing to put in it. */
export const PLACEMENT_NEEDS_PRODUCT =
  "Add a product before you can add it to a storefront.";

// — Withdrawing a placement (Phase 1.35) —

/** The action label. Says what it removes, in the words a person would use. */
export const PLACEMENT_WITHDRAW_LABEL = "Remove from storefront";

/**
 * Shown beside the action. The two reassurances are the point: a person
 * removing a draft placement needs to know they are not deleting the thing they
 * made or the shop they made it for.
 */
export const PLACEMENT_WITHDRAW_NOTE =
  "This removes the draft listing only. Your product stays in your library and your storefront is unchanged. You can add it again later.";

// — Pricing a placement (Phase 1.36) —

/** The action label when the placement carries no price yet. */
export const PLACEMENT_PRICE_SET_LABEL = "Set price";

/** The action label when it already carries one. */
export const PLACEMENT_PRICE_CHANGE_LABEL = "Change price";

/**
 * Shown inside the pricing control.
 *
 * Two jobs, and the second is the important one: say what a price does, and say
 * what it does NOT do. A person who has just typed an amount is exactly the
 * person most likely to assume the item is now for sale.
 */
export const PLACEMENT_PRICE_NOTE =
  "Set what buyers would pay for this product in this storefront. The listing stays a private draft — pricing it does not make it live or put it on sale.";

/** The label above the amount field. The currency is fixed and shown beside it. */
export const PLACEMENT_PRICE_FIELD_LABEL = "Retail price";

/** The only currency this phase prices in. Shown, never chosen. */
export const PLACEMENT_PRICE_CURRENCY = "USD";

export const PLACEMENT_PRICE_HINT = "Amount in US dollars, for example 19.99.";

/** Shown in place of a price while the placement carries none. */
export const PLACEMENT_PRICE_NONE = "No price set";

/**
 * A stored minor-unit amount as the text a person reads.
 *
 * **Presentation only, and never an input to anything.** The authoritative
 * amount is the integer this is given; nothing derived from this string is ever
 * stored, compared, or sent back to the server, so the division below cannot
 * reach a commercial record. The exact decimal-to-minor-unit conversion — the
 * one that does touch authoritative money — is `parseRetailAmount`, which uses
 * no floating-point arithmetic at all.
 *
 * `Intl.NumberFormat` rather than a hand-built symbol and separator, matching
 * the three existing money formatters in this repository (the checkout result
 * page, the listing page, and the transactional notices). It rounds to the
 * currency's own fraction digits, so the binary approximation of `1999 / 100`
 * formats as `$19.99` exactly.
 *
 * Minor units are assumed to be hundredths, which holds for every currency this
 * phase accepts — `SUPPORTED_RETAIL_CURRENCIES` is `USD` alone. That contract
 * is not imported here: this module is loaded by client components and must
 * stay free of runtime imports from the zod contracts.
 */
export function formatRetailPrice(amountMinorUnits: number, currency: string): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(
    amountMinorUnits / 100,
  );
}

// — Promotion Authorization (Phase 1.41) —

/** Each relationship state in plain words. None of them says anything is for sale. */
export const PROMOTION_AUTHORIZATION_STATE_LABELS: Record<PromotionAuthorizationState, string> = {
  REQUESTED: "Requested",
  APPROVED: "Approved",
  DENIED: "Denied",
  REVOKED: "Revoked",
  CANCELLED: "Cancelled",
};

/** The Seller's per-Product heading, and what approval does and does not do. */
export const PROMOTION_SELLER_HEADING = "Promoters";
export const PROMOTION_SELLER_NOTE =
  "Approving lets that promoter promote this product. It is permission only — nothing goes on sale, and you can revoke it at any time without affecting other promoters.";
export const PROMOTION_APPROVE_LABEL = "Approve";
/**
 * Phase 1.43 — a Promoter with no mName (created before mNames existed). It is
 * never named by anything else, and cannot be approved until it has one.
 */
export const PROMOTION_PROMOTER_MNAME_MISSING = "Promoter without an mName (cannot be approved)";
export const PROMOTION_DENY_LABEL = "Deny";
export const PROMOTION_REVOKE_LABEL = "Revoke";

/**
 * Phase 1.44 — whether an APPROVED Promoter has accepted the Seller's current
 * terms, as the Seller sees it: the exact versions and the date, never an id.
 * Standard terms resumed after a promotion are accepted by the earlier
 * standard + promotional acceptance, which included them.
 */
export function promotionTermsAcceptanceStatus(view: {
  packageAccepted: boolean;
  currentPackage: { standingVersion: string; promotionVersion: string | null };
  acceptance: { standingVersion: string; promotionVersion: string | null; acceptedAt: string } | null;
}): string {
  const versions = (a: { standingVersion: string; promotionVersion: string | null }) =>
    a.promotionVersion === null
      ? `standard terms version ${a.standingVersion}`
      : `standard terms version ${a.standingVersion} + promotional terms version ${a.promotionVersion}`;
  const date = (iso: string) =>
    new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(iso));
  if (view.packageAccepted && view.acceptance !== null) {
    if (view.acceptance.promotionVersion !== view.currentPackage.promotionVersion) {
      return `accepted your current terms (${versions(view.currentPackage)}) on ${date(view.acceptance.acceptedAt)}, as part of ${versions(view.acceptance)}`;
    }
    return `accepted your current terms (${versions(view.acceptance)}) on ${date(view.acceptance.acceptedAt)}`;
  }
  if (view.acceptance !== null) {
    return `hasn't accepted your current terms (last accepted ${versions(view.acceptance)} on ${date(view.acceptance.acceptedAt)})`;
  }
  return "hasn't accepted your current terms yet";
}

/** The Promoter's section. */
export const PROMOTION_PROMOTER_HEADING = "Promotion requests";
export const PROMOTION_PROMOTER_INTRO =
  "Ask a seller for permission to promote one of their products — find one in the promotable catalog, or use a product reference a seller shared with you. Approval is permission only — nothing is for sale until the product and its terms are ready.";
export const PROMOTION_CATALOG_LINK_LABEL = "Browse promotable products";
export const PROMOTION_REQUEST_FIELD_LABEL = "Product reference";
export const PROMOTION_REQUEST_LABEL = "Request permission";
export const PROMOTION_REQUEST_AGAIN_LABEL = "Request again";
export const PROMOTION_NONE = "You haven't asked to promote any products yet.";

/** The Promoter's withdrawal, worded for what it ends. */
export function promotionCancelLabel(state: PromotionAuthorizationState): string {
  return state === "APPROVED" ? "Stop promoting" : "Cancel request";
}

const PROMOTION_REQUEST_REFUSAL_TEXT: Record<PromotionAuthorizationRequestRefusal, string> = {
  ACCOUNT_DISABLED: "this account is disabled",
  EMAIL_UNVERIFIED: "verify your email address",
  FIRST_NAME_MISSING: "add your first name",
  LAST_NAME_MISSING: "add your last name",
  PARTICIPANT_MISSING: "start Promoter setup",
  MARKETPLACE_NAME_MISSING: "your marketplace account has no mName yet — contact Monacado support",
  PARTICIPANT_STATUS_NOT_ELIGIBLE: "your marketplace account isn't eligible",
  PARTICIPANT_SUSPENDED: "your marketplace account is suspended",
  PROMOTER_ROLE_NOT_HELD: "start Promoter setup",
  PROMOTER_ROLE_NOT_ELIGIBLE: "your Promoter setup isn't eligible",
};

/** Why the Promoter cannot request yet, as one sentence. */
export function formatPromotionRequestRefusals(refusals: readonly PromotionAuthorizationRequestRefusal[]): string {
  const parts = [...new Set(refusals.map((r) => PROMOTION_REQUEST_REFUSAL_TEXT[r]))];
  return `Before you can ask to promote products: ${parts.join("; ")}.`;
}

// — mName (Phase 1.43) —

export const MNAME_LABEL = "mName";
/** What an mName is, in one sentence. */
export const MNAME_NOTE =
  "Your marketplace identifier, assigned by Monacado. Other sellers and promoters see this instead of your name or email. It can't be changed.";
export const MNAME_MISSING = "Not assigned yet";

// — Offer (Phase 1.42) —

export const OFFER_HEADING = "Offer for promoters";
/** What an Offer is, and what it is not, in one sentence. */
export const OFFER_NOTE =
  "Your wholesale price and commission for promoted resale. While the offer is active and your product is active and available for resale, signed-in promoters see its wholesale price and commission in the promotable catalog, under your mName. Nothing is listed or published.";

export const OFFER_LIFECYCLE_LABELS: Readonly<Record<OfferLifecycleState, string>> = {
  DRAFT: "Draft",
  ACTIVE: "Active",
  PAUSED: "Paused",
  WITHDRAWN: "Withdrawn",
  ENDED: "Ended",
};

export const OFFER_EFFECTIVE_LABELS: Readonly<Record<"STANDING" | "SCHEDULED_PROMOTION" | "NONE", string>> = {
  STANDING: "Standing terms in force",
  SCHEDULED_PROMOTION: "Promotion in force",
  NONE: "No terms in force",
};

export const OFFER_PROMOTION_STATUS_LABELS: Readonly<Record<OfferPromotionStatus, string>> = {
  SCHEDULED: "Scheduled",
  RUNNING: "Running",
  ENDED: "Ended",
  ENDED_EARLY: "Ended early",
  CANCELLED: "Replaced",
};

/**
 * A promotion's status as the Seller should read it. The schedule status is
 * history; whether the promotion is IN FORCE is the Offer's answer. A window
 * covering now on a paused, withdrawn, or ended Offer is never "Running", and a
 * scheduled one on a withdrawn or ended Offer will never start.
 */
export function formatOfferPromotionStatus(
  promotion: { status: OfferPromotionStatus; inForce: boolean },
  lifecycle: OfferLifecycleState,
): string {
  const terminal = lifecycle === "WITHDRAWN" || lifecycle === "ENDED";
  const reason =
    lifecycle === "WITHDRAWN"
      ? "the offer was withdrawn"
      : lifecycle === "ENDED"
        ? "the offer has ended"
        : lifecycle === "PAUSED"
          ? "the offer is paused"
          : "the offer is not active";
  if (promotion.status === "RUNNING" && !promotion.inForce) return `Not in effect — ${reason}`;
  if (promotion.status === "SCHEDULED" && terminal) return `Will not take effect — ${reason}`;
  return OFFER_PROMOTION_STATUS_LABELS[promotion.status];
}

export const OFFER_ACTIVATION_BLOCKER_LABELS: Readonly<Record<OfferActivationBlocker, string>> = {
  PRODUCT_NOT_ACTIVE: "Activate the product first.",
  EMAIL_UNVERIFIED: "Verify your email address first.",
  FIRST_NAME_MISSING: "Your account has no first name on record.",
  LAST_NAME_MISSING: "Your account has no last name on record.",
  PARTICIPANT_MISSING: "Set up your seller account first.",
  PARTICIPANT_SUSPENDED: "Your account is suspended.",
  PARTICIPANT_NOT_ACTIVE: "Your account has not been approved to sell yet.",
  SELLER_ROLE_NOT_ACTIVE: "Your seller role is not active yet.",
  COMMERCE_APPROVAL_MISSING: "Monacado has not approved your account for selling yet.",
  OFFER_PUBLISH_RESTRICTED: "Offers are restricted on your account.",
  OFFER_PRICING_PROVENANCE_MISSING:
    "These terms were set before Monacado's Seller pricing. Revise them with your price to go live.",
};

/** One line naming the first thing in the way. */
export function formatOfferBlocker(blockers: readonly OfferActivationBlocker[]): string | null {
  const first = blockers[0];
  return first === undefined ? null : `Can't go live yet: ${OFFER_ACTIVATION_BLOCKER_LABELS[first]}`;
}

/**
 * Phase 1.46G — the unresolved commercial conflict on terms that still govern
 * (§20.4). Shown until a revision supersedes them; never sent again as a
 * reminder. The reason in words, a count, and a date: no amounts.
 */
export const OFFER_COMMERCIAL_CONFLICT_REASONS: Readonly<Record<string, string>> = {
  COMMISSION_EXCEEDS_WHOLESALE: "the promoter commission is more than the wholesale amount under Monacado's current terms",
  WHOLESALE_NEGATIVE: "your price no longer covers Monacado's retention under its current terms",
};

export function formatOfferCommercialConflict(
  conflict: { reasonCodes: readonly string[]; heldListings: number; firstRecordedAt: string } | null,
): string | null {
  if (conflict === null) return null;
  const reasons = conflict.reasonCodes.map((c) => OFFER_COMMERCIAL_CONFLICT_REASONS[c] ?? "these terms no longer meet Monacado's commercial requirements");
  const listings = conflict.heldListings === 1 ? "1 promoted listing is" : `${conflict.heldListings} promoted listings are`;
  const since = conflict.firstRecordedAt.slice(0, 10);
  return `Action required: ${listings} unavailable because ${reasons.join(", and ")} (since ${since}). Revise this Offer to correct it; promoters then accept the new terms.`;
}

/** "10% of reference wholesale" / "$2.00 per sale" — the method in words (D18). */
export function formatOfferCommission(
  commission:
    | { method: "PERCENT_OF_WHOLESALE"; commissionBasisPoints: number }
    | { method: "FIXED_AMOUNT"; fixedCommissionMinorUnits: number },
  currency: string,
): string {
  return commission.method === "PERCENT_OF_WHOLESALE"
    ? `${commission.commissionBasisPoints / 100}% of reference wholesale`
    : `${formatRetailPrice(commission.fixedCommissionMinorUnits, currency)} per sale`;
}

/**
 * The economics line a Seller confirms (Phase 1.46C, G1-D1, D18): the price
 * they set, the reference wholesale Monacado derived from it under the named
 * Commercial Policy version, the commission frozen on that basis, and what they
 * receive per promoted sale at that reference. At each sale the wholesale is
 * derived again under the policy then in force; the commission never changes.
 *
 * A legacy version is shown as recorded and labelled as such — its wholesale
 * is never presented as a price.
 */
export function formatOfferEconomics(terms: {
  pricingModel: "SELLER_DEFINED" | "LEGACY_WHOLESALE";
  priceMinorUnits: number | null;
  referenceWholesaleMinorUnits: number | null;
  referencePolicyVersion: string | null;
  legacyWholesaleMinorUnits: number | null;
  currency: string;
  calculatedCommissionMinorUnits: number;
  calculatedSellerGrossProceedsMinorUnits: number;
  commissionCalculationPolicyVersion: string;
}): string {
  const money = (amount: number) => formatRetailPrice(amount, terms.currency);
  if (terms.pricingModel === "LEGACY_WHOLESALE") {
    return [
      `Legacy terms: wholesale ${money(terms.legacyWholesaleMinorUnits ?? 0)}`,
      `promoter commission ${money(terms.calculatedCommissionMinorUnits)}`,
      "revise with your price to go live",
    ].join(" · ");
  }
  return [
    `Price ${money(terms.priceMinorUnits ?? 0)}`,
    `reference wholesale ${money(terms.referenceWholesaleMinorUnits ?? 0)} (commercial policy ${terms.referencePolicyVersion ?? "—"})`,
    `promoter commission ${money(terms.calculatedCommissionMinorUnits)}, fixed for this version`,
    `you receive ${money(terms.calculatedSellerGrossProceedsMinorUnits)} per promoted sale at the reference wholesale`,
  ].join(" · ");
}

// — Activation prerequisites (Phase 1.46A) —

export const READINESS_HEADING = "Get approved to sell or promote";
export const READINESS_INTRO =
  "Monacado reviews each Seller and Promoter before they can sell or promote. Complete the steps below, then submit for review.";

/** What the participant confirms for each profile section. It confirms; it does not upload. */
export const PROFILE_SECTION_LABELS: Readonly<Record<string, string>> = {
  identity: "My identity details are complete",
  businessStructure: "My business structure details are complete",
  representatives: "My representative details are complete",
  commercialProfile: "My commercial profile is complete",
  risk: "My risk questionnaire is complete",
  payoutConfiguration: "My payout details are set up",
  documents: "My supporting documents are complete",
};
export const PROFILE_EMAIL_NOTE = "Your setup can't be completed until your email address is verified.";
export const PROFILE_COMPLETE_LABEL = "Setup checklist complete";
export const PROFILE_INCOMPLETE_LABEL = "Setup checklist not complete";

export const POLICY_ACCEPTED_LABEL = "Marketplace Policy accepted";
export const POLICY_UNAVAILABLE = "The Marketplace Policy isn't available right now.";

export const SUPPORT_VERIFIED_LABEL = "Support email verified";
export const SUPPORT_UNVERIFIED_NOTE =
  "Buyers reach you at your account email. We'll send a link to it; open it to confirm you control that address.";
export const SUPPORT_REQUESTED = "Check your email for the verification link.";

export const ACTIVATION_DECISION_LABELS: Readonly<Record<string, string>> = {
  APPROVED: "Approved",
  REJECTED: "Not approved",
  MORE_INFORMATION_REQUIRED: "More information needed",
};
export const ACTIVATION_PENDING_LABEL = "Submitted — awaiting review";

// — Activation progress (Phase 1.46A, Participant Activation Completion) —

/** The participant's stage, in place of the raw status (a rejection leaves the status UNDER_REVIEW). */
export const ACTIVATION_STAGE_LABELS: Readonly<Record<ActivationStage, string>> = {
  SETUP: "Setup in progress",
  READY_TO_SUBMIT: "Ready to submit for review",
  SUBMITTED: "Submitted — awaiting Monacado's review",
  MORE_INFORMATION_REQUIRED: "More information needed",
  NOT_APPROVED: "Not approved",
  REOPENED: "Reopened — correct and resubmit",
  APPROVED: "Approved",
  RESTRICTED: "Approved, with restrictions",
  SUSPENDED: "Suspended",
  CLOSED: "Closed",
};

/** What the participant can do at each stage, in one or two sentences. */
export const ACTIVATION_STAGE_GUIDANCE: Readonly<Record<ActivationStage, string>> = {
  SETUP:
    "Finish the items listed below. You can draft storefronts and products privately meanwhile; nothing is public until you are approved.",
  READY_TO_SUBMIT: "You can submit for review now.",
  SUBMITTED:
    "Monacado is reviewing your setup. Your checklist is locked while it's under review; you can keep drafting privately.",
  MORE_INFORMATION_REQUIRED:
    "Monacado needs more information before it can approve you. Update your checklist below, save it, then submit for review again.",
  NOT_APPROVED:
    "Monacado did not approve this submission. You can't resubmit on your own; if Monacado reopens your application, you'll be able to correct it and submit again.",
  REOPENED:
    "Monacado reopened your application. The earlier decision stays on record. Update your checklist below, save it, then submit for review again — a new decision is needed.",
  APPROVED:
    "Your Seller and Promoter roles are active. Taking a storefront, product, or offer live is a separate step shown beside each one.",
  RESTRICTED: "You're approved, but Monacado has restricted some actions on your account.",
  SUSPENDED: "Monacado has suspended your marketplace participation. Nothing can be sold or promoted.",
  CLOSED: "You closed your marketplace participation.",
};

/** One line per participant-side prerequisite still outstanding. */
export const ACTIVATION_OUTSTANDING_LABELS: Readonly<Record<ActivationOutstandingItem, string>> = {
  ACCOUNT_EMAIL_UNVERIFIED: "Verify your account email address.",
  CHECKLIST_INCOMPLETE: "Complete every item on the setup checklist (step 1).",
  POLICY_NOT_ACCEPTED: "Read and accept the Marketplace Policy (step 2).",
  SUPPORT_EMAIL_UNVERIFIED: "Verify your support email (step 3).",
};
export const ACTIVATION_OUTSTANDING_HEADING = "Still needed before Monacado can approve you:";

/**
 * Shown beside "Submit for review" while only the support email is outstanding
 * (Phase 1.46B ruling: submission may precede it; approval may not).
 */
export const SUPPORT_EMAIL_APPROVAL_NOTE =
  "You can submit before your support email is verified, but Monacado can't approve you until it is.";

/** Why Monacado decided as it did — the decision's closed reason code, in words. */
export const ACTIVATION_DECISION_REASON_LABELS: Readonly<Record<string, string>> = {
  PREREQUISITES_SATISFIED: "Every requirement was met.",
  PROFILE_SECTION_OUTSTANDING: "Part of your setup needs more detail.",
  ADDITIONAL_VERIFICATION_REQUESTED: "Monacado needs additional verification from you.",
  NOT_ELIGIBLE_UNDER_POLICY: "The setup isn't eligible under the current Marketplace Policy.",
  SUBMISSION_WITHDRAWN: "The submission was withdrawn or duplicated.",
  PROVIDER_ONBOARDING_INCOMPLETE: "A payment setup step was outstanding.",
  PROVIDER_DECLINED: "A payment setup step was declined.",
};

/** "Last decision: More information needed — Part of your setup needs more detail." */
export function formatLatestDecision(latest: { decision: string | null; reasonCode: string | null }): string {
  if (latest.decision === null) return ACTIVATION_PENDING_LABEL;
  const label = ACTIVATION_DECISION_LABELS[latest.decision] ?? latest.decision;
  const reason = latest.reasonCode === null ? undefined : ACTIVATION_DECISION_REASON_LABELS[latest.reasonCode];
  return reason === undefined ? `Last decision: ${label}.` : `Last decision: ${label} — ${reason}`;
}
