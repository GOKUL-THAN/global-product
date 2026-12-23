-- Add cron scheduling fields to flow definitions.
ALTER TABLE "flow_definitions" ADD COLUMN     "cron" TEXT;
ALTER TABLE "flow_definitions" ADD COLUMN     "nextRunAt" TIMESTAMP(3);
CREATE INDEX "flow_definitions_organizationId_nextRunAt_idx" ON "flow_definitions"("organizationId", "nextRunAt");
