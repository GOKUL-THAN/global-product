CREATE TABLE "com_stores" (
    "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "slug" TEXT NOT NULL, "name" TEXT NOT NULL, "warehouseId" UUID NOT NULL,
    "isOpen" BOOLEAN NOT NULL DEFAULT false, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "com_stores_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "com_listings" (
    "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "storeId" UUID NOT NULL, "productId" UUID NOT NULL, "title" TEXT NOT NULL, "description" TEXT,
    "pricePaise" BIGINT NOT NULL, "isPublished" BOOLEAN NOT NULL DEFAULT true, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "com_listings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "com_listings_price_check" CHECK ("pricePaise" > 0)
);
CREATE TABLE "com_orders" (
    "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "storeId" UUID NOT NULL, "code" TEXT NOT NULL, "requestId" UUID NOT NULL, "publicToken" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NEW', "customerName" TEXT NOT NULL, "email" TEXT NOT NULL, "phone" TEXT NOT NULL, "address" TEXT NOT NULL, "stateCode" TEXT NOT NULL,
    "lines" JSONB NOT NULL, "subtotalPaise" BIGINT NOT NULL, "taxPaise" BIGINT NOT NULL, "totalPaise" BIGINT NOT NULL,
    "salesOrderId" UUID, "decidedById" UUID, "decidedAt" TIMESTAMP(3), "rejectReason" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "com_orders_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "com_orders_status_check" CHECK ("status" IN ('NEW','ACCEPTED','REJECTED')),
    CONSTRAINT "com_orders_total_check" CHECK ("totalPaise" = "subtotalPaise" + "taxPaise" AND "totalPaise" > 0)
);
CREATE UNIQUE INDEX "com_stores_organizationId_key" ON "com_stores"("organizationId");
CREATE UNIQUE INDEX "com_stores_slug_key" ON "com_stores"("slug");
CREATE UNIQUE INDEX "com_listings_storeId_productId_key" ON "com_listings"("storeId", "productId");
CREATE UNIQUE INDEX "com_orders_publicToken_key" ON "com_orders"("publicToken");
CREATE UNIQUE INDEX "com_orders_organizationId_code_key" ON "com_orders"("organizationId", "code");
CREATE UNIQUE INDEX "com_orders_storeId_requestId_key" ON "com_orders"("storeId", "requestId");
CREATE INDEX "com_orders_organizationId_status_createdAt_idx" ON "com_orders"("organizationId", "status", "createdAt");
ALTER TABLE "com_listings" ADD CONSTRAINT "com_listings_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "com_stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "com_orders" ADD CONSTRAINT "com_orders_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "com_stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "products" ("id", "key", "name", "description", "isActive") VALUES
  (gen_random_uuid(), 'commerce', 'Global Commerce', 'Online store and orders', true)
ON CONFLICT ("key") DO NOTHING;
INSERT INTO "permissions" ("id", "key", "product")
SELECT gen_random_uuid(), 'commerce.' || a, 'commerce' FROM unnest(ARRAY['read','write','admin']) a ON CONFLICT ("key") DO NOTHING;
INSERT INTO "role_permissions" ("roleId", "permissionId")
SELECT r.id, p.id FROM "roles" r JOIN (VALUES ('ORG_ADMIN','admin'), ('BUSINESS_OWNER','admin'), ('MANAGER','write')) g(role, level) ON r."key" = g.role AND r."isSystem"
JOIN "permissions" p ON p."key" = 'commerce.read' OR p."key" = 'commerce.write' OR (p."key" = 'commerce.admin' AND g.level = 'admin')
ON CONFLICT DO NOTHING;
INSERT INTO "subscriptions" ("id", "organizationId", "productId", "plan", "status", "seats", "startedAt", "createdAt", "updatedAt")
SELECT gen_random_uuid(), o.id, p.id, 'TRIAL', 'ACTIVE', 10, now(), now(), now() FROM "organizations" o CROSS JOIN "products" p WHERE p."key" = 'commerce'
ON CONFLICT ("organizationId", "productId") DO NOTHING;
INSERT INTO "product_access" ("id", "organizationId", "userId", "productId", "createdAt")
SELECT gen_random_uuid(), x."organizationId", x."userId", p.id, now()
FROM (SELECT DISTINCT ur."organizationId", ur."userId" FROM "user_roles" ur
      JOIN "role_permissions" rp ON rp."roleId" = ur."roleId" JOIN "permissions" pm ON pm.id = rp."permissionId" WHERE pm.product = 'commerce') x
JOIN "products" p ON p."key" = 'commerce'
ON CONFLICT ("organizationId", "userId", "productId") DO NOTHING;
