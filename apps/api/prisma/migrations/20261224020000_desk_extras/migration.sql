ALTER TABLE "desk_tickets" ADD COLUMN "mergedIntoId" UUID;
CREATE TABLE "desk_settings" (
  "organizationId" UUID NOT NULL, "autoAssign" BOOLEAN NOT NULL DEFAULT false, "csatEnabled" BOOLEAN NOT NULL DEFAULT false,
  "businessHoursOnly" BOOLEAN NOT NULL DEFAULT false, "businessDays" INTEGER[] NOT NULL, "startMinute" INTEGER NOT NULL DEFAULT 540, "endMinute" INTEGER NOT NULL DEFAULT 1080,
  CONSTRAINT "desk_settings_pkey" PRIMARY KEY ("organizationId"),
  CONSTRAINT "desk_settings_window" CHECK ("startMinute" >= 0 AND "endMinute" <= 1440 AND "startMinute" < "endMinute")
);
CREATE TABLE "desk_attachments" (
  "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "ticketId" UUID NOT NULL, "storageKey" TEXT NOT NULL, "name" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL, "sizeBytes" INTEGER NOT NULL, "uploadedById" UUID, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "desk_attachments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "desk_attachments_ticketId_idx" ON "desk_attachments"("ticketId");
CREATE TABLE "desk_csat" (
  "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "ticketId" UUID NOT NULL, "tokenHash" TEXT NOT NULL, "rating" INTEGER, "comment" TEXT,
  "ratedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "desk_csat_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "desk_csat_rating" CHECK ("rating" IS NULL OR "rating" BETWEEN 1 AND 5)
);
CREATE UNIQUE INDEX "desk_csat_ticketId_key" ON "desk_csat"("ticketId");
CREATE UNIQUE INDEX "desk_csat_tokenHash_key" ON "desk_csat"("tokenHash");
CREATE INDEX "desk_csat_organizationId_idx" ON "desk_csat"("organizationId");
