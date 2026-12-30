ALTER TABLE "desk_tickets" ADD COLUMN "pausedAt" TIMESTAMP(3), ADD COLUMN "pausedSeconds" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "hr_leave_types" ADD COLUMN "carryForwardHalfDays" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "rec_jobs" ADD COLUMN "scorecard" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "rec_interviews" ADD COLUMN "scores" JSONB;
