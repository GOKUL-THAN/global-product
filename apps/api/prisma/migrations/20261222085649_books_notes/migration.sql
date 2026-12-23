-- AlterTable
ALTER TABLE "books_bill_lines" ADD COLUMN     "poLineId" UUID;

-- AlterTable
ALTER TABLE "books_bills" ADD COLUMN     "creditedPaise" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "purchaseOrderId" UUID;

-- AlterTable
ALTER TABLE "books_invoices" ADD COLUMN     "creditedPaise" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "inv_purchase_lines" ADD COLUMN     "billedQty" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "books_notes" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "invoiceId" UUID,
    "billId" UUID,
    "partyId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ISSUED',
    "subtotalPaise" BIGINT NOT NULL,
    "cgstPaise" BIGINT NOT NULL DEFAULT 0,
    "sgstPaise" BIGINT NOT NULL DEFAULT 0,
    "igstPaise" BIGINT NOT NULL DEFAULT 0,
    "totalPaise" BIGINT NOT NULL,
    "journalEntryId" UUID,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "books_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books_note_lines" (
    "id" UUID NOT NULL,
    "noteId" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "hsn" TEXT,
    "quantity" DECIMAL(12,3) NOT NULL,
    "ratePaise" BIGINT NOT NULL,
    "gstRate" INTEGER NOT NULL DEFAULT 0,
    "taxablePaise" BIGINT NOT NULL,
    "taxPaise" BIGINT NOT NULL,

    CONSTRAINT "books_note_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books_salary_payments" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "month" TEXT NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "date" DATE NOT NULL,
    "accountId" UUID NOT NULL,
    "reference" TEXT,
    "journalEntryId" UUID NOT NULL,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "books_salary_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "books_notes_organizationId_kind_status_idx" ON "books_notes"("organizationId", "kind", "status");

-- CreateIndex
CREATE INDEX "books_notes_invoiceId_idx" ON "books_notes"("invoiceId");

-- CreateIndex
CREATE INDEX "books_notes_billId_idx" ON "books_notes"("billId");

-- CreateIndex
CREATE UNIQUE INDEX "books_notes_organizationId_number_key" ON "books_notes"("organizationId", "number");

-- CreateIndex
CREATE INDEX "books_note_lines_noteId_idx" ON "books_note_lines"("noteId");

-- CreateIndex
CREATE INDEX "books_salary_payments_organizationId_date_idx" ON "books_salary_payments"("organizationId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "books_salary_payments_runId_key" ON "books_salary_payments"("runId");

-- AddForeignKey
ALTER TABLE "books_note_lines" ADD CONSTRAINT "books_note_lines_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "books_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ───── integrity enforced by the database ─────
ALTER TABLE "books_invoices" ADD CONSTRAINT "books_inv_credit" CHECK ("creditedPaise" >= 0 AND "paidPaise" + "creditedPaise" <= "totalPaise");
ALTER TABLE "books_bills" ADD CONSTRAINT "books_bill_credit" CHECK ("creditedPaise" >= 0 AND "paidPaise" + "creditedPaise" <= "totalPaise");
ALTER TABLE "inv_purchase_lines" ADD CONSTRAINT "inv_po_billed" CHECK ("billedQty" >= 0 AND "billedQty" <= "receivedQty");
ALTER TABLE "books_notes" ADD CONSTRAINT "books_note_kind" CHECK ("kind" IN ('CREDIT','DEBIT') AND "status" IN ('ISSUED','VOID')
  AND (("kind" = 'CREDIT' AND "invoiceId" IS NOT NULL AND "billId" IS NULL) OR ("kind" = 'DEBIT' AND "billId" IS NOT NULL AND "invoiceId" IS NULL))
  AND "totalPaise" > 0 AND "totalPaise" = "subtotalPaise" + "cgstPaise" + "sgstPaise" + "igstPaise");
ALTER TABLE "books_salary_payments" ADD CONSTRAINT "books_salpay_amt" CHECK ("amountPaise" > 0);

-- an issued note's amounts and links never change; only status may move ISSUED -> VOID, never back
CREATE OR REPLACE FUNCTION books_note_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Notes cannot be deleted; void them instead'; END IF;
  IF NEW."totalPaise" <> OLD."totalPaise" OR NEW."invoiceId" IS DISTINCT FROM OLD."invoiceId" OR NEW."billId" IS DISTINCT FROM OLD."billId" OR NEW."number" <> OLD."number" OR NEW."kind" <> OLD."kind"
     OR (OLD."status" = 'VOID' AND NEW."status" <> 'VOID') THEN RAISE EXCEPTION 'Issued notes are immutable'; END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER books_note_guard BEFORE UPDATE OR DELETE ON "books_notes" FOR EACH ROW EXECUTE FUNCTION books_note_guard();
CREATE OR REPLACE FUNCTION books_salpay_guard() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'Salary payments are immutable'; END; $$ LANGUAGE plpgsql;
CREATE TRIGGER books_salpay_guard BEFORE UPDATE OR DELETE ON "books_salary_payments" FOR EACH ROW EXECUTE FUNCTION books_salpay_guard();
