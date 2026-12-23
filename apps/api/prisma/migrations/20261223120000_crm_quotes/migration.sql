CREATE TABLE "crm_quotes" (
    "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "number" TEXT NOT NULL, "dealId" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT', "title" TEXT NOT NULL, "validUntil" DATE NOT NULL, "stateCode" TEXT,
    "intraState" BOOLEAN NOT NULL DEFAULT true, "notes" TEXT,
    "subtotalPaise" BIGINT NOT NULL DEFAULT 0, "cgstPaise" BIGINT NOT NULL DEFAULT 0, "sgstPaise" BIGINT NOT NULL DEFAULT 0, "igstPaise" BIGINT NOT NULL DEFAULT 0, "totalPaise" BIGINT NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMP(3), "decidedAt" TIMESTAMP(3), "decisionNote" TEXT, "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "crm_quotes_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "crm_quote_lines" (
    "id" UUID NOT NULL, "quoteId" UUID NOT NULL, "position" INTEGER NOT NULL, "description" TEXT NOT NULL, "hsn" TEXT,
    "quantity" DOUBLE PRECISION NOT NULL, "ratePaise" BIGINT NOT NULL, "gstRate" INTEGER NOT NULL, "taxablePaise" BIGINT NOT NULL, "taxPaise" BIGINT NOT NULL,
    CONSTRAINT "crm_quote_lines_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "crm_sequences" ("organizationId" UUID NOT NULL, "key" TEXT NOT NULL, "next" INTEGER NOT NULL DEFAULT 1, CONSTRAINT "crm_sequences_pkey" PRIMARY KEY ("organizationId","key"));
CREATE UNIQUE INDEX "crm_quotes_organizationId_number_key" ON "crm_quotes"("organizationId", "number");
CREATE INDEX "crm_quotes_organizationId_dealId_idx" ON "crm_quotes"("organizationId", "dealId");
CREATE INDEX "crm_quotes_organizationId_status_idx" ON "crm_quotes"("organizationId", "status");
CREATE INDEX "crm_quote_lines_quoteId_idx" ON "crm_quote_lines"("quoteId");
ALTER TABLE "crm_quote_lines" ADD CONSTRAINT "crm_quote_lines_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "crm_quotes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "crm_quotes" ADD CONSTRAINT "crm_quotes_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "crm_deals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "crm_quotes" ADD CONSTRAINT "crm_quotes_status_chk" CHECK ("status" IN ('DRAFT','SENT','ACCEPTED','REJECTED','SUPERSEDED'));
ALTER TABLE "crm_quotes" ADD CONSTRAINT "crm_quotes_total_chk" CHECK ("totalPaise" = "subtotalPaise" + "cgstPaise" + "sgstPaise" + "igstPaise");
ALTER TABLE "crm_quote_lines" ADD CONSTRAINT "crm_quote_lines_qty_chk" CHECK ("quantity" > 0 AND "ratePaise" >= 0 AND "gstRate" BETWEEN 0 AND 40);
-- At most one accepted quote per deal.
CREATE UNIQUE INDEX "crm_quotes_one_accepted_per_deal" ON "crm_quotes"("dealId") WHERE "status" = 'ACCEPTED';
