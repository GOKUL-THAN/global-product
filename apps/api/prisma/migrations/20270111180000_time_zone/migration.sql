-- Step 1 item 2: time zone preference (English only, no locale).

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "timeZone" TEXT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "timeZone" TEXT;

-- Keep the zone already chosen for analytics
UPDATE "organizations" o SET "timeZone" = a."timeZone" FROM "analytics_settings" a WHERE a."organizationId" = o."id";
