-- Language and time zone, per organization and per person. Null means: fall back (person, then organization, then device or server default).
ALTER TABLE "users" ADD COLUMN "locale" TEXT, ADD COLUMN "timeZone" TEXT;
ALTER TABLE "organizations" ADD COLUMN "locale" TEXT, ADD COLUMN "timeZone" TEXT;
