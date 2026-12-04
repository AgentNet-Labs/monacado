/**
 * Operator: READ-ONLY inventory of accounts that match the Nov 2026
 * registration-abuse pattern (SEC-1).
 *
 *   npm run auth:incident-inventory -- --target=local|production [--since=2026-11-24] [--until=2026-12-01]
 *
 * Runs on a single connection set to `SESSION TRANSACTION READ ONLY` (verified
 * before the first read): MySQL refuses any write on it, so this cannot change
 * an account even by mistake. It deletes nothing, disables
 * nothing, and sends nothing. Output is pseudonymised: opaque account ids
 * (already non-identifying), the email domain, a 12-char address-digest prefix,
 * and the facts the quarantine proposal needs. No address, name, or hash.
 */

import {
  createOperatorClient,
  OperatorUsageError,
  parseOperatorArgs,
  parseOperatorTarget,
  resolveOperatorDatabaseUrl,
} from "./operator-target";
import { emailAddressDigest } from "../src/server/notifications/email-suppression-service";

const parseDay = (v: string | undefined, fallback: string): Date => {
  const s = v ?? fallback;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new OperatorUsageError(`bad date ${s}`);
  return new Date(`${s}T00:00:00.000Z`);
};

async function main(argv: readonly string[]): Promise<number> {
  const { values } = parseOperatorArgs(argv, { values: ["target", "since", "until"], flags: [] });
  const target = parseOperatorTarget(values.target);
  const since = parseDay(values.since, "2026-11-24");
  const until = parseDay(values.until, "2026-12-01");

  /* One connection, so the session-level READ ONLY below governs every query. */
  const url = new URL(resolveOperatorDatabaseUrl(target, process.env));
  url.searchParams.set("connection_limit", "1");
  const db = createOperatorClient(url.toString());
  try {
    await db.$executeRawUnsafe("SET SESSION TRANSACTION READ ONLY");
    const [{ ro }] = await db.$queryRawUnsafe<Array<{ ro: number | bigint }>>("SELECT @@session.transaction_read_only AS ro");
    if (Number(ro) !== 1) throw new Error("session is not read-only; refusing to continue");
    const rows = await db.account.findMany({
      where: { createdAt: { gte: since, lt: until } },
      select: {
        id: true,
        normalizedEmail: true,
        status: true,
        createdAt: true,
        emailVerifiedAt: true,
        emailVerifiedVia: true,
        _count: { select: { sessions: true, entitlements: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    const inventory = rows.map((a) => {
      const verifyLagSeconds =
        a.emailVerifiedAt === null ? null : Math.round((a.emailVerifiedAt.getTime() - a.createdAt.getTime()) / 1000);
      return {
        accountId: a.id,
        domain: a.normalizedEmail.split("@")[1] ?? null,
        addressDigest: emailAddressDigest(a.normalizedEmail).slice(0, 12),
        status: a.status,
        createdAt: a.createdAt.toISOString(),
        verified: a.emailVerifiedAt !== null,
        verifyLagSeconds,
        sessions: a._count.sessions,
        entitlements: a._count.entitlements,
        /* Proposal input only — nothing here acts on it. */
        quarantineCandidate: a._count.sessions === 0 && a._count.entitlements === 0,
      };
    });
    console.log(
      JSON.stringify(
        {
          target,
          window: { since: since.toISOString(), until: until.toISOString() },
          readOnly: true,
          total: inventory.length,
          unverified: inventory.filter((r) => !r.verified).length,
          withSessionsOrEntitlements: inventory.filter((r) => !r.quarantineCandidate).length,
          accounts: inventory,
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
    console.error(error instanceof OperatorUsageError ? error.message : "auth:incident-inventory failed");
    process.exit(2);
  },
);
