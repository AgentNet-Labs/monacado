-- CreateTable
CREATE TABLE `MarketEligibilityPolicy` (
    `id` VARCHAR(191) NOT NULL,
    `label` VARCHAR(120) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `MarketEligibilityPolicyVersionRow` (
    `seq` BIGINT NOT NULL AUTO_INCREMENT,
    `policyId` VARCHAR(191) NOT NULL,
    `policyVersion` VARCHAR(64) NOT NULL,
    `status` VARCHAR(16) NOT NULL,
    `content` JSON NOT NULL,
    `contentHash` VARCHAR(80) NOT NULL,
    `basis` VARCHAR(500) NOT NULL,
    `recordedByAccountId` VARCHAR(191) NOT NULL,
    `recordedAt` DATETIME(3) NOT NULL,
    `activatedAt` DATETIME(3) NULL,
    `activatedByAccountId` VARCHAR(191) NULL,
    `retiredAt` DATETIME(3) NULL,
    `retiredByAccountId` VARCHAR(191) NULL,
    `activeMarker` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `MarketEligibilityPolicyVersionRow_policyId_status_idx`(`policyId`, `status`),
    UNIQUE INDEX `MarketEligibilityPolicyVersionRow_policyId_policyVersion_key`(`policyId`, `policyVersion`),
    UNIQUE INDEX `MarketEligibilityPolicyVersionRow_activeMarker_key`(`activeMarker`),
    PRIMARY KEY (`seq`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `MarketEligibilityPolicyVersionRow` ADD CONSTRAINT `MarketEligibilityPolicyVersionRow_policyId_fkey` FOREIGN KEY (`policyId`) REFERENCES `MarketEligibilityPolicy`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

