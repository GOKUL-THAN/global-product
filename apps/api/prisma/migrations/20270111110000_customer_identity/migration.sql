-- Step 1 item 3: one customer across products.

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "mergedIntoId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_links" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "customerId" UUID NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_merges" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "survivorId" UUID NOT NULL,
    "mergedId" UUID NOT NULL,
    "movedLinkIds" UUID[],
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "undoneById" UUID,
    "undoneAt" TIMESTAMP(3),

    CONSTRAINT "customer_merges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_dismissals" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "customerA" UUID NOT NULL,
    "customerB" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_dismissals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "customers_organizationId_createdAt_id_idx" ON "customers"("organizationId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "customers_organizationId_mergedIntoId_idx" ON "customers"("organizationId", "mergedIntoId");

-- CreateIndex
CREATE INDEX "customer_links_organizationId_customerId_idx" ON "customer_links"("organizationId", "customerId");

-- CreateIndex
CREATE UNIQUE INDEX "customer_links_organizationId_sourceType_sourceKey_key" ON "customer_links"("organizationId", "sourceType", "sourceKey");

-- CreateIndex
CREATE INDEX "customer_merges_organizationId_survivorId_createdAt_idx" ON "customer_merges"("organizationId", "survivorId", "createdAt");

-- CreateIndex
CREATE INDEX "customer_merges_organizationId_mergedId_idx" ON "customer_merges"("organizationId", "mergedId");

-- CreateIndex
CREATE INDEX "customer_dismissals_organizationId_customerB_idx" ON "customer_dismissals"("organizationId", "customerB");

-- CreateIndex
CREATE UNIQUE INDEX "customer_dismissals_organizationId_customerA_customerB_key" ON "customer_dismissals"("organizationId", "customerA", "customerB");

-- AddForeignKey
ALTER TABLE "customer_links" ADD CONSTRAINT "customer_links_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A dismissed pair is stored once, smaller id first
ALTER TABLE "customer_dismissals" ADD CONSTRAINT "customer_dismissals_order" CHECK ("customerA" < "customerB");
