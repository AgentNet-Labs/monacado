/**
 * SEC-1 test doubles for authentication admission.
 *
 * `ALLOW_ALL_AUTH_ADMISSION` exists so the pre-SEC-1 route suites keep proving
 * what they prove (per-address budgets, enumeration, sessions) without a Redis
 * endpoint. Production never takes it: `defaultAuthAdmission` fails closed.
 *
 * `createRecordingAuthAdmission` runs the REAL `redisAuthAdmission` over an
 * in-memory backend that executes the same INCR/EXPIRE/TTL semantics as the
 * Lua script, so the policies under test are the shipped constants.
 */

import type { AuthThrottleBackend } from "../../src/server/account/auth-throttle";
import {
  redisAuthAdmission,
  type AuthAdmission,
} from "../../src/server/security/auth-admission";

export const ALLOW_ALL_AUTH_ADMISSION: AuthAdmission = {
  async admit() {
    return { admitted: true };
  },
};

export const TEST_NETWORK_SECRET = "test-only-network-pseudonym-secret-0123456789abcdef";

export interface FakeCounterBackend extends AuthThrottleBackend {
  keys(): string[];
  countOf(key: string): number;
  advanceSeconds(seconds: number): void;
  breakBackend(): void;
}

export function createFakeCounterBackend(): FakeCounterBackend {
  const buckets = new Map<string, { count: number; expiresAt: number }>();
  let clock = 0;
  let broken = false;
  const live = (key: string) => {
    const b = buckets.get(key);
    if (b !== undefined && b.expiresAt <= clock) buckets.delete(key);
    return buckets.get(key);
  };
  return {
    async eval(_script, keys, args) {
      if (broken) throw new Error("backend down");
      const key = keys[0]!;
      const window = Number(args[0]);
      const b = live(key) ?? { count: 0, expiresAt: clock + window };
      b.count += 1;
      buckets.set(key, b);
      return [b.count, b.expiresAt - clock];
    },
    async del(key) {
      buckets.delete(key);
      return 1;
    },
    keys: () => [...buckets.keys()].filter((k) => live(k) !== undefined),
    countOf: (key) => live(key)?.count ?? 0,
    advanceSeconds(seconds) {
      clock += seconds;
    },
    breakBackend() {
      broken = true;
    },
  };
}

export function createFakeAuthAdmission(): { admission: AuthAdmission; backend: FakeCounterBackend } {
  const backend = createFakeCounterBackend();
  return { admission: redisAuthAdmission(backend, TEST_NETWORK_SECRET), backend };
}
