-- Step 1 item 7: configuration versions and saved views.

-- CreateTable
CREATE TABLE "config_versions" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "doc" JSONB NOT NULL,
    "basedOn" INTEGER,
    "note" TEXT,
    "createdById" UUID NOT NULL,
    "publishedById" UUID,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "config_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saved_views" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "entity" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ownerId" UUID,
    "roleId" UUID,
    "columns" JSONB NOT NULL DEFAULT '[]',
    "filters" JSONB NOT NULL DEFAULT '[]',
    "sort" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "saved_views_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "config_versions_organizationId_status_number_idx" ON "config_versions"("organizationId", "status", "number");

-- CreateIndex
CREATE UNIQUE INDEX "config_versions_organizationId_number_key" ON "config_versions"("organizationId", "number");

-- CreateIndex
CREATE INDEX "saved_views_organizationId_entity_idx" ON "saved_views"("organizationId", "entity");

-- CreateIndex
CREATE INDEX "saved_views_organizationId_ownerId_idx" ON "saved_views"("organizationId", "ownerId");

-- CreateIndex
CREATE INDEX "saved_views_organizationId_roleId_idx" ON "saved_views"("organizationId", "roleId");

ALTER TABLE "config_versions" ADD CONSTRAINT "config_versions_status" CHECK ("status" IN ('DRAFT','PUBLISHED'));
CREATE UNIQUE INDEX "config_versions_one_draft" ON "config_versions"("organizationId") WHERE "status" = 'DRAFT';
ALTER TABLE "saved_views" ADD CONSTRAINT "saved_views_one_audience" CHECK ("ownerId" IS NULL OR "roleId" IS NULL);
