-- CreateTable
CREATE TABLE "analytics_dashboards" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "shared" BOOLEAN NOT NULL DEFAULT false,
    "widgets" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "analytics_dashboards_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "analytics_dashboards_organizationId_shared_idx" ON "analytics_dashboards"("organizationId", "shared");

-- CreateIndex
CREATE UNIQUE INDEX "analytics_dashboards_organizationId_ownerId_name_key" ON "analytics_dashboards"("organizationId", "ownerId", "name");
