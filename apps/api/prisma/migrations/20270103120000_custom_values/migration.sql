CREATE TABLE "custom_values" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "entity" TEXT NOT NULL,
    "recordId" UUID NOT NULL,
    "values" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "custom_values_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "custom_values_organizationId_entity_recordId_key" ON "custom_values"("organizationId", "entity", "recordId");
