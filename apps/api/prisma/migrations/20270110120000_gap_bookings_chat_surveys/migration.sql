-- CreateTable
CREATE TABLE "booking_services" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "staffIds" TEXT[],
    "weekdays" INTEGER[],
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "utcOffsetMinutes" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "publicToken" TEXT NOT NULL,

    CONSTRAINT "booking_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bookings" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "serviceId" UUID NOT NULL,
    "staffId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "notes" TEXT,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'BOOKED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_channels" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "isPrivate" BOOLEAN NOT NULL DEFAULT false,
    "isDirect" BOOLEAN NOT NULL DEFAULT false,
    "memberIds" TEXT[],
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_channels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_messages" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "channelId" UUID NOT NULL,
    "senderId" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_reads" (
    "channelId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "chat_reads_pkey" PRIMARY KEY ("channelId","userId")
);

-- CreateTable
CREATE TABLE "surveys" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "questions" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "publicToken" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "surveys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "survey_responses" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "surveyId" UUID NOT NULL,
    "answers" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "survey_responses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "booking_services_publicToken_key" ON "booking_services"("publicToken");

-- CreateIndex
CREATE INDEX "booking_services_organizationId_idx" ON "booking_services"("organizationId");

-- CreateIndex
CREATE INDEX "bookings_organizationId_startAt_idx" ON "bookings"("organizationId", "startAt");

-- CreateIndex
CREATE UNIQUE INDEX "chat_channels_organizationId_name_key" ON "chat_channels"("organizationId", "name");

-- CreateIndex
CREATE INDEX "chat_messages_channelId_createdAt_idx" ON "chat_messages"("channelId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "surveys_publicToken_key" ON "surveys"("publicToken");

-- CreateIndex
CREATE INDEX "surveys_organizationId_idx" ON "surveys"("organizationId");

-- CreateIndex
CREATE INDEX "survey_responses_surveyId_createdAt_idx" ON "survey_responses"("surveyId", "createdAt");

-- Backfill: give organizations that already exist the three new apps.
INSERT INTO "products" ("id", "key", "name", "description") VALUES
  (gen_random_uuid(), 'bookings', 'Global Bookings', 'Appointment scheduling'),
  (gen_random_uuid(), 'chat', 'Global Chat', 'Team messaging'),
  (gen_random_uuid(), 'surveys', 'Global Surveys', 'Surveys and feedback')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "permissions" ("id", "key", "product")
SELECT gen_random_uuid(), k || '.' || a, k FROM unnest(ARRAY['bookings','chat','surveys']) k, unnest(ARRAY['read','write','admin']) a
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "role_permissions" ("roleId", "permissionId")
SELECT r."id", p."id" FROM "roles" r JOIN "permissions" p ON p."product" IN ('bookings','chat','surveys')
WHERE r."isSystem" AND r."organizationId" IS NOT NULL AND (
  r."key" = 'ORG_ADMIN'
  OR (p."key" NOT LIKE '%.admin' AND (
       r."key" IN ('BUSINESS_OWNER','MANAGER','SALES_EXECUTIVE','DEPARTMENT_HEAD')
    OR (p."product" = 'chat' AND r."key" IN ('EMPLOYEE','ACCOUNTANT','HR_MANAGER','SUPPORT_AGENT'))
    OR (p."product" = 'surveys' AND r."key" = 'HR_MANAGER')
    OR (p."product" = 'bookings' AND r."key" = 'SUPPORT_AGENT'))))
ON CONFLICT DO NOTHING;

INSERT INTO "subscriptions" ("id", "organizationId", "productId", "plan", "updatedAt")
SELECT gen_random_uuid(), o."id", p."id", 'TRIAL', now() FROM "organizations" o, "products" p WHERE p."key" IN ('bookings','chat','surveys')
ON CONFLICT DO NOTHING;

-- Only organization admins are given the apps; they can grant them to others.
INSERT INTO "product_access" ("id", "organizationId", "userId", "productId")
SELECT DISTINCT ON (ur."organizationId", ur."userId", p."id") gen_random_uuid(), ur."organizationId", ur."userId", p."id"
FROM "user_roles" ur JOIN "roles" r ON r."id" = ur."roleId" AND r."key" = 'ORG_ADMIN', "products" p
WHERE p."key" IN ('bookings','chat','surveys')
ON CONFLICT DO NOTHING;
