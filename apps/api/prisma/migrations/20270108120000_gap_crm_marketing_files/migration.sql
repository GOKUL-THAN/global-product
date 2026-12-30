-- AlterTable
ALTER TABLE "crm_territories" ADD COLUMN     "parentId" UUID;

-- CreateTable
CREATE TABLE "crm_stage_rules" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "pipelineKey" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "requiredFields" TEXT[],

    CONSTRAINT "crm_stage_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_journeys" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "segmentId" UUID NOT NULL,
    "steps" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PAUSED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "campaign_journeys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_journey_members" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "journeyId" UUID NOT NULL,
    "contactId" UUID NOT NULL,
    "nextStep" INTEGER NOT NULL DEFAULT 0,
    "nextAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',

    CONSTRAINT "campaign_journey_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "marketing_pages" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "headline" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "buttonLabel" TEXT,
    "formId" UUID,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "views" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "marketing_pages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analytics_settings" (
    "organizationId" UUID NOT NULL,
    "timeZone" TEXT NOT NULL DEFAULT 'UTC',

    CONSTRAINT "analytics_settings_pkey" PRIMARY KEY ("organizationId")
);

-- CreateTable
CREATE TABLE "wd_retention" (
    "organizationId" UUID NOT NULL,
    "keepVersions" INTEGER,
    "keepDays" INTEGER,

    CONSTRAINT "wd_retention_pkey" PRIMARY KEY ("organizationId")
);

-- CreateIndex
CREATE UNIQUE INDEX "crm_stage_rules_organizationId_pipelineKey_stage_key" ON "crm_stage_rules"("organizationId", "pipelineKey", "stage");

-- CreateIndex
CREATE INDEX "campaign_journeys_organizationId_idx" ON "campaign_journeys"("organizationId");

-- CreateIndex
CREATE INDEX "campaign_journey_members_status_nextAt_idx" ON "campaign_journey_members"("status", "nextAt");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_journey_members_journeyId_contactId_key" ON "campaign_journey_members"("journeyId", "contactId");

-- CreateIndex
CREATE UNIQUE INDEX "marketing_pages_slug_key" ON "marketing_pages"("slug");

-- CreateIndex
CREATE INDEX "marketing_pages_organizationId_idx" ON "marketing_pages"("organizationId");

-- RenameIndex
ALTER INDEX "books_reconciliations_organizationId_accountId_statementDate_ke" RENAME TO "books_reconciliations_organizationId_accountId_statementDat_key";

