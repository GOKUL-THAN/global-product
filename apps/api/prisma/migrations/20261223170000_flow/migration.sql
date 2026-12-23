CREATE TABLE "flow_definitions" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "conditions" JSONB NOT NULL,
    "actions" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "ownerId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "flow_definitions_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "flow_runs" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "flowId" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "detail" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    CONSTRAINT "flow_runs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "flow_runs_status_check" CHECK ("status" IN ('PENDING','SUCCESS','SKIPPED','FAILED'))
);
CREATE INDEX "flow_definitions_organizationId_trigger_isActive_idx" ON "flow_definitions"("organizationId", "trigger", "isActive");
CREATE UNIQUE INDEX "flow_runs_flowId_eventId_key" ON "flow_runs"("flowId", "eventId");
CREATE INDEX "flow_runs_status_nextAttemptAt_idx" ON "flow_runs"("status", "nextAttemptAt");
CREATE INDEX "flow_runs_organizationId_createdAt_idx" ON "flow_runs"("organizationId", "createdAt");
ALTER TABLE "flow_runs" ADD CONSTRAINT "flow_runs_flowId_fkey" FOREIGN KEY ("flowId") REFERENCES "flow_definitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
