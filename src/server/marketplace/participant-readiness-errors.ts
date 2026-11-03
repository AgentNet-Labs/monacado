/**
 * Phase 1.46A refusals — bounded codes, never an id, an address, or a provider
 * message.
 */

import type {
  OperatorPaymentAccountRefusal,
  ParticipantReadinessRefusal,
} from "../../contracts/marketplace/participant-readiness";

/** A participant's own readiness act, refused. */
export class ParticipantReadinessRefusedError extends Error {
  readonly code: ParticipantReadinessRefusal;

  constructor(code: ParticipantReadinessRefusal) {
    super(`Participant readiness act refused: ${code}`);
    this.name = "ParticipantReadinessRefusedError";
    this.code = code;
  }
}

/** A staff payment-account act, refused. */
export class OperatorPaymentAccountRefusedError extends Error {
  readonly code: OperatorPaymentAccountRefusal;
  readonly reasonCodes: readonly string[];

  constructor(code: OperatorPaymentAccountRefusal, reasonCodes: readonly string[] = []) {
    super(`Payment-account act refused: ${code}`);
    this.name = "OperatorPaymentAccountRefusedError";
    this.code = code;
    this.reasonCodes = reasonCodes;
  }
}
