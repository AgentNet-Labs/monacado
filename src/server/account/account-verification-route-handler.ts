/**
 * Account email verification route handler (Phase 1.27) — SERVER ONLY.
 *
 * Framework-free, like `verification-route-handler.ts` beside it and
 * `checkout-route-handler.ts` before that: it takes a token string and an
 * instant, and answers with one of three bounded outcomes. The page calls it; no
 * `Request`, no `Response`, and no test needs a mocked request context.
 *
 * ## Three outcomes, and what each is allowed to mean
 *
 *   VERIFIED    — the challenge was live and is now spent. The account may sign in.
 *   ALREADY_USED — this exact link was already consumed. Distinguished from the
 *                  refusals because it is a genuinely different situation for the
 *                  person holding it: their address IS proved, they simply
 *                  clicked twice, and telling them to try again would be wrong.
 *                  It discloses nothing a holder of the token did not already
 *                  have — they are the one who used it.
 *   NOT_VALID   — everything else: never existed, expired, superseded by a newer
 *                 link, malformed, absent, or bound to an address the account no
 *                 longer uses. One answer for all of them, because separating
 *                 "expired" from "never existed" tells a caller which of their
 *                 guesses was once real.
 *
 * Nothing identifying is ever returned: no account id, no email, no name, no
 * challenge id, no timestamp. Somebody who opens a stranger's link learns only
 * that it did not work.
 *
 * ## The token is shape-checked before any lookup
 *
 * 43 URL-safe base64 characters — exactly what 32 random bytes produce. A string
 * that cannot be a token is refused without touching the database, so scanning
 * this endpoint costs an attacker a request and Monacado nothing.
 */

import "../server-only";
import type { Prisma } from "@prisma/client";
import {
  AccountVerificationRefusedError,
  consumeAccountEmailChallenge,
  type AccountVerificationDeps,
} from "./account-email-verification-service";
import { getPrisma } from "../db/client";
import { normalizeOrigin } from "../payments/checkout-runtime-config";

type Db = ReturnType<typeof getPrisma>;

export const ACCOUNT_VERIFICATION_OUTCOMES = ["VERIFIED", "ALREADY_USED", "NOT_VALID"] as const;
export type AccountVerificationOutcome = (typeof ACCOUNT_VERIFICATION_OUTCOMES)[number];

/** 32 random bytes, base64url, unpadded. */
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export interface AccountVerificationRouteDeps extends AccountVerificationDeps {
  db?: Db | Prisma.TransactionClient;
}

export async function handleAccountVerifyEmailRequest(
  input: { token: string | null; at: string },
  deps: AccountVerificationRouteDeps = {},
): Promise<{ outcome: AccountVerificationOutcome }> {
  if (input.token === null || !TOKEN_RE.test(input.token)) return { outcome: "NOT_VALID" };

  try {
    await consumeAccountEmailChallenge({ token: input.token, at: input.at }, deps);
    return { outcome: "VERIFIED" };
  } catch (error) {
    if (
      error instanceof AccountVerificationRefusedError &&
      error.reason === "ALREADY_CONSUMED"
    ) {
      return { outcome: "ALREADY_USED" };
    }
    /* Every other refusal, and every persistence fault, answers identically. A
       database outage must not be distinguishable from a bad token here. */
    return { outcome: "NOT_VALID" };
  }
}

// — SEC-1: explicit POST confirmation —

/**
 * `POST /api/auth/verify-email/confirm` — the ONLY way an account verification
 * token is consumed (SEC-1).
 *
 * ## Why GET no longer verifies
 *
 * Until SEC-1 the emailed link itself consumed the token: `/verify-account-email`
 * was a server component that called `consumeAccountEmailChallenge` on render.
 * Mail-security scanners, link previewers, and prefetchers open links in
 * messages to see what they are, so any of them could verify an address nobody
 * looked at — and in the November 2026 incident two accounts registered by the
 * attack script at third-party addresses were "verified" 18 and 67 seconds after
 * the mail went out. `emailVerifiedVia = SELF_SERVICE_TOKEN` is supposed to mean
 * a person proved control of the inbox; a scanner proves nothing.
 *
 * Now the link only displays a confirmation page (no database read at all), and
 * the token is consumed by this endpoint, which a scanner does not call: it is
 * POST-only, requires `application/json` (so a cross-site HTML form cannot reach
 * it without a CORS preflight that is never granted), and refuses a mismatched
 * `Origin`.
 *
 * Everything below the transport is unchanged: the same consumer, the same
 * expiry and single-use rules (now a conditional update), the same provenance.
 */
export const ACCOUNT_VERIFICATION_CONFIRM_PATH = "/api/auth/verify-email/confirm";

export const ACCOUNT_VERIFICATION_CONFIRM_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
});

export const ACCOUNT_VERIFICATION_CONFIRM_ERRORS = {
  crossOrigin: "CROSS_ORIGIN_REQUEST_REFUSED",
  invalidRequest: "INVALID_VERIFICATION_REQUEST",
} as const;

export interface AccountVerificationConfirmRequest {
  contentType: string | null;
  originHeader: string | null;
  rawBody: string;
}

export interface AccountVerificationConfirmResult {
  status: number;
  body: { outcome: AccountVerificationOutcome } | { error: string };
  headers: Record<string, string>;
  /** The verified account, for the security event. Never sent to the caller. */
  accountId?: string;
}

function confirmOriginAcceptable(originHeader: string | null, appOrigin: string | undefined): boolean {
  if (originHeader === null || originHeader === "" || originHeader === "null") return true;
  const configured = normalizeOrigin(appOrigin ?? "");
  if (configured === undefined) return false;
  return normalizeOrigin(originHeader) === configured;
}

export async function handleAccountVerificationConfirmRequest(
  request: AccountVerificationConfirmRequest,
  deps: AccountVerificationRouteDeps & { now?: () => string; appOrigin?: string | undefined } = {},
): Promise<AccountVerificationConfirmResult> {
  const headers = { ...ACCOUNT_VERIFICATION_CONFIRM_HEADERS };
  const errors = ACCOUNT_VERIFICATION_CONFIRM_ERRORS;
  if (!confirmOriginAcceptable(request.originHeader, deps.appOrigin ?? process.env.MONACADO_APP_ORIGIN)) {
    return { status: 403, body: { error: errors.crossOrigin }, headers };
  }
  const type = (request.contentType ?? "").split(";")[0]!.trim().toLowerCase();
  if (type !== "application/json") return { status: 400, body: { error: errors.invalidRequest }, headers };

  let token: unknown;
  try {
    const parsed: unknown = JSON.parse(request.rawBody);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error();
    const keys = Object.keys(parsed);
    if (keys.length !== 1 || keys[0] !== "token") throw new Error();
    token = (parsed as { token: unknown }).token;
  } catch {
    return { status: 400, body: { error: errors.invalidRequest }, headers };
  }
  if (typeof token !== "string" || !TOKEN_RE.test(token)) {
    return { status: 200, body: { outcome: "NOT_VALID" }, headers };
  }

  const at = (deps.now ?? (() => new Date().toISOString()))();
  try {
    const { accountId } = await consumeAccountEmailChallenge({ token, at }, deps);
    return { status: 200, body: { outcome: "VERIFIED" }, headers, accountId };
  } catch (error) {
    if (error instanceof AccountVerificationRefusedError && error.reason === "ALREADY_CONSUMED") {
      return { status: 200, body: { outcome: "ALREADY_USED" }, headers };
    }
    return { status: 200, body: { outcome: "NOT_VALID" }, headers };
  }
}

/**
 * What the GET page may know (SEC-1): whether the URL carries something shaped
 * like a token. Pure — no database, no consumption, no validity check (a
 * validity check would let a scanner learn whether a link is live).
 */
export function accountVerificationPageModel(
  searchParams: Record<string, string | string[] | undefined>,
): { token: string | null } {
  const raw = searchParams.token;
  return { token: typeof raw === "string" && TOKEN_RE.test(raw) ? raw : null };
}
