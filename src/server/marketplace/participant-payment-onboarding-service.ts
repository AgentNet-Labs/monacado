/**
 * Staff payment-account onboarding (Phase 1.46A) — SERVER ONLY.
 *
 * The operator half of provider onboarding, over the services 0M.8 and 1.0
 * built and nothing else:
 *
 *   - **register** — link a participant to a provider account through
 *     `registerParticipantPaymentAccount`, which creates it `NOT_STARTED` and
 *     has no readiness parameter at all;
 *   - **onboarding link** — a one-time provider-hosted URL the PARTICIPANT
 *     completes; Monacado neither sees nor stores what is entered there;
 *   - **sync** — ask the provider where the account stands and record its answer
 *     through `syncProviderReadiness` → `recordObservedProviderState`, which
 *     enforces the 0M.1 readiness transition table.
 *
 * ## Authority
 *
 * Checked in this order, before anything about the participant is disclosed:
 *
 *   1. the acting account holds an active `participant:payment-account`
 *      (persisted entitlement, resolved on every call);
 *   2. the participant exists and is NOT owned by the acting account — staff
 *      may not link or sync their own payment account;
 *   3. for registration, the PROVIDER confirms the account exists: the
 *      reference is read back through the readiness port and must come back as
 *      the same account. A reference the provider does not know is refused.
 *
 * ## What this can never do
 *
 * Supply readiness. Registration writes `NOT_STARTED`; every later value is the
 * provider's observed answer. Registration proves an account is LINKED, not
 * that it is payable — `ENABLED` arrives only from a sync after the participant
 * has completed the provider's onboarding.
 *
 * Every write is attributed by a `ParticipantReadinessAct` in the same
 * transaction (basis `OPERATOR_ENTITLEMENT`). The onboarding link writes
 * nothing.
 */

import "../server-only";
import {
  ProviderAccountRef,
  type ParticipantPaymentAccountRecord,
  type PaymentProviderPort,
} from "../../contracts/marketplace/payment-account";
import {
  canManageParticipantPaymentAccount,
  isInternallyAuthorized,
} from "../../contracts/account/internal-authorization";
import type { PaymentReadinessStatus } from "../../contracts/marketplace/participant";
import { resolveInternalAuthorizationSubject } from "../account/internal-authorization-service";
import { getPrisma } from "../db/client";
import {
  getParticipantPaymentAccount,
  registerParticipantPaymentAccount,
  syncProviderReadiness,
} from "./payment-account-service";
import {
  DuplicatePaymentAccountError,
  InvalidPaymentReadinessTransitionError,
  MultiplePaymentProvidersNotSupportedInPhaseError,
  PaymentAccountNotFoundError,
  ProviderAccountRefAlreadyLinkedError,
  ProviderAccountRefMismatchError,
} from "./payment-account-errors";
import { ParticipantNotFoundError } from "./participant-errors";
import type { ParticipantIdProvider, ReadinessActIdProvider } from "./participant-ids";
import { OperatorPaymentAccountRefusedError } from "./participant-readiness-errors";
import { recordReadinessActIn } from "./participant-readiness-acts";

type Db = ReturnType<typeof getPrisma>;

export interface OperatorPaymentAccountDeps {
  db?: Db;
  ids?: ParticipantIdProvider;
  actIds?: ReadinessActIdProvider;
}

/** Entitlement, then existence and self-action — before anything is disclosed. */
async function authorize(db: Db, actorAccountId: string, participantId: string): Promise<void> {
  const subject = await resolveInternalAuthorizationSubject(actorAccountId, { db });
  const decision = canManageParticipantPaymentAccount(subject);
  if (!isInternallyAuthorized(decision)) {
    throw new OperatorPaymentAccountRefusedError("ACTOR_NOT_AUTHORIZED", decision.reasonCodes);
  }
  const participant = await db.marketplaceParticipant.findUnique({
    where: { id: participantId },
    select: { accountId: true },
  });
  if (participant === null) throw new OperatorPaymentAccountRefusedError("PARTICIPANT_NOT_FOUND");
  if (participant.accountId === actorAccountId) {
    throw new OperatorPaymentAccountRefusedError("SELF_ACTION_NOT_PERMITTED");
  }
}

export interface RegisterAsOperatorResult {
  account: ParticipantPaymentAccountRecord;
  /** What the provider said at verification. NOT recorded — a sync records it. */
  providerReadinessAtVerification: PaymentReadinessStatus;
}

/**
 * Link a participant to a provider account.
 *
 * `account` names the provider account: an existing reference, or `create` to
 * open a fresh TEST-mode account through `createAccount` — which runs only after
 * authority is established, so an unauthorized caller cannot create provider
 * accounts. Either way the provider must confirm the reference before it is
 * linked.
 *
 * A second registration for the same participant, or a reference already linked
 * to another participant, is refused — never re-pointed.
 */
export async function registerPaymentAccountAsOperator(
  input: {
    actorAccountId: string;
    participantId: string;
    account: { providerAccountRef: string } | { create: true };
    now: string;
  },
  providers: { port: PaymentProviderPort; createAccount?: () => Promise<string> },
  deps: OperatorPaymentAccountDeps = {},
): Promise<RegisterAsOperatorResult> {
  const db = deps.db ?? getPrisma();
  await authorize(db, input.actorAccountId, input.participantId);

  const existing = await db.participantPaymentAccount.count({
    where: { participantId: input.participantId },
  });
  if (existing > 0) throw new OperatorPaymentAccountRefusedError("PAYMENT_ACCOUNT_ALREADY_REGISTERED");

  let reference: string;
  if ("create" in input.account) {
    if (providers.createAccount === undefined) {
      throw new OperatorPaymentAccountRefusedError("PROVIDER_ACCOUNT_NOT_VERIFIED");
    }
    reference = await providers.createAccount();
  } else {
    reference = input.account.providerAccountRef;
  }
  const parsedRef = ProviderAccountRef.safeParse(reference);
  if (!parsedRef.success) throw new OperatorPaymentAccountRefusedError("PROVIDER_ACCOUNT_NOT_VERIFIED");

  /* The provider's word that this account exists and is this one. A transient
     answer, deliberately not recorded: a sync records readiness. */
  let observed: PaymentReadinessStatus;
  try {
    const observation = await providers.port.fetchReadiness(parsedRef.data);
    if (observation.providerAccountRef !== parsedRef.data) {
      throw new OperatorPaymentAccountRefusedError("PROVIDER_ACCOUNT_NOT_VERIFIED");
    }
    observed = observation.readiness;
  } catch (error) {
    if (error instanceof OperatorPaymentAccountRefusedError) throw error;
    throw new OperatorPaymentAccountRefusedError("PROVIDER_ACCOUNT_NOT_VERIFIED");
  }

  try {
    const account = await registerParticipantPaymentAccount(
      { participantId: input.participantId, provider: "STRIPE", providerAccountRef: parsedRef.data, now: input.now },
      {
        db,
        ...(deps.ids !== undefined ? { ids: deps.ids } : {}),
        afterRegisterIn: async (tx, record) => {
          await recordReadinessActIn(
            tx,
            {
              participantId: record.participantId,
              act: "PAYMENT_ACCOUNT_REGISTERED",
              basis: "OPERATOR_ENTITLEMENT",
              actorAccountId: input.actorAccountId,
              evidenceRef: record.paymentAccountId,
              outcome: record.readiness,
              actedAt: input.now,
            },
            deps.actIds,
          );
        },
      },
    );
    return { account, providerReadinessAtVerification: observed };
  } catch (error) {
    if (
      error instanceof DuplicatePaymentAccountError ||
      error instanceof MultiplePaymentProvidersNotSupportedInPhaseError
    ) {
      throw new OperatorPaymentAccountRefusedError("PAYMENT_ACCOUNT_ALREADY_REGISTERED");
    }
    if (error instanceof ProviderAccountRefAlreadyLinkedError) {
      throw new OperatorPaymentAccountRefusedError("PROVIDER_ACCOUNT_ALREADY_LINKED");
    }
    if (error instanceof ParticipantNotFoundError) {
      throw new OperatorPaymentAccountRefusedError("PARTICIPANT_NOT_FOUND");
    }
    throw error;
  }
}

/**
 * Ask the provider where the participant's account stands, and record the
 * answer — the only way readiness ever moves.
 *
 * The answer is the provider's, mapped by the readiness port; the 0M.1
 * transition table refuses an illegal move, and a reference the provider names
 * differently is a reconciliation failure, not an update.
 */
export async function syncPaymentReadinessAsOperator(
  input: { actorAccountId: string; participantId: string; now: string },
  providers: { port: PaymentProviderPort },
  deps: OperatorPaymentAccountDeps = {},
): Promise<{ account: ParticipantPaymentAccountRecord; previous: PaymentReadinessStatus }> {
  const db = deps.db ?? getPrisma();
  await authorize(db, input.actorAccountId, input.participantId);

  let previous: PaymentReadinessStatus = "NOT_STARTED";
  try {
    const account = await syncProviderReadiness(
      { participantId: input.participantId, provider: "STRIPE", observedAt: input.now, port: providers.port },
      {
        db,
        afterObserveIn: async (tx, record, from) => {
          previous = from;
          await recordReadinessActIn(
            tx,
            {
              participantId: record.participantId,
              act: "PAYMENT_READINESS_OBSERVED",
              basis: "OPERATOR_ENTITLEMENT",
              actorAccountId: input.actorAccountId,
              evidenceRef: record.paymentAccountId,
              outcome: `${from}>${record.readiness}`,
              actedAt: input.now,
            },
            deps.actIds,
          );
        },
      },
    );
    return { account, previous };
  } catch (error) {
    if (error instanceof PaymentAccountNotFoundError) {
      throw new OperatorPaymentAccountRefusedError("PAYMENT_ACCOUNT_NOT_FOUND");
    }
    if (error instanceof InvalidPaymentReadinessTransitionError) {
      throw new OperatorPaymentAccountRefusedError("INVALID_READINESS_TRANSITION");
    }
    if (error instanceof ProviderAccountRefMismatchError) {
      throw new OperatorPaymentAccountRefusedError("PROVIDER_ACCOUNT_NOT_VERIFIED");
    }
    throw error;
  }
}

/**
 * A one-time provider-hosted onboarding URL for the participant to complete.
 *
 * Writes nothing and is persisted nowhere: the link is a short-lived bearer
 * capability for the participant's own onboarding, handed to the participant.
 */
export async function createOnboardingLinkAsOperator(
  input: { actorAccountId: string; participantId: string; returnUrl: string },
  providers: {
    createLink: (args: { providerAccountRef: string; refreshUrl: string; returnUrl: string }) => Promise<string>;
  },
  deps: OperatorPaymentAccountDeps = {},
): Promise<{ url: string }> {
  const db = deps.db ?? getPrisma();
  await authorize(db, input.actorAccountId, input.participantId);
  let account: ParticipantPaymentAccountRecord;
  try {
    account = await getParticipantPaymentAccount(input.participantId, "STRIPE", { db });
  } catch (error) {
    if (error instanceof PaymentAccountNotFoundError) {
      throw new OperatorPaymentAccountRefusedError("PAYMENT_ACCOUNT_NOT_FOUND");
    }
    throw error;
  }
  const url = await providers.createLink({
    providerAccountRef: account.providerAccountRef,
    refreshUrl: input.returnUrl,
    returnUrl: input.returnUrl,
  });
  return { url };
}
