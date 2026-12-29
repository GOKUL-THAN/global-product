-- AlterTable
ALTER TABLE "wd_file_versions" ADD COLUMN     "searchText" TEXT;

-- AlterTable
ALTER TABLE "wd_shares" ADD COLUMN     "departmentId" UUID,
ADD COLUMN     "roleId" UUID,
ALTER COLUMN "sharedWithId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "sign_signature_requests" ADD COLUMN     "parallel" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "mail_entries" ADD COLUMN     "labels" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "mail_attachments" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "messageId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mail_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mail_signatures" (
    "organizationId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "text" TEXT NOT NULL,

    CONSTRAINT "mail_signatures_pkey" PRIMARY KEY ("organizationId","userId")
);

-- CreateTable
CREATE TABLE "analytics_metrics" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "expression" TEXT NOT NULL,
    "inputs" JSONB NOT NULL,
    "unit" TEXT NOT NULL,
    "shared" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analytics_metrics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analytics_schedules" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "dashboardId" UUID NOT NULL,
    "frequency" TEXT NOT NULL,
    "nextRunAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analytics_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_settings" (
    "organizationId" UUID NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ai_settings_pkey" PRIMARY KEY ("organizationId")
);

-- CreateIndex
CREATE INDEX "mail_attachments_messageId_idx" ON "mail_attachments"("messageId");

-- CreateIndex
CREATE UNIQUE INDEX "analytics_metrics_organizationId_ownerId_name_key" ON "analytics_metrics"("organizationId", "ownerId", "name");

-- CreateIndex
CREATE INDEX "analytics_schedules_nextRunAt_idx" ON "analytics_schedules"("nextRunAt");

-- CreateIndex
CREATE UNIQUE INDEX "analytics_schedules_ownerId_dashboardId_key" ON "analytics_schedules"("ownerId", "dashboardId");

-- AddForeignKey
ALTER TABLE "mail_attachments" ADD CONSTRAINT "mail_attachments_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "mail_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

