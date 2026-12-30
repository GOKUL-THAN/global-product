CREATE TABLE "crm_pipelines" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "stages" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "crm_pipelines_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "crm_pipelines_organizationId_name_key" ON "crm_pipelines"("organizationId", "name");
ALTER TABLE "crm_deals" ADD COLUMN "pipelineId" UUID;
ALTER TABLE "crm_quotes" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1, ADD COLUMN "rootId" UUID;
CREATE UNIQUE INDEX "crm_quotes_rootId_version_key" ON "crm_quotes"("rootId", "version");
ALTER TABLE "flow_runs" ADD COLUMN "approverId" UUID;
ALTER TABLE "flow_runs" DROP CONSTRAINT "flow_runs_status_check";
ALTER TABLE "flow_runs" ADD CONSTRAINT "flow_runs_status_check" CHECK ("status" IN ('PENDING','WAITING','SUCCESS','SKIPPED','REJECTED','FAILED'));
