-- Step 1 item 10: legal entities, exchange rates, tax codes. Needs accountant review before use.

-- AlterTable
ALTER TABLE "books_invoices" ADD COLUMN     "legalEntityId" UUID,
ADD COLUMN     "otherTaxPaise" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "taxRegime" TEXT NOT NULL DEFAULT 'IN_GST';

-- AlterTable
ALTER TABLE "books_invoice_lines" ADD COLUMN     "taxBreakdown" JSONB,
ADD COLUMN     "taxCode" TEXT,
ADD COLUMN     "taxRateBps" INTEGER;

-- AlterTable
ALTER TABLE "books_bills" ADD COLUMN     "legalEntityId" UUID,
ADD COLUMN     "otherTaxPaise" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "taxRegime" TEXT NOT NULL DEFAULT 'IN_GST';

-- AlterTable
ALTER TABLE "books_bill_lines" ADD COLUMN     "taxBreakdown" JSONB,
ADD COLUMN     "taxCode" TEXT,
ADD COLUMN     "taxRateBps" INTEGER;

-- AlterTable
ALTER TABLE "books_journal_entries" ADD COLUMN     "legalEntityId" UUID;

-- AlterTable
ALTER TABLE "books_notes" ADD COLUMN     "legalEntityId" UUID,
ADD COLUMN     "otherTaxPaise" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "taxRegime" TEXT NOT NULL DEFAULT 'IN_GST';

-- AlterTable
ALTER TABLE "books_note_lines" ADD COLUMN     "taxBreakdown" JSONB,
ADD COLUMN     "taxCode" TEXT,
ADD COLUMN     "taxRateBps" INTEGER;

-- AlterTable
ALTER TABLE "crm_quotes" ADD COLUMN     "legalEntityId" UUID,
ADD COLUMN     "otherTaxPaise" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "taxRegime" TEXT NOT NULL DEFAULT 'IN_GST';

-- AlterTable
ALTER TABLE "crm_quote_lines" ADD COLUMN     "taxBreakdown" JSONB,
ADD COLUMN     "taxCode" TEXT,
ADD COLUMN     "taxRateBps" INTEGER;

-- CreateTable
CREATE TABLE "books_legal_entities" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'IN',
    "baseCurrency" TEXT NOT NULL DEFAULT 'INR',
    "taxRegime" TEXT NOT NULL DEFAULT 'IN_GST',
    "taxNumber" TEXT,
    "regionCode" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "books_legal_entities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books_exchange_rates" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "legalEntityId" UUID NOT NULL,
    "currency" TEXT NOT NULL,
    "rateDate" DATE NOT NULL,
    "rate" DECIMAL(18,6) NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "books_exchange_rates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books_tax_codes" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "legalEntityId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rateBps" INTEGER NOT NULL,
    "components" JSONB NOT NULL DEFAULT '[]',
    "effectiveFrom" DATE NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "books_tax_codes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "books_legal_entities_organizationId_idx" ON "books_legal_entities"("organizationId");

-- CreateIndex
CREATE INDEX "books_exchange_rates_organizationId_currency_rateDate_idx" ON "books_exchange_rates"("organizationId", "currency", "rateDate");

-- CreateIndex
CREATE UNIQUE INDEX "books_exchange_rates_legalEntityId_currency_rateDate_key" ON "books_exchange_rates"("legalEntityId", "currency", "rateDate");

-- CreateIndex
CREATE INDEX "books_tax_codes_organizationId_code_idx" ON "books_tax_codes"("organizationId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "books_tax_codes_legalEntityId_code_effectiveFrom_key" ON "books_tax_codes"("legalEntityId", "code", "effectiveFrom");



CREATE UNIQUE INDEX "books_legal_entities_one_primary" ON "books_legal_entities"("organizationId") WHERE "isPrimary";
ALTER TABLE "books_exchange_rates" ADD CONSTRAINT "books_exchange_rates_positive" CHECK ("rate" > 0);
ALTER TABLE "books_tax_codes" ADD CONSTRAINT "books_tax_codes_rate" CHECK ("rateBps" >= 0);

-- One primary entity for every existing organization. Journals are not touched: a null legalEntityId means primary.
INSERT INTO "books_legal_entities" ("id", "organizationId", "name", "isPrimary", "updatedAt")
SELECT gen_random_uuid(), "id", "name", true, CURRENT_TIMESTAMP FROM "organizations";

-- The two total checks learn about the other tax. Existing rows have otherTaxPaise = 0, so their result is unchanged.
ALTER TABLE "books_notes" DROP CONSTRAINT "books_note_kind";
ALTER TABLE "books_notes" ADD CONSTRAINT "books_note_kind" CHECK ("kind" IN ('CREDIT','DEBIT') AND "status" IN ('ISSUED','VOID')
  AND (("kind" = 'CREDIT' AND "invoiceId" IS NOT NULL AND "billId" IS NULL) OR ("kind" = 'DEBIT' AND "billId" IS NOT NULL AND "invoiceId" IS NULL))
  AND "totalPaise" > 0 AND "totalPaise" = "subtotalPaise" + "cgstPaise" + "sgstPaise" + "igstPaise" + "cessPaise" + "otherTaxPaise");
ALTER TABLE "crm_quotes" DROP CONSTRAINT "crm_quotes_total_chk";
ALTER TABLE "crm_quotes" ADD CONSTRAINT "crm_quotes_total_chk" CHECK ("totalPaise" = "subtotalPaise" + "cgstPaise" + "sgstPaise" + "igstPaise" + "otherTaxPaise");
