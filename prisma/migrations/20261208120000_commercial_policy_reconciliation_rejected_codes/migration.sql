-- Commercial validation and retry policy revision (owner policy, 2026-12-05).
-- Adds the two non-retryable technical codes: a sweep or Listing evaluation
-- that failed for a reason other than a transient communication failure.
-- ALTER only: no table is created or dropped; the CHECK is replaced in place.

ALTER TABLE `CommercialPolicyReconciliation` DROP CHECK `CPR_bounded_codes`;

ALTER TABLE `CommercialPolicyReconciliation`
    ADD CONSTRAINT `CPR_bounded_codes`
        CHECK (`status` IN ('PENDING', 'PROCESSING', 'RETRYABLE', 'COMPLETED', 'FAILED')
           AND (`disposition` IS NULL OR `disposition` IN ('SWEPT', 'NOT_CHECKOUT_POLICY'))
           AND (`lastErrorCode` IS NULL OR `lastErrorCode` IN
                ('CHECKOUT_POLICY_UNCONFIGURED', 'CHECKOUT_POLICY_NOT_ACTIVE',
                 'LISTING_EVALUATION_FAILED', 'SWEEP_FAILED', 'LEASE_EXPIRED',
                 'LISTING_EVALUATION_REJECTED', 'SWEEP_REJECTED')));
