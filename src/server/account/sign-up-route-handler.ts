/**
 * Sign-up route handler (Phase 1.27) — SERVER ONLY.
 *
 * **The account-creation half that was deliberately left unbuilt.**
 * `account-service.ts` has been able to create an account since 0E.7.4.2A and
 * says so in as many words — "administrative in this phase: there is no public
 * signup route, and none is added". Every caller until now was a test fixture or
 * `scripts/db-check.ts`. This is that route, and it is only that route.
 *
 * ## It creates an Account and nothing else
 *
 * No `MarketplaceParticipant`, no role assignment, no `Storefront`, no policy
 * acceptance, no payment onboarding. `IDENTITY_SESSION_AND_INTERNAL_ENTITLEMENT_FOUNDATION.md`
 * keeps admission state on a separate record precisely so that "someone has a
 * login" and "someone may sell" are different facts, and a signup route that
 * quietly created the second would collapse the distinction the schema exists to
 * hold apart. Registering is not joining the marketplace.
 *
 * ## It verifies nothing itself
 *
 * `createAccount` owns every creation rule — the normalised-email uniqueness that
 * is enforced by the database's unique index rather than a read-then-write check,
 * the Argon2id hash taken before any transaction opens, and the `CreateAccountInput`
 * contract that bounds the name, the address, and the password length. Restating
 * any of it here would be a second answer able to disagree with the first.
 *
 * ## The response is uniform, and that is the entire point
 *
 * `account-errors.ts` wrote this phase's instruction down years before this phase
 * existed: `DuplicateAccountEmailError` is "reachable only from account creation
 * ... **if a public signup is ever added, it must not surface this code to the
 * caller for the enumeration reason above**". So it does not. A fresh address and
 * an address that already has an account produce **byte-identical** answers — the
 * same 200, the same body, no `Set-Cookie` on either — because any difference
 * between them is an account-existence oracle, and an oracle on registration is
 * worth exactly as much to an attacker as one on sign-in. `authenticateAccount`
 * already refuses to be that oracle; this refuses to be the one beside it.
 *
 * The timing matches too, and not by accident. `createAccount` hashes the
 * password **before** it touches the database, so the duplicate path pays for the
 * same Argon2id verification as the successful one and differs only by a failed
 * insert. The decoy hash that `password.ts` uses to flatten sign-in is not needed
 * here because the real work already happens on both branches.
 *
 * ## No session is issued
 *
 * Registering does not sign anybody in. The response carries no cookie and no
 * account id: a caller learns that the request was well-formed and accepted, and
 * nothing else. Signing in is `/api/auth/sign-in`, with the password they just
 * chose, through the endpoint that already knows how to charge an attempt budget
 * and mint a session. Returning an id here would additionally break the uniform
 * answer above, since the duplicate branch has no id it could honestly return.
 *
 * ## Abuse controls (Phase 1.27, SEC-1)
 *
 * The original header here said the route had no attempt budget; Phase 1.27
 * added the per-address budget in `sign-up-abuse-protection.ts` (5 per address
 * per hour). SEC-1 adds, ahead of it, a containment switch and per-network and
 * aggregate admission (`src/server/security/auth-admission.ts`) — the November
 * 2026 campaign used a different address every time, which no per-address
 * budget can see.
 */

import "../server-only";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { createAccount } from "./account-service";
import { DuplicateAccountEmailError, InvalidAccountInputError } from "./account-errors";
import { normalizeOrigin } from "../payments/checkout-runtime-config";
import { normalizeEmail } from "../../contracts/account/account";
import { getPrisma } from "../db/client";
import { defaultSignUpThrottle, type SignUpThrottle } from "./sign-up-abuse-protection";
import { requestAccountEmailVerification } from "./account-verification-notice";
import type { MailPort } from "../../contracts/marketplace/notification-delivery";
import {
  assertAuthChallengeDisabled,
  defaultAuthAdmission,
  readContainmentMode,
  type AuthAdmission,
} from "../security/auth-admission";
import {
  unavailableNetwork,
  type Env,
  type TrustedNetworkObservation,
} from "../security/trusted-network";
import { networkSecurityRefusal, REQUEST_NOT_PERMITTED } from "../security/network-security-policy";

type Db = ReturnType<typeof getPrisma>;

/**
 * Bounded response codes.
 *
 * Note what is absent: there is no `EMAIL_ALREADY_REGISTERED`, no
 * `DUPLICATE_ACCOUNT_EMAIL`, and no code of any kind that depends on whether the
 * submitted address already names an account. The vocabulary is deliberately
 * incapable of expressing that fact.
 */
export const SIGN_UP_ERROR_CODES = {
  crossOrigin: "CROSS_ORIGIN_REQUEST_REFUSED",
  invalidRequest: "INVALID_SIGN_UP_REQUEST",
  /**
   * Phase 1.27. This address has spent its registration budget for the current
   * window. It says that and nothing else — not the count, not the threshold, and
   * above all not whether the address names an account, because the budget is
   * charged before anything knows.
   */
  tooManyAttempts: "TOO_MANY_ATTEMPTS",
  unavailable: "SIGN_UP_UNAVAILABLE",
} as const;

export const SIGN_UP_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
});

/**
 * The one success body, returned for a created account and an already-taken
 * address alike. It is a constant rather than a built object so that the two
 * branches cannot drift into returning subtly different shapes.
 */
export const SIGN_UP_ACCEPTED_BODY: Readonly<Record<string, unknown>> = Object.freeze({
  registered: true,
});

export interface SignUpRouteResult {
  status: number;
  body: Record<string, unknown>;
  headers: Record<string, string>;
  /** SEC-1B: the specific reason behind a neutral refusal. Recorded, never sent. */
  securityReason?: string;
}

export interface SignUpRouteRequest {
  contentType: string | null;
  originHeader: string | null;
  rawBody: string;
  /**
   * SEC-1. The trusted network observation, made by the route from the request
   * headers. Absent means no trusted network — the shared unattributed bucket.
   */
  network?: TrustedNetworkObservation;
}

export interface SignUpRouteDeps {
  db?: Db | Prisma.TransactionClient;
  now?: () => string;
  appOrigin?: string | undefined;
  /**
   * Phase 1.27 abuse protection. Injected so a test can drive the limiter
   * without a Redis endpoint; production takes `defaultSignUpThrottle`, which has
   * no in-memory fallback and refuses when Redis is unconfigured.
   */
  throttle?: SignUpThrottle;
  /** Injected so a test captures the verification mail instead of sending it. */
  mailPort?: MailPort;
  /** Injected so a test can pin the verification link's origin. */
  verificationOrigin?: string;
  /** SEC-1 network and aggregate admission. Production: `defaultAuthAdmission`. */
  admission?: AuthAdmission;
  /** SEC-1 containment and challenge configuration. Defaults to `process.env`. */
  env?: Env;
  /**
   * SEC-1. Runs the post-registration mail work after the response is sent
   * (`after()` in the route). Absent — tests — it runs inline before returning.
   * See "the timing is uniform" in `handleSignUpRequest`.
   */
  defer?: (task: () => Promise<void>) => void;
}

function refuseWith(
  status: number,
  code: string,
  extraHeaders: Record<string, string>,
): SignUpRouteResult {
  return { status, body: { error: code }, headers: { ...SIGN_UP_HEADERS, ...extraHeaders } };
}

/**
 * What a caller may state.
 *
 * Four members, all plain strings, and `strictObject` makes a fifth a refusal.
 *
 * Phase 1.37 replaced the single `name` with a declared `firstName` and
 * `lastName` (Contract §4). Both are REQUIRED here even though
 * `CreateAccountInput` accepts their absence for administrative creation: public
 * registration is where a person declares their name, so it never creates an
 * account without one. They are declarations, never verifications — nothing in
 * this route or below it checks them against anything.
 *
 * `status` in particular is not here: `CreateAccountInput` accepts one so a test
 * can seed a `DISABLED` account, and a registration route that forwarded it would
 * let a caller choose their own account state. `createdAt` is not here either —
 * the server clock decides when an account was made, not the browser that asked.
 *
 * The *values* are bounded by `CreateAccountInput` one layer down rather than
 * here. That keeps the password rule in exactly one place: this module never
 * states a minimum length, so it cannot come to disagree with the contract that
 * enforces one.
 */
export const SignUpRequest = z.strictObject({
  firstName: z.string(),
  lastName: z.string(),
  email: z.string(),
  password: z.string(),
});
export type SignUpRequest = z.infer<typeof SignUpRequest>;

/**
 * Names that must never appear on a sign-up request.
 *
 * The schema is strict, so an unknown key already fails. This states the intent
 * and gives a test something to enumerate — the same belt-and-braces shape
 * `NEVER_ON_SIGN_IN_REQUEST` uses, and equally not the control.
 */
export const NEVER_ON_SIGN_UP_REQUEST = [
  "accountId",
  "participantId",
  "sessionId",
  "token",
  "sessionToken",
  "role",
  "capabilities",
  "internalCapabilities",
  "status",
  "createdAt",
  "verified",
  "verifiedAt",
] as const;

function refuse(status: number, code: string): SignUpRouteResult {
  return { status, body: { error: code }, headers: { ...SIGN_UP_HEADERS } };
}

/** A present origin must match; a missing one is permitted, as on sign-in. */
function originAcceptable(originHeader: string | null, appOrigin: string | undefined): boolean {
  if (originHeader === null || originHeader === "" || originHeader === "null") return true;
  const configured = normalizeOrigin(appOrigin ?? "");
  if (configured === undefined) return false;
  return normalizeOrigin(originHeader) === configured;
}

/**
 * Register an account, and say as little as possible about what happened.
 *
 * Order: origin, then request shape, then creation. The same order sign-in uses,
 * minus the attempt budget it has and this does not — everything a caller can get
 * wrong about *transport* is still answered before any password is hashed.
 */
export async function handleSignUpRequest(
  request: SignUpRouteRequest,
  deps: SignUpRouteDeps = {},
): Promise<SignUpRouteResult> {
  const codes = SIGN_UP_ERROR_CODES;
  const appOrigin = deps.appOrigin ?? process.env.MONACADO_APP_ORIGIN;
  if (!originAcceptable(request.originHeader, appOrigin)) {
    return refuse(403, codes.crossOrigin);
  }

  const type = (request.contentType ?? "").split(";")[0]!.trim().toLowerCase();
  if (type !== "application/json") return refuse(400, codes.invalidRequest);

  let candidate: unknown;
  try {
    candidate = JSON.parse(request.rawBody);
  } catch {
    return refuse(400, codes.invalidRequest);
  }
  const parsed = SignUpRequest.safeParse(candidate);
  if (!parsed.success) return refuse(400, codes.invalidRequest);

  const now = (deps.now ?? (() => new Date().toISOString()))();
  const db = deps.db as Db | undefined;
  const env = deps.env ?? process.env;

  /* SEC-1 containment. Checked after the request shape (so a malformed request
     still costs nothing) and before any budget is charged. The same 503 for
     every address: containment says nothing about who has an account. */
  if (readContainmentMode("SIGN_UP", env) === "CLOSED") return refuse(503, codes.unavailable);

  /* SEC-1B network security policy (deny detected anonymizers; fail closed on
     missing evidence). OFF unless MONACADO_NETWORK_SECURITY_MODE is set — see
     network-security-policy.ts. Before any budget is charged; neutral answer,
     specific reason kept for the security event only. */
  {
    const denied = networkSecurityRefusal(request.network ?? unavailableNetwork("SOURCE_NOT_CONFIGURED"), env);
    if (denied !== null) return { ...refuse(403, REQUEST_NOT_PERMITTED), securityReason: denied.reason };
  }

  /* SEC-1 network and aggregate admission, BEFORE the per-email budget. A
     request this refuses has not spent its address's allowance. Fail closed on
     any configuration or backend fault, exactly as the email throttle does. */
  try {
    assertAuthChallengeDisabled(env);
    const admitted = await (deps.admission ?? defaultAuthAdmission(env)).admit(
      "SIGN_UP",
      request.network ?? unavailableNetwork("SOURCE_NOT_CONFIGURED"),
    );
    if (!admitted.admitted) {
      return refuseWith(
        429,
        codes.tooManyAttempts,
        admitted.retryAfterSeconds !== undefined
          ? { "retry-after": String(admitted.retryAfterSeconds) }
          : {},
      );
    }
  } catch {
    return refuse(503, codes.unavailable);
  }

  /* Phase 1.27. The attempt is charged BEFORE an account is created and before
     any mail is committed, so a caller already over budget cannot use this
     endpoint to put another message in somebody's inbox. Everything a caller can
     get wrong about transport is still answered above and still costs nothing.

     `clear()` is deliberately NOT called on success, unlike sign-in. There, a
     correct password proves the attempt was legitimate and releasing the budget
     keeps a real user from being locked out. Here there is no such proof — a
     successful registration is exactly what an inbox-bombing attacker is doing,
     so success spends budget like everything else. */
  let throttle: SignUpThrottle;
  let decision;
  try {
    throttle = deps.throttle ?? defaultSignUpThrottle();
    decision = await throttle.admitAttempt(parsed.data.email);
  } catch {
    /* Configuration invalid, or the backend did not answer. Monacado cannot
       count registrations, so it does not accept one. Fail closed. */
    return refuse(503, codes.unavailable);
  }
  if (decision.throttled) {
    return refuseWith(
      429,
      codes.tooManyAttempts,
      decision.retryAfterSeconds !== undefined
        ? { "retry-after": String(decision.retryAfterSeconds) }
        : {},
    );
  }

  try {
    const account = await createAccount(
      {
        /* `Account.name` stays what it always was — a non-authoritative display
           name — and registration no longer asks for one separately, so it is
           composed from the declared names for display only. Authorization and
           identity never read it (Phase 1.37). An empty declared name still fails
           `CreateAccountInput` below, which is the authoritative check. */
        name: `${parsed.data.firstName.trim()} ${parsed.data.lastName.trim()}`,
        firstName: parsed.data.firstName,
        lastName: parsed.data.lastName,
        email: parsed.data.email,
        password: parsed.data.password,
        createdAt: now,
        /* Explicit, not inherited from the default. Public registration proves
           nothing about the address, so the account it creates starts unproved.
           It may sign in and begin onboarding; what it cannot do until a
           challenge is consumed is take a Storefront public. */
        emailVerification: "UNVERIFIED",
      },
      { ...(db !== undefined ? { db } : {}) },
    );

    /* SEC-1 — the timing is uniform. The verification mail (outbox commit and
       the immediate SMTP attempt) runs AFTER the response, on both branches.
       Before SEC-1 it ran inline, and the duplicate branch skipped the SMTP round
       trip for an already-verified address (the resolver sends nothing), so that
       address answered measurably faster — an oracle for "this address has a
       verified account". Now each branch's response costs exactly one Argon2id
       hash and one INSERT attempt, and nothing else. */
    await scheduleVerificationMail(account.accountId, now, deps);
    /* No id, no cookie, no session, no verification state. See the module header. */
    return { status: 200, body: { ...SIGN_UP_ACCEPTED_BODY }, headers: { ...SIGN_UP_HEADERS } };
  } catch (error) {
    /* The address already has an account. The caller is told exactly what a
       caller with a brand-new address is told, because the difference is the
       oracle. Nothing is written, nothing is mailed, and the existing account is
       not touched in any way — in particular its password is unchanged, which is
       why answering uniformly is safe rather than merely quiet. */
    if (error instanceof DuplicateAccountEmailError) {
      /* Phase 1.27 — the safe reissue.
       *
       * Without this, somebody whose verification mail was lost had no way back:
       * registering again answered 200 and did nothing, so the account stayed
       * unverified and unusable forever. That is a real dead end, and it is the
       * reason this branch does work at all rather than returning immediately.
       *
       * It is safe on both counts the ruling names:
       *
       *   - **No takeover.** Nothing about the existing account is touched — not
       *     the name, not the password, not its status. The submitted password is
       *     discarded here, having already been hashed and thrown away by the
       *     failed insert. A stranger who guesses an address gains nothing; the
       *     mail goes to the address's owner, not to whoever typed it.
       *   - **No enumeration.** The response is byte-identical to the created
       *     case, and the *work* is deliberately the same shape too: this calls
       *     the same delivery function unconditionally, and
       *     `resolveAccountVerificationMessage` — not this route — decides that an
       *     already-verified account gets no message. So the branch here does not
       *     read verification state to decide whether to act, and an observer
       *     cannot separate "new address" from "existing unverified address" at
       *     all.
       *
       * The throttle above is what stops this from being a resend amplifier: five
       * per address per hour bounds it whether the account existed or not. */
      /* SEC-1: the lookup and the mail are deferred with the rest — see the
         created branch. Even the account lookup is outside the response. */
      await scheduleVerificationMail(null, now, deps, parsed.data.email);
      return { status: 200, body: { ...SIGN_UP_ACCEPTED_BODY }, headers: { ...SIGN_UP_HEADERS } };
    }

    /* A declared first or last name that is empty after trimming, an address
       that is not plausible, a password under the contract's minimum. These describe the *submission* and are safe to
       report as a shape failure — none of them depends on whether the address
       already names an account. The field paths `InvalidAccountInputError`
       carries are deliberately NOT forwarded: they would name `password` on a
       short password, which is more than the bounded vocabulary promises. */
    if (error instanceof InvalidAccountInputError) return refuse(400, codes.invalidRequest);

    /* Persistence fault, or anything unforeseen. Nothing about the database
       reaches the caller. */
    return refuse(500, codes.unavailable);
  }
}

/**
 * Run the verification mail work after the response (SEC-1).
 *
 * With a `defer` hook (the route passes Next's `after()`), the work is scheduled
 * and this returns at once. Without one (tests), it runs inline.
 *
 * `accountId` is known on the created branch; on the duplicate branch the
 * account is looked up by the submitted address inside the deferred task. Every
 * fault is swallowed: a mail problem must never be observable to the caller, and
 * an account whose mail was lost is recoverable by registering again.
 */
async function scheduleVerificationMail(
  accountId: string | null,
  now: string,
  deps: SignUpRouteDeps,
  submittedEmail?: string,
): Promise<void> {
  const db = deps.db as Db | undefined;
  const work = async (): Promise<void> => {
    try {
      let id = accountId;
      if (id === null) {
        const existing = await (db ?? getPrisma()).account.findUnique({
          where: { normalizedEmail: normalizeEmail(submittedEmail ?? "") },
          select: { id: true },
        });
        if (existing === null) return;
        id = existing.id;
      }
      /* Called unconditionally for an existing account: the resolver, not this
         route, decides that an already-verified account gets no message. */
      await requestAccountEmailVerification({ accountId: id, now }, deps.mailPort, {
        ...(db !== undefined ? { db } : {}),
        ...(deps.verificationOrigin !== undefined ? { origin: deps.verificationOrigin } : {}),
      });
    } catch {
      /* Nothing about mail reaches the caller. */
    }
  };
  if (deps.defer !== undefined) deps.defer(work);
  else await work();
}
