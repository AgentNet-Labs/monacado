-- SEC-1 — authentication security events (interim D21 ruling, 2026-11-30).
--
-- Additive only. Two new tables. No existing table, column, or row is touched,
-- no helper table is created, nothing is backfilled, and nothing is dropped.
--
-- ── What is stored ───────────────────────────────────────────────────────────
--
--   SecurityEvent
--       one authentication event: action, outcome, bounded reason, and
--       pseudonymous evidence. NO raw IP (only an HMAC under a dedicated
--       secret), NO submitted email (only an HMAC), NO credential or token of
--       any kind. Purged at 90 days by the scheduled retention job.
--
--   SecurityEventAudit
--       one row per retention purge and per operator read. No personal data.
--
-- ── Production constraints ───────────────────────────────────────────────────
--
-- Both tables have a PRIMARY KEY (sql_require_primary_key=ON). Only CREATE and
-- INDEX are exercised — no DROP. Neither table has a foreign key, so no
-- existing table is locked or altered. The deployed application (affd0fb)
-- reads neither table, so this applies safely before the code that writes them
-- is deployed. The runtime user's existing DELETE grant on the schema is what
-- the retention purge uses; no new grant is required.

-- CreateTable
CREATE TABLE `SecurityEvent` (
    `id` VARCHAR(191) NOT NULL,
    `occurredAt` DATETIME(3) NOT NULL,
    `action` VARCHAR(32) NOT NULL,
    `outcome` VARCHAR(16) NOT NULL,
    `reason` VARCHAR(48) NULL,
    `accountRef` VARCHAR(191) NULL,
    `subjectDigest` CHAR(64) NULL,
    `networkPseudonym` CHAR(64) NULL,
    `networkSource` VARCHAR(24) NOT NULL,
    `networkUnavailableReason` VARCHAR(32) NULL,
    `networkCountry` CHAR(2) NULL,
    `classificationSource` VARCHAR(32) NULL,
    `classificationConfidence` VARCHAR(16) NULL,
    `anonymizerTor` BOOLEAN NULL,
    `anonymizerVpn` BOOLEAN NULL,
    `anonymizerProxy` BOOLEAN NULL,
    `anonymizerResidential` BOOLEAN NULL,
    `anonymizerAbuse` BOOLEAN NULL,
    `policyVersion` VARCHAR(32) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL,

    INDEX `SecurityEvent_occurredAt_idx`(`occurredAt`),
    INDEX `SecurityEvent_action_occurredAt_idx`(`action`, `occurredAt`),
    INDEX `SecurityEvent_subjectDigest_occurredAt_idx`(`subjectDigest`, `occurredAt`),
    INDEX `SecurityEvent_networkPseudonym_occurredAt_idx`(`networkPseudonym`, `occurredAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SecurityEventAudit` (
    `id` VARCHAR(191) NOT NULL,
    `kind` VARCHAR(16) NOT NULL,
    `actor` VARCHAR(191) NOT NULL,
    `cutoff` DATETIME(3) NULL,
    `rowCount` INTEGER NOT NULL,
    `detail` VARCHAR(191) NULL,
    `at` DATETIME(3) NOT NULL,

    INDEX `SecurityEventAudit_kind_at_idx`(`kind`, `at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
