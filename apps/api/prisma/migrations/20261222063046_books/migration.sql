-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "stateCode" TEXT;

-- CreateTable
CREATE TABLE "books_accounts" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "systemKey" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "books_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books_parties" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "gstin" TEXT,
    "stateCode" TEXT,
    "address" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "books_parties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books_invoices" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "number" TEXT,
    "customerId" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "issueDate" DATE NOT NULL,
    "dueDate" DATE NOT NULL,
    "placeOfSupply" TEXT NOT NULL,
    "subtotalPaise" BIGINT NOT NULL DEFAULT 0,
    "cgstPaise" BIGINT NOT NULL DEFAULT 0,
    "sgstPaise" BIGINT NOT NULL DEFAULT 0,
    "igstPaise" BIGINT NOT NULL DEFAULT 0,
    "totalPaise" BIGINT NOT NULL DEFAULT 0,
    "paidPaise" BIGINT NOT NULL DEFAULT 0,
    "notes" TEXT,
    "journalEntryId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "books_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books_invoice_lines" (
    "id" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "hsn" TEXT,
    "quantity" DECIMAL(12,3) NOT NULL,
    "ratePaise" BIGINT NOT NULL,
    "gstRate" INTEGER NOT NULL DEFAULT 0,
    "taxablePaise" BIGINT NOT NULL,
    "taxPaise" BIGINT NOT NULL,

    CONSTRAINT "books_invoice_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books_bills" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "number" TEXT,
    "vendorId" UUID NOT NULL,
    "vendorRef" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "issueDate" DATE NOT NULL,
    "dueDate" DATE NOT NULL,
    "placeOfSupply" TEXT NOT NULL,
    "expenseAccountId" UUID NOT NULL,
    "subtotalPaise" BIGINT NOT NULL DEFAULT 0,
    "cgstPaise" BIGINT NOT NULL DEFAULT 0,
    "sgstPaise" BIGINT NOT NULL DEFAULT 0,
    "igstPaise" BIGINT NOT NULL DEFAULT 0,
    "totalPaise" BIGINT NOT NULL DEFAULT 0,
    "paidPaise" BIGINT NOT NULL DEFAULT 0,
    "notes" TEXT,
    "journalEntryId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "books_bills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books_bill_lines" (
    "id" UUID NOT NULL,
    "billId" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "hsn" TEXT,
    "quantity" DECIMAL(12,3) NOT NULL,
    "ratePaise" BIGINT NOT NULL,
    "gstRate" INTEGER NOT NULL DEFAULT 0,
    "taxablePaise" BIGINT NOT NULL,
    "taxPaise" BIGINT NOT NULL,

    CONSTRAINT "books_bill_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books_payments" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "invoiceId" UUID,
    "billId" UUID,
    "amountPaise" BIGINT NOT NULL,
    "date" DATE NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'BANK',
    "reference" TEXT,
    "accountId" UUID NOT NULL,
    "journalEntryId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "books_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books_expenses" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "expenseAccountId" UUID NOT NULL,
    "paidFromId" UUID NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "description" TEXT NOT NULL,
    "vendorId" UUID,
    "journalEntryId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "books_expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books_journal_entries" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "memo" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "sourceId" UUID,
    "reversesId" UUID,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "books_journal_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books_journal_lines" (
    "id" UUID NOT NULL,
    "entryId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "partyId" UUID,
    "debitPaise" BIGINT NOT NULL DEFAULT 0,
    "creditPaise" BIGINT NOT NULL DEFAULT 0,
    "description" TEXT,

    CONSTRAINT "books_journal_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books_sequences" (
    "organizationId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "next" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "books_sequences_pkey" PRIMARY KEY ("organizationId","key")
);

-- CreateIndex
CREATE UNIQUE INDEX "books_accounts_organizationId_code_key" ON "books_accounts"("organizationId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "books_accounts_organizationId_systemKey_key" ON "books_accounts"("organizationId", "systemKey");

-- CreateIndex
CREATE INDEX "books_parties_organizationId_kind_name_idx" ON "books_parties"("organizationId", "kind", "name");

-- CreateIndex
CREATE INDEX "books_invoices_organizationId_status_idx" ON "books_invoices"("organizationId", "status");

-- CreateIndex
CREATE INDEX "books_invoices_organizationId_customerId_idx" ON "books_invoices"("organizationId", "customerId");

-- CreateIndex
CREATE UNIQUE INDEX "books_invoices_organizationId_number_key" ON "books_invoices"("organizationId", "number");

-- CreateIndex
CREATE INDEX "books_invoice_lines_invoiceId_idx" ON "books_invoice_lines"("invoiceId");

-- CreateIndex
CREATE INDEX "books_bills_organizationId_status_idx" ON "books_bills"("organizationId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "books_bills_organizationId_number_key" ON "books_bills"("organizationId", "number");

-- CreateIndex
CREATE INDEX "books_bill_lines_billId_idx" ON "books_bill_lines"("billId");

-- CreateIndex
CREATE INDEX "books_payments_organizationId_date_idx" ON "books_payments"("organizationId", "date");

-- CreateIndex
CREATE INDEX "books_expenses_organizationId_date_idx" ON "books_expenses"("organizationId", "date");

-- CreateIndex
CREATE INDEX "books_journal_entries_organizationId_date_idx" ON "books_journal_entries"("organizationId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "books_journal_entries_organizationId_number_key" ON "books_journal_entries"("organizationId", "number");

-- CreateIndex
CREATE INDEX "books_journal_lines_entryId_idx" ON "books_journal_lines"("entryId");

-- CreateIndex
CREATE INDEX "books_journal_lines_accountId_idx" ON "books_journal_lines"("accountId");

-- AddForeignKey
ALTER TABLE "books_invoices" ADD CONSTRAINT "books_invoices_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "books_parties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books_invoice_lines" ADD CONSTRAINT "books_invoice_lines_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "books_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books_bills" ADD CONSTRAINT "books_bills_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "books_parties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books_bill_lines" ADD CONSTRAINT "books_bill_lines_billId_fkey" FOREIGN KEY ("billId") REFERENCES "books_bills"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books_payments" ADD CONSTRAINT "books_payments_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "books_invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books_payments" ADD CONSTRAINT "books_payments_billId_fkey" FOREIGN KEY ("billId") REFERENCES "books_bills"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books_journal_lines" ADD CONSTRAINT "books_journal_lines_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "books_journal_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "books_journal_lines" ADD CONSTRAINT "books_journal_lines_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "books_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
