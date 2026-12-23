CREATE TABLE "mail_messages" (
    "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "senderId" UUID NOT NULL, "subject" TEXT NOT NULL, "body" TEXT NOT NULL,
    "to" TEXT[], "cc" TEXT[], "bcc" TEXT[], "threadId" UUID NOT NULL, "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "mail_messages_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "mail_entries" (
    "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "userId" UUID NOT NULL, "messageId" UUID NOT NULL, "inbound" BOOLEAN NOT NULL,
    "folder" TEXT NOT NULL, "isRead" BOOLEAN NOT NULL DEFAULT false, "isStarred" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "mail_entries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "mail_entries_folder_check" CHECK ("folder" IN ('INBOX','SENT','DRAFTS','ARCHIVE','TRASH'))
);
CREATE TABLE "mail_deliveries" (
    "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "messageId" UUID NOT NULL, "email" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING', "error" TEXT, "attemptedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "mail_deliveries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "mail_deliveries_status_check" CHECK ("status" IN ('PENDING','SENDING','SENT','FAILED'))
);
CREATE INDEX "mail_messages_organizationId_senderId_idx" ON "mail_messages"("organizationId", "senderId");
CREATE UNIQUE INDEX "mail_entries_messageId_userId_inbound_key" ON "mail_entries"("messageId", "userId", "inbound");
CREATE INDEX "mail_entries_organizationId_userId_folder_createdAt_idx" ON "mail_entries"("organizationId", "userId", "folder", "createdAt");
CREATE UNIQUE INDEX "mail_deliveries_messageId_email_key" ON "mail_deliveries"("messageId", "email");
ALTER TABLE "mail_entries" ADD CONSTRAINT "mail_entries_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "mail_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "mail_deliveries" ADD CONSTRAINT "mail_deliveries_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "mail_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Every system role may read and write mail once an administrator has given the person the Mail product.
INSERT INTO "role_permissions" ("roleId", "permissionId")
SELECT r.id, p.id FROM "roles" r, "permissions" p
WHERE r."isSystem" AND r."key" IN ('DEPARTMENT_HEAD','EMPLOYEE','ACCOUNTANT','HR_MANAGER','SUPPORT_AGENT') AND p."key" IN ('mail.read','mail.write')
ON CONFLICT DO NOTHING;
