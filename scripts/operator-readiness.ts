/**
 * Participant admission operator command (Phase 1.46A, revised). SERVER ONLY.
 *
 * ```
 *   npm run operator:activation-decide -- --target=production --actor=<mon:acct:…> \
 *     --participant=<participant id> [--decision=APPROVED] [--reason=PREREQUISITES_SATISFIED]
 * ```
 *
 * The actor is the separate operational staff account (owner ruling), holding
 * `activation:review` through a governed grant (`operator:grant`). The decision
 * goes through `decideParticipantActivation` unchanged: the entitlement check,
 * the self-review refusal, every activation prerequisite, and the decision's
 * own audit record are its.
 *
 * Phase 1.46A Revision (Governance G1-14) removed the payment-account
 * registration, onboarding-link, and readiness-sync commands: Sellers and
 * Promoters do not hold provider payment accounts (Contract §31.7). Phase
 * 1.46A (Participant Activation Completion) removed the payment-readiness
 * approval prerequisite and retired the provider decision reasons. The same
 * decision is also available to an entitled operator at `/operator/activations`.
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

export const OPERATOR_READINESS_COMMANDS = ["activation-decide"] as const;
export type OperatorReadinessCommand = (typeof OPERATOR_READINESS_COMMANDS)[number];

interface Common {
  target: OperatorTarget;
  actorAccountId: string;
  participantId: string;
  execute: boolean;
  confirm: string | undefined;
}

export type OperatorReadinessOptions = Common & {
  command: "activation-decide";
  decision: string;
  reasonCode: string;
};

export function parseOperatorReadinessOptions(argv: readonly string[]): OperatorReadinessOptions {
  const [command, ...rest] = argv;
  if (!(OPERATOR_READINESS_COMMANDS as readonly string[]).includes(command ?? "")) {
    throw new OperatorUsageError(`first argument must be one of ${OPERATOR_READINESS_COMMANDS.join(", ")}`);
  }
  const { values, flags } = parseOperatorArgs(rest, {
    values: ["target", "actor", "participant", "confirm", "decision", "reason"],
    flags: ["execute"],
  });
  const target = parseOperatorTarget(values.target);
  const actorAccountId = (values.actor ?? "").trim();
  if (actorAccountId === "") throw new OperatorUsageError("--actor=<accountId> is required");
  const participantId = (values.participant ?? "").trim();
  if (participantId === "") throw new OperatorUsageError("--participant=<participantId> is required");
  const common: Common = { target, actorAccountId, participantId, execute: flags.has("execute"), confirm: values.confirm };

  return {
    ...common,
    command: "activation-decide",
    decision: (values.decision ?? "APPROVED").trim(),
    reasonCode: (values.reason ?? "PREREQUISITES_SATISFIED").trim(),
  };
}

export function operatorReadinessConfirmPhrase(options: OperatorReadinessOptions): string {
  return `ACTIVATION ${options.decision} ${options.participantId} (${options.reasonCode}) BY ${options.actorAccountId} ON ${options.target}`;
}

export async function main(
  argv: readonly string[] = process.argv.slice(2),
  env: Record<string, string | undefined> = process.env,
  out: (line: string) => void = (line) => process.stdout.write(`${line}\n`),
  deps: OperatorCommandDeps = {},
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
  } catch (error) {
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
