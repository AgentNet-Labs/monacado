-- Phase 1.46E — durable promoted Listing commercial unavailability
-- (Contract §20.4, D18; 1.46C ruling 6).
--
-- ADDITIVE ONLY. One new table, created by ONE statement (MySQL atomic DDL:
-- all or nothing). No existing table, column, index, or row is altered,
-- rewritten, or backfilled; no helper table; no DROP. It has a primary key
-- (sql_require_primary_key=ON). Requires CREATE, INDEX, and REFERENCES, which
-- the Production migration user holds.
--
-- - FK onto Listing and onto NotificationObligation, RESTRICT both ways: the
--   unavailability and its Seller notice (written in the same transaction)
--   cannot be separated by a delete or a re-key.
-- - UNIQUE (Listing, Offer record, Offer version): repeated or concurrent
--   detections of the same conflict record exactly one row.
-- - CHECK: a row is cleared all at once or not at all.
-- - CHECK: bounded reason, context, and clearing codes — never free text,
--   never amounts.
CREATE TABLE `PromotedListingCommercialUnavailability` (
    `id` VARCHAR(191) NOT NULL,
    `internalListingId` VARCHAR(191) NOT NULL,
    `internalProductId` VARCHAR(191) NOT NULL,
    `internalOfferId` VARCHAR(191) NOT NULL,
    `offerSourceRecordId` VARCHAR(191) NOT NULL,
    `offerSourceRecordVersion` VARCHAR(64) NOT NULL,
    `sellerParticipantId` VARCHAR(191) NOT NULL,
    `commercialPolicyId` VARCHAR(191) NOT NULL,
    `commercialPolicyVersion` VARCHAR(64) NOT NULL,
    `reasonCode` VARCHAR(48) NOT NULL,
    `detectionContext` VARCHAR(32) NOT NULL,
    `detectedAt` DATETIME(3) NOT NULL,
    `notificationObligationId` VARCHAR(191) NOT NULL,
    `clearedAt` DATETIME(3) NULL,
    `clearedReasonCode` VARCHAR(48) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `PLCU_offer_version_open_idx`(`offerSourceRecordId`, `offerSourceRecordVersion`, `clearedAt`),
    INDEX `PLCU_product_idx`(`internalProductId`),
    INDEX `PLCU_notice_idx`(`notificationObligationId`),
    UNIQUE INDEX `PLCU_listing_offer_version_unique`(`internalListingId`, `offerSourceRecordId`, `offerSourceRecordVersion`),
    PRIMARY KEY (`id`),
    CONSTRAINT `PromotedListingCommercialUnavailability_internalListingId_fkey`
        FOREIGN KEY (`internalListingId`) REFERENCES `Listing`(`internalListingId`)
        ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT `PromotedListingCommercialUnavailability_notificationObligat_fkey`
        FOREIGN KEY (`notificationObligationId`) REFERENCES `NotificationObligation`(`id`)
        ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT `PLCU_cleared_all_or_nothing`
        CHECK ((`clearedAt` IS NULL) = (`clearedReasonCode` IS NULL)),
    CONSTRAINT `PLCU_bounded_codes`
        CHECK (`reasonCode` IN ('COMMISSION_EXCEEDS_WHOLESALE', 'WHOLESALE_NEGATIVE')
           AND `detectionContext` IN ('ACTIVATION', 'CHECKOUT', 'EVALUATION')
           AND (`clearedReasonCode` IS NULL OR `clearedReasonCode` IN ('OFFER_VERSION_SUPERSEDED', 'PROMOTION_ENDED')))
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
