-- CreateTable
CREATE TABLE "compliance_policies" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMP(3),
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compliance_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compliance_policy_versions" (
    "policyId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "publishedById" UUID NOT NULL,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "compliance_policy_versions_pkey" PRIMARY KEY ("policyId","version")
);

-- CreateTable
CREATE TABLE "compliance_policy_acks" (
    "policyId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "userId" UUID NOT NULL,
    "acknowledgedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "compliance_policy_acks_pkey" PRIMARY KEY ("policyId","version","userId")
);

-- CreateTable
CREATE TABLE "compliance_risks" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "category" TEXT NOT NULL,
    "likelihood" INTEGER NOT NULL,
    "impact" INTEGER NOT NULL,
    "treatment" TEXT NOT NULL DEFAULT 'MITIGATE',
    "mitigation" TEXT NOT NULL DEFAULT '',
    "ownerId" UUID,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "reviewDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compliance_risks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compliance_incidents" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "personalData" BOOLEAN NOT NULL DEFAULT false,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "reportedById" UUID NOT NULL,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compliance_incidents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compliance_incident_updates" (
    "id" UUID NOT NULL,
    "incidentId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "compliance_incident_updates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compliance_privacy_requests" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "requesterName" TEXT NOT NULL,
    "requesterEmail" TEXT NOT NULL,
    "details" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "receivedOn" DATE NOT NULL,
    "dueDate" DATE NOT NULL,
    "resolution" TEXT,
    "closedAt" TIMESTAMP(3),
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "compliance_privacy_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "compliance_policies_organizationId_title_key" ON "compliance_policies"("organizationId", "title");

-- CreateIndex
CREATE INDEX "compliance_risks_organizationId_status_idx" ON "compliance_risks"("organizationId", "status");

-- CreateIndex
CREATE INDEX "compliance_incidents_organizationId_status_idx" ON "compliance_incidents"("organizationId", "status");

-- CreateIndex
CREATE INDEX "compliance_incident_updates_incidentId_idx" ON "compliance_incident_updates"("incidentId");

-- CreateIndex
CREATE INDEX "compliance_privacy_requests_organizationId_status_idx" ON "compliance_privacy_requests"("organizationId", "status");

-- AddForeignKey
ALTER TABLE "compliance_policies" ADD CONSTRAINT "compliance_policies_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compliance_policy_versions" ADD CONSTRAINT "compliance_policy_versions_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "compliance_policies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compliance_policy_acks" ADD CONSTRAINT "compliance_policy_acks_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "compliance_policies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compliance_risks" ADD CONSTRAINT "compliance_risks_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compliance_incidents" ADD CONSTRAINT "compliance_incidents_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compliance_incident_updates" ADD CONSTRAINT "compliance_incident_updates_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "compliance_incidents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compliance_privacy_requests" ADD CONSTRAINT "compliance_privacy_requests_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Value checks the application also enforces.
ALTER TABLE "compliance_risks" ADD CONSTRAINT "compliance_risks_scale" CHECK ("likelihood" BETWEEN 1 AND 5 AND "impact" BETWEEN 1 AND 5);

-- New permission for organization administrators, including existing organizations.
INSERT INTO "permissions" ("id", "key", "product", "description")
VALUES (gen_random_uuid(), 'admin.compliance.manage', 'admin', '') ON CONFLICT ("key") DO NOTHING;
INSERT INTO "role_permissions" ("roleId", "permissionId")
SELECT r."id", p."id" FROM "roles" r CROSS JOIN "permissions" p
WHERE r."isSystem" AND r."key" = 'ORG_ADMIN' AND p."key" = 'admin.compliance.manage' ON CONFLICT DO NOTHING;
