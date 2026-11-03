/**
 * Participant admission operator commands (Phase 1.46A). SERVER ONLY.
 *
 * ```
 *   npm run operator:activation-decide -- --target=production --actor=<mon:acct:…> \
 *     --participant=<participant id> [--decision=APPROVED] [--reason=PREREQUISITES_SATISFIED]
 *   npm run operator:payment-register -- --target=production --actor=<mon:acct:…> \
 *     --participant=<participant id> (--provider-account=<acct_…> | --create [--country=US])
 *   npm run operator:payment-onboarding-link -- --target=production --actor=<mon:acct:…> \
 *     --participant=<participant id>
 *   npm run operator:payment-sync -- --target=production --actor=<mon:acct:…> \
 *     --participant=<participant id>
 * ```
 *
 * The actor is the separate operational staff account (owner ruling), holding
 * `activation:review` (decide) or `participant:payment-account` (the payment
 * commands) through a governed grant (`operator:grant`). Each act goes through
 * its governed service unchanged: the entitlement check, the self-action
 * refusal, every activation prerequisite, the readiness transition table, and
 * the audit records are theirs.
 *
 * The payment commands reach Stripe in TEST mode only, through the existing
 * adapter: `MONACADO_STRIPE_ENABLED`, `MONACADO_STRIPE_MODE=TEST`, and a test
 * secret key must be in the operator's environment (`stripe-runtime-config`
 * refuses a live key). The onboarding link's return address is
 * `MONACADO_APP_ORIGIN` + `/account`.
 *
 * Dry run unless `--execute` and the exact `--confirm=` phrase it prints. A dry
 * run reads and writes nothing and contacts no provider. Target isolation,
 * output, and exit codes as `operator-entitlement.ts`: 0 done, 1 refused,
 * 2 usage, 75 failure (class name only, never a message).
 */

import "dotenv/config";
import "../src/server/server-only";
import {
  decideParticipantActivation,
  previewActivationDecision,
} from "../src/server/marketplace/activation-service";
import { ParticipantError, ParticipantPersistenceFailureError } from "../src/server/marketplace/participant-errors";
import {
  createOnboardingLinkAsOperator,
  registerPaymentAccountAsOperator,
  syncPaymentReadinessAsOperator,
} from "../src/server/marketplace/participant-payment-onboarding-service";
import { OperatorPaymentAccountRefusedError } from "../src/server/marketplace/participant-readiness-errors";
import {
  createConnectOnboardingLink,
  createStripeConnectReadinessPort,
  createTestModeConnectAccount,
} from "../src/server/payments/stripe-connect-account-adapter";
import { readVerificationLinkOrigin } from "../src/server/policy/verification-link";
import type { PaymentProviderPort } from "../src/contracts/marketplace/payment-account";
import {
  OperatorUsageError,
  createOperatorClient,
  evaluateExecution,
  formatOperatorJson,
  parseOperatorArgs,
  parseOperatorTarget,
  resolveOperatorDatabaseUrl,
  type OperatorTarget,
} from "./operator-target";
import type { OperatorCommandDeps } from "./operator-entitlement";

export const OPERATOR_READINESS_COMMANDS = [
  "activation-decide",
  "payment-register",
  "payment-onboarding-link",
  "payment-sync",
] as const;
export type OperatorReadinessCommand = (typeof OPERATOR_READINESS_COMMANDS)[number];

interface Common {
  target: OperatorTarget;
  actorAccountId: string;
  participantId: string;
  execute: boolean;
  confirm: string | undefined;
}

export type OperatorReadinessOptions =
  | (Common & { command: "activation-decide"; decision: string; reasonCode: string })
  | (Common & { command: "payment-register"; providerAccountRef: string | null; country: string })
  | (Common & { command: "payment-onboarding-link" })
  | (Common & { command: "payment-sync" });

/** Provider seams, injectable so a test never reaches Stripe. */
export interface OperatorReadinessProviders {
  port?: PaymentProviderPort;
  createAccount?: (country: string) => Promise<string>;
  createLink?: (args: { providerAccountRef: string; refreshUrl: string; returnUrl: string }) => Promise<string>;
}

export function parseOperatorReadinessOptions(argv: readonly string[]): OperatorReadinessOptions {
  const [command, ...rest] = argv;
  if (!(OPERATOR_READINESS_COMMANDS as readonly string[]).includes(command ?? "")) {
    throw new OperatorUsageError(`first argument must be one of ${OPERATOR_READINESS_COMMANDS.join(", ")}`);
  }
  const extra =
    command === "activation-decide"
      ? ["decision", "reason"]
      : command === "payment-register"
        ? ["provider-account", "country"]
        : [];
  const { values, flags } = parseOperatorArgs(rest, {
    values: ["target", "actor", "participant", "confirm", ...extra],
    flags: command === "payment-register" ? ["execute", "create"] : ["execute"],
  });
  const target = parseOperatorTarget(values.target);
  const actorAccountId = (values.actor ?? "").trim();
  if (actorAccountId === "") throw new OperatorUsageError("--actor=<accountId> is required");
  const participantId = (values.participant ?? "").trim();
  if (participantId === "") throw new OperatorUsageError("--participant=<participantId> is required");
  const common: Common = { target, actorAccountId, participantId, execute: flags.has("execute"), confirm: values.confirm };

  if (command === "activation-decide") {
    return {
      ...common,
      command,
      decision: (values.decision ?? "APPROVED").trim(),
      reasonCode: (values.reason ?? "PREREQUISITES_SATISFIED").trim(),
    };
  }
  if (command === "payment-register") {
    const ref = (values["provider-account"] ?? "").trim();
    const create = flags.has("create");
    if ((ref === "") === !create) {
      throw new OperatorUsageError("exactly one of --provider-account=<ref> or --create is required");
    }
    return { ...common, command, providerAccountRef: create ? null : ref, country: (values.country ?? "US").trim() };
  }
  return { ...common, command: command as "payment-onboarding-link" | "payment-sync" };
}

export function operatorReadinessConfirmPhrase(options: OperatorReadinessOptions): string {
  const tail = `BY ${options.actorAccountId} ON ${options.target}`;
  switch (options.command) {
    case "activation-decide":
      return `ACTIVATION ${options.decision} ${options.participantId} (${options.reasonCode}) ${tail}`;
    case "payment-register":
      return `PAYMENT-REGISTER ${options.participantId} TO ${options.providerAccountRef ?? `NEW TEST ACCOUNT (${options.country})`} ${tail}`;
    case "payment-onboarding-link":
      return `PAYMENT-ONBOARDING-LINK ${options.participantId} ${tail}`;
    case "payment-sync":
      return `PAYMENT-SYNC ${options.participantId} ${tail}`;
  }
}

function stripeProviders(env: Record<string, string | undefined>, given: OperatorReadinessProviders) {
  return {
    port: given.port ?? createStripeConnectReadinessPort({ env }),
    createAccount: given.createAccount ?? ((country: string) => createTestModeConnectAccount({ country }, { env })),
    createLink: given.createLink ?? ((args: { providerAccountRef: string; refreshUrl: string; returnUrl: string }) => createConnectOnboardingLink(args, { env })),
  };
}

export async function main(
  argv: readonly string[] = process.argv.slice(2),
  env: Record<string, string | undefined> = process.env,
  out: (line: string) => void = (line) => process.stdout.write(`${line}\n`),
  deps: OperatorCommandDeps & { providers?: OperatorReadinessProviders } = {},
): Promise<number> {
  let options: OperatorReadinessOptions;
  let mode: "DRY_RUN" | "EXECUTE";
  let url: string;
  try {
    options = parseOperatorReadinessOptions(argv);
    url = resolveOperatorDatabaseUrl(options.target, env);
    mode = evaluateExecution({
      execute: options.execute,
      confirm: options.confirm,
      expectedPhrase: operatorReadinessConfirmPhrase(options),
    });
  } catch (error) {
    out(formatOperatorJson({ result: "USAGE_ERROR", message: error instanceof OperatorUsageError ? error.message : "usage error" }));
    return 2;
  }

  const ownsClient = deps.db === undefined;
  const db = deps.db ?? createOperatorClient(url);
  const { execute: _execute, confirm: _confirm, ...described } = options;
  const base = { ...described, mode };
  const now = (deps.now ?? (() => new Date().toISOString()))();
  try {
    if (options.command === "activation-decide") {
      if (mode === "DRY_RUN") {
        /* Authorized and self-review-checked exactly as the decision is. */
        const preview = await previewActivationDecision(
          { participantId: options.participantId, reviewerAccountId: options.actorAccountId },
          { db },
        );
        out(formatOperatorJson({ ...base, result: "DRY_RUN", preflight: preview, confirmPhrase: operatorReadinessConfirmPhrase(options) }));
        return 0;
      }
      const snapshot = await decideParticipantActivation(
        {
          participantId: options.participantId,
          decision: options.decision,
          decisionReasonCode: options.reasonCode,
          reviewerAccountId: options.actorAccountId,
          decidedAt: now,
        },
        { db },
      );
      out(formatOperatorJson({
        ...base,
        result: "DECIDED",
        activationId: snapshot.activation.activationId,
        participantStatus: snapshot.participantStatus,
      }));
      return 0;
    }

    if (mode === "DRY_RUN") {
      const account = await db.participantPaymentAccount.findFirst({
        where: { participantId: options.participantId },
        select: { readiness: true, readinessObservedAt: true },
      });
      out(formatOperatorJson({
        ...base,
        result: "DRY_RUN",
        preflight: {
          paymentAccountRegistered: account !== null,
          readiness: account?.readiness ?? null,
          readinessObservedAt: account?.readinessObservedAt?.toISOString() ?? null,
        },
        confirmPhrase: operatorReadinessConfirmPhrase(options),
      }));
      return 0;
    }

    const providers = stripeProviders(env, deps.providers ?? {});
    if (options.command === "payment-register") {
      const country = options.country;
      const result = await registerPaymentAccountAsOperator(
        {
          actorAccountId: options.actorAccountId,
          participantId: options.participantId,
          account: options.providerAccountRef === null ? { create: true } : { providerAccountRef: options.providerAccountRef },
          now,
        },
        { port: providers.port, createAccount: () => providers.createAccount(country) },
        { db },
      );
      out(formatOperatorJson({
        ...base,
        result: "REGISTERED",
        paymentAccountId: result.account.paymentAccountId,
        providerAccountRef: result.account.providerAccountRef,
        readiness: result.account.readiness,
        providerReadinessAtVerification: result.providerReadinessAtVerification,
      }));
      return 0;
    }
    if (options.command === "payment-sync") {
      const { account, previous } = await syncPaymentReadinessAsOperator(
        { actorAccountId: options.actorAccountId, participantId: options.participantId, now },
        { port: providers.port },
        { db },
      );
      out(formatOperatorJson({
        ...base,
        result: "SYNCED",
        previousReadiness: previous,
        readiness: account.readiness,
        outstandingRequirements: account.outstandingRequirements,
      }));
      return 0;
    }
    const returnUrl = `${readVerificationLinkOrigin(env)}/account`;
    const { url: link } = await createOnboardingLinkAsOperator(
      { actorAccountId: options.actorAccountId, participantId: options.participantId, returnUrl },
      { createLink: providers.createLink },
      { db },
    );
    /* A one-time, short-lived link for the participant. Printed for the operator
       to hand over; persisted nowhere. */
    out(formatOperatorJson({ ...base, result: "ONBOARDING_LINK", onboardingUrl: link }));
    return 0;
  } catch (error) {
    if (error instanceof OperatorPaymentAccountRefusedError) {
      out(formatOperatorJson({ ...base, result: "REFUSED", refusal: error.code }));
      return 1;
    }
    if (error instanceof ParticipantError && !(error instanceof ParticipantPersistenceFailureError)) {
      const reasons = (error as { refusalCodes?: string[] }).refusalCodes;
      out(formatOperatorJson({ ...base, result: "REFUSED", refusal: error.code, ...(reasons !== undefined ? { reasons } : {}) }));
      return 1;
    }
    /* The class name, never the message or cause chain. */
    out(formatOperatorJson({ ...base, result: "FAILED", error: error instanceof Error ? error.name : "UNKNOWN_ERROR" }));
    return 75;
  } finally {
    if (ownsClient) await db.$disconnect();
  }
}

const invokedDirectly = process.argv[1] !== undefined && process.argv[1].includes("operator-readiness");

if (invokedDirectly) {
  void main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch(() => {
      process.exitCode = 75;
    });
}
