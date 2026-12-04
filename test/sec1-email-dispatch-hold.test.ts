/**
 * SEC-1B — the outbound email dispatch hold. While held, nothing is claimed and
 * nothing is sent, by the scheduler or by the immediate send path; deliveries
 * stay durable and due. The database double throws on ANY access, so a passing
 * test proves the hold returns before a delivery is even looked at.
 */

import { describe, expect, it } from "vitest";
import {
  dispatchEmailDeliveriesNow,
  readEmailDispatchMode,
  runEmailDispatchCycle,
} from "../src/server/notifications/email-dispatcher";
import { handleScheduledDispatchRequest } from "../src/server/notifications/email-dispatch-schedule-route-handler";
import { createCapturingMailAdapter } from "../src/server/notifications/mail-port";

const untouchable = new Proxy({}, {
  get() {
    throw new Error("the dispatch hold must not touch the database");
  },
}) as never;
const HOLD = { MONACADO_EMAIL_DISPATCH_MODE: "HOLD" };
const UNSET = {} as Record<string, string>;
const NOW = "2026-12-01T00:00:00.000Z";

describe("SEC-1B email dispatch hold", () => {
  it("fails closed: OPEN only when explicitly set to exactly OPEN (ruling SEC-1C-6)", () => {
    expect(readEmailDispatchMode({})).toBe("HOLD");
    expect(readEmailDispatchMode({ MONACADO_EMAIL_DISPATCH_MODE: "" })).toBe("HOLD");
    expect(readEmailDispatchMode({ MONACADO_EMAIL_DISPATCH_MODE: " OPEN " })).toBe("OPEN");
    expect(readEmailDispatchMode({ MONACADO_EMAIL_DISPATCH_MODE: "OPEN" })).toBe("OPEN");
    expect(readEmailDispatchMode(HOLD)).toBe("HOLD");
    expect(readEmailDispatchMode({ MONACADO_EMAIL_DISPATCH_MODE: "open" })).toBe("HOLD");
  });

  it("the scheduled cycle claims and sends nothing while held", async () => {
    const port = createCapturingMailAdapter();
    const r = await runEmailDispatchCycle({ now: NOW }, port, { db: untouchable, env: HOLD });
    expect(r).toMatchObject({ recovered: 0, claimed: 0, delivered: 0 });
    expect(port.sent).toHaveLength(0);
  });

  it("an unconfigured deployment sends nothing", async () => {
    const port = createCapturingMailAdapter();
    expect((await runEmailDispatchCycle({ now: NOW }, port, { db: untouchable, env: UNSET })).claimed).toBe(0);
    expect((await dispatchEmailDeliveriesNow({ deliveryIds: ["mon:oed:X"], now: NOW }, port, { db: untouchable, env: UNSET })).claimed).toBe(0);
    expect(port.sent).toHaveLength(0);
  });

  it("the immediate enqueue-then-send path sends nothing while held", async () => {
    const port = createCapturingMailAdapter();
    const r = await dispatchEmailDeliveriesNow({ deliveryIds: ["mon:oed:X"], now: NOW }, port, { db: untouchable, env: HOLD });
    expect(r.claimed).toBe(0);
    expect(port.sent).toHaveLength(0);
  });

  it("the cron endpoint still requires its secret, and reports the hold (counts only)", async () => {
    const env = { ...HOLD, CRON_SECRET: "c".repeat(40) };
    expect(
      (await handleScheduledDispatchRequest({ authorizationHeader: null, limitParam: null, now: NOW }, { db: untouchable, env })).status,
    ).toBe(401);
    const ok = await handleScheduledDispatchRequest(
      { authorizationHeader: `Bearer ${"c".repeat(40)}`, limitParam: null, now: NOW },
      { db: untouchable, env, port: createCapturingMailAdapter() },
    );
    expect(ok).toMatchObject({ status: 200, body: { ran: true, claimed: 0, delivered: 0, held: true } });
  });
});
