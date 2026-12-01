/**
 * `market-eligibility:policy` — inspect, record, and activate Market
 * Eligibility Policy versions (Contract §8.1, §28). SERVER ONLY.
 *
 * ```
 *   npm run market-eligibility:policy -- show   --target=local
 *   npm run market-eligibility:policy -- record --target=local --actor=<mon:acct:…> \
 *     --version=1.0.0 --file=docs/market-eligibility/1.0.0.json
 *   … --execute --confirm="RECORD market-eligibility 1.0.0 sha256:… BY <mon:acct:…> ON local"
 *   npm run market-eligibility:policy -- activate --target=local --actor=<mon:acct:…> --version=1.0.0
 *   … --execute --confirm="ACTIVATE market-eligibility 1.0.0 BY <mon:acct:…> ON local"
 * ```
 *
 * The file is operator INPUT. The authority is the recorded, activated row; no
 * code path reads the file at runtime. The actor must actively hold
 * `marketplace-policy:govern`. Dry run unless `--execute` and the exact
 * `--confirm=` phrase (which pins the content hash for `record`).
 */

import "dotenv/config";
import "../src/server/server-only";
import { readFileSync } from "node:fs";
import { canonicalHash } from "../src/contracts/integrity/hash";
import {
  MarketEligibilityPolicyContent,
  normalizeMarketEligibilityContent,
} from "../src/contracts/marketplace/market-eligibility";
import {
  MarketEligibilityPolicyError,
  activateMarketEligibilityPolicyVersion,
  listMarketEligibilityPolicyVersions,
  readMarketEligibilityPolicyState,
  recordMarketEligibilityPolicyVersion,
} from "../src/server/policy/market-eligibility-policy-service";
import {
  OperatorUsageError,
  createOperatorClient,
  evaluateExecution,
  formatOperatorJson,
  parseOperatorArgs,
  parseOperatorTarget,
  resolveOperatorDatabaseUrl,
} from "./operator-target";
import type { OperatorCommandDeps } from "./operator-entitlement";

type Command = "show" | "record" | "activate";

export async function main(
  argv: readonly string[] = process.argv.slice(2),
  env: Record<string, string | undefined> = process.env,
  out: (line: string) => void = (line) => process.stdout.write(`${line}\n`),
  deps: OperatorCommandDeps & { readFile?: (path: string) => string } = {},
): Promise<number> {
  const [command, ...rest] = argv;
  let parsed;
  try {
    if (command !== "show" && command !== "record" && command !== "activate") {
      throw new OperatorUsageError("command must be show | record | activate");
    }
    const { values, flags } = parseOperatorArgs(rest, {
      values: ["target", "actor", "version", "file", "confirm"],
      flags: ["execute"],
    });
    const target = parseOperatorTarget(values.target);
    const url = resolveOperatorDatabaseUrl(target, env);
    const actor = (values.actor ?? "").trim();
    const version = (values.version ?? "").trim();
    let content: MarketEligibilityPolicyContent | null = null;
    let basis = "";
    if (command !== "show") {
      if (actor === "") throw new OperatorUsageError("--actor=<accountId> is required");
      if (!/^[0-9]+\.[0-9]+\.[0-9]+$/.test(version)) throw new OperatorUsageError("--version=<x.y.z> is required");
    }
    if (command === "record") {
      const raw = JSON.parse((deps.readFile ?? ((p) => readFileSync(p, "utf8")))(values.file ?? "")) as {
        basis?: unknown;
        content?: unknown;
      };
      const c = MarketEligibilityPolicyContent.safeParse(raw.content);
      if (!c.success || typeof raw.basis !== "string") throw new OperatorUsageError("--file must hold {basis, content}");
      content = normalizeMarketEligibilityContent(c.data);
      basis = raw.basis;
    }
    const phrase =
      command === "record"
        ? `RECORD market-eligibility ${version} ${canonicalHash(content)} BY ${actor} ON ${target}`
        : `ACTIVATE market-eligibility ${version} BY ${actor} ON ${target}`;
    const mode =
      command === "show"
        ? ("DRY_RUN" as const)
        : evaluateExecution({ execute: flags.has("execute"), confirm: values.confirm, expectedPhrase: phrase });
    parsed = { command: command as Command, target, url, actor, version, content, basis, phrase, mode };
  } catch (error) {
    out(formatOperatorJson({ result: "USAGE_ERROR", message: error instanceof OperatorUsageError ? error.message : "usage error" }));
    return 2;
  }

  const ownsClient = deps.db === undefined;
  const db = deps.db ?? createOperatorClient(parsed.url);
  const base = { command: `market-eligibility:${parsed.command}`, target: parsed.target, mode: parsed.mode };
  const now = (deps.now ?? (() => new Date().toISOString()))();
  try {
    if (parsed.mode === "DRY_RUN") {
      out(
        formatOperatorJson({
          ...base,
          result: "DRY_RUN",
          active: await readMarketEligibilityPolicyState({ db }),
          versions: await listMarketEligibilityPolicyVersions({ db }),
          ...(parsed.command === "show" ? {} : { proposed: parsed.content, confirmPhrase: parsed.phrase }),
        }),
      );
      return 0;
    }
    const record =
      parsed.command === "record"
        ? await recordMarketEligibilityPolicyVersion(
            { policyVersion: parsed.version, content: parsed.content, basis: parsed.basis, recordedByAccountId: parsed.actor, recordedAt: now },
            { db },
          )
        : await activateMarketEligibilityPolicyVersion(
            { policyVersion: parsed.version, activatedByAccountId: parsed.actor, activatedAt: now },
            { db },
          );
    out(formatOperatorJson({ ...base, result: "OK", policyVersion: record.policyVersion, status: record.status, contentHash: record.contentHash }));
    return 0;
  } catch (error) {
    if (error instanceof MarketEligibilityPolicyError) {
      out(formatOperatorJson({ ...base, result: "REFUSED", code: error.code }));
      return 1;
    }
    out(formatOperatorJson({ ...base, result: "FAILED", error: error instanceof Error ? error.name : "UNKNOWN_ERROR" }));
    return 75;
  } finally {
    if (ownsClient) await db.$disconnect();
  }
}

const invokedDirectly = process.argv[1] !== undefined && process.argv[1].includes("market-eligibility-policy");
if (invokedDirectly) {
  void main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch(() => {
      process.exitCode = 75;
    });
}
