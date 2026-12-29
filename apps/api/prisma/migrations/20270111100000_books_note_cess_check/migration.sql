-- Credit and debit notes gained compensation cess (20270106120000_gap_books), but this check still required
-- total = subtotal + GST, so every note with cess was rejected. Existing rows have the same result under both rules.
ALTER TABLE "books_notes" DROP CONSTRAINT "books_note_kind";
ALTER TABLE "books_notes" ADD CONSTRAINT "books_note_kind" CHECK ("kind" IN ('CREDIT','DEBIT') AND "status" IN ('ISSUED','VOID')
  AND (("kind" = 'CREDIT' AND "invoiceId" IS NOT NULL AND "billId" IS NULL) OR ("kind" = 'DEBIT' AND "billId" IS NOT NULL AND "invoiceId" IS NULL))
  AND "totalPaise" > 0 AND "totalPaise" = "subtotalPaise" + "cgstPaise" + "sgstPaise" + "igstPaise" + "cessPaise");
