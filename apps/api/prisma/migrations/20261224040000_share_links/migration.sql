CREATE TABLE "share_links" (
  "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "kind" TEXT NOT NULL, "targetId" UUID NOT NULL, "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL, "revokedAt" TIMESTAMP(3), "createdById" UUID, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "share_links_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "share_link_kind" CHECK ("kind" IN ('QUOTE','FILE'))
);
CREATE UNIQUE INDEX "share_links_tokenHash_key" ON "share_links"("tokenHash");
CREATE INDEX "share_links_organizationId_kind_targetId_idx" ON "share_links"("organizationId", "kind", "targetId");
