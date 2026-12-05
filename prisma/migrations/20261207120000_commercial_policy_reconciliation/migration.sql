-- Phase 1.46G — Commercial Policy activation reconciliation
-- (Contract §20.4, ruling R1).
--
-- ADDITIVE ONLY. Two new tables, each created by ONE statement. No existing
-- table, column, index, or row is altered, rewritten, or backfilled; no helper
-- table; no DROP. Both have a primary key (sql_require_primary_key=ON).
-- Requires CREATE, INDEX, and REFERENCES, which the Production migration user
-- holds.
--
-- CommercialPolicyReconciliation — one durable work intent per activated
--   Commercial Policy version, written in the activation's own transaction.
--   - UNIQUE (policyId, policyVersion): one intent per activation.
--   - No FK onto the version row (operational state, like PublicationWorkerRun).
--   - CHECK: bounded status, disposition, and error codes.
--   - CHECK: claim fields present iff PROCESSING; completion fields iff
--     COMPLETED; attempt count non-negative.
--
-- CommercialPolicyReconciliationRecovery — immutable operator recovery acts,
--   FK onto the intent, RESTRICT; only a FAILED intent can be recovered.
CREATE TABLE `CommercialPolicyReconciliation` (
    `id` VARCHAR(191) NOT NULL,
    `policyId` VARCHAR(191) NOT NULL,
    `policyVersion` VARCHAR(64) NOT NULL,
    `requestedByAccountId` VARCHAR(191) NOT NULL,
    `requestedAt` DATETIME(3) NOT NULL,
    `status` VARCHAR(16) NOT NULL,
    `attemptCount` INTEGER NOT NULL DEFAULT 0,
    `availableAt` DATETIME(3) NOT NULL,
    `lockToken` VARCHAR(191) NULL,
    `leaseExpiresAt` DATETIME(3) NULL,
    `disposition` VARCHAR(32) NULL,
    `completedAt` DATETIME(3) NULL,
    `listingsExamined` INTEGER NOT NULL DEFAULT 0,
    `listingsRecorded` INTEGER NOT NULL DEFAULT 0,
    `listingsFailed` INTEGER NOT NULL DEFAULT 0,
    `lastErrorCode` VARCHAR(64) NULL,
    `lastErrorSummary` VARCHAR(256) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CommercialPolicyReconciliation_lockToken_key`(`lockToken`),
    UNIQUE INDEX `CPR_policy_version_unique`(`policyId`, `policyVersion`),
    INDEX `CPR_status_available_idx`(`status`, `availableAt`),
    PRIMARY KEY (`id`),
    CONSTRAINT `CPR_bounded_codes`
        CHECK (`status` IN ('PENDING', 'PROCESSING', 'RETRYABLE', 'COMPLETED', 'FAILED')
           AND (`disposition` IS NULL OR `disposition` IN ('SWEPT', 'NOT_CHECKOUT_POLICY'))
           AND (`lastErrorCode` IS NULL OR `lastErrorCode` IN
                ('CHECKOUT_POLICY_UNCONFIGURED', 'CHECKOUT_POLICY_NOT_ACTIVE',
                 'LISTING_EVALUATION_FAILED', 'SWEEP_FAILED', 'LEASE_EXPIRED'))),
    CONSTRAINT `CPR_claim_iff_processing`
        CHECK ((`status` = 'PROCESSING') = (`lockToken` IS NOT NULL)
           AND (`lockToken` IS NULL) = (`leaseExpiresAt` IS NULL)),
    CONSTRAINT `CPR_completion_iff_completed`
        CHECK ((`status` = 'COMPLETED') = (`completedAt` IS NOT NULL)
           AND (`completedAt` IS NULL) = (`disposition` IS NULL)),
    CONSTRAINT `CPR_nonnegative_counts`
        CHECK (`attemptCount` >= 0 AND `listingsExamined` >= 0
           AND `listingsRecorded` >= 0 AND `listingsFailed` >= 0)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `CommercialPolicyReconciliationRecovery` (
    `id` VARCHAR(191) NOT NULL,
    `reconciliationId` VARCHAR(191) NOT NULL,
    `decidedByAccountId` VARCHAR(191) NOT NULL,
    `decidedAt` DATETIME(3) NOT NULL,
    `reasonCode` VARCHAR(64) NOT NULL,
    `priorStatus` VARCHAR(16) NOT NULL,
    `priorAttemptCount` INTEGER NOT NULL,
    `priorErrorCode` VARCHAR(64) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `CPRR_reconciliation_idx`(`reconciliationId`),
    PRIMARY KEY (`id`),
    CONSTRAINT `CommercialPolicyReconciliationRecovery_reconciliationId_fkey`
        FOREIGN KEY (`reconciliationId`) REFERENCES `CommercialPolicyReconciliation`(`id`)
        ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT `CPRR_failed_only`
        CHECK (`priorStatus` = 'FAILED'),
    CONSTRAINT `CPRR_reason_code_shape`
        CHECK (REGEXP_LIKE(`reasonCode`, '^[A-Z][A-Z0-9_]{1,63}$', 'c'))
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
