-- Phase 1.46C — Offer-version Seller pricing (G1-D1) and the percentage
-- commission basis (D18 resolved 2026-12-04: reference wholesale).
--
-- ALTER-only and non-destructive. No table is created or dropped, no column is
-- removed or narrowed, no row is rewritten or backfilled, and no helper table is
-- used. Requires only ALTER, INDEX, and REFERENCES (the Production migration
-- user holds them; it lacks DROP). No table without a primary key is involved
-- (sql_require_primary_key). Every existing row keeps its recorded values.
--
-- 1. OfferSourceRecordVersionRow.priceType widens VARCHAR(8) -> VARCHAR(16) to
--    hold `SELLER_DEFINED`. Widening cannot fail on existing data; existing
--    rows keep `FREE` / `PAID` (legacy history, never reinterpreted).
--
-- 2. The Seller-defined price P and its D18 reference pricing: six nullable
--    columns. NULL on every existing row, so legacy versions stay exactly as
--    recorded and carry no invented Seller price or provenance (D18-5).
--
-- 3. The exact Commercial Policy version W_ref was derived under is a real,
--    immutable version: a composite foreign key onto the unique
--    (policyId, policyVersion) key that Orders and snapshots already bind.
--    RESTRICT both ways: a policy version an Offer's commission rests on can be
--    neither deleted nor re-labelled beneath it. Every existing row is NULL on
--    both columns, so the constraint holds trivially.
--
-- 4. All-or-nothing pricing provenance, enforced by the database: a
--    SELLER_DEFINED row carries P and every reference column; any other row
--    carries none of them. Every existing row is FREE or PAID with all six NULL,
--    so the constraint holds on existing data. (CHECK is enforced from MySQL
--    8.0.16; the foreign key uses RESTRICT, which MySQL permits beside a CHECK
--    on the same columns.)
--
-- Items 1-4 are ONE statement, so MySQL's atomic DDL applies all of them or
-- none: a failure cannot leave the table half-altered. Identifiers are kept
-- within MySQL's 64-character limit (mapped in schema.prisma).
ALTER TABLE `OfferSourceRecordVersionRow`
    MODIFY `priceType` VARCHAR(16) NOT NULL,
    ADD COLUMN `sellerPriceMinorUnits` BIGINT NULL,
    ADD COLUMN `sellerPriceCurrency` VARCHAR(3) NULL,
    ADD COLUMN `referenceWholesaleMinorUnits` BIGINT NULL,
    ADD COLUMN `referencePolicyId` VARCHAR(191) NULL,
    ADD COLUMN `referencePolicyVersion` VARCHAR(64) NULL,
    ADD COLUMN `commissionRoundingBasis` VARCHAR(32) NULL,
    ADD INDEX `OfferSourceRecordVersionRow_referencePolicy_idx` (`referencePolicyId`, `referencePolicyVersion`),
    ADD CONSTRAINT `OfferSourceRecordVersionRow_referencePolicy_fkey`
        FOREIGN KEY (`referencePolicyId`, `referencePolicyVersion`)
        REFERENCES `CommercialPolicyVersionRow`(`policyId`, `policyVersion`)
        ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT `OfferSourceRecordVersionRow_seller_price_provenance_check` CHECK (
        (`priceType` = 'SELLER_DEFINED'
            AND `sellerPriceMinorUnits` IS NOT NULL
            AND `sellerPriceCurrency` IS NOT NULL
            AND `referenceWholesaleMinorUnits` IS NOT NULL
            AND `referencePolicyId` IS NOT NULL
            AND `referencePolicyVersion` IS NOT NULL
            AND `commissionRoundingBasis` IS NOT NULL)
        OR
        (`priceType` <> 'SELLER_DEFINED'
            AND `sellerPriceMinorUnits` IS NULL
            AND `sellerPriceCurrency` IS NULL
            AND `referenceWholesaleMinorUnits` IS NULL
            AND `referencePolicyId` IS NULL
            AND `referencePolicyVersion` IS NULL
            AND `commissionRoundingBasis` IS NULL)
    );

-- 5. TransactionEconomicSnapshot.promotedPricingModel: which promoted pricing
--    model a snapshot was computed under. NULL on every existing row (legacy
--    promoter-spread snapshots and all seller-direct snapshots), so historical
--    economics are untouched.
ALTER TABLE `TransactionEconomicSnapshot` ADD COLUMN `promotedPricingModel` VARCHAR(32) NULL;
