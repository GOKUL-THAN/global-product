ALTER TABLE "desk_tickets" ADD COLUMN IF NOT EXISTS "slaNotifiedAt" TIMESTAMP(3);
-- Tickets already overdue are not alerted all at once on upgrade.
UPDATE "desk_tickets" SET "slaNotifiedAt" = now() WHERE "resolutionDueAt" < now() AND "status" <> 'CLOSED';
