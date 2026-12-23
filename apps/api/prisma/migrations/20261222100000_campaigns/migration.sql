-- CreateTable
CREATE TABLE "campaign_campaigns" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "fromName" TEXT NOT NULL,
    "fromEmail" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "type" TEXT NOT NULL DEFAULT 'EMAIL',
    "templateId" UUID,
    "segmentId" UUID,
    "scheduledAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "sentCount" INTEGER NOT NULL DEFAULT 0,
    "openCount" INTEGER NOT NULL DEFAULT 0,
    "clickCount" INTEGER NOT NULL DEFAULT 0,
    "bounceCount" INTEGER NOT NULL DEFAULT 0,
    "unsubscribeCount" INTEGER NOT NULL DEFAULT 0,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "campaign_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_templates" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "htmlBody" TEXT NOT NULL,
    "textBody" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "campaign_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_segments" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "conditions" JSON NOT NULL,
    "memberCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "campaign_segments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_segment_members" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "segmentId" UUID NOT NULL,
    "contactId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "campaign_segment_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_sends" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "contactId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "campaign_sends_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_events" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "sendId" UUID,
    "contactId" UUID,
    "type" TEXT NOT NULL,
    "metadata" JSON,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "campaign_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_sequences" (
    "organizationId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "next" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "campaign_sequences_pkey" PRIMARY KEY ("organizationId","key")
);

-- AddForeignKey
ALTER TABLE "campaign_campaigns" ADD CONSTRAINT "campaign_campaigns_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "campaign_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "campaign_campaigns" ADD CONSTRAINT "campaign_campaigns_segmentId_fkey" FOREIGN KEY ("segmentId") REFERENCES "campaign_segments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "campaign_segment_members" ADD CONSTRAINT "campaign_segment_members_segmentId_fkey" FOREIGN KEY ("segmentId") REFERENCES "campaign_segments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "campaign_segment_members" ADD CONSTRAINT "campaign_segment_members_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "crm_contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "campaign_sends" ADD CONSTRAINT "campaign_sends_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaign_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "campaign_sends" ADD CONSTRAINT "campaign_sends_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "crm_contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "campaign_events" ADD CONSTRAINT "campaign_events_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaign_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "campaign_events" ADD CONSTRAINT "campaign_events_sendId_fkey" FOREIGN KEY ("sendId") REFERENCES "campaign_sends"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "campaign_events" ADD CONSTRAINT "campaign_events_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "crm_contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Indexes
CREATE INDEX "campaign_campaigns_organizationId_status_idx" ON "campaign_campaigns"("organizationId", "status");
CREATE INDEX "campaign_campaigns_organizationId_createdAt_idx" ON "campaign_campaigns"("organizationId", "createdAt");
CREATE INDEX "campaign_templates_organizationId_isDefault_idx" ON "campaign_templates"("organizationId", "isDefault");
CREATE UNIQUE INDEX "campaign_templates_organizationId_name_key" ON "campaign_templates"("organizationId", "name");
CREATE INDEX "campaign_segments_organizationId_idx" ON "campaign_segments"("organizationId");
CREATE INDEX "campaign_segment_members_organizationId_idx" ON "campaign_segment_members"("organizationId");
CREATE UNIQUE INDEX "campaign_segment_members_segmentId_contactId_key" ON "campaign_segment_members"("segmentId", "contactId");
CREATE INDEX "campaign_segment_members_contactId_idx" ON "campaign_segment_members"("contactId");
CREATE INDEX "campaign_sends_organizationId_campaignId_idx" ON "campaign_sends"("organizationId", "campaignId");
CREATE INDEX "campaign_sends_organizationId_contactId_idx" ON "campaign_sends"("organizationId", "contactId");
CREATE INDEX "campaign_sends_organizationId_status_idx" ON "campaign_sends"("organizationId", "status");
CREATE INDEX "campaign_events_organizationId_campaignId_type_idx" ON "campaign_events"("organizationId", "campaignId", "type");
CREATE INDEX "campaign_events_organizationId_createdAt_idx" ON "campaign_events"("organizationId", "createdAt");
