-- AlterTable
ALTER TABLE "inv_products" ADD COLUMN     "costingMethod" TEXT NOT NULL DEFAULT 'AVERAGE',
ADD COLUMN     "imageKey" TEXT,
ADD COLUMN     "imageType" TEXT,
ADD COLUMN     "parentId" UUID,
ADD COLUMN     "variantLabel" TEXT;

-- AlterTable
ALTER TABLE "inv_partners" ADD COLUMN     "priceListId" UUID;

-- AlterTable
ALTER TABLE "proj_projects" ADD COLUMN     "portalTokenHash" TEXT;

-- AlterTable
ALTER TABLE "hr_employees" ADD COLUMN     "bankAccount" TEXT,
ADD COLUMN     "bankIfsc" TEXT,
ADD COLUMN     "monthlyTdsPaise" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "shiftId" UUID;

-- AlterTable
ALTER TABLE "hr_payroll_runs" ADD COLUMN     "totalEmployerPaise" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "hr_payslips" ADD COLUMN     "employerPaise" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "hr_pay_components" ADD COLUMN     "eligibilityMaxPaise" BIGINT,
ADD COLUMN     "slabs" JSONB;

-- AlterTable
ALTER TABLE "exp_claims" ADD COLUMN     "advancePaise" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "exp_lines" ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'INR',
ADD COLUMN     "distanceKm" DECIMAL(9,1),
ADD COLUMN     "foreignAmount" BIGINT,
ADD COLUMN     "fxRate" DECIMAL(18,6);

-- AlterTable
ALTER TABLE "proj_milestones" ADD COLUMN     "amountPaise" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "batchId" UUID;

-- CreateTable
CREATE TABLE "inv_cost_layers" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "warehouseId" UUID NOT NULL,
    "qtyLeft" INTEGER NOT NULL,
    "costLeftPaise" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inv_cost_layers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inv_kit_components" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "kitId" UUID NOT NULL,
    "componentId" UUID NOT NULL,
    "qty" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inv_kit_components_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inv_bins" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "warehouseId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inv_bins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inv_product_bins" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "warehouseId" UUID NOT NULL,
    "binId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inv_product_bins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inv_uoms" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "factor" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inv_uoms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inv_price_lists" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inv_price_lists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inv_price_items" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "listId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "pricePaise" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inv_price_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_shifts" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "graceMinutes" INTEGER NOT NULL DEFAULT 10,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_shifts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_reviews" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "cycle" TEXT NOT NULL,
    "employeeId" UUID NOT NULL,
    "reviewerId" UUID,
    "goals" TEXT NOT NULL,
    "selfComment" TEXT,
    "selfRating" INTEGER,
    "managerComment" TEXT,
    "managerRating" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'SELF',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_checklist_tasks" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "dueDate" DATE,
    "doneAt" TIMESTAMP(3),
    "doneById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_checklist_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_documents" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "uploadedById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exp_policies" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "maxPaise" BIGINT,
    "ratePaisePerKm" BIGINT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exp_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exp_advances" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "outstandingPaise" BIGINT NOT NULL,
    "date" DATE NOT NULL,
    "paidFromId" UUID NOT NULL,
    "note" TEXT,
    "journalEntryId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exp_advances_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "inv_cost_layers_organizationId_productId_warehouseId_create_idx" ON "inv_cost_layers"("organizationId", "productId", "warehouseId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "inv_kit_components_kitId_componentId_key" ON "inv_kit_components"("kitId", "componentId");

-- CreateIndex
CREATE UNIQUE INDEX "inv_bins_warehouseId_code_key" ON "inv_bins"("warehouseId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "inv_product_bins_productId_warehouseId_key" ON "inv_product_bins"("productId", "warehouseId");

-- CreateIndex
CREATE UNIQUE INDEX "inv_uoms_productId_name_key" ON "inv_uoms"("productId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "inv_price_lists_organizationId_name_key" ON "inv_price_lists"("organizationId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "inv_price_items_listId_productId_key" ON "inv_price_items"("listId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "hr_shifts_organizationId_name_key" ON "hr_shifts"("organizationId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "hr_reviews_organizationId_cycle_employeeId_key" ON "hr_reviews"("organizationId", "cycle", "employeeId");

-- CreateIndex
CREATE INDEX "hr_checklist_tasks_organizationId_employeeId_idx" ON "hr_checklist_tasks"("organizationId", "employeeId");

-- CreateIndex
CREATE INDEX "hr_documents_organizationId_employeeId_idx" ON "hr_documents"("organizationId", "employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "exp_policies_organizationId_category_key" ON "exp_policies"("organizationId", "category");

-- CreateIndex
CREATE INDEX "exp_advances_organizationId_userId_idx" ON "exp_advances"("organizationId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "proj_projects_portalTokenHash_key" ON "proj_projects"("portalTokenHash");


ALTER TABLE "hr_pay_components" DROP CONSTRAINT "hr_component_valid";
ALTER TABLE "hr_pay_components" ADD CONSTRAINT "hr_component_valid" CHECK ("kind" IN ('EARNING','DEDUCTION','EMPLOYER') AND "calc" IN ('FIXED','PERCENT_GROSS','PERCENT_BASIC','SLAB')
  AND ("calc" = 'SLAB' OR "value" > 0) AND ("calc" NOT IN ('PERCENT_GROSS','PERCENT_BASIC') OR "value" <= 10000) AND ("kind" <> 'EARNING' OR "calc" <> 'SLAB'));
ALTER TABLE "inv_cost_layers" ADD CONSTRAINT "inv_layer_nonneg" CHECK ("qtyLeft" >= 0 AND "costLeftPaise" >= 0);
ALTER TABLE "exp_advances" ADD CONSTRAINT "exp_advance_bounds" CHECK ("amountPaise" > 0 AND "outstandingPaise" >= 0 AND "outstandingPaise" <= "amountPaise");
