CREATE TABLE "ai_conversations" (
    "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "userId" UUID NOT NULL, "title" TEXT NOT NULL, "system" TEXT NOT NULL, "tools" JSONB NOT NULL,
    "accessKey" TEXT NOT NULL, "messages" JSONB NOT NULL, "pending" JSONB, "busyUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ai_conversations_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ai_conversations_organizationId_userId_updatedAt_idx" ON "ai_conversations"("organizationId", "userId", "updatedAt");

INSERT INTO "products" ("id", "key", "name", "description", "isActive") VALUES
  (gen_random_uuid(), 'ai', 'GMT AI', 'Assistant for your business data', true)
ON CONFLICT ("key") DO NOTHING;
INSERT INTO "permissions" ("id", "key", "product")
SELECT gen_random_uuid(), 'ai.' || a, 'ai' FROM unnest(ARRAY['read','write','admin']) a ON CONFLICT ("key") DO NOTHING;
INSERT INTO "role_permissions" ("roleId", "permissionId")
SELECT r.id, p.id FROM "roles" r JOIN (VALUES ('ORG_ADMIN','admin'), ('BUSINESS_OWNER','admin'), ('MANAGER','write')) g(role, level) ON r."key" = g.role AND r."isSystem"
JOIN "permissions" p ON p."key" = 'ai.read' OR p."key" = 'ai.write' OR (p."key" = 'ai.admin' AND g.level = 'admin')
ON CONFLICT DO NOTHING;
INSERT INTO "subscriptions" ("id", "organizationId", "productId", "plan", "status", "seats", "startedAt", "createdAt", "updatedAt")
SELECT gen_random_uuid(), o.id, p.id, 'TRIAL', 'ACTIVE', 10, now(), now(), now() FROM "organizations" o CROSS JOIN "products" p WHERE p."key" = 'ai'
ON CONFLICT ("organizationId", "productId") DO NOTHING;
INSERT INTO "product_access" ("id", "organizationId", "userId", "productId", "createdAt")
SELECT gen_random_uuid(), x."organizationId", x."userId", p.id, now()
FROM (SELECT DISTINCT ur."organizationId", ur."userId" FROM "user_roles" ur
      JOIN "role_permissions" rp ON rp."roleId" = ur."roleId" JOIN "permissions" pm ON pm.id = rp."permissionId" WHERE pm.product = 'ai') x
JOIN "products" p ON p."key" = 'ai'
ON CONFLICT ("organizationId", "userId", "productId") DO NOTHING;

-- Other system roles may be given the assistant by an administrator; nobody gets it automatically.
INSERT INTO "role_permissions" ("roleId", "permissionId")
SELECT r.id, p.id FROM "roles" r, "permissions" p WHERE r."key" IN ('DEPARTMENT_HEAD','EMPLOYEE','SALES_EXECUTIVE','ACCOUNTANT','HR_MANAGER','SUPPORT_AGENT') AND r."isSystem" AND p."key" = 'ai.read'
ON CONFLICT DO NOTHING;
