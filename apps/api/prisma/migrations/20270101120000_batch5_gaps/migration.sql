ALTER TABLE "organization_users" ADD COLUMN "mutedModules" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
CREATE TABLE "com_reviews" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "storeId" UUID NOT NULL,
  "listingId" UUID NOT NULL,
  "orderId" UUID NOT NULL,
  "rating" INTEGER NOT NULL,
  "comment" TEXT NOT NULL DEFAULT '',
  "author" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "com_reviews_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "com_reviews_rating_check" CHECK ("rating" BETWEEN 1 AND 5)
);
CREATE UNIQUE INDEX "com_reviews_orderId_listingId_key" ON "com_reviews"("orderId", "listingId");
CREATE INDEX "com_reviews_organizationId_status_idx" ON "com_reviews"("organizationId", "status");
