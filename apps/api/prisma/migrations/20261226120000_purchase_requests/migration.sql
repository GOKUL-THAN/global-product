CREATE TABLE "inv_purchase_requests" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "requestedById" UUID NOT NULL,
    "warehouseId" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "reason" TEXT,
    "decidedById" UUID,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "purchaseOrderId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "inv_purchase_requests_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "inv_purchase_request_lines" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "qty" INTEGER NOT NULL,
    "unitCostPaise" BIGINT NOT NULL,
    CONSTRAINT "inv_purchase_request_lines_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "inv_purchase_request_lines_qty_check" CHECK ("qty" > 0)
);
CREATE UNIQUE INDEX "inv_purchase_requests_organizationId_number_key" ON "inv_purchase_requests"("organizationId", "number");
CREATE INDEX "inv_purchase_requests_organizationId_status_idx" ON "inv_purchase_requests"("organizationId", "status");
CREATE INDEX "inv_purchase_request_lines_requestId_idx" ON "inv_purchase_request_lines"("requestId");
ALTER TABLE "inv_purchase_request_lines" ADD CONSTRAINT "inv_purchase_request_lines_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "inv_purchase_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
