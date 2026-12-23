CREATE TABLE "creator_apps" (
    "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "name" TEXT NOT NULL, "description" TEXT, "orgAccess" TEXT NOT NULL DEFAULT 'NONE',
    "ownerId" UUID NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "creator_apps_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "creator_apps_access_check" CHECK ("orgAccess" IN ('NONE','VIEW','EDIT'))
);
CREATE TABLE "creator_members" (
    "appId" UUID NOT NULL, "userId" UUID NOT NULL, "level" TEXT NOT NULL,
    CONSTRAINT "creator_members_pkey" PRIMARY KEY ("appId","userId"),
    CONSTRAINT "creator_members_level_check" CHECK ("level" IN ('VIEW','EDIT','MANAGE'))
);
CREATE TABLE "creator_tables" (
    "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "appId" UUID NOT NULL, "name" TEXT NOT NULL, "fields" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "creator_tables_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "creator_records" (
    "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "tableId" UUID NOT NULL, "data" JSONB NOT NULL, "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" UUID NOT NULL, "updatedById" UUID NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "creator_records_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "creator_apps_organizationId_idx" ON "creator_apps"("organizationId");
CREATE UNIQUE INDEX "creator_tables_appId_name_key" ON "creator_tables"("appId", "name");
CREATE INDEX "creator_records_tableId_createdAt_idx" ON "creator_records"("tableId", "createdAt");
ALTER TABLE "creator_members" ADD CONSTRAINT "creator_members_appId_fkey" FOREIGN KEY ("appId") REFERENCES "creator_apps"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "creator_tables" ADD CONSTRAINT "creator_tables_appId_fkey" FOREIGN KEY ("appId") REFERENCES "creator_apps"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "creator_records" ADD CONSTRAINT "creator_records_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "creator_tables"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Employees can open apps shared with them. They still see nothing until an app is shared.
INSERT INTO "role_permissions" ("roleId", "permissionId")
SELECT r.id, p.id FROM "roles" r, "permissions" p WHERE r."key" = 'EMPLOYEE' AND r."isSystem" AND p."key" = 'creator.read'
ON CONFLICT DO NOTHING;
INSERT INTO "product_access" ("id", "organizationId", "userId", "productId", "createdAt")
SELECT gen_random_uuid(), ur."organizationId", ur."userId", p.id, now()
FROM (SELECT DISTINCT ur."organizationId", ur."userId" FROM "user_roles" ur JOIN "roles" r ON r.id = ur."roleId" WHERE r."key" = 'EMPLOYEE' AND r."isSystem") ur
JOIN "products" p ON p."key" = 'creator'
ON CONFLICT ("organizationId", "userId", "productId") DO NOTHING;
