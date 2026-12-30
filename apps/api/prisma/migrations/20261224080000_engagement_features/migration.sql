-- AlterTable
ALTER TABLE "crm_contacts" ADD COLUMN     "emailBouncedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "campaign_campaigns" ADD COLUMN     "followUpAudience" TEXT,
ADD COLUMN     "followUpDays" INTEGER,
ADD COLUMN     "followUpOfId" UUID,
ADD COLUMN     "subjectB" TEXT;

-- AlterTable
ALTER TABLE "campaign_sends" ADD COLUMN     "clickedAt" TIMESTAMP(3),
ADD COLUMN     "openedAt" TIMESTAMP(3),
ADD COLUMN     "variant" TEXT;

-- AlterTable
ALTER TABLE "form_definitions" ADD COLUMN     "captcha" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "flow_runs" ADD COLUMN     "step" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "desk_settings" ADD COLUMN     "inboundKeyHash" TEXT,
ADD COLUMN     "widgetEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "widgetKey" TEXT;

-- CreateTable
CREATE TABLE "desk_chat_sessions" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "ticketId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "desk_chat_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rec_offers" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "designation" TEXT NOT NULL,
    "monthlyPaise" BIGINT NOT NULL,
    "joinDate" DATE NOT NULL,
    "expiresOn" DATE NOT NULL,
    "message" TEXT,
    "tokenHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SENT',
    "respondedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rec_offers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "desk_chat_sessions_tokenHash_key" ON "desk_chat_sessions"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "rec_offers_applicationId_key" ON "rec_offers"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "rec_offers_tokenHash_key" ON "rec_offers"("tokenHash");

-- CreateIndex
CREATE INDEX "rec_offers_organizationId_idx" ON "rec_offers"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "desk_settings_inboundKeyHash_key" ON "desk_settings"("inboundKeyHash");

-- CreateIndex
CREATE UNIQUE INDEX "desk_settings_widgetKey_key" ON "desk_settings"("widgetKey");

