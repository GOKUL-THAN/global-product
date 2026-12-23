CREATE TABLE "system_emails" (
  "id" UUID NOT NULL,
  "organizationId" UUID,
  "to" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "lastError" TEXT,
  "payload" TEXT,
  "nextAttemptAt" TIMESTAMP(3),
  "sentAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "system_emails_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "system_emails_organizationId_createdAt_idx" ON "system_emails"("organizationId", "createdAt");
CREATE INDEX "system_emails_status_nextAttemptAt_idx" ON "system_emails"("status", "nextAttemptAt");
