/**
 * The short SEC-1 security-processing notice shown on every authentication
 * form, linking to the full disclosure. Server component; no state.
 */

import Link from "next/link";
import {
  SECURITY_PROCESSING_DISCLOSURE,
  SECURITY_PROCESSING_DISCLOSURE_PATH,
} from "../src/contracts/security/security-processing-disclosure";

export function SecurityProcessingNotice() {
  return (
    <p className="auth-alt auth-security-notice">
      {SECURITY_PROCESSING_DISCLOSURE.formNotice}{" "}
      <Link href={SECURITY_PROCESSING_DISCLOSURE_PATH}>How we use it</Link>
    </p>
  );
}
