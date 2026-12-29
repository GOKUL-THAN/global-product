ALTER TABLE "hr_attendance" ADD COLUMN "inIp" TEXT, ADD COLUMN "inLatitude" DOUBLE PRECISION, ADD COLUMN "inLongitude" DOUBLE PRECISION;
ALTER TABLE "desk_tickets" ADD COLUMN "teamId" UUID, ADD COLUMN "formData" JSONB, ADD COLUMN "escalatedRuleIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "hr_payslips" ADD COLUMN "extraPaise" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "hr_payslips" DROP CONSTRAINT "hr_pay_math";
ALTER TABLE "hr_payslips" ADD CONSTRAINT "hr_pay_math" CHECK ("grossPaise" >= 0 AND "deductionPaise" >= 0 AND "extraPaise" >= 0 AND "netPaise" = "grossPaise" - "deductionPaise" + "extraPaise" AND "netPaise" >= 0);
CREATE TABLE "hr_pay_extras" ("id" UUID NOT NULL PRIMARY KEY, "organizationId" UUID NOT NULL, "employeeId" UUID NOT NULL, "code" TEXT NOT NULL, "name" TEXT NOT NULL, "amountPaise" BIGINT NOT NULL CHECK ("amountPaise" > 0), "source" TEXT NOT NULL, "detail" JSONB NOT NULL, "runId" UUID, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "hr_pay_extras_organizationId_runId_idx" ON "hr_pay_extras"("organizationId", "runId");
CREATE TABLE "hr_comp_offs" ("id" UUID NOT NULL PRIMARY KEY, "organizationId" UUID NOT NULL, "employeeId" UUID NOT NULL, "date" DATE NOT NULL, "halfDays" INTEGER NOT NULL, "reason" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'PENDING', "decidedById" UUID, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE UNIQUE INDEX "hr_comp_offs_employeeId_date_key" ON "hr_comp_offs"("employeeId", "date");
CREATE INDEX "hr_comp_offs_organizationId_status_idx" ON "hr_comp_offs"("organizationId", "status");
CREATE TABLE "hr_attendance_rules" ("organizationId" UUID NOT NULL PRIMARY KEY, "enforce" BOOLEAN NOT NULL DEFAULT false, "allowedIps" TEXT[], "latitude" DOUBLE PRECISION, "longitude" DOUBLE PRECISION, "radiusM" INTEGER NOT NULL DEFAULT 200);
CREATE TABLE "hr_courses" ("id" UUID NOT NULL PRIMARY KEY, "organizationId" UUID NOT NULL, "title" TEXT NOT NULL, "description" TEXT, "startsOn" DATE, "seats" INTEGER, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "hr_courses_organizationId_idx" ON "hr_courses"("organizationId");
CREATE TABLE "hr_enrolments" ("id" UUID NOT NULL PRIMARY KEY, "organizationId" UUID NOT NULL, "courseId" UUID NOT NULL REFERENCES "hr_courses"("id") ON DELETE CASCADE ON UPDATE CASCADE, "employeeId" UUID NOT NULL, "completedAt" TIMESTAMP(3), "score" DOUBLE PRECISION, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE UNIQUE INDEX "hr_enrolments_courseId_employeeId_key" ON "hr_enrolments"("courseId", "employeeId");
CREATE TABLE "rec_referrals" ("id" UUID NOT NULL PRIMARY KEY, "organizationId" UUID NOT NULL, "applicationId" UUID NOT NULL, "referrerEmployeeId" UUID NOT NULL, "amountPaise" BIGINT NOT NULL, "status" TEXT NOT NULL DEFAULT 'PENDING', "extraId" UUID, "createdById" UUID NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE UNIQUE INDEX "rec_referrals_applicationId_key" ON "rec_referrals"("applicationId");
CREATE INDEX "rec_referrals_organizationId_idx" ON "rec_referrals"("organizationId");
CREATE TABLE "proj_attachments" ("id" UUID NOT NULL PRIMARY KEY, "organizationId" UUID NOT NULL, "taskId" UUID NOT NULL, "storageKey" TEXT NOT NULL, "name" TEXT NOT NULL, "mimeType" TEXT NOT NULL, "sizeBytes" INTEGER NOT NULL, "uploadedById" UUID NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "proj_attachments_taskId_idx" ON "proj_attachments"("taskId");
CREATE TABLE "desk_teams" ("id" UUID NOT NULL PRIMARY KEY, "organizationId" UUID NOT NULL, "name" TEXT NOT NULL, "memberIds" TEXT[], "categories" TEXT[], "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE UNIQUE INDEX "desk_teams_organizationId_name_key" ON "desk_teams"("organizationId", "name");
CREATE TABLE "desk_escalation_rules" ("id" UUID NOT NULL PRIMARY KEY, "organizationId" UUID NOT NULL, "name" TEXT NOT NULL, "trigger" TEXT NOT NULL, "hours" INTEGER, "whenPriority" TEXT, "setPriority" TEXT, "teamId" UUID, "notifyUserId" UUID, "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "desk_escalation_rules_organizationId_idx" ON "desk_escalation_rules"("organizationId");
CREATE TABLE "desk_forms" ("id" UUID NOT NULL PRIMARY KEY, "organizationId" UUID NOT NULL, "name" TEXT NOT NULL, "fields" JSONB NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "desk_forms_organizationId_idx" ON "desk_forms"("organizationId");

-- Finalized payroll stays frozen, with one exception: it may be reopened, with no figure changed, while no salary has been paid.
CREATE OR REPLACE FUNCTION hr_payroll_frozen() RETURNS trigger AS $$
BEGIN
  IF TG_TABLE_NAME = 'hr_payroll_runs' THEN
    IF OLD."status" = 'FINALIZED' THEN
      IF TG_OP = 'UPDATE' AND NEW."status" = 'DRAFT'
        AND NEW."organizationId" = OLD."organizationId" AND NEW."month" = OLD."month"
        AND NEW."totalGrossPaise" = OLD."totalGrossPaise" AND NEW."totalNetPaise" = OLD."totalNetPaise"
        AND NOT EXISTS (SELECT 1 FROM books_salary_payments p WHERE p."runId" = OLD.id)
      THEN RETURN NEW; END IF;
      RAISE EXCEPTION 'A finalized payroll run is immutable';
    END IF;
  ELSIF EXISTS (SELECT 1 FROM hr_payroll_runs r WHERE r.id = OLD."runId" AND r."status" = 'FINALIZED') THEN
    RAISE EXCEPTION 'Payslips of a finalized payroll run are immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END; $$ LANGUAGE plpgsql;
