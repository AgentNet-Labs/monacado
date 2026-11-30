/**
 * Authentication admission control (SEC-1) — SERVER ONLY.
 *
 * ## Why this exists
 *
 * The Nov 24–30 2026 incident: one script cycled through 42 different email
 * addresses at roughly one per one-to-five hours — sign-up, three failed
 * sign-ins, a password-reset request — and Monacado mailed each address about
 * twice. Every per-email budget (sign-in 8/15 min, sign-up 5/h, reset 5/h) held,
 * and none of them could matter: no address was used more than twice. A limit
 * keyed on the submitted address cannot bound an attacker who never repeats one.
 *
 * This module adds the two dimensions those budgets cannot see:
 *
 *   - **per network** — how much one trusted client network may ask for;
 *   - **aggregate** — how much the whole internet may ask for, per endpoint,
 *     which is what finally caps outbound mail when the networks rotate too.
 *
 * It does NOT replace or weaken the per-email budgets. Each route still charges
 * its own email policy, exactly as before, after this admits the request.
 *
 * ## Honest limits
 *
 * The observed campaign ran at about 7 cycles a day. An hourly per-network or
 * aggregate window (Redis network counters are capped at 1 h by the interim D21
 * ruling) does not stop a campaign that slow on its own. What does: the reset
 * rule for new unverified accounts (half the mail), the edge containment rule,
 * the containment switches below, and — once a provider is approved — a
 * challenge. These limits bound the *rate* any future campaign can reach.
 *
 * ## Deterministic and fail-closed
 *
 * Every policy is a source constant. Every counter is the shared atomic
 * `ADMIT_SCRIPT`. A request without a trusted network shares ONE bucket. If the
 * secret is missing, Redis is unconfigured, or Redis does not answer, the
 * admission throws and the route answers 503 — it never admits unprotected.
 *
 * ## Keys
 *
 * `monacado:net:<action>:<hmac>` and `monacado:agg:<action>`. The HMAC is keyed
 * by the dedicated network-pseudonym secret under a per-policy domain label, so
 * no Redis key contains an address, and the network keys are independent of
 * both the email throttle key space and the durable `SecurityEvent` pseudonym.
 */

import "../server-only";
import { Redis } from "@upstash/redis";
import {
  admitThrottleKey,
  type AuthThrottleBackend,
} from "../account/auth-throttle";
import {
  readSignInThrottleRuntimeConfig,
  resolveSignInThrottleRestToken,
} from "../account/sign-in-throttle-runtime-config";
import {
  keyedPseudonym,
  resolveNetworkPseudonymSecret,
  UNATTRIBUTED_NETWORK_KEY,
  type Env,
  type TrustedNetworkObservation,
} from "./trusted-network";

export const AUTH_ADMISSION_ACTIONS = ["SIGN_UP", "SIGN_IN", "PASSWORD_RESET_REQUEST"] as const;
export type AuthAdmissionAction = (typeof AUTH_ADMISSION_ACTIONS)[number];

export interface AdmissionWindowPolicy {
  readonly keyPrefix: string;
  /** HMAC domain label (network policies only). */
  readonly hmacDomain: string | null;
  readonly limit: number;
  /** ≤ 3600 by the interim D21 ruling: network counters are ephemeral. */
  readonly windowSeconds: number;
}

export interface ActionAdmissionPolicy {
  readonly network: AdmissionWindowPolicy;
  /** Null where an aggregate cap would let anyone lock everybody out of sign-in. */
  readonly aggregate: AdmissionWindowPolicy | null;
}

/** Recorded on every `SecurityEvent` so a later reader knows which rules applied. */
export const AUTH_ADMISSION_POLICY_VERSION = "SEC-1.v1";

/**
 * The policies. Source constants, reviewed as code.
 *
 * SIGN_UP / PASSWORD_RESET_REQUEST: both mail a third party, so both get a tight
 * per-network window and an aggregate cap. Production had two legitimate
 * accounts before the incident; twenty registrations an hour is far above any
 * genuine rate it has seen, and an attacker spending it gets at most twenty
 * verification emails out per hour from the whole internet.
 *
 * SIGN_IN: a per-network window only. An aggregate sign-in cap is a lever any
 * stranger could pull to lock the operator out, which would trade an abuse
 * problem for an availability one. Thirty per fifteen minutes leaves a shared
 * office NAT room and still caps credential stuffing from one network at about
 * 120 guesses an hour across all addresses.
 */
export const AUTH_ADMISSION_POLICIES: Readonly<Record<AuthAdmissionAction, ActionAdmissionPolicy>> =
  Object.freeze({
    SIGN_UP: {
      network: { keyPrefix: "monacado:net:signup:", hmacDomain: "monacado.net.signup.v1", limit: 3, windowSeconds: 3600 },
      aggregate: { keyPrefix: "monacado:agg:signup", hmacDomain: null, limit: 20, windowSeconds: 3600 },
    },
    PASSWORD_RESET_REQUEST: {
      network: { keyPrefix: "monacado:net:pwreset:", hmacDomain: "monacado.net.pwreset.v1", limit: 5, windowSeconds: 3600 },
      aggregate: { keyPrefix: "monacado:agg:pwreset", hmacDomain: null, limit: 20, windowSeconds: 3600 },
    },
    SIGN_IN: {
      network: { keyPrefix: "monacado:net:signin:", hmacDomain: "monacado.net.signin.v1", limit: 30, windowSeconds: 900 },
      aggregate: null,
    },
  });

export type AdmissionDecision =
  | { admitted: true }
  | { admitted: false; scope: "NETWORK" | "AGGREGATE"; retryAfterSeconds?: number };

export class AuthAdmissionUnavailableError extends Error {
  constructor(cause?: unknown) {
    super("authentication admission unavailable", cause === undefined ? undefined : { cause });
    this.name = "AuthAdmissionUnavailableError";
  }
}

export interface AuthAdmission {
  admit(action: AuthAdmissionAction, network: TrustedNetworkObservation): Promise<AdmissionDecision>;
}

/** The Redis key for one network under one policy. Never contains an address. */
export function networkAdmissionKey(
  policy: AdmissionWindowPolicy,
  network: TrustedNetworkObservation,
  secret: string,
): string {
  /* No trusted address: the one shared bucket, deterministically. */
  const subject = network.networkKey ?? UNATTRIBUTED_NETWORK_KEY;
  return `${policy.keyPrefix}${keyedPseudonym(secret, policy.hmacDomain ?? policy.keyPrefix, subject)}`;
}

const wrap = (cause: unknown) => new AuthAdmissionUnavailableError(cause);

/** Build admission over a backend. Exported for tests. */
export function redisAuthAdmission(backend: AuthThrottleBackend, secret: string): AuthAdmission {
  return {
    async admit(action, network) {
      const policy = AUTH_ADMISSION_POLICIES[action];

      /* Network first: a network over its own budget must not also spend the
         aggregate one, or a single noisy network could exhaust it for everyone. */
      const byNetwork = await admitThrottleKey(
        backend,
        networkAdmissionKey(policy.network, network, secret),
        policy.network.limit,
        policy.network.windowSeconds,
        wrap,
      );
      if (byNetwork.throttled) {
        return { admitted: false, scope: "NETWORK", ...retry(byNetwork.retryAfterSeconds) };
      }

      if (policy.aggregate !== null) {
        const overall = await admitThrottleKey(
          backend,
          policy.aggregate.keyPrefix,
          policy.aggregate.limit,
          policy.aggregate.windowSeconds,
          wrap,
        );
        if (overall.throttled) {
          return { admitted: false, scope: "AGGREGATE", ...retry(overall.retryAfterSeconds) };
        }
      }
      return { admitted: true };
    },
  };
}

function retry(seconds: number | undefined): { retryAfterSeconds?: number } {
  return seconds === undefined ? {} : { retryAfterSeconds: seconds };
}

let cachedBackend: AuthThrottleBackend | undefined;

/**
 * Production admission, from the environment. Reuses the governed Upstash block
 * (`MONACADO_REDIS_REST_URL` + token) the email throttles already use — one Redis,
 * separate key spaces — and the DEDICATED network-pseudonym secret. Any missing
 * piece throws, and every caller turns that into a 503.
 */
export function defaultAuthAdmission(env: Env = process.env): AuthAdmission {
  let secret: string;
  try {
    secret = resolveNetworkPseudonymSecret(env);
    const config = readSignInThrottleRuntimeConfig(env);
    if (cachedBackend === undefined) {
      cachedBackend = new Redis({
        url: config.restUrl,
        token: resolveSignInThrottleRestToken(config, env),
      }) as unknown as AuthThrottleBackend;
    }
  } catch (error) {
    throw new AuthAdmissionUnavailableError(error);
  }
  return redisAuthAdmission(cachedBackend, secret);
}

export function resetAuthAdmissionBackend(): void {
  cachedBackend = undefined;
}

// — Containment switches —

/**
 * Reversible, scoped containment for the two endpoints that mail third parties.
 *
 *   MONACADO_SIGN_UP_MODE                = OPEN | CLOSED
 *   MONACADO_PASSWORD_RESET_REQUEST_MODE = OPEN | CLOSED
 *
 * Unset means OPEN, so deploying this code changes nothing until an operator
 * acts. ANY other value means CLOSED: a typo in a containment switch must fail
 * toward containment, not toward an open mailer. Sign-in, sign-out, reset
 * completion and verification are deliberately not switchable here — the
 * containment must never lock a legitimate account holder out.
 *
 * A closed endpoint answers the same 503 for every address, so containment adds
 * no enumeration signal. Changing an environment variable is recorded by
 * Vercel's activity log and takes effect on the next deployment; the edge rule
 * in the SEC-1 runbook is the no-deploy alternative.
 */
export type ContainmentMode = "OPEN" | "CLOSED";

export const CONTAINMENT_ENV: Readonly<Record<"SIGN_UP" | "PASSWORD_RESET_REQUEST", string>> = Object.freeze({
  SIGN_UP: "MONACADO_SIGN_UP_MODE",
  PASSWORD_RESET_REQUEST: "MONACADO_PASSWORD_RESET_REQUEST_MODE",
});

export function readContainmentMode(
  action: "SIGN_UP" | "PASSWORD_RESET_REQUEST",
  env: Env = process.env,
): ContainmentMode {
  const raw = env[CONTAINMENT_ENV[action]];
  if (raw === undefined || raw.trim() === "" || raw.trim() === "OPEN") return "OPEN";
  return "CLOSED";
}

// — Challenge interface (disabled) —

/**
 * The seam for a risk-based challenge (Turnstile, Vercel BotID, …).
 *
 * INTERFACE ONLY. No provider is approved and no Risk Policy for registration
 * exists (Contract D20, D21), so no implementation ships. The only accepted mode
 * is OFF. Any other value is a configuration this code cannot honour, and the
 * routes fail closed on it rather than silently running unchallenged.
 */
export type AuthChallengeOutcome = "PASSED" | "FAILED" | "UNAVAILABLE";

export interface AuthChallengeVerifier {
  verify(input: {
    action: AuthAdmissionAction;
    token: string | null;
    network: TrustedNetworkObservation;
  }): Promise<AuthChallengeOutcome>;
}

export class AuthChallengeConfigurationError extends Error {
  constructor() {
    super("auth challenge mode is not supported");
    this.name = "AuthChallengeConfigurationError";
  }
}

export function assertAuthChallengeDisabled(env: Env = process.env): void {
  const raw = (env.MONACADO_AUTH_CHALLENGE_MODE ?? "").trim();
  if (raw !== "" && raw !== "OFF") throw new AuthChallengeConfigurationError();
}
