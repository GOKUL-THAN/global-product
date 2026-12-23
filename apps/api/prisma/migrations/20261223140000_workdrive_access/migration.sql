-- Folder visibility: share records now restrict access.
ALTER TABLE "wd_folders" ADD COLUMN "visibility" TEXT;

-- Folders created before this change were visible to the whole organization; keep them that way.
UPDATE "wd_folders" SET "visibility" = 'ORGANIZATION' WHERE "parentId" IS NULL;

ALTER TABLE "wd_folders" ADD CONSTRAINT "wd_folders_visibility_check"
  CHECK ("visibility" IS NULL OR "visibility" IN ('PRIVATE', 'ORGANIZATION'));

-- The folder creator was never recorded on the row; recover it from the audit log.
UPDATE "wd_folders" f SET "createdById" = a."userId"
FROM "audit_logs" a
WHERE f."createdById" IS NULL AND a."action" = 'workdrive.folder.created'
  AND a."entityId" = f."id"::text AND a."organizationId" = f."organizationId";
