ALTER TABLE "books_invoices" ADD COLUMN "cessPaise" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "books_bills" ADD COLUMN "cessPaise" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "books_notes" ADD COLUMN "cessPaise" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "books_bills" ADD COLUMN "reverseCharge" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "books_invoice_lines" ADD COLUMN "cessPaise" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "books_invoice_lines" ADD COLUMN "cessRate" DECIMAL(6,2) NOT NULL DEFAULT 0;
ALTER TABLE "books_bill_lines" ADD COLUMN "cessPaise" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "books_bill_lines" ADD COLUMN "cessRate" DECIMAL(6,2) NOT NULL DEFAULT 0;
ALTER TABLE "books_note_lines" ADD COLUMN "cessPaise" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "books_note_lines" ADD COLUMN "cessRate" DECIMAL(6,2) NOT NULL DEFAULT 0;
CREATE TABLE "books_credits" (
  "id" UUID NOT NULL PRIMARY KEY, "organizationId" UUID NOT NULL, "partyId" UUID NOT NULL, "kind" TEXT NOT NULL, "noteId" UUID,
  "amountPaise" BIGINT NOT NULL, "usedPaise" BIGINT NOT NULL DEFAULT 0, "refundedPaise" BIGINT NOT NULL DEFAULT 0, "voided" BOOLEAN NOT NULL DEFAULT false,
  "date" DATE NOT NULL, "reference" TEXT, "journalEntryId" UUID NOT NULL, "createdById" UUID NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "books_credit_bounds" CHECK ("amountPaise" > 0 AND "usedPaise" >= 0 AND "refundedPaise" >= 0 AND "usedPaise" + "refundedPaise" <= "amountPaise")
);
CREATE INDEX "books_credits_organizationId_partyId_idx" ON "books_credits"("organizationId", "partyId");
CREATE TABLE "books_bank_splits" ("id" UUID NOT NULL PRIMARY KEY, "organizationId" UUID NOT NULL, "bankLineId" UUID NOT NULL, "journalLineId" UUID NOT NULL);
CREATE UNIQUE INDEX "books_bank_splits_journalLineId_key" ON "books_bank_splits"("journalLineId");
CREATE INDEX "books_bank_splits_bankLineId_idx" ON "books_bank_splits"("bankLineId");
CREATE TABLE "books_reconciliations" (
  "id" UUID NOT NULL PRIMARY KEY, "organizationId" UUID NOT NULL, "accountId" UUID NOT NULL, "statementDate" DATE NOT NULL,
  "statementBalancePaise" BIGINT NOT NULL, "bookBalancePaise" BIGINT NOT NULL, "unclearedPaise" BIGINT NOT NULL, "note" TEXT,
  "signedOffById" UUID NOT NULL, "signedOffAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "books_reconciliations_organizationId_accountId_statementDate_key" ON "books_reconciliations"("organizationId", "accountId", "statementDate");
