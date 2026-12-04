/**
 * Operator: inspect or lift an email suppression (SEC-1).
 *
 *   npm run email:suppression -- inspect --target=local|production --address=<addr>
 *   npm run email:suppression -- lift    --target=local|production --address=<addr> [--execute --confirm=<phrase>]
 *
 * The correction path for a false suppression — chiefly a SEC-1
 * `DESTINATION_REJECTED` entry for an address that does in fact receive mail.
 * Suppressions are keyed by digest, so the operator supplies the address and
 * this computes the digest; the address is never printed back.
 *
 * `lift` is a dry run unless `--execute` and the exact `--confirm=` phrase it
 * prints. It only sets `liftedAt`; the row and its original reason remain as
 * evidence. Nothing is deleted.
 */

import {
  createOperatorClient,
  OperatorUsageError,
  parseOperatorArgs,
  parseOperatorTarget,
  resolveOperatorDatabaseUrl,
} from "./operator-target";
import {
  emailAddressDigest,
  liftEmailSuppressionIn,
} from "../src/server/notifications/email-suppression-service";

export function emailSuppressionConfirmPhrase(target: string, digest: string): string {
  return `lift-suppression:${target}:${digest.slice(0, 12)}`;
}

async function main(argv: readonly string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (command !== "inspect" && command !== "lift") {
    throw new OperatorUsageError("usage: email:suppression -- inspect|lift --target=… --address=…");
  }
  const { values, flags } = parseOperatorArgs(rest, {
    values: ["target", "address", "confirm"],
    flags: command === "lift" ? ["execute"] : [],
  });
  const target = parseOperatorTarget(values.target);
  const address = (values.address ?? "").trim();
  if (address === "") throw new OperatorUsageError("--address is required");
  const digest = emailAddressDigest(address);

  const db = createOperatorClient(resolveOperatorDatabaseUrl(target, process.env));
  try {
    const row = await db.emailSuppression.findUnique({
      where: { addressDigest: digest },
      select: { reason: true, suppressedAt: true, liftedAt: true, evidenceEventId: true },
    });
    const state =
      row === null ? "NOT_SUPPRESSED" : row.liftedAt === null ? "SUPPRESSED" : "LIFTED";
    const described = {
      target,
      digestPrefix: digest.slice(0, 12),
      state,
      reason: row?.reason ?? null,
      suppressedAt: row?.suppressedAt.toISOString() ?? null,
      liftedAt: row?.liftedAt?.toISOString() ?? null,
      evidenceEventId: row?.evidenceEventId ?? null,
    };
    if (command === "inspect" || state !== "SUPPRESSED") {
      console.log(JSON.stringify({ ...described, action: command === "lift" ? "NOTHING_TO_LIFT" : "INSPECT" }, null, 2));
      return 0;
    }
    const phrase = emailSuppressionConfirmPhrase(target, digest);
    if (!flags.has("execute") || values.confirm !== phrase) {
      console.log(JSON.stringify({ ...described, action: "DRY_RUN", confirmPhrase: phrase }, null, 2));
      return 0;
    }
    const at = new Date().toISOString();
    await liftEmailSuppressionIn(db, { addressDigest: digest, at });
    console.log(JSON.stringify({ ...described, action: "LIFTED", liftedAt: at }, null, 2));
    return 0;
  } finally {
    await db.$disconnect();
  }
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error instanceof OperatorUsageError ? error.message : "email:suppression failed");
    process.exit(2);
  },
);
