-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "brandColor" TEXT;

-- AlterTable
ALTER TABLE "inv_warehouses" ADD COLUMN     "branchId" UUID;

-- AlterTable
ALTER TABLE "hr_employees" ADD COLUMN     "branchId" UUID;

-- AlterTable
ALTER TABLE "crm_quotes" ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'INR',
ADD COLUMN     "fxRate" DECIMAL(18,6) NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "com_orders" ADD COLUMN     "shopperId" UUID;

-- CreateTable
CREATE TABLE "branches" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "stateCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "branches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "com_shoppers" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "sessionHash" TEXT,
    "sessionExpires" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "com_shoppers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "branches_organizationId_code_key" ON "branches"("organizationId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "com_shoppers_sessionHash_key" ON "com_shoppers"("sessionHash");

-- CreateIndex
CREATE UNIQUE INDEX "com_shoppers_storeId_email_key" ON "com_shoppers"("storeId", "email");

