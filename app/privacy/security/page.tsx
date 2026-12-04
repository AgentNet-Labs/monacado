/**
 * `/privacy/security` — disclosure of authentication security processing
 * (SEC-1, interim D21 ruling). Static facts; every number comes from the
 * constant that governs the behaviour.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { SECURITY_PROCESSING_DISCLOSURE as D } from "../../../src/contracts/security/security-processing-disclosure";

export const metadata: Metadata = {
  title: "Security processing — Monacado",
};

export default function SecurityProcessingPage() {
  return (
    <main className="auth-main">
      <div className="auth-card auth-card-prose">
        <h1>How we protect accounts</h1>
        <p className="auth-lede">
          When you create an account, sign in, reset a password, or verify an email address, Monacado processes some
          network information to detect and stop abuse, such as automated registrations and password-reset spam. This
          page covers only that security processing. It is not our full privacy notice.
        </p>

        <h2>What we process</h2>
        <ul>
          <li>
            <strong>Your IP address</strong>, as seen by our hosting platform. We use it to limit how many attempts can
            come from one network. Rate-limit counters are keyed by a one-way, secret-keyed code derived from the
            address, never by the address itself, and expire within {D.counterMaxMinutes} minutes.
          </li>
          <li>
            <strong>Approximate country</strong> of your network, from our hosting platform&apos;s IP geolocation. This
            is an estimate of where a network is, not where you are.
          </li>
          <li>
            <strong>Anonymizer indicators</strong> (for example, whether the network is a known VPN, proxy, or Tor exit),
            when an IP-intelligence source provides them. Where our security policy is switched on, attempts from such
            networks, or attempts whose network cannot be checked, may be refused.
          </li>
          <li>
            <strong>What happened</strong>: the action (for example, sign-in), its outcome (for example, refused because of
            too many attempts), and the time.
          </li>
        </ul>

        <h2>The security record, and how long we keep it</h2>
        <p>
          We keep a security record of each attempt for <strong>{D.retentionDays} days</strong>, then delete it
          automatically. Each deletion run is itself logged. The security record does <strong>not</strong> contain your
          IP address or the email address you typed: it holds one-way, secret-keyed codes in their place, so that
          repeated attempts from one network or against one address can be recognised without storing either. We still
          treat these codes as personal data. Security records never contain passwords or sign-in links.
        </p>
        <p>
          This is separate from your account. If you have an account, we store its email address and other account
          details as part of the account, and we keep records of the emails we send you. Those are not security records
          and are not deleted after {D.retentionDays} days.
        </p>

        <h2>Who can see it</h2>
        <p>
          Within Monacado, only operators, for security purposes, through a read-only tool that logs every access. It is
          not shown to sellers, promoters, buyers, or other users, is not used for advertising, and is not sold.
        </p>

        <h2>Our infrastructure providers</h2>
        <p>
          We rely on service providers to run Monacado, and they process personal data on our behalf. Our hosting
          provider receives every request, including your IP address, to deliver and protect the service, and keeps
          request information under its own retention terms. Our database provider stores the security record and your
          account. Our rate-limiting provider stores the short-lived counters described above. Our email provider
          receives your email address when we send you a message.
        </p>

        <p className="auth-alt">
          Disclosure version {D.version}. <Link href="/sign-in">Back to sign in</Link>
        </p>
      </div>
    </main>
  );
}
