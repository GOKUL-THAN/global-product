-- CreateTable
CREATE TABLE "hr_departments" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_departments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_employees" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "userId" UUID,
    "fullName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "departmentId" UUID,
    "designation" TEXT,
    "managerId" UUID,
    "employmentType" TEXT NOT NULL DEFAULT 'FULL_TIME',
    "workLocation" TEXT,
    "joinDate" DATE NOT NULL,
    "exitDate" DATE,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "dob" DATE,
    "personalPhone" TEXT,
    "address" TEXT,
    "monthlyGrossPaise" BIGINT NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hr_employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_leave_types" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "paid" BOOLEAN NOT NULL DEFAULT true,
    "annualHalfDays" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "hr_leave_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_leave_balances" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "leaveTypeId" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "allottedHalfDays" INTEGER NOT NULL DEFAULT 0,
    "usedHalfDays" INTEGER NOT NULL DEFAULT 0,
    "pendingHalfDays" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "hr_leave_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_leave_ledger" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "leaveTypeId" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "deltaHalfDays" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "refId" UUID,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_leave_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_leave_requests" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "leaveTypeId" UUID NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "halfDay" BOOLEAN NOT NULL DEFAULT false,
    "halfDays" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "reason" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "decidedById" UUID,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_leave_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_holidays" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "hr_holidays_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_attendance" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "checkInAt" TIMESTAMP(3),
    "checkOutAt" TIMESTAMP(3),
    "source" TEXT NOT NULL DEFAULT 'SELF',
    "note" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hr_attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_payroll_runs" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "month" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "workingDays" INTEGER NOT NULL,
    "totalGrossPaise" BIGINT NOT NULL DEFAULT 0,
    "totalNetPaise" BIGINT NOT NULL DEFAULT 0,
    "finalizedById" UUID,
    "finalizedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_payroll_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_payslips" (
    "id" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "grossPaise" BIGINT NOT NULL,
    "payableHalfDays" INTEGER NOT NULL,
    "lopHalfDays" INTEGER NOT NULL,
    "deductionPaise" BIGINT NOT NULL,
    "netPaise" BIGINT NOT NULL,

    CONSTRAINT "hr_payslips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hr_sequences" (
    "organizationId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "next" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "hr_sequences_pkey" PRIMARY KEY ("organizationId","key")
);

-- CreateIndex
CREATE UNIQUE INDEX "hr_departments_organizationId_name_key" ON "hr_departments"("organizationId", "name");

-- CreateIndex
CREATE INDEX "hr_employees_organizationId_status_idx" ON "hr_employees"("organizationId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "hr_employees_organizationId_code_key" ON "hr_employees"("organizationId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "hr_employees_organizationId_email_key" ON "hr_employees"("organizationId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "hr_employees_organizationId_userId_key" ON "hr_employees"("organizationId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "hr_leave_types_organizationId_code_key" ON "hr_leave_types"("organizationId", "code");

-- CreateIndex
CREATE INDEX "hr_leave_balances_organizationId_year_idx" ON "hr_leave_balances"("organizationId", "year");

-- CreateIndex
CREATE UNIQUE INDEX "hr_leave_balances_employeeId_leaveTypeId_year_key" ON "hr_leave_balances"("employeeId", "leaveTypeId", "year");

-- CreateIndex
CREATE INDEX "hr_leave_ledger_employeeId_leaveTypeId_year_idx" ON "hr_leave_ledger"("employeeId", "leaveTypeId", "year");

-- CreateIndex
CREATE INDEX "hr_leave_requests_organizationId_status_idx" ON "hr_leave_requests"("organizationId", "status");

-- CreateIndex
CREATE INDEX "hr_leave_requests_employeeId_startDate_idx" ON "hr_leave_requests"("employeeId", "startDate");

-- CreateIndex
CREATE UNIQUE INDEX "hr_holidays_organizationId_date_key" ON "hr_holidays"("organizationId", "date");

-- CreateIndex
CREATE INDEX "hr_attendance_organizationId_date_idx" ON "hr_attendance"("organizationId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "hr_attendance_employeeId_date_key" ON "hr_attendance"("employeeId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "hr_payroll_runs_organizationId_month_key" ON "hr_payroll_runs"("organizationId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "hr_payslips_runId_employeeId_key" ON "hr_payslips"("runId", "employeeId");

-- AddForeignKey
ALTER TABLE "hr_payslips" ADD CONSTRAINT "hr_payslips_runId_fkey" FOREIGN KEY ("runId") REFERENCES "hr_payroll_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ───── People integrity enforced by the database ─────
ALTER TABLE "hr_leave_balances" ADD CONSTRAINT "hr_bal_bounds" CHECK ("allottedHalfDays" >= 0 AND "usedHalfDays" >= 0 AND "pendingHalfDays" >= 0 AND "usedHalfDays" + "pendingHalfDays" <= "allottedHalfDays");
ALTER TABLE "hr_leave_requests" ADD CONSTRAINT "hr_req_dates" CHECK ("endDate" >= "startDate" AND "halfDays" >= 1 AND ("halfDay" = false OR ("startDate" = "endDate" AND "halfDays" = 1)));
ALTER TABLE "hr_leave_requests" ADD CONSTRAINT "hr_req_status" CHECK ("status" IN ('PENDING','APPROVED','REJECTED','CANCELLED'));
ALTER TABLE "hr_attendance" ADD CONSTRAINT "hr_att_order" CHECK ("checkOutAt" IS NULL OR ("checkInAt" IS NOT NULL AND "checkOutAt" >= "checkInAt"));
ALTER TABLE "hr_employees" ADD CONSTRAINT "hr_emp_dates" CHECK ("exitDate" IS NULL OR "exitDate" >= "joinDate");
ALTER TABLE "hr_employees" ADD CONSTRAINT "hr_emp_salary" CHECK ("monthlyGrossPaise" >= 0);
ALTER TABLE "hr_payslips" ADD CONSTRAINT "hr_pay_math" CHECK ("grossPaise" >= 0 AND "deductionPaise" >= 0 AND "netPaise" = "grossPaise" - "deductionPaise" AND "netPaise" >= 0);

CREATE OR REPLACE FUNCTION hr_immutable() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'This HR record is immutable'; END; $$ LANGUAGE plpgsql;
-- the leave ledger is append-only
CREATE TRIGGER hr_ledger_no_change BEFORE UPDATE OR DELETE ON "hr_leave_ledger" FOR EACH ROW EXECUTE FUNCTION hr_immutable();

-- finalized payroll cannot be changed: neither the run nor its payslips
CREATE OR REPLACE FUNCTION hr_payroll_frozen() RETURNS trigger AS $$
BEGIN
  IF TG_TABLE_NAME = 'hr_payroll_runs' THEN
    IF OLD."status" = 'FINALIZED' THEN RAISE EXCEPTION 'A finalized payroll run is immutable'; END IF;
  ELSIF EXISTS (SELECT 1 FROM hr_payroll_runs r WHERE r.id = OLD."runId" AND r."status" = 'FINALIZED') THEN
    RAISE EXCEPTION 'Payslips of a finalized payroll run are immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER hr_run_frozen BEFORE UPDATE OR DELETE ON "hr_payroll_runs" FOR EACH ROW EXECUTE FUNCTION hr_payroll_frozen();
CREATE TRIGGER hr_slip_frozen BEFORE UPDATE OR DELETE ON "hr_payslips" FOR EACH ROW EXECUTE FUNCTION hr_payroll_frozen();
