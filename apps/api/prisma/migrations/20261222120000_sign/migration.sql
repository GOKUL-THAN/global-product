-- CreateTable
CREATE TABLE "sign_documents" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "templateId" UUID,
    "currentVersion" UUID,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "sign_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sign_document_versions" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "versionNo" INTEGER NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "checksum" TEXT,
    "uploadedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sign_document_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sign_templates" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sign_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sign_signature_requests" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "sendAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sign_signature_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sign_signatures" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "signatoryEmail" TEXT NOT NULL,
    "signatoryName" TEXT,
    "role" TEXT NOT NULL DEFAULT 'SIGNER',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "signedAt" TIMESTAMP(3),
    "signatureType" TEXT NOT NULL DEFAULT 'DRAWN',
    "signatureData" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "order" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "sign_signatures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sign_signature_events" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "signatureId" UUID,
    "action" TEXT NOT NULL,
    "meta" JSON,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sign_signature_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sign_sequences" (
    "organizationId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "next" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "sign_sequences_pkey" PRIMARY KEY ("organizationId","key")
);

-- AddForeignKey
ALTER TABLE "sign_documents" ADD CONSTRAINT "sign_documents_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "sign_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sign_document_versions" ADD CONSTRAINT "sign_document_versions_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "sign_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sign_signature_requests" ADD CONSTRAINT "sign_signature_requests_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "sign_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sign_signatures" ADD CONSTRAINT "sign_signatures_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "sign_signature_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sign_signature_events" ADD CONSTRAINT "sign_signature_events_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "sign_signature_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "sign_signature_events" ADD CONSTRAINT "sign_signature_events_signatureId_fkey" FOREIGN KEY ("signatureId") REFERENCES "sign_signatures"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Indexes
CREATE INDEX "sign_documents_organizationId_status_idx" ON "sign_documents"("organizationId", "status");
CREATE INDEX "sign_documents_organizationId_createdAt_idx" ON "sign_documents"("organizationId", "createdAt");
CREATE INDEX "sign_document_versions_organizationId_documentId_idx" ON "sign_document_versions"("organizationId", "documentId");
CREATE UNIQUE INDEX "sign_document_versions_documentId_versionNo_key" ON "sign_document_versions"("documentId", "versionNo");
CREATE INDEX "sign_templates_organizationId_isDefault_idx" ON "sign_templates"("organizationId", "isDefault");
CREATE UNIQUE INDEX "sign_templates_organizationId_name_key" ON "sign_templates"("organizationId", "name");
CREATE INDEX "sign_signature_requests_organizationId_documentId_idx" ON "sign_signature_requests"("organizationId", "documentId");
CREATE INDEX "sign_signature_requests_organizationId_status_idx" ON "sign_signature_requests"("organizationId", "status");
CREATE INDEX "sign_signatures_organizationId_requestId_idx" ON "sign_signatures"("organizationId", "requestId");
CREATE INDEX "sign_signatures_organizationId_signatoryEmail_idx" ON "sign_signatures"("organizationId", "signatoryEmail");
CREATE INDEX "sign_signature_events_organizationId_requestId_idx" ON "sign_signature_events"("organizationId", "requestId");
CREATE INDEX "sign_signature_events_organizationId_createdAt_idx" ON "sign_signature_events"("organizationId", "createdAt");
