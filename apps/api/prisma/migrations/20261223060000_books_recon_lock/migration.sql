-- CreateTable
CREATE TABLE "books_bank_lines" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "description" TEXT NOT NULL,
    "reference" TEXT,
    "amountPaise" BIGINT NOT NULL,
    "dedupKey" TEXT NOT NULL,
    "batchId" UUID NOT NULL,
    "matchedLineId" UUID,
    "matchedAt" TIMESTAMP(3),
    "matchedById" UUID,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "books_bank_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "books_period_locks" (
    "organizationId" UUID NOT NULL,
    "lockedThrough" DATE NOT NULL,
    "lockedById" UUID,
    "lockedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "books_period_locks_pkey" PRIMARY KEY ("organizationId")
);

CREATE UNIQUE INDEX "books_bank_lines_matchedLineId_key" ON "books_bank_lines"("matchedLineId");
CREATE INDEX "books_bank_lines_organizationId_accountId_date_idx" ON "books_bank_lines"("organizationId", "accountId", "date");
CREATE UNIQUE INDEX "books_bank_lines_organizationId_accountId_dedupKey_key" ON "books_bank_lines"("organizationId", "accountId", "dedupKey");

-- A statement line is either unmatched or fully matched (who/when set together).
ALTER TABLE "books_bank_lines" ADD CONSTRAINT "books_bank_lines_match_chk" CHECK (("matchedLineId" IS NULL) = ("matchedAt" IS NULL));
ALTER TABLE "books_bank_lines" ADD CONSTRAINT "books_bank_lines_amount_chk" CHECK ("amountPaise" <> 0);

-- Period lock enforced in the database too: nothing may be posted on or before the locked date.
CREATE OR REPLACE FUNCTION books_enforce_period_lock() RETURNS trigger AS $$
DECLARE locked date;
BEGIN
  SELECT "lockedThrough" INTO locked FROM books_period_locks WHERE "organizationId" = NEW."organizationId";
  IF locked IS NOT NULL AND NEW."date" <= locked THEN
    RAISE EXCEPTION 'Books are locked through % — cannot post an entry dated %', locked, NEW."date" USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER books_journal_period_lock BEFORE INSERT ON books_journal_entries FOR EACH ROW EXECUTE FUNCTION books_enforce_period_lock();
