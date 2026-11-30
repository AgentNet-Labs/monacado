/**
 * Operator: audited, read-only summary of authentication security events (SEC-1).
 *
 *   npm run security:events -- summary --target=local|production --actor=<who> [--hours=24]
 *
 * Interim D21 ruling: operator-only, audited, read-only. A READ row is written
 * to SecurityEventAudit BEFORE anything is read; if that write fails, nothing
 * is read. The output is aggregate counts plus 12-character pseudonym
 * prefixes — enough to see a campaign's shape, never an address or an IP
 * (neither is stored). Nothing is changed or deleted.
 */

import {
  createOperatorClient,
  OperatorUsageError,
  parseOperatorArgs,
  parseOperatorTarget,
  resolveOperatorDatabaseUrl,
} from "./operator-target";
import { auditSecurityEventRead } from "../src/server/security/security-event-service";

const MAX_HOURS = 24 * 90;

async function main(argv: readonly string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (command !== "summary") {
    throw new OperatorUsageError("usage: security:events -- summary --target=… --actor=… [--hours=24]");
  }
  const { values } = parseOperatorArgs(rest, { values: ["target", "actor", "hours"], flags: [] });
  const target = parseOperatorTarget(values.target);
  const actor = (values.actor ?? "").trim();
  if (actor === "") throw new OperatorUsageError("--actor is required (it is recorded in the audit row)");
  const hours = Number.parseInt(values.hours ?? "24", 10);
  if (!Number.isFinite(hours) || hours < 1 || hours > MAX_HOURS) {
    throw new OperatorUsageError(`--hours must be 1..${MAX_HOURS}`);
  }
  const now = new Date();
  const since = new Date(now.getTime() - hours * 3600 * 1000);

  const db = createOperatorClient(resolveOperatorDatabaseUrl(target, process.env));
  try {
    await auditSecurityEventRead(
      { actor, since, scope: `summary:${hours}h`, now: now.toISOString() },
      { db: db as never },
    );
    const where = { occurredAt: { gte: since } };
    const byOutcome = await db.securityEvent.groupBy({
      by: ["action", "outcome", "reason"],
      where,
      _count: { _all: true },
    });
    const byNetwork = await db.securityEvent.groupBy({
      by: ["networkPseudonym", "networkSource", "networkCountry"],
      where,
      _count: { _all: true },
      orderBy: { _count: { networkPseudonym: "desc" } },
      take: 20,
    });
    const bySubject = await db.securityEvent.groupBy({
      by: ["subjectDigest"],
      where: { ...where, subjectDigest: { not: null } },
      _count: { _all: true },
      orderBy: { _count: { subjectDigest: "desc" } },
      take: 20,
    });
    console.log(
      JSON.stringify(
        {
          target,
          window: { since: since.toISOString(), hours },
          byActionOutcome: byOutcome.map((r) => ({ action: r.action, outcome: r.outcome, reason: r.reason, count: r._count._all })),
          topNetworks: byNetwork.map((r) => ({
            network: r.networkPseudonym?.slice(0, 12) ?? null,
            source: r.networkSource,
            country: r.networkCountry,
            count: r._count._all,
          })),
          topSubjects: bySubject.map((r) => ({ subject: r.subjectDigest?.slice(0, 12) ?? null, count: r._count._all })),
        },
        null,
        2,
      ),
    );
    return 0;
  } finally {
    await db.$disconnect();
  }
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error instanceof OperatorUsageError ? error.message : "security:events failed");
    process.exit(2);
  },
);
