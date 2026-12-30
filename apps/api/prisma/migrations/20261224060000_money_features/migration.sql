-- AlterTable
ALTER TABLE "crm_leads" ADD COLUMN     "stateCode" TEXT;

-- AlterTable
ALTER TABLE "books_invoices" ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'INR',
ADD COLUMN     "foreignPaid" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "foreignTotal" BIGINT,
ADD COLUMN     "fxRate" DECIMAL(18,6) NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "books_bills" ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'INR',
ADD COLUMN     "foreignPaid" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "foreignTotal" BIGINT,
ADD COLUMN     "fxRate" DECIMAL(18,6) NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "books_payments" ADD COLUMN     "foreignAmount" BIGINT,
ADD COLUMN     "fxRate" DECIMAL(18,6),
ADD COLUMN     "tdsPaise" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "bill_plans" ADD COLUMN     "usagePricePaise" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "usageUnit" TEXT;

-- AlterTable
ALTER TABLE "bill_subscriptions" ADD COLUMN     "adjustmentPaise" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "cancelRequestedAt" TIMESTAMP(3),
ADD COLUMN     "couponCyclesLeft" INTEGER,
ADD COLUMN     "couponId" UUID,
ADD COLUMN     "portalTokenHash" TEXT;

-- AlterTable
ALTER TABLE "com_stores" ADD COLUMN     "freeShippingAbovePaise" BIGINT,
ADD COLUMN     "shippingPaise" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "com_listings" ADD COLUMN     "imageKey" TEXT,
ADD COLUMN     "imageType" TEXT;

-- AlterTable
ALTER TABLE "com_orders" ADD COLUMN     "couponCode" TEXT,
ADD COLUMN     "discountPaise" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "returnReason" TEXT,
ADD COLUMN     "returnStatus" TEXT,
ADD COLUMN     "shippingPaise" BIGINT NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "books_recurring" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "template" JSONB NOT NULL,
    "interval" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "cycle" INTEGER NOT NULL DEFAULT 0,
    "nextDate" DATE NOT NULL,
    "autoIssue" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "lastError" TEXT,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "books_recurring_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books_assets" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "costPaise" BIGINT NOT NULL,
    "salvagePaise" BIGINT NOT NULL DEFAULT 0,
    "method" TEXT NOT NULL,
    "usefulLifeMonths" INTEGER NOT NULL,
    "annualRatePct" INTEGER,
    "acquiredOn" DATE NOT NULL,
    "accumulatedPaise" BIGINT NOT NULL DEFAULT 0,
    "lastMonth" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "disposedOn" DATE,
    "disposalPaise" BIGINT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "books_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bill_coupons" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "percent" INTEGER,
    "amountPaise" BIGINT,
    "cycles" INTEGER,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bill_coupons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bill_usage" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "subscriptionId" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "note" TEXT,
    "invoiceId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bill_usage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "com_coupons" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "percent" INTEGER,
    "amountPaise" BIGINT,
    "minOrderPaise" BIGINT NOT NULL DEFAULT 0,
    "maxUses" INTEGER,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "com_coupons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_territories" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "stateCodes" TEXT[],
    "ownerId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "crm_territories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crm_settings" (
    "organizationId" UUID NOT NULL,
    "privateRecords" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "crm_settings_pkey" PRIMARY KEY ("organizationId")
);

-- CreateIndex
CREATE INDEX "books_recurring_organizationId_status_nextDate_idx" ON "books_recurring"("organizationId", "status", "nextDate");

-- CreateIndex
CREATE UNIQUE INDEX "books_assets_organizationId_code_key" ON "books_assets"("organizationId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "bill_coupons_organizationId_code_key" ON "bill_coupons"("organizationId", "code");

-- CreateIndex
CREATE INDEX "bill_usage_subscriptionId_invoiceId_idx" ON "bill_usage"("subscriptionId", "invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "com_coupons_organizationId_code_key" ON "com_coupons"("organizationId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "crm_territories_organizationId_name_key" ON "crm_territories"("organizationId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "bill_subscriptions_portalTokenHash_key" ON "bill_subscriptions"("portalTokenHash");


ALTER TABLE "com_stores" ADD COLUMN     "requireStock" BOOLEAN NOT NULL DEFAULT false;
-- Shipping and discounts change what the order total is made of.
ALTER TABLE "com_orders" DROP CONSTRAINT "com_orders_total_check";
ALTER TABLE "com_orders" ADD CONSTRAINT "com_orders_total_check" CHECK ("totalPaise" = "subtotalPaise" + "taxPaise" + "shippingPaise" - "discountPaise" AND "totalPaise" >= 0);
