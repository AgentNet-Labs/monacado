/**
 * GET /verify-account-email?token=… — the page the verification email links to.
 *
 * SEC-1: this page NEVER consumes the token and never reads the database. It
 * shows a confirm button; the token is consumed only by the explicit
 * `POST /api/auth/verify-email/confirm` that the button sends. Mail scanners,
 * link previewers, and prefetchers that open the link therefore verify nothing.
 *
 * It also does not say whether the token is live — telling a scanner "valid" or
 * "expired" would turn the page into a token oracle. A malformed or missing
 * token gets the not-valid explanation without any lookup.
 */

import Link from "next/link";
import type { Metadata } from "next";
import { accountVerificationPageModel } from "../../src/server/account/account-verification-route-handler";
import { VerifyAccountEmailForm } from "./verify-account-email-form";
import { SecurityProcessingNotice } from "../security-processing-notice";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function VerifyAccountEmailPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = accountVerificationPageModel(await searchParams);

  return (
    <main className="auth-main">
      <div className="auth-card">
        <h1>Monacado</h1>
        {token === null ? (
          <>
            <p className="auth-error" role="alert">
              This link is not valid
            </p>
            <p className="auth-status">
              This confirmation link is not valid. Sign up again with the same address to receive a
              fresh link.
            </p>
            <Link className="auth-button auth-button-link" href="/sign-up">
              Back to sign up
            </Link>
          </>
        ) : (
          <VerifyAccountEmailForm token={token} />
        )}
        <SecurityProcessingNotice />
      </div>
    </main>
  );
}
