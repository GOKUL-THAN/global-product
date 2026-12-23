-- CreateTable
CREATE TABLE "proj_projects" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "clientName" TEXT,
    "clientEmail" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "billable" BOOLEAN NOT NULL DEFAULT true,
    "defaultRatePaise" BIGINT NOT NULL DEFAULT 0,
    "budgetMinutes" INTEGER,
    "startDate" DATE,
    "endDate" DATE,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "proj_projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proj_members" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'MEMBER',
    "ratePaise" BIGINT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "proj_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proj_tasks" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'TODO',
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "assigneeId" UUID,
    "dueDate" DATE,
    "estimateMinutes" INTEGER,
    "completedAt" TIMESTAMP(3),
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "proj_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proj_task_comments" (
    "id" UUID NOT NULL,
    "taskId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "proj_task_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proj_time_entries" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "taskId" UUID,
    "userId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "minutes" INTEGER NOT NULL,
    "note" TEXT,
    "billable" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "ratePaise" BIGINT,
    "reviewedById" UUID,
    "reviewedAt" TIMESTAMP(3),
    "rejectReason" TEXT,
    "batchId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "proj_time_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proj_billing_batches" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "totalMinutes" INTEGER NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "proj_billing_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proj_sequences" (
    "organizationId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "next" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "proj_sequences_pkey" PRIMARY KEY ("organizationId","key")
);

-- CreateIndex
CREATE INDEX "proj_projects_organizationId_status_idx" ON "proj_projects"("organizationId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "proj_projects_organizationId_code_key" ON "proj_projects"("organizationId", "code");

-- CreateIndex
CREATE INDEX "proj_members_userId_idx" ON "proj_members"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "proj_members_projectId_userId_key" ON "proj_members"("projectId", "userId");

-- CreateIndex
CREATE INDEX "proj_tasks_organizationId_assigneeId_status_idx" ON "proj_tasks"("organizationId", "assigneeId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "proj_tasks_projectId_number_key" ON "proj_tasks"("projectId", "number");

-- CreateIndex
CREATE INDEX "proj_task_comments_taskId_idx" ON "proj_task_comments"("taskId");

-- CreateIndex
CREATE INDEX "proj_time_entries_organizationId_userId_date_idx" ON "proj_time_entries"("organizationId", "userId", "date");

-- CreateIndex
CREATE INDEX "proj_time_entries_projectId_status_idx" ON "proj_time_entries"("projectId", "status");

-- CreateIndex
CREATE INDEX "proj_billing_batches_projectId_idx" ON "proj_billing_batches"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "proj_billing_batches_organizationId_number_key" ON "proj_billing_batches"("organizationId", "number");

-- AddForeignKey
ALTER TABLE "proj_members" ADD CONSTRAINT "proj_members_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "proj_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proj_tasks" ADD CONSTRAINT "proj_tasks_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "proj_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proj_task_comments" ADD CONSTRAINT "proj_task_comments_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "proj_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ───── Projects integrity enforced by the database ─────
ALTER TABLE "proj_time_entries" ADD CONSTRAINT "proj_time_minutes" CHECK ("minutes" >= 1 AND "minutes" <= 1440);
ALTER TABLE "proj_time_entries" ADD CONSTRAINT "proj_time_status" CHECK ("status" IN ('OPEN','SUBMITTED','APPROVED','REJECTED','INVOICED'));
ALTER TABLE "proj_time_entries" ADD CONSTRAINT "proj_time_invoiced_batch" CHECK (("status" = 'INVOICED') = ("batchId" IS NOT NULL));
ALTER TABLE "proj_time_entries" ADD CONSTRAINT "proj_time_approved_rate" CHECK ("status" NOT IN ('APPROVED','INVOICED') OR ("ratePaise" IS NOT NULL AND "reviewedById" IS NOT NULL));
ALTER TABLE "proj_projects" ADD CONSTRAINT "proj_status" CHECK ("status" IN ('ACTIVE','ON_HOLD','COMPLETED','CANCELLED'));
ALTER TABLE "proj_projects" ADD CONSTRAINT "proj_rate_nonneg" CHECK ("defaultRatePaise" >= 0 AND ("budgetMinutes" IS NULL OR "budgetMinutes" > 0));
ALTER TABLE "proj_tasks" ADD CONSTRAINT "proj_task_status" CHECK ("status" IN ('TODO','IN_PROGRESS','REVIEW','DONE'));

-- Time that has been invoiced is frozen: it can never be edited or deleted.
CREATE OR REPLACE FUNCTION proj_time_frozen() RETURNS trigger AS $$
BEGIN
  IF OLD."status" = 'INVOICED' THEN RAISE EXCEPTION 'Invoiced time entries are immutable'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER proj_time_no_change_when_invoiced BEFORE UPDATE OR DELETE ON "proj_time_entries" FOR EACH ROW EXECUTE FUNCTION proj_time_frozen();
