/**
 * The marketplace application boundary — SERVER ONLY (Phase 1.18, extended 1.19).
 *
 * **The governed way to reach an Offer, Listing, Storefront, or refund
 * mutation.** Each
 * command takes an `ActingAccount` — a value only `resolveActingAccount` can
 * mint, from a session cookie — and the business input a caller legitimately
 * supplies. It then calls the domain service with the acting account id filled
 * in from the resolved identity rather than from the payload.
 *
 * Two properties are worth stating, because they are what make this a boundary
 * rather than a forwarding layer:
 *
 *   1. **`actingAccountId` is written here, and overwrites whatever arrived.**
 *      The input types below have no member for it, and the spread order puts
 *      the resolved value last. A body that carries one is refused before that
 *      even matters — every domain input is a `z.strictObject`, so an unknown
 *      key fails the parse. Both controls point the same way on purpose: one is
 *      the type, the other is the runtime.
 *
 *   2. **No authorization decision is made here.** This layer establishes *who
 *      is acting*; the domain service decides *what they may do*, from the
 *      database, inside the transaction that writes. Deciding out here would
 *      reintroduce a forgeable conclusion one layer up, and would open a window
 *      between the decision and the write in which a restriction, a suspension,
 *      or a revoked governance assignment could land unseen.
 *
 * **This is not the HTTP surface, and it is not pretending to be.** No route
 * exists for these mutations, and Phase 1.18 deliberately builds none —
 * participant-facing Offer, Listing, and Storefront surfaces are their own
 * phase. What this is: the seam a future route wires to, so that wiring one
 * cannot reintroduce the forgery this phase removed. A route's remaining job is
 * to call `resolveActingAccount`, refuse `UNAUTHENTICATED` with a bounded 401,
 * and map the domain errors.
 *
 * Phase 1.18 wired five commands — authoring a Product source record, taking a
 * Storefront live, mutating an Offer's commercial source version, and creating
 * a Listing on either branch — and named the ones it left out:
 *
 * > "`assignStorefrontGovernance` and `setGovernanceAssignmentStatus` are the
 * > ones worth naming: appointing and revoking governance is the authority that
 * > can restore every other, so they are the first commands a future route
 * > phase should wire here rather than call directly."
 *
 * **Phase 1.19 wires them, and closes the debt beside them.** Five more
 * commands: the two governance mutations, `openDraftStorefront` (whose
 * self-ownership is the only basis on which a first `SUPER_OWNER` can later be
 * appointed), and the two refund-request paths.
 *
 * The refund commands differ from the others in one way worth stating. The
 * Offer, Listing, and Storefront commands supply `actingAccountId` through
 * `withActor`; the refund commands construct a whole `verification` from the
 * actor instead, because the refund service distinguishes three requesters and
 * a caller must not be able to choose which one it is. There is deliberately
 * **no guest command** — a guest holds no account, and fabricating one would
 * create exactly the account 0M.9 promised not to.
 *
 * The remaining mutations keep their existing service entry points, and are
 * equally safe by construction now that no authority input can be forged on any
 * of them — this layer adds the actor guarantee, not the authority one.
 */

import "../server-only";
import type { ActingAccount } from "../account/acting-participant-boundary";
import { beginParticipantOnboarding } from "./participant-service";
import type { ParticipantServiceDeps, ParticipantSnapshot } from "./participant-service";
import {
  activateOfferAs,
  createOfferAs,
  endPromotionAs,
  pauseOfferAs,
  replacePromotionAs,
  resumeOfferAs,
  reviseOfferTermsAs,
  schedulePromotionAs,
  withdrawOfferAs,
} from "./offer-service";
import type { OfferActResult, OfferServiceDeps } from "./offer-service";
import {
  createSellerDirectListing,
  placeProductInStorefront,
  setDraftPlacementPrice,
  withdrawDraftPlacement,
} from "./listing-service";
import type { ListingServiceDeps, ListingSnapshot } from "./listing-service";
import {
  assignStorefrontGovernance,
  createDraftStorefront,
  createStorefrontSourceVersion,
  editStorefrontPresentation,
  goLiveStorefront,
  openOwnedDraftStorefront,
  setGovernanceAssignmentStatus,
} from "./storefront-service";
import type { StorefrontServiceDeps, StorefrontSnapshot } from "./storefront-service";
import type { StorefrontGovernanceAssignmentRecord } from "../../contracts/marketplace/storefront-record";
import { initiateRefundRequest } from "./refund-initiation-service";
import type { InitiateRefundRequestInput } from "./refund-initiation-service";
import type { RefundServiceDeps } from "./order-refund-service";
import type { OrderRefundRecord } from "../../contracts/marketplace/order-refund";
import { ProductRepository, type CreatedProduct } from "../product/product-repository";
import type { ProductSourceRecord } from "../../contracts/product/product-source-record";
import { getPrisma } from "../db/client";
import {
  activatePromotedListing,
  createPromotedListingDraft,
  resolvePromotedListingPolicy,
  setPromotedListingPrice,
  withdrawPromotedListing,
  type PromotedListingServiceDeps,
} from "./promoted-listing-service";
import { resolveActingSubject } from "./acting-subject-service";
import { assertParticipantMayAuthorMarketplaceState } from "./participant-standing-service";
import { assertParticipantLifecycleIsLive } from "./participant-closure-service";
import {
  ProductCreatorParticipantRequiredError,
  ValidationError,
} from "../product/errors";
import { assertAccountMayAuthorProductIn } from "./product-authoring-service";
import { DraftProductInput } from "../../contracts/product/product-source-record";
import { buildDraftProductSourceRecord } from "../product/draft-product-builder";
import { cryptoProductIdProvider, type ProductIdProvider } from "../product/product-ids";
import { reviseProductAs, type RevisedProduct } from "./product-revision-service";
import { activateProductAs, type ActivatedProduct } from "./product-activation-service";
import {
  setProductResaleAvailabilityAs,
  type ProductResaleAvailabilityResult,
} from "./product-resale-availability-service";
import {
  cancelPromotionAuthorizationAs,
  decidePromotionAuthorizationAs,
  requestPromotionAuthorizationAs,
  type PromotionAuthorizationResult,
} from "./promotion-authorization-service";
import {
  acceptOfferPackageAs,
  type OfferPackageAcceptanceResult,
} from "./promotion-offer-acceptance-service";

/**
 * What a caller may state.
 *
 * `unknown` rather than a restated schema: the domain service owns the shape and
 * parses it, and a second copy here would be a second answer able to disagree
 * about what a valid Offer update is. The one thing this layer asserts is what
 * the caller may *not* state, and it asserts it by supplying the actor itself.
 */
export type ApplicationCommandInput = Record<string, unknown>;

/**
 * Strip any `actingAccountId` a caller sent, then supply the resolved one.
 *
 * The delete is not redundant with the spread order, and not redundant with
 * `strictObject` either. It is the third control, and the only one that holds
 * if a later input schema is relaxed to `object` — at which point a forwarded
 * body would otherwise carry a stranger's account id into a service that trusts
 * it. Cheap, and the failure it prevents is total.
 */
function withActor(
  input: ApplicationCommandInput,
  actor: ActingAccount,
): Record<string, unknown> {
  const { actingAccountId: _discarded, ...rest } = input;
  return { ...rest, actingAccountId: actor.accountId };
}

// — Offer Seller acts (Phase 1.42) —
//
// The account is the session's; the Seller participant is derived from it; the
// Product and the Offer are named by their application references only. Every
// authority, readiness, confirmation, and transition decision is made in
// `offer-service`, inside its transaction under the Product row lock. The input
// has any `actingAccountId` stripped, as `withActor` does, so a body never carries an actor.

type OfferAct = (
  actor: { accountId: string },
  input: unknown,
  deps?: OfferServiceDeps,
) => Promise<OfferActResult>;

function offerActAs(act: OfferAct) {
  return async (
    actor: ActingAccount,
    input: ApplicationCommandInput,
    deps: OfferServiceDeps = {},
  ): Promise<OfferActResult> => {
    const { actingAccountId: _discarded, ...rest } = input;
    return await act({ accountId: actor.accountId }, rest, deps);
  };
}

/** Create a DRAFT Offer on one of the acting account's own Products. */
export const createOwnOfferAs = offerActAs(createOfferAs);
/** Revise the standing terms of the acting account's own Offer. */
export const reviseOwnOfferTermsAs = offerActAs(reviseOfferTermsAs);
/** Activate — the most authority-sensitive Offer act: readiness and exact-version confirmation. */
export const activateOwnOfferAs = offerActAs(activateOfferAs);
export const pauseOwnOfferAs = offerActAs(pauseOfferAs);
export const resumeOwnOfferAs = offerActAs(resumeOfferAs);
export const withdrawOwnOfferAs = offerActAs(withdrawOfferAs);
export const scheduleOwnOfferPromotionAs = offerActAs(schedulePromotionAs);
export const replaceOwnOfferPromotionAs = offerActAs(replacePromotionAs);
export const endOwnOfferPromotionAs = offerActAs(endPromotionAs);

/**
 * Mutate a Storefront's source version — including activation and go-live.
 *
 * The strictest authority path in the marketplace: an active SUPER_OWNER, an
 * admitted owner, and Monacado's own go-live (commerce) approval — no provider
 * payment readiness (Phase 1.46B, Contract §31.7).
 */
export async function submitStorefrontSourceVersion(
  actor: ActingAccount,
  input: ApplicationCommandInput,
  deps: StorefrontServiceDeps = {},
): Promise<StorefrontSnapshot> {
  return await createStorefrontSourceVersion(withActor(input, actor), deps);
}

/**
 * Begin, or extend, the acting account's own Seller/Promoter onboarding
 * (Phase 1.29).
 *
 * The participant is always the acting account's own: `accountId` is taken from
 * the resolved actor and from nothing else, and the input is rebuilt from the two
 * fields the act consists of rather than spread, so a stray `accountId` in a
 * caller's object has nowhere to land.
 */
export async function beginOnboardingAs(
  actor: ActingAccount,
  input: { roles: unknown; now: string },
  deps: ParticipantServiceDeps = {},
): Promise<ParticipantSnapshot> {
  return await beginParticipantOnboarding(
    { accountId: actor.accountId, roles: input.roles, now: input.now },
    deps,
  );
}

/**
 * Open a draft Storefront for the acting account's own participant, with that
 * participant as its first SUPER_OWNER, atomically (Phase 1.30).
 *
 * Like `beginOnboardingAs`, the input is rebuilt from the fields the act consists
 * of — the handle and the presentation — rather than spread, so neither an
 * `actingAccountId` nor an owner id in a caller's object has anywhere to land.
 */
export async function openOwnedDraftStorefrontAs(
  actor: ActingAccount,
  input: { publicHandle: unknown; presentation: unknown; now: string },
  deps: StorefrontServiceDeps = {},
): Promise<{ storefront: StorefrontSnapshot; superOwner: StorefrontGovernanceAssignmentRecord }> {
  return await openOwnedDraftStorefront(
    {
      publicHandle: input.publicHandle,
      presentation: input.presentation,
      actingAccountId: actor.accountId,
      now: input.now,
    },
    deps,
  );
}

/**
 * Replace a Storefront's presentation as the acting account (Phase 1.31).
 *
 * The input is rebuilt from the handle and the presentation, the two things the
 * act consists of; the acting account is the resolved actor's and nothing else.
 * Whether that actor may edit this Storefront is decided inside the domain.
 */
export async function editStorefrontPresentationAs(
  actor: ActingAccount,
  input: { publicHandle: unknown; presentation: unknown; now: string },
  deps: StorefrontServiceDeps = {},
): Promise<StorefrontSnapshot> {
  return await editStorefrontPresentation(
    {
      publicHandle: input.publicHandle,
      presentation: input.presentation,
      actingAccountId: actor.accountId,
      now: input.now,
    },
    deps,
  );
}

/**
 * Take a Storefront live — ACTIVE and PUBLIC — as the acting account (Phase
 * 1.46). The acting account is the resolved actor's; whether it may is decided
 * inside the domain.
 */
export async function goLiveStorefrontAs(
  actor: ActingAccount,
  input: { publicHandle: unknown; now: string },
  deps: StorefrontServiceDeps = {},
): Promise<StorefrontSnapshot> {
  return await goLiveStorefront(
    { publicHandle: input.publicHandle, actingAccountId: actor.accountId, now: input.now },
    deps,
  );
}

/**
 * Create a draft Storefront owned by the acting participant.
 *
 * Wired here because of what it bootstraps rather than what it writes. A
 * Storefront begins with no governance assignments at all, and the owner's
 * self-ownership is the only basis on which the first `SUPER_OWNER` can be
 * appointed — so an actor forged at this step pre-authorizes every governance
 * appointment that follows it. The draft itself is `DRAFT` and `PRIVATE` by
 * construction; the authority it confers is the part worth protecting.
 */
export async function openDraftStorefront(
  actor: ActingAccount,
  input: ApplicationCommandInput,
  deps: StorefrontServiceDeps = {},
): Promise<StorefrontSnapshot> {
  return await createDraftStorefront(withActor(input, actor), deps);
}

/**
 * Appoint a participant to a Storefront governance role, or change one.
 *
 * **The authority that can restore every other**, which is why Phase 1.18's own
 * note named it first among the commands a later phase should wire here rather
 * than call directly. Phase 1.19 is that phase.
 *
 * The appointee (`participantId`) and the role remain the caller's to state —
 * they are the act, not a claim about the caller. What the caller can no longer
 * state is who is doing the appointing.
 */
export async function appointStorefrontGovernance(
  actor: ActingAccount,
  input: ApplicationCommandInput,
  deps: StorefrontServiceDeps = {},
): Promise<StorefrontGovernanceAssignmentRecord> {
  return await assignStorefrontGovernance(withActor(input, actor), deps);
}

/**
 * Suspend, revoke, or restore a Storefront governance assignment.
 *
 * The other half of the pair, and the half that removes authority rather than
 * granting it. Revocation is a state change rather than a delete, so this is
 * also the command that writes the record of who used to hold power — which is
 * exactly why the actor behind it must be resolved rather than claimed.
 */
export async function setStorefrontGovernanceStatus(
  actor: ActingAccount,
  input: ApplicationCommandInput,
  deps: StorefrontServiceDeps = {},
): Promise<StorefrontGovernanceAssignmentRecord> {
  return await setGovernanceAssignmentStatus(withActor(input, actor), deps);
}

/**
 * Create a seller-direct Listing.
 *
 * Placing a Product in front of buyers under the seller's own authority — which
 * since Phase 1.18 requires creator authority over that Product, not merely that
 * the Product row exists.
 */
export async function openSellerDirectListing(
  actor: ActingAccount,
  input: ApplicationCommandInput,
  deps: ListingServiceDeps = {},
): Promise<ListingSnapshot> {
  return await createSellerDirectListing(withActor(input, actor), deps);
}

/**
 * Place one of the acting Seller's own Products into a Storefront they control
 * (Phase 1.34).
 *
 * The input is **rebuilt from the two fields the act consists of**, not spread,
 * for the same reason the onboarding command rebuilds its own: a stray
 * `controllingParticipantId`, `internalProductId`, `retail`, or `lifecycle` in a
 * forwarded body has nowhere to land. `withActor` would strip only the account
 * id; this leaves nothing else to strip.
 */
export async function placeOwnProductInStorefront(
  actor: ActingAccount,
  input: { productRef: unknown; storefrontHandle: unknown; now: string },
  deps: ListingServiceDeps = {},
): Promise<ListingSnapshot> {
  return await placeProductInStorefront(
    {
      productRef: input.productRef,
      storefrontHandle: input.storefrontHandle,
      actingAccountId: actor.accountId,
      now: input.now,
    },
    deps,
  );
}

/**
 * Withdraw one of the acting Seller's own private DRAFT placements
 * (Phase 1.35).
 *
 * One selector in, rebuilt rather than spread on the same reasoning as its
 * sibling: a stray `lifecycle`, `internalListingId`, `sourceRecordVersion`, or
 * `controllingParticipantId` in a forwarded body has nowhere to land. A caller
 * able to name the target state would be a caller able to name `ACTIVE`, and
 * taking a placement live is precisely what this phase does not expose.
 */
export async function withdrawOwnDraftPlacementAs(
  actor: ActingAccount,
  input: { listingRef: unknown; now: string },
  deps: ListingServiceDeps = {},
): Promise<ListingSnapshot> {
  return await withdrawDraftPlacement(
    {
      listingRef: input.listingRef,
      actingAccountId: actor.accountId,
      now: input.now,
    },
    deps,
  );
}

/**
 * Set or change the retail price of one of the acting Seller's own private
 * DRAFT placements (Phase 1.36).
 *
 * Rebuilt rather than spread, on the same reasoning as its two siblings: a
 * stray `internalListingId`, `sourceRecordVersion`, `lifecycle`,
 * `controllingParticipantId`, `sale`, or `acceptedOfferSourceRecordVersion` in
 * a forwarded body has nowhere to land. Two things travel — the placement's
 * reference and the price being stated — and the domain decides everything
 * else.
 *
 * `retail` is already the authoritative minor-unit shape. The decimal a person
 * typed was converted at the HTTP boundary, so no user-facing amount reaches
 * this layer and none can reach a stored one.
 */
export async function setOwnDraftPlacementPriceAs(
  actor: ActingAccount,
  input: { listingRef: unknown; retail: unknown; now: string },
  deps: ListingServiceDeps = {},
): Promise<ListingSnapshot> {
  return await setDraftPlacementPrice(
    {
      listingRef: input.listingRef,
      retail: input.retail,
      actingAccountId: actor.accountId,
      now: input.now,
    },
    deps,
  );
}

// — Promoted Listings (Phase 1.45) —

/**
 * The commercial policy is resolved here, from the configured identity — never
 * from a request — so the routes cannot name a rate.
 */
async function promotedDeps(deps: { db?: ReturnType<typeof getPrisma> }): Promise<PromotedListingServiceDeps> {
  const db = deps.db ?? getPrisma();
  return { db, policy: await resolvePromotedListingPolicy(db) };
}

/** Create a promoted DRAFT as the acting Promoter. Only the references and an optional price travel. */
export async function createOwnPromotedListingDraftAs(
  actor: ActingAccount,
  input: { productRef: unknown; storefrontHandle: unknown; retail: unknown; now: string },
  deps: { db?: ReturnType<typeof getPrisma> } = {},
): Promise<ListingSnapshot> {
  return await createPromotedListingDraft(
    {
      productRef: input.productRef,
      storefrontHandle: input.storefrontHandle,
      retail: input.retail,
      actingAccountId: actor.accountId,
      now: input.now,
    },
    await promotedDeps(deps),
  );
}

/** Set or change the retail price of the acting Promoter's own promoted Listing. */
export async function setOwnPromotedListingPriceAs(
  actor: ActingAccount,
  input: { listingRef: unknown; retail: unknown; now: string },
  deps: { db?: ReturnType<typeof getPrisma> } = {},
): Promise<ListingSnapshot> {
  return await setPromotedListingPrice(
    { listingRef: input.listingRef, retail: input.retail, actingAccountId: actor.accountId, now: input.now },
    await promotedDeps(deps),
  );
}

/** Activate the acting Promoter's own promoted DRAFT, exactly at the version it was shown. */
export async function activateOwnPromotedListingAs(
  actor: ActingAccount,
  input: { listingRef: unknown; expectedVersion: unknown; now: string },
  deps: { db?: ReturnType<typeof getPrisma> } = {},
): Promise<ListingSnapshot> {
  return await activatePromotedListing(
    {
      listingRef: input.listingRef,
      expectedVersion: input.expectedVersion,
      actingAccountId: actor.accountId,
      now: input.now,
    },
    await promotedDeps(deps),
  );
}

/** Withdraw the acting Promoter's own promoted Listing. Never gated. */
export async function withdrawOwnPromotedListingAs(
  actor: ActingAccount,
  input: { listingRef: unknown; now: string },
  deps: { db?: ReturnType<typeof getPrisma> } = {},
): Promise<ListingSnapshot> {
  return await withdrawPromotedListing(
    { listingRef: input.listingRef, actingAccountId: actor.accountId, now: input.now },
    deps.db !== undefined ? { db: deps.db } : {},
  );
}

/**
 * Open a private Product draft as the acting SELLER (Phase 1.32).
 *
 * Parses the creator's facts against `DraftProductInput`, builds the first
 * source version server-side, and hands it to `createProductSourceRecordAs` —
 * which resolves the acting participant, refuses anyone `canCreateDraftProduct`
 * does not allow, checks standing, stamps `creatorParticipantId`, and persists
 * the Product and its version 1 in one transaction. No Listing, Offer, Node,
 * capsule, or publication is created, and the creator Node stays unbound.
 */
export async function createDraftProductAs(
  actor: ActingAccount,
  input: unknown,
  deps: { db?: ReturnType<typeof getPrisma>; now: string; ids?: ProductIdProvider },
): Promise<CreatedProduct> {
  const parsed = DraftProductInput.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError(
      "Invalid draft Product input",
      parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`),
    );
  }
  const record = buildDraftProductSourceRecord(parsed.data, {
    now: deps.now,
    ids: deps.ids ?? cryptoProductIdProvider,
  });
  return await createProductSourceRecordAs(actor, record, {
    ...(deps.db !== undefined ? { db: deps.db } : {}),
  });
}

/**
 * Create a Product source record under the acting participant's creator authority.
 *
 * **This is where Product authority originates (Phase 1.18).** Offer and
 * seller-direct Listing authority are derived from
 * `ProductSourceRecordVersionRow.authorityCreatorParticipantId`, and until now
 * nothing wrote it: the repository persisted only the opaque `mon:creator:`
 * reference, so a Product created by Monacado's own writer could back no
 * commerce at all. The fix belongs here rather than in a later reconstruction,
 * because this is the only moment at which an authenticated participant is
 * known to be the author.
 *
 * The participant is **resolved, never accepted**: it comes from the acting
 * account's own `MarketplaceParticipant` row, so a caller can neither claim
 * creator authority for someone else nor claim it for themselves over facts
 * they did not author. Any `creatorParticipantId` already on the record is
 * discarded for exactly that reason.
 *
 * An account holding no participant is refused. It is not an authorization
 * failure dressed up as one — the account is simply not a marketplace
 * participant, and authoring Product facts as one is not something it can do.
 *
 * The `ProductRepository` itself stays usable without a participant, and
 * deliberately: the Product domain predates the marketplace one, and the
 * publication and registrar paths author Products with no participant anywhere
 * in scope. Such a Product is not broken — it simply proves no creator
 * participant, and therefore backs no Offer and no seller-direct Listing.
 * Coupling every Product write to a marketplace identity would be a stronger
 * claim than the model makes.
 */
export async function createProductSourceRecordAs(
  actor: ActingAccount,
  record: ProductSourceRecord,
  deps: { db?: ReturnType<typeof getPrisma> } = {},
): Promise<CreatedProduct> {
  const db = deps.db ?? getPrisma();

  const subject = await resolveActingSubject(db, actor.accountId);
  const participantId = subject.participant?.participantId;
  if (participantId === undefined) throw new ProductCreatorParticipantRequiredError();


  /* Whether this participant may author a Product is decided in the domain,
     INSIDE the repository's write transaction (Phase 1.32): authority
     (`canCreateDraftProduct` — SELLER only) and then standing (closure,
     suspension), against the same rows the write sees. Before Phase 1.32 only
     standing was asked, and here, before the transaction opened — so any
     participant, a promoter-only one included, could author a Product, and a
     suspension could land between the check and the write. See
     `product-authoring-service`. */
  const attributed: ProductSourceRecord = {
    ...record,
    authority: { ...record.authority, creatorParticipantId: participantId },
  };

  return await new ProductRepository(db).createInitialProductSourceRecord({
    record: attributed,
    authorize: (tx) => assertAccountMayAuthorProductIn(tx, actor.accountId, participantId),
  });
}

/**
 * Revise one of the acting account's own Products (Phase 1.38).
 *
 * The account is the session's; the Product is named by its stable reference
 * only; whether the account's participant may revise it is decided in
 * `product-revision-service`, inside the revision transaction. This command
 * supplies identity and decides nothing.
 */
export async function reviseOwnProductAs(
  actor: ActingAccount,
  request: { productRef: string; expectedRevision: string; input: unknown; now: string },
  deps: { db?: ReturnType<typeof getPrisma> } = {},
): Promise<RevisedProduct> {
  return await reviseProductAs({ accountId: actor.accountId }, request, deps);
}

/**
 * Explicitly activate one of the acting account's own Products (Phase 1.39).
 *
 * Same division of labour as `reviseOwnProductAs`: the account is the
 * session's, the Product is named by its stable reference only, and every
 * authority and readiness decision is made in `product-activation-service`,
 * inside the activation transaction. This command supplies identity and
 * decides nothing.
 */
export async function activateOwnProductAs(
  actor: ActingAccount,
  request: { productRef: string; expectedRevision: string; now: string },
  deps: { db?: ReturnType<typeof getPrisma> } = {},
): Promise<ActivatedProduct> {
  return await activateProductAs({ accountId: actor.accountId }, request, deps);
}

/**
 * Set the resale availability of one of the acting account's own Products
 * (Phase 1.40).
 *
 * Same division of labour as `activateOwnProductAs`: the account is the
 * session's, the Product is named by its stable reference only, and every
 * authority, lifecycle, and transition decision is made in
 * `product-resale-availability-service`, inside its transaction.
 */
export async function setOwnProductResaleAvailabilityAs(
  actor: ActingAccount,
  request: { productRef: string; resaleAvailability: string; now: string },
  deps: { db?: ReturnType<typeof getPrisma> } = {},
): Promise<ProductResaleAvailabilityResult> {
  return await setProductResaleAvailabilityAs({ accountId: actor.accountId }, request, deps);
}

// — Promotion Authorization (Phase 1.41) —
//
// Same division of labour as the Product acts above: the account is the
// session's, the Product and the cycle are named by their application
// references only, and every authority, gate, and transition decision is made
// in `promotion-authorization-service`, inside its transaction.

/** Request Promotion Authorization for a Product, as the acting account's Promoter participant. */
export async function requestPromotionAuthorizationForProductAs(
  actor: ActingAccount,
  request: { productRef: string; now: string },
  deps: { db?: ReturnType<typeof getPrisma> } = {},
): Promise<PromotionAuthorizationResult> {
  return await requestPromotionAuthorizationAs({ accountId: actor.accountId }, request, deps);
}

/** Approve, deny, or revoke a Promoter on one of the acting account's own Products. */
export async function decideOwnProductPromotionAuthorizationAs(
  actor: ActingAccount,
  request: { productRef: string; authorizationRef: string; decision: string; now: string },
  deps: { db?: ReturnType<typeof getPrisma> } = {},
): Promise<PromotionAuthorizationResult> {
  return await decidePromotionAuthorizationAs({ accountId: actor.accountId }, request, deps);
}

/** Cancel the acting account's own Promotion Authorization request or participation. */
export async function cancelOwnPromotionAuthorizationAs(
  actor: ActingAccount,
  request: { productRef: string; authorizationRef: string; now: string },
  deps: { db?: ReturnType<typeof getPrisma> } = {},
): Promise<PromotionAuthorizationResult> {
  return await cancelPromotionAuthorizationAs({ accountId: actor.accountId }, request, deps);
}

/**
 * Accept the exact Offer package, as the acting account's own Promoter on its
 * own APPROVED cycle (Phase 1.44). The body names the package; the actor is the
 * session's, and nothing in the body can name another.
 */
export async function acceptOfferPackageForOwnAuthorizationAs(
  actor: ActingAccount,
  request: { productRef: string; authorizationRef: string; input: unknown; now: string },
  deps: { db?: ReturnType<typeof getPrisma> } = {},
): Promise<OfferPackageAcceptanceResult> {
  return await acceptOfferPackageAs({ accountId: actor.accountId }, request, deps);
}

// — Refund initiation (Phase 1.19) —

/**
 * What a refund requester may state.
 *
 * `verification` is removed rather than restated, and that omission is the
 * control: the two commands below construct it from the resolved actor, so
 * there is no member through which a caller could name the account they are
 * acting as, claim `OPERATOR`, or present a claim code belonging to somebody
 * else's Order alongside an account id.
 *
 * `Omit` rather than a fresh type, so a field added to the service input
 * reaches these commands automatically and a field *renamed* breaks the build
 * here rather than silently going unsupplied.
 */
export type RefundRequestCommandInput = Omit<InitiateRefundRequestInput, "verification">;

/**
 * An authenticated buyer asks for their own money back.
 *
 * The account is the session's, full stop. `initiateRefundRequest` still checks
 * it against the Order's own `buyerAccountId`/`claimedByAccountId` — that check
 * establishes *whose Order this is* and is not weakened here. What this command
 * establishes is the other half: that the account being checked is the account
 * that actually asked.
 *
 * Both halves are needed and neither substitutes for the other. Ownership
 * without identity meant anyone who knew an account id and an Order id could
 * request somebody's refund; identity without ownership would let any signed-in
 * account request anybody's.
 */
export async function requestOrderRefundAsBuyer(
  actor: ActingAccount,
  input: RefundRequestCommandInput,
  deps: RefundServiceDeps = {},
): Promise<OrderRefundRecord> {
  return await initiateRefundRequest(
    { ...input, verification: { kind: "BUYER_ACCOUNT", accountId: actor.accountId } },
    deps,
  );
}

/**
 * An entitled operator starts a refund on a buyer's behalf.
 *
 * A separate command from its buyer sibling rather than one branching on a
 * caller-supplied kind — the same reason a promoter and a seller reach the
 * marketplace through different Listing commands. One command choosing its
 * verification from the payload is how an ordinary buyer eventually receives
 * the operator path.
 *
 * **This command does not decide anything.** The `refund:initiate` entitlement
 * is resolved and asserted inside `initiateRefundRequest`, against persisted
 * state, before any Order is read. Deciding out here would be a forgeable
 * conclusion one layer up and would open a window in which a revoked grant
 * could go unseen — the property this whole layer exists to preserve.
 *
 * **And it does not move money.** A refund request commits a `PENDING`
 * obligation; the refund processor executes it later, under its own gate. An
 * authenticated request is not a provider call.
 */
export async function requestOrderRefundAsOperator(
  actor: ActingAccount,
  input: RefundRequestCommandInput,
  deps: RefundServiceDeps = {},
): Promise<OrderRefundRecord> {
  return await initiateRefundRequest(
    { ...input, verification: { kind: "OPERATOR", actingAccountId: actor.accountId } },
    deps,
  );
}

/* A guest refund request is deliberately absent from this module.
   
   A guest holds no account, so there is nothing for this boundary to supply.
   `initiateRefundRequest` with `kind: "GUEST_CLAIM_CODE"` remains the path, and
   it is already the right shape: the claim code is a real credential, verified
   against a stored digest, and every failure answers identically so that
   nothing here becomes an oracle for which Orders exist.
   
   Minting an `ActingAccount` for a guest would fabricate exactly the account
   0M.9 promised not to create, and would do it at the moment a buyer is asking
   for their money back. */
