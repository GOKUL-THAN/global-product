CREATE TABLE "inv_stock_takes" (
  "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "warehouseId" UUID NOT NULL, "status" TEXT NOT NULL DEFAULT 'DRAFT', "note" TEXT,
  "createdById" UUID, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "postedAt" TIMESTAMP(3),
  CONSTRAINT "inv_stock_takes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "inv_stock_take_status" CHECK ("status" IN ('DRAFT','POSTED','CANCELLED'))
);
CREATE INDEX "inv_stock_takes_organizationId_idx" ON "inv_stock_takes"("organizationId");
CREATE TABLE "inv_stock_take_lines" (
  "stockTakeId" UUID NOT NULL, "productId" UUID NOT NULL, "expectedQty" INTEGER NOT NULL, "countedQty" INTEGER,
  CONSTRAINT "inv_stock_take_lines_pkey" PRIMARY KEY ("stockTakeId","productId"),
  CONSTRAINT "inv_stock_take_count" CHECK ("countedQty" IS NULL OR "countedQty" >= 0),
  CONSTRAINT "inv_stock_take_lines_stockTakeId_fkey" FOREIGN KEY ("stockTakeId") REFERENCES "inv_stock_takes"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "books_budgets" (
  "organizationId" UUID NOT NULL, "month" TEXT NOT NULL, "accountId" UUID NOT NULL, "amountPaise" BIGINT NOT NULL,
  CONSTRAINT "books_budgets_pkey" PRIMARY KEY ("organizationId","month","accountId"),
  CONSTRAINT "books_budget_amount" CHECK ("amountPaise" > 0)
);
