-- CreateTable
CREATE TABLE "wd_folders" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "parentId" UUID,
    "name" TEXT NOT NULL,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wd_folders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wd_files" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "folderId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "currentVersion" UUID,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wd_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wd_file_versions" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "fileId" UUID NOT NULL,
    "versionNo" INTEGER NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "checksum" TEXT,
    "uploadedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wd_file_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wd_shares" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "fileId" UUID,
    "folderId" UUID,
    "sharedWithId" UUID NOT NULL,
    "sharedById" UUID,
    "role" TEXT NOT NULL DEFAULT 'VIEWER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wd_shares_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wd_activity" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "fileId" UUID,
    "userId" UUID,
    "action" TEXT NOT NULL,
    "meta" JSON,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wd_activity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wd_sequences" (
    "organizationId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "next" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "wd_sequences_pkey" PRIMARY KEY ("organizationId","key")
);

-- AddForeignKey
ALTER TABLE "wd_folders" ADD CONSTRAINT "wd_folders_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "wd_folders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wd_files" ADD CONSTRAINT "wd_files_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "wd_folders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wd_file_versions" ADD CONSTRAINT "wd_file_versions_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "wd_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wd_shares" ADD CONSTRAINT "wd_shares_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "wd_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "wd_shares" ADD CONSTRAINT "wd_shares_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "wd_folders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wd_activity" ADD CONSTRAINT "wd_activity_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "wd_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Indexes
CREATE INDEX "wd_folders_organizationId_parentId_idx" ON "wd_folders"("organizationId", "parentId");
CREATE UNIQUE INDEX "wd_folders_organizationId_name_parentId_key" ON "wd_folders"("organizationId", "name", "parentId");
CREATE INDEX "wd_files_organizationId_folderId_idx" ON "wd_files"("organizationId", "folderId");
CREATE INDEX "wd_files_organizationId_name_idx" ON "wd_files"("organizationId", "name");
CREATE INDEX "wd_file_versions_organizationId_fileId_idx" ON "wd_file_versions"("organizationId", "fileId");
CREATE UNIQUE INDEX "wd_file_versions_fileId_versionNo_key" ON "wd_file_versions"("fileId", "versionNo");
CREATE INDEX "wd_shares_organizationId_fileId_idx" ON "wd_shares"("organizationId", "fileId");
CREATE INDEX "wd_shares_organizationId_folderId_idx" ON "wd_shares"("organizationId", "folderId");
CREATE INDEX "wd_shares_organizationId_sharedWithId_idx" ON "wd_shares"("organizationId", "sharedWithId");
CREATE INDEX "wd_activity_organizationId_fileId_idx" ON "wd_activity"("organizationId", "fileId");
CREATE INDEX "wd_activity_organizationId_createdAt_idx" ON "wd_activity"("organizationId", "createdAt");
