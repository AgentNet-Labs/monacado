-- Phase 1.46B — Marketplace Go-Live Eligibility.
--
-- ALTER-only and non-destructive. No table is created or dropped, no column is
-- removed or narrowed, no row is rewritten or backfilled, and no helper table is
-- used. Requires only ALTER (the Production migration user holds it; it lacks
-- DROP). No table without a primary key is involved (sql_require_primary_key).
--
-- 1. ParticipantActivation gains the governed REOPEN of a REJECTED decision:
--    who reopened (the `activation:review` account), a bounded reason code, and
--    the instant. All three are NULL until a reopening, and on every existing
--    row. The decision columns are untouched, so a rejection's actor, reason,
--    and instant are preserved exactly.
ALTER TABLE `ParticipantActivation` ADD COLUMN `reopenReasonCode` VARCHAR(48) NULL,
    ADD COLUMN `reopenedAt` DATETIME(3) NULL,
    ADD COLUMN `reopenedByActorId` VARCHAR(191) NULL;

-- 2. ProductActivation.basisPaymentEnabledSince becomes nullable. Contract
--    §31.7 / G1-14 retired provider payment readiness as an activation
--    prerequisite, so a new activation has no payment instant to record (NULL).
--    Existing (Stripe-era) rows keep their recorded instant unchanged.
--    Widening NOT NULL to NULL cannot fail on existing data.
ALTER TABLE `ProductActivation` MODIFY `basisPaymentEnabledSince` DATETIME(3) NULL;
