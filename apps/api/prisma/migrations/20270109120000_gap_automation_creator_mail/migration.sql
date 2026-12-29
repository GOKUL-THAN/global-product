-- DropIndex
DROP INDEX "flow_runs_flowId_eventId_key";

-- AlterTable
ALTER TABLE "creator_tables" ADD COLUMN     "publicToken" TEXT,
ADD COLUMN     "rules" JSONB;

-- AlterTable
ALTER TABLE "flow_runs" ADD COLUMN     "lane" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "creator_files" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "tableId" UUID NOT NULL,
    "fieldKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,

    CONSTRAINT "creator_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "creator_pages" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "appId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "blocks" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "creator_pages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mail_rules" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "field" TEXT NOT NULL,
    "contains" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "label" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mail_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mail_groups" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "address" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "memberIds" TEXT[],

    CONSTRAINT "mail_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_prompt_versions" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_prompt_versions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "creator_files_organizationId_storageKey_idx" ON "creator_files"("organizationId", "storageKey");

-- CreateIndex
CREATE INDEX "creator_pages_appId_idx" ON "creator_pages"("appId");

-- CreateIndex
CREATE INDEX "mail_rules_organizationId_userId_idx" ON "mail_rules"("organizationId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "mail_groups_organizationId_address_key" ON "mail_groups"("organizationId", "address");

-- CreateIndex
CREATE UNIQUE INDEX "ai_prompt_versions_organizationId_version_key" ON "ai_prompt_versions"("organizationId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "creator_tables_publicToken_key" ON "creator_tables"("publicToken");

-- CreateIndex
CREATE UNIQUE INDEX "flow_runs_flowId_eventId_lane_key" ON "flow_runs"("flowId", "eventId", "lane");
