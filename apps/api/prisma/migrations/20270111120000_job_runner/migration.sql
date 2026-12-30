-- Step 1 item 5: leases and failure log for timed jobs; one document per recurring period.

-- CreateTable
CREATE TABLE "job_schedules" (
    "name" TEXT NOT NULL,
    "nextRunAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockToken" TEXT,
    "lockedUntil" TIMESTAMPTZ(3),
    "lastStartedAt" TIMESTAMPTZ(3),
    "lastFinishedAt" TIMESTAMPTZ(3),
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,

    CONSTRAINT "job_schedules_pkey" PRIMARY KEY ("name")
);

-- CreateTable
CREATE TABLE "job_failures" (
    "id" UUID NOT NULL,
    "job" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL,
    "error" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "job_failures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books_recurring_runs" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "recurringId" UUID NOT NULL,
    "periodDate" DATE NOT NULL,
    "documentId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "books_recurring_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "job_failures_createdAt_idx" ON "job_failures"("createdAt");

-- CreateIndex
CREATE INDEX "job_failures_job_createdAt_idx" ON "job_failures"("job", "createdAt");

-- CreateIndex
CREATE INDEX "books_recurring_runs_organizationId_recurringId_idx" ON "books_recurring_runs"("organizationId", "recurringId");

-- CreateIndex
CREATE UNIQUE INDEX "books_recurring_runs_recurringId_periodDate_key" ON "books_recurring_runs"("recurringId", "periodDate");
