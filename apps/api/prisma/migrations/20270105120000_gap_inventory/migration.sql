ALTER TABLE "inv_sales_lines" ADD COLUMN "reservedQty" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "inv_purchase_orders" ADD COLUMN "salesOrderId" UUID;
ALTER TABLE "inv_purchase_lines" ADD COLUMN "salesLineId" UUID;
CREATE TABLE "inv_transfers" (
  "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "number" TEXT NOT NULL,
  "fromWarehouseId" UUID NOT NULL, "toWarehouseId" UUID NOT NULL, "status" TEXT NOT NULL DEFAULT 'IN_TRANSIT',
  "note" TEXT, "lines" JSONB NOT NULL, "valuePaise" BIGINT NOT NULL DEFAULT 0, "createdById" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "receivedAt" TIMESTAMP(3),
  CONSTRAINT "inv_transfers_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "inv_transfers_organizationId_number_key" ON "inv_transfers"("organizationId", "number");
CREATE INDEX "inv_transfers_organizationId_status_idx" ON "inv_transfers"("organizationId", "status");
CREATE TABLE "inv_landed_costs" (
  "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "purchaseOrderId" UUID NOT NULL, "amountPaise" BIGINT NOT NULL,
  "basis" TEXT NOT NULL, "note" TEXT, "allocations" JSONB NOT NULL, "createdById" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "inv_landed_costs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "inv_landed_costs_organizationId_purchaseOrderId_idx" ON "inv_landed_costs"("organizationId", "purchaseOrderId");
