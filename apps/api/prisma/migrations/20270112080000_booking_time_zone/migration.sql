-- Bookings: opening hours are in a named zone so daylight saving is followed.

-- AlterTable
ALTER TABLE "booking_services" ADD COLUMN     "timeZone" TEXT;

-- India has no daylight saving, so the old fixed offset and the zone give the same times.
-- Other offsets stay as they are until the service is edited.
UPDATE "booking_services" SET "timeZone" = 'Asia/Kolkata' WHERE "utcOffsetMinutes" = 330;
