-- CreateTable
CREATE TABLE "inv_categories" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inv_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inv_products" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "categoryId" UUID,
    "unit" TEXT NOT NULL DEFAULT 'pcs',
    "barcode" TEXT,
    "tracking" TEXT NOT NULL DEFAULT 'NONE',
    "costPaise" BIGINT NOT NULL DEFAULT 0,
    "sellPaise" BIGINT NOT NULL DEFAULT 0,
    "hsn" TEXT,
    "gstRate" INTEGER NOT NULL DEFAULT 18,
    "reorderLevel" INTEGER NOT NULL DEFAULT 0,
    "reorderQty" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "inv_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inv_warehouses" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inv_warehouses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inv_partners" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "inv_partners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inv_stock_levels" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "warehouseId" UUID NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 0,
    "valuePaise" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inv_stock_levels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inv_batches" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "batchNo" TEXT NOT NULL,
    "mfgDate" DATE,
    "expiryDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inv_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inv_batch_levels" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "batchId" UUID NOT NULL,
    "warehouseId" UUID NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "inv_batch_levels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inv_serials" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "serialNo" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'IN_STOCK',
    "warehouseId" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inv_serials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inv_moves" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "warehouseId" UUID NOT NULL,
    "batchId" UUID,
    "type" TEXT NOT NULL,
    "qtyDelta" INTEGER NOT NULL,
    "totalCostPaise" BIGINT NOT NULL,
    "refType" TEXT,
    "refId" UUID,
    "note" TEXT,
    "serialNos" TEXT[],
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inv_moves_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inv_purchase_orders" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "number" TEXT,
    "supplierId" UUID NOT NULL,
    "warehouseId" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "expectedDate" DATE,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inv_purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inv_purchase_lines" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "qty" INTEGER NOT NULL,
    "unitCostPaise" BIGINT NOT NULL,
    "receivedQty" INTEGER NOT NULL DEFAULT 0,
    "returnedQty" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "inv_purchase_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inv_sales_orders" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "number" TEXT,
    "customerId" UUID NOT NULL,
    "warehouseId" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inv_sales_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inv_sales_lines" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "qty" INTEGER NOT NULL,
    "unitPricePaise" BIGINT NOT NULL,
    "fulfilledQty" INTEGER NOT NULL DEFAULT 0,
    "returnedQty" INTEGER NOT NULL DEFAULT 0,
    "issuedCostPaise" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "inv_sales_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inv_sequences" (
    "organizationId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "next" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "inv_sequences_pkey" PRIMARY KEY ("organizationId","key")
);

-- CreateIndex
CREATE UNIQUE INDEX "inv_categories_organizationId_name_key" ON "inv_categories"("organizationId", "name");

-- CreateIndex
CREATE INDEX "inv_products_organizationId_name_idx" ON "inv_products"("organizationId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "inv_products_organizationId_sku_key" ON "inv_products"("organizationId", "sku");

-- CreateIndex
CREATE UNIQUE INDEX "inv_products_organizationId_barcode_key" ON "inv_products"("organizationId", "barcode");

-- CreateIndex
CREATE UNIQUE INDEX "inv_warehouses_organizationId_code_key" ON "inv_warehouses"("organizationId", "code");

-- CreateIndex
CREATE INDEX "inv_partners_organizationId_kind_name_idx" ON "inv_partners"("organizationId", "kind", "name");

-- CreateIndex
CREATE INDEX "inv_stock_levels_organizationId_warehouseId_idx" ON "inv_stock_levels"("organizationId", "warehouseId");

-- CreateIndex
CREATE UNIQUE INDEX "inv_stock_levels_organizationId_productId_warehouseId_key" ON "inv_stock_levels"("organizationId", "productId", "warehouseId");

-- CreateIndex
CREATE UNIQUE INDEX "inv_batches_organizationId_productId_batchNo_key" ON "inv_batches"("organizationId", "productId", "batchNo");

-- CreateIndex
CREATE INDEX "inv_batch_levels_organizationId_idx" ON "inv_batch_levels"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "inv_batch_levels_batchId_warehouseId_key" ON "inv_batch_levels"("batchId", "warehouseId");

-- CreateIndex
CREATE INDEX "inv_serials_organizationId_productId_status_idx" ON "inv_serials"("organizationId", "productId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "inv_serials_organizationId_productId_serialNo_key" ON "inv_serials"("organizationId", "productId", "serialNo");

-- CreateIndex
CREATE INDEX "inv_moves_organizationId_productId_createdAt_idx" ON "inv_moves"("organizationId", "productId", "createdAt");

-- CreateIndex
CREATE INDEX "inv_moves_organizationId_warehouseId_createdAt_idx" ON "inv_moves"("organizationId", "warehouseId", "createdAt");

-- CreateIndex
CREATE INDEX "inv_purchase_orders_organizationId_status_idx" ON "inv_purchase_orders"("organizationId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "inv_purchase_orders_organizationId_number_key" ON "inv_purchase_orders"("organizationId", "number");

-- CreateIndex
CREATE INDEX "inv_purchase_lines_orderId_idx" ON "inv_purchase_lines"("orderId");

-- CreateIndex
CREATE INDEX "inv_sales_orders_organizationId_status_idx" ON "inv_sales_orders"("organizationId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "inv_sales_orders_organizationId_number_key" ON "inv_sales_orders"("organizationId", "number");

-- CreateIndex
CREATE INDEX "inv_sales_lines_orderId_idx" ON "inv_sales_lines"("orderId");

-- AddForeignKey
ALTER TABLE "inv_products" ADD CONSTRAINT "inv_products_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "inv_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inv_purchase_lines" ADD CONSTRAINT "inv_purchase_lines_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "inv_purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inv_sales_lines" ADD CONSTRAINT "inv_sales_lines_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "inv_sales_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ───── Inventory integrity enforced by the database ─────
ALTER TABLE "inv_stock_levels" ADD CONSTRAINT "inv_stock_nonneg" CHECK ("qty" >= 0 AND "valuePaise" >= 0 AND ("qty" > 0 OR "valuePaise" = 0));
ALTER TABLE "inv_batch_levels" ADD CONSTRAINT "inv_batch_nonneg" CHECK ("qty" >= 0);
ALTER TABLE "inv_moves" ADD CONSTRAINT "inv_move_nonzero" CHECK ("qtyDelta" <> 0);
ALTER TABLE "inv_purchase_lines" ADD CONSTRAINT "inv_pl_bounds" CHECK ("qty" > 0 AND "receivedQty" >= 0 AND "receivedQty" <= "qty" AND "returnedQty" >= 0 AND "returnedQty" <= "receivedQty");
ALTER TABLE "inv_sales_lines" ADD CONSTRAINT "inv_sl_bounds" CHECK ("qty" > 0 AND "fulfilledQty" >= 0 AND "fulfilledQty" <= "qty" AND "returnedQty" >= 0 AND "returnedQty" <= "fulfilledQty");

-- The movement ledger is append-only.
CREATE OR REPLACE FUNCTION inv_moves_immutable() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'Stock movements are immutable (post a correcting movement)'; END; $$ LANGUAGE plpgsql;
CREATE TRIGGER inv_moves_no_change BEFORE UPDATE OR DELETE ON "inv_moves" FOR EACH ROW EXECUTE FUNCTION inv_moves_immutable();
