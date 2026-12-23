-- Ledger integrity enforced by the database, independent of application code.
ALTER TABLE "books_journal_lines"
  ADD CONSTRAINT "books_line_one_sided" CHECK (
    ("debitPaise" > 0 AND "creditPaise" = 0) OR ("creditPaise" > 0 AND "debitPaise" = 0));

-- Every journal entry must balance (checked at commit, so all lines can be inserted first).
CREATE OR REPLACE FUNCTION books_check_entry_balanced() RETURNS trigger AS $$
DECLARE d numeric; c numeric;
BEGIN
  SELECT COALESCE(SUM("debitPaise"),0), COALESCE(SUM("creditPaise"),0) INTO d, c
    FROM "books_journal_lines" WHERE "entryId" = NEW."entryId";
  IF d <> c THEN RAISE EXCEPTION 'Journal entry % is unbalanced (debit %, credit %)', NEW."entryId", d, c; END IF;
  RETURN NULL;
END; $$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER books_entry_balanced AFTER INSERT ON "books_journal_lines"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION books_check_entry_balanced();

-- Posted entries are immutable: corrections are made with reversing entries.
CREATE OR REPLACE FUNCTION books_immutable() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'Posted journal records are immutable (use a reversing entry)'; END; $$ LANGUAGE plpgsql;

CREATE TRIGGER books_lines_immutable BEFORE UPDATE OR DELETE ON "books_journal_lines" FOR EACH ROW EXECUTE FUNCTION books_immutable();
CREATE TRIGGER books_entries_immutable BEFORE UPDATE OR DELETE ON "books_journal_entries" FOR EACH ROW EXECUTE FUNCTION books_immutable();
