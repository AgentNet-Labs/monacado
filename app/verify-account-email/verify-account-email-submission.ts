/**
 * The browser half of account email confirmation (SEC-1). Pure: `fetch` is
 * injected so the contract is testable without a DOM.
 *
 * The page reached from the emailed link sends this only when the person presses
 * the confirm button. Nothing in the page's render path calls it, which is the
 * whole point: a scanner that fetches the link gets a page, not a verification.
 */

export const ACCOUNT_VERIFICATION_CONFIRM_ENDPOINT = "/api/auth/verify-email/confirm";

export type AccountVerificationConfirmOutcome = "VERIFIED" | "ALREADY_USED" | "NOT_VALID" | "FAILED";

export interface AccountVerificationConfirmDeps {
  fetchImpl?: typeof fetch;
}

const KNOWN = new Set(["VERIFIED", "ALREADY_USED", "NOT_VALID"]);

export async function submitAccountVerificationConfirm(
  token: string,
  deps: AccountVerificationConfirmDeps = {},
): Promise<AccountVerificationConfirmOutcome> {
  const doFetch = deps.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await doFetch(ACCOUNT_VERIFICATION_CONFIRM_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token }),
      credentials: "same-origin",
    });
  } catch {
    return "FAILED";
  }
  if (!response.ok) return "FAILED";
  try {
    const body: unknown = await response.json();
    const outcome =
      typeof body === "object" && body !== null && "outcome" in body
        ? (body as { outcome: unknown }).outcome
        : undefined;
    return typeof outcome === "string" && KNOWN.has(outcome)
      ? (outcome as AccountVerificationConfirmOutcome)
      : "FAILED";
  } catch {
    return "FAILED";
  }
}
