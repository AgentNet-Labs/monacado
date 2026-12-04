/**
 * SEC-1 — recording a permanent recipient rejection as a suppression.
 *
 * Pure: the create-only rule runs against a one-row in-memory double. The
 * dispatcher wiring (rejection → suppression → next message refused) is proved
 * against MySQL in `outbound-email-delivery.integration.test.ts`.
 */

import { describe, expect, it } from "vitest";
import { suppressRejectedDestinationIn } from "../src/server/notifications/email-suppression-service";
import { SUPPRESSION_REASONS, classifyFailure } from "../src/contracts/marketplace/outbound-email";

type Row = { reason: string; evidenceEventId: string | null; liftedAt: Date | null; suppressedAt: Date };

function fakeTx(initial: Row | null) {
  let row = initial;
  return {
    row: () => row,
    tx: {
      emailSuppression: {
        async findUnique() {
          return row === null ? null : { liftedAt: row.liftedAt };
        },
        async upsert({ create, update }: { create: Row; update: Partial<Row> }) {
          row = row === null ? { ...create } : { ...row, ...update };
          return row;
        },
      },
    },
  };
}

const input = { addressDigest: "a".repeat(64), deliveryId: "mon:oeml:X", at: "2026-12-01T00:00:00.000Z", suppressionId: "mon:esup:X" };

describe("SEC-1 SMTP rejection suppression", () => {
  it("is a permanent failure class and a recognised suppression reason", () => {
    expect(classifyFailure("DESTINATION_REJECTED")).toBe("PERMANENT");
    expect(SUPPRESSION_REASONS).toContain("DESTINATION_REJECTED");
  });

  it("creates a suppression carrying the refused delivery as evidence", async () => {
    const f = fakeTx(null);
    expect(await suppressRejectedDestinationIn(f.tx as never, input)).toBe("CREATED");
    expect(f.row()).toMatchObject({ reason: "DESTINATION_REJECTED", evidenceEventId: "mon:oeml:X" });
  });

  it("never overwrites an active suppression's stronger evidence", async () => {
    const f = fakeTx({ reason: "HARD_BOUNCE", evidenceEventId: "mon:pevt:Y", liftedAt: null, suppressedAt: new Date(0) });
    expect(await suppressRejectedDestinationIn(f.tx as never, input)).toBe("ALREADY_SUPPRESSED");
    expect(f.row()).toMatchObject({ reason: "HARD_BOUNCE", evidenceEventId: "mon:pevt:Y" });
  });

  it("re-applies a previously lifted suppression when the address fails again", async () => {
    const f = fakeTx({ reason: "MANUAL", evidenceEventId: null, liftedAt: new Date(0), suppressedAt: new Date(0) });
    expect(await suppressRejectedDestinationIn(f.tx as never, input)).toBe("REAPPLIED");
    expect(f.row()).toMatchObject({ reason: "DESTINATION_REJECTED", liftedAt: null });
  });
});
