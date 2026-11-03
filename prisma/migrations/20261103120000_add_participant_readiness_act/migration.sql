-- Phase 1.46A — Governed Participant and Payment Readiness.
--
-- Additive only: one new table. No existing table, column, index, or row is
-- touched, nothing is backfilled, and no helper table is created. Requires only
-- CREATE and REFERENCES; the table has a primary key (sql_require_primary_key).
--
-- ParticipantReadinessAct is the append-only attribution of a readiness
-- transition whose own record names no actor: a profile assertion, a
-- profile-status reconciliation, an activation submission, a support-contact
-- verification request, a payment-account registration, or a provider
-- readiness observation. RESTRICT throughout: an act is evidence and is not
-- deletable beneath it.
--
-- One statement, so the table and its constraints land together or not at all.
CREATE TABLE `ParticipantReadinessAct` (
    `id` VARCHAR(191) NOT NULL,
    `participantId` VARCHAR(191) NOT NULL,
    `act` VARCHAR(40) NOT NULL,
    `basis` VARCHAR(32) NOT NULL,
    `actorAccountId` VARCHAR(191) NOT NULL,
    `evidenceRef` VARCHAR(191) NULL,
    `outcome` VARCHAR(48) NOT NULL,
    `actedAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ParticipantReadinessAct_participantId_actedAt_idx`(`participantId`, `actedAt`),
    INDEX `ParticipantReadinessAct_actorAccountId_idx`(`actorAccountId`),
    PRIMARY KEY (`id`),
    CONSTRAINT `ParticipantReadinessAct_participantId_fkey` FOREIGN KEY (`participantId`) REFERENCES `MarketplaceParticipant`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT `ParticipantReadinessAct_actorAccountId_fkey` FOREIGN KEY (`actorAccountId`) REFERENCES `Account`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
