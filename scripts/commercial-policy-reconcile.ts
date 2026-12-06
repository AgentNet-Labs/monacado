/**
 * `commercial-policy:reconcile` — process, inspect, and recover Commercial
 * Policy activation reconciliations (Phase 1.46G). SERVER ONLY.
 *
 * ```
 *   npm run commercial-policy:reconcile -- --target=production --actor=<mon:acct:…> --action=status
 *   npm run commercial-policy:reconcile -- --target=production --actor=<mon:acct:…> --action=run \
 *     --execute --confirm="RECONCILE commercial-policy BY <mon:acct:…> ON production"
 *   npm run commercial-policy:reconcile -- --target=production --actor=<mon:acct:…> --action=recover \
 *     --id=<mon:cprc:…> --reason=<CODE> \
 *     --execute --confirm="RECOVER <mon:cprc:…> BY <mon:acct:…> ON production"
 *   npm run commercial-policy:reconcile -- --target=production --actor=<mon:acct:…> --action=report \
 *     [--category=COMMERCIAL,TECHNICAL] [--status=OPEN,FAILED,RETRYABLE] [--seller=<mon:part:…>] \
 *     [--min-age-days=N] [--limit=N]
 * ```
 *
 * `report` (Phase 1.46G final closure) is the on-demand operator report of
 * unresolved commercial conflicts and technical reconciliation failures:
 * read-only, codes, identifiers and dates, never economics, never sent.
 *
 * The actor must actively hold `commercial-policy:govern` for every action.
 * `status` only reads. `run` and `recover` write, so they are dry runs unless
 * `--execute` carries the exact `--confirm=` phrase. `run` evaluates under the
 * checkout policy named by `MONACADO_CHECKOUT_POLICY_ID` in this command's
 * environment — the same variable every gate caller reads; without it, or
 * malformed, `run` is refused rather than failing intents as
 * `CHECKOUT_POLICY_UNCONFIGURED`. Scheduled processing runs every five minutes
 * at `/api/internal/operations/commercial-policy/reconcile` (Phase 1.46G-1).
 *
 * Output: one JSON line. Exit codes: 0 done, 1 refused, 2 usage, 75 failure.
 */

import "dotenv/config";
import "../src/server/server-only";
import {
  COMMERCIAL_POLICY_RECONCILIATION_STATUSES,
  CommercialPolicyReconciliationActorNotAuthorizedError,
  CommercialPolicyReconciliationNotFoundError,
  CommercialPolicyReconciliationNotRecoverableError,
  InvalidCommercialPolicyReconciliationInputError,
  RECONCILIATION_REPORT_CATEGORIES,
  RECONCILIATION_REPORT_STATUSES,
  isCheckoutPolicyConfigured,
  listCommercialPolicyReconciliations,
  listUnresolvedReconciliationFailures,
  type ReconciliationReportCategory,
  type ReconciliationReportStatus,
  processCommercialPolicyReconciliations,
  recoverCommercialPolicyReconciliation,
  type CommercialPolicyReconciliationStatus,
} from "../src/server/marketplace/commercial-policy-reconciliation-service";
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

const ACTIONS = ["status", "run", "recover", "report"] as const;
type Action = (typeof ACTIONS)[number];

export interface CommercialPolicyReconcileOptions {
  target: OperatorTarget;
  actorAccountId: string;
  action: Action;
  reconciliationId: string | undefined;
  reasonCode: string | undefined;
  statuses: CommercialPolicyReconciliationStatus[];
  reportCategories: ReconciliationReportCategory[];
  reportStatuses: ReconciliationReportStatus[];
  sellerParticipantId: string | undefined;
  minAgeDays: number;
  limit: number;
  maxItems: number;
  execute: boolean;
  confirm: string | undefined;
}

export function parseCommercialPolicyReconcileOptions(argv: readonly string[]): CommercialPolicyReconcileOptions {
  const { values, flags } = parseOperatorArgs(argv, {
    values: ["target", "actor", "action", "id", "reason", "status", "max-items", "confirm", "category", "seller", "min-age-days", "limit"],
    flags: ["execute"],
  });
  const target = parseOperatorTarget(values.target);
  const actorAccountId = (values.actor ?? "").trim();
  if (actorAccountId === "") throw new OperatorUsageError("--actor=<accountId> is required");
  const action = values.action as Action;
  if (!ACTIONS.includes(action)) throw new OperatorUsageError("--action=status, --action=run, --action=recover, or --action=report is required");
  const list = (v: string | undefined) => (v ?? "").split(",").map((s) => s.trim()).filter((s) => s !== "");
  const statuses = list(values.status);
  const allowedStatuses: readonly string[] = action === "report" ? RECONCILIATION_REPORT_STATUSES : COMMERCIAL_POLICY_RECONCILIATION_STATUSES;
  for (const s of statuses) {
    if (!allowedStatuses.includes(s)) throw new OperatorUsageError(`--status must list ${action === "report" ? "report" : "reconciliation"} statuses`);
  }
  const categories = list(values.category);
  for (const c of categories) {
    if (!(RECONCILIATION_REPORT_CATEGORIES as readonly string[]).includes(c)) throw new OperatorUsageError("--category must list COMMERCIAL and/or TECHNICAL");
  }
  const minAgeDays = values["min-age-days"] === undefined ? 0 : Number(values["min-age-days"]);
  if (!Number.isInteger(minAgeDays) || minAgeDays < 0 || minAgeDays > 3650) throw new OperatorUsageError("--min-age-days must be 0–3650");
  const limit = values.limit === undefined ? 100 : Number(values.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw new OperatorUsageError("--limit must be 1–500");
  const maxItems = values["max-items"] === undefined ? 10 : Number(values["max-items"]);
  if (!Number.isInteger(maxItems) || maxItems < 1 || maxItems > 50) throw new OperatorUsageError("--max-items must be 1–50");
  if (action === "recover" && (values.id === undefined || values.reason === undefined)) {
    throw new OperatorUsageError("--action=recover requires --id and --reason");
  }
  return {
    target,
    actorAccountId,
    action,
    reconciliationId: values.id,
    reasonCode: values.reason,
    statuses: action === "report" ? [] : (statuses as CommercialPolicyReconciliationStatus[]),
    reportCategories: categories as ReconciliationReportCategory[],
    reportStatuses: action === "report" ? (statuses as ReconciliationReportStatus[]) : [],
    sellerParticipantId: values.seller?.trim() || undefined,
    minAgeDays,
    limit,
    maxItems,
    execute: flags.has("execute"),
    confirm: values.confirm,
  };
}

export function commercialPolicyReconcileConfirmPhrase(options: CommercialPolicyReconcileOptions): string {
  return options.action === "recover"
    ? `RECOVER ${options.reconciliationId ?? ""} BY ${options.actorAccountId} ON ${options.target}`
    : `RECONCILE commercial-policy BY ${options.actorAccountId} ON ${options.target}`;
}

export async function main(
  argv: readonly string[] = process.argv.slice(2),
  env: Record<string, string | undefined> = process.env,
  out: (line: string) => void = (line) => process.stdout.write(`${line}\n`),
  deps: OperatorCommandDeps = {},
): Promise<number> {
  let options: CommercialPolicyReconcileOptions;
  let mode: "DRY_RUN" | "EXECUTE";
  let url: string;
  try {
    options = parseCommercialPolicyReconcileOptions(argv);
    url = resolveOperatorDatabaseUrl(options.target, env);
    mode =
      options.action === "status" || options.action === "report"
        ? "DRY_RUN"
        : evaluateExecution({ execute: options.execute, confirm: options.confirm, expectedPhrase: commercialPolicyReconcileConfirmPhrase(options) });
  } catch (error) {
    out(formatOperatorJson({ result: "USAGE_ERROR", message: error instanceof OperatorUsageError ? error.message : "usage error" }));
    return 2;
  }

  const ownsClient = deps.db === undefined;
  const db = deps.db ?? createOperatorClient(url);
  const now = deps.now ?? (() => new Date().toISOString());
  const base = { command: "commercial-policy:reconcile", target: options.target, action: options.action, mode, actorAccountId: options.actorAccountId };
  try {
    if (options.action === "report") {
      const rows = await listUnresolvedReconciliationFailures(
        {
          actingAccountId: options.actorAccountId,
          at: now(),
          categories: options.reportCategories,
          statuses: options.reportStatuses,
          ...(options.sellerParticipantId === undefined ? {} : { sellerParticipantId: options.sellerParticipantId }),
          minAgeDays: options.minAgeDays,
          limit: options.limit,
        },
        { db },
      );
      out(formatOperatorJson({ ...base, result: "REPORT", generatedAt: now(), count: rows.length, rows }));
      return 0;
    }
    if (options.action === "status" || mode === "DRY_RUN") {
      const reconciliations = await listCommercialPolicyReconciliations(
        { actingAccountId: options.actorAccountId, statuses: options.statuses },
        { db },
      );
      out(formatOperatorJson({
        ...base,
        result: options.action === "status" ? "STATUS" : "DRY_RUN",
        reconciliations,
        ...(options.action === "status" ? {} : { confirmPhrase: commercialPolicyReconcileConfirmPhrase(options) }),
      }));
      return 0;
    }
    if (options.action === "recover") {
      const recovered = await recoverCommercialPolicyReconciliation(
        { reconciliationId: options.reconciliationId!, actingAccountId: options.actorAccountId, reasonCode: options.reasonCode!, at: now() },
        { db },
      );
      out(formatOperatorJson({ ...base, result: "RECOVERED", ...recovered }));
      return 0;
    }
    /* run: the worker reads no actor, so the operator's authority is checked first. */
    await listCommercialPolicyReconciliations({ actingAccountId: options.actorAccountId, limit: 1 }, { db });
    /* A missing or malformed checkout policy id is a configuration error the
       worker records as FAILED (Phase 1.46G-1). A workstation without the
       variable must not do that to intents the deployment would process. */
    if (!isCheckoutPolicyConfigured(env)) {
      out(formatOperatorJson({ ...base, result: "REFUSED", refusal: "CHECKOUT_POLICY_UNCONFIGURED" }));
      return 1;
    }
    const run = await processCommercialPolicyReconciliations(
      { maxItems: options.maxItems },
      { db, env, clock: () => new Date(now()) },
    );
    out(formatOperatorJson({ ...base, result: "PROCESSED", claimed: run.claimed, items: run.items }));
    return 0;
  } catch (error) {
    if (
      error instanceof CommercialPolicyReconciliationActorNotAuthorizedError ||
      error instanceof CommercialPolicyReconciliationNotFoundError ||
      error instanceof CommercialPolicyReconciliationNotRecoverableError ||
      error instanceof InvalidCommercialPolicyReconciliationInputError
    ) {
      out(formatOperatorJson({ ...base, result: "REFUSED", refusal: error.code }));
      return 1;
    }
    out(formatOperatorJson({ ...base, result: "FAILED", error: error instanceof Error ? error.name : "UNKNOWN_ERROR" }));
    return 75;
  } finally {
    if (ownsClient) await db.$disconnect();
  }
}

const invokedDirectly = process.argv[1] !== undefined && process.argv[1].includes("commercial-policy-reconcile");

if (invokedDirectly) {
  void main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch(() => {
      process.exitCode = 75;
    });
}
