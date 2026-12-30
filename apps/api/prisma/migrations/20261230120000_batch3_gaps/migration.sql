ALTER TABLE "inv_warehouses" ADD COLUMN "autoReorderById" UUID;
ALTER TABLE "hr_holidays" ADD COLUMN "location" TEXT NOT NULL DEFAULT '';
DROP INDEX IF EXISTS "hr_holidays_organizationId_date_key";
CREATE UNIQUE INDEX "hr_holidays_organizationId_date_location_key" ON "hr_holidays"("organizationId", "date", "location");
ALTER TABLE "proj_tasks" ADD COLUMN "repeatEvery" TEXT;
ALTER TABLE "exp_lines" ADD COLUMN "receiptHash" TEXT;
CREATE INDEX "exp_lines_organizationId_receiptHash_idx" ON "exp_lines"("organizationId", "receiptHash");
