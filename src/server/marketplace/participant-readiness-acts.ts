/**
 * The `ParticipantReadinessAct` writer and reader (Phase 1.46A) — SERVER ONLY.
 *
 * One insert, called from inside the transaction of the change it attributes
 * (through the owning service's `after…In` hook) wherever that service hosts a
 * transaction. Append-only: there is no update or delete here, and none
 * anywhere else. Every value is validated against the closed vocabulary before
 * it is written, so a typo is a refusal rather than a new act kind.
 */

import "../server-only";
import type { Prisma } from "@prisma/client";
import {
  ParticipantReadinessActRecord,
  ParticipantReadinessActKind,
  ParticipantReadinessBasis,
  type ParticipantReadinessActRecord as ActRecord,
} from "../../contracts/marketplace/participant-readiness";
import { getPrisma } from "../db/client";
import { cryptoReadinessActIdProvider, type ReadinessActIdProvider } from "./participant-ids";

type Db = ReturnType<typeof getPrisma>;

export interface ReadinessActInput {
  participantId: string;
  act: ParticipantReadinessActKind;
  basis: ParticipantReadinessBasis;
  actorAccountId: string;
  evidenceRef: string | null;
  outcome: string;
  actedAt: string;
}

export async function recordReadinessActIn(
  tx: Db | Prisma.TransactionClient,
  input: ReadinessActInput,
  ids: ReadinessActIdProvider = cryptoReadinessActIdProvider,
): Promise<ActRecord> {
  const record = ParticipantReadinessActRecord.parse({
    readinessActId: ids.nextReadinessActId(),
    participantId: input.participantId,
    act: input.act,
    basis: input.basis,
    actorAccountId: input.actorAccountId,
    evidenceRef: input.evidenceRef,
    outcome: input.outcome,
    actedAt: input.actedAt,
  });
  await tx.participantReadinessAct.create({
    data: {
      id: record.readinessActId,
      participantId: record.participantId,
      act: record.act,
      basis: record.basis,
      actorAccountId: record.actorAccountId,
      evidenceRef: record.evidenceRef,
      outcome: record.outcome,
      actedAt: new Date(record.actedAt),
    },
  });
  return record;
}

/** A participant's readiness acts, oldest first. */
export async function listReadinessActs(
  participantId: string,
  deps: { db?: Db } = {},
): Promise<ActRecord[]> {
  const db = deps.db ?? getPrisma();
  const rows = await db.participantReadinessAct.findMany({
    where: { participantId },
    orderBy: [{ actedAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
  });
  return rows.map((row) =>
    ParticipantReadinessActRecord.parse({
      readinessActId: row.id,
      participantId: row.participantId,
      act: row.act,
      basis: row.basis,
      actorAccountId: row.actorAccountId,
      evidenceRef: row.evidenceRef,
      outcome: row.outcome,
      actedAt: row.actedAt.toISOString(),
    }),
  );
}
