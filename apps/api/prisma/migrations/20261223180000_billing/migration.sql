CREATE TABLE "bill_plans" (
    "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "code" TEXT NOT NULL, "name" TEXT NOT NULL,
    "amountPaise" BIGINT NOT NULL, "gstRate" INTEGER NOT NULL, "hsnSac" TEXT, "interval" TEXT NOT NULL,
    "trialDays" INTEGER NOT NULL DEFAULT 0, "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "bill_plans_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "bill_plans_values_check" CHECK ("amountPaise" > 0 AND "gstRate" BETWEEN 0 AND 100 AND "trialDays" >= 0 AND "interval" IN ('MONTHLY','QUARTERLY','YEARLY'))
);
CREATE TABLE "bill_subscriptions" (
    "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "code" TEXT NOT NULL, "customerId" UUID NOT NULL, "planId" UUID NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1, "ratePaise" BIGINT NOT NULL, "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "startDate" DATE NOT NULL, "nextBillingDate" DATE NOT NULL, "cycle" INTEGER NOT NULL DEFAULT 0,
    "autoIssue" BOOLEAN NOT NULL DEFAULT false, "lastError" TEXT, "createdById" UUID NOT NULL, "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "bill_subscriptions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "bill_subscriptions_values_check" CHECK ("quantity" > 0 AND "ratePaise" > 0 AND "cycle" >= 0 AND "status" IN ('ACTIVE','PAUSED','CANCELLED'))
);
CREATE TABLE "bill_charges" (
    "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "subscriptionId" UUID NOT NULL,
    "periodStart" DATE NOT NULL, "periodEnd" DATE NOT NULL, "invoiceId" UUID, "amountPaise" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "bill_charges_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "bill_plans_organizationId_code_key" ON "bill_plans"("organizationId", "code");
CREATE UNIQUE INDEX "bill_subscriptions_organizationId_code_key" ON "bill_subscriptions"("organizationId", "code");
CREATE INDEX "bill_subscriptions_status_nextBillingDate_idx" ON "bill_subscriptions"("status", "nextBillingDate");
CREATE UNIQUE INDEX "bill_charges_subscriptionId_periodStart_key" ON "bill_charges"("subscriptionId", "periodStart");
CREATE INDEX "bill_charges_organizationId_createdAt_idx" ON "bill_charges"("organizationId", "createdAt");
ALTER TABLE "bill_subscriptions" ADD CONSTRAINT "bill_subscriptions_planId_fkey" FOREIGN KEY ("planId") REFERENCES "bill_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bill_charges" ADD CONSTRAINT "bill_charges_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "bill_subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "products" ("id", "key", "name", "description", "isActive") VALUES
  (gen_random_uuid(), 'billing', 'Global Billing', 'Subscriptions and recurring invoicing', true)
ON CONFLICT ("key") DO NOTHING;
INSERT INTO "permissions" ("id", "key", "product")
SELECT gen_random_uuid(), 'billing.' || a, 'billing' FROM unnest(ARRAY['read','write','admin']) a ON CONFLICT ("key") DO NOTHING;
INSERT INTO "role_permissions" ("roleId", "permissionId")
SELECT r.id, p.id FROM "roles" r JOIN (VALUES ('ORG_ADMIN','admin'), ('BUSINESS_OWNER','admin'), ('ACCOUNTANT','admin'), ('MANAGER','write')) g(role, level) ON r."key" = g.role AND r."isSystem"
JOIN "permissions" p ON p."key" = 'billing.read' OR p."key" = 'billing.write' OR (p."key" = 'billing.admin' AND g.level = 'admin')
ON CONFLICT DO NOTHING;
INSERT INTO "subscriptions" ("id", "organizationId", "productId", "plan", "status", "seats", "startedAt", "createdAt", "updatedAt")
SELECT gen_random_uuid(), o.id, p.id, 'TRIAL', 'ACTIVE', 10, now(), now(), now() FROM "organizations" o CROSS JOIN "products" p WHERE p."key" = 'billing'
ON CONFLICT ("organizationId", "productId") DO NOTHING;
INSERT INTO "product_access" ("id", "organizationId", "userId", "productId", "createdAt")
SELECT gen_random_uuid(), x."organizationId", x."userId", p.id, now()
FROM (SELECT DISTINCT ur."organizationId", ur."userId" FROM "user_roles" ur
      JOIN "role_permissions" rp ON rp."roleId" = ur."roleId" JOIN "permissions" pm ON pm.id = rp."permissionId" WHERE pm.product = 'billing') x
JOIN "products" p ON p."key" = 'billing'
ON CONFLICT ("organizationId", "userId", "productId") DO NOTHING;
