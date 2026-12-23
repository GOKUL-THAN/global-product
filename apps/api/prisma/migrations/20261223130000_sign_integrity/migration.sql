ALTER TABLE "sign_signature_requests" ADD COLUMN "documentVersionId" UUID, ADD COLUMN "documentSha256" TEXT, ADD COLUMN "expiresAt" TIMESTAMP(3);
ALTER TABLE "sign_signatures" ADD COLUMN "tokenHash" TEXT;
CREATE UNIQUE INDEX "sign_signatures_tokenHash_key" ON "sign_signatures"("tokenHash");

ALTER TABLE "sign_signature_requests" ADD CONSTRAINT "sign_request_status_check" CHECK ("status" IN ('SENT','COMPLETED','DECLINED','CANCELLED')) NOT VALID;
CREATE UNIQUE INDEX "sign_request_one_open_per_document" ON "sign_signature_requests"("documentId") WHERE "status" = 'SENT';

CREATE FUNCTION sign_events_append_only() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'sign audit trail is append-only'; END $$ LANGUAGE plpgsql;
CREATE TRIGGER sign_events_append_only BEFORE UPDATE OR DELETE ON "sign_signature_events" FOR EACH ROW EXECUTE FUNCTION sign_events_append_only();

CREATE FUNCTION sign_signature_frozen() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'a signed or declined signature cannot be changed'; END $$ LANGUAGE plpgsql;
CREATE TRIGGER sign_signature_frozen BEFORE UPDATE OR DELETE ON "sign_signatures" FOR EACH ROW WHEN (OLD."status" IN ('SIGNED','DECLINED')) EXECUTE FUNCTION sign_signature_frozen();
