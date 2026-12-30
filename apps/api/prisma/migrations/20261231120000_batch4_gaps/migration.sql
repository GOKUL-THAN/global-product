ALTER TABLE "crm_deals" ADD COLUMN "competitor" TEXT;
ALTER TABLE "proj_members" ADD COLUMN "costPaise" BIGINT;
ALTER TABLE "hr_leave_types" ADD COLUMN "accrual" TEXT NOT NULL DEFAULT 'YEARLY';
ALTER TABLE "rec_candidates" ADD COLUMN "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "rec_candidates" ADD COLUMN "referredBy" TEXT;
ALTER TABLE "com_shoppers" ADD COLUMN "resetHash" TEXT;
ALTER TABLE "com_shoppers" ADD COLUMN "resetExpires" TIMESTAMP(3);
