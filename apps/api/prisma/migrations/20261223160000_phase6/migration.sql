-- AlterTable
ALTER TABLE "crm_contacts" ADD COLUMN     "marketingOptOut" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "hr_payroll_runs" ADD COLUMN     "totalDeductionsPaise" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "hr_payslips" ADD COLUMN     "componentPaise" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "lines" JSONB;

-- CreateTable
CREATE TABLE "hr_pay_components" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "calc" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "wageCeilingPaise" BIGINT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hr_pay_components_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exp_claims" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "projectId" UUID,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "totalPaise" BIGINT NOT NULL DEFAULT 0,
    "submittedAt" TIMESTAMP(3),
    "decidedById" UUID,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "reimbursedAt" TIMESTAMP(3),
    "reimbursedFromId" UUID,
    "reimburseRef" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "exp_claims_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exp_lines" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "claimId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amountPaise" BIGINT NOT NULL,
    "receiptKey" TEXT,
    "receiptName" TEXT,
    "receiptMime" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exp_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "module_sequences" (
    "organizationId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "next" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "module_sequences_pkey" PRIMARY KEY ("organizationId","key")
);

-- CreateTable
CREATE TABLE "rec_jobs" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "departmentId" UUID,
    "location" TEXT,
    "employmentType" TEXT NOT NULL DEFAULT 'FULL_TIME',
    "openings" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "description" TEXT,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rec_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rec_candidates" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "fullName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "source" TEXT,
    "resumeKey" TEXT,
    "resumeName" TEXT,
    "resumeMime" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rec_candidates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rec_applications" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "jobId" UUID NOT NULL,
    "candidateId" UUID NOT NULL,
    "stage" TEXT NOT NULL DEFAULT 'APPLIED',
    "offeredMonthlyPaise" BIGINT,
    "employeeId" UUID,
    "rejectReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rec_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rec_interviews" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "interviewerId" UUID NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'VIDEO',
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "rating" INTEGER,
    "recommendation" TEXT,
    "feedback" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rec_interviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "form_definitions" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "fields" JSONB NOT NULL,
    "publicToken" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "createLead" BOOLEAN NOT NULL DEFAULT false,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "form_definitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "form_submissions" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "formId" UUID NOT NULL,
    "data" JSONB NOT NULL,
    "leadId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "form_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "hr_pay_components_organizationId_code_key" ON "hr_pay_components"("organizationId", "code");

-- CreateIndex
CREATE INDEX "exp_claims_organizationId_userId_idx" ON "exp_claims"("organizationId", "userId");

-- CreateIndex
CREATE INDEX "exp_claims_organizationId_status_idx" ON "exp_claims"("organizationId", "status");

-- CreateIndex
CREATE INDEX "exp_claims_projectId_idx" ON "exp_claims"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "exp_claims_organizationId_code_key" ON "exp_claims"("organizationId", "code");

-- CreateIndex
CREATE INDEX "exp_lines_claimId_idx" ON "exp_lines"("claimId");

-- CreateIndex
CREATE UNIQUE INDEX "rec_jobs_organizationId_code_key" ON "rec_jobs"("organizationId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "rec_candidates_organizationId_email_key" ON "rec_candidates"("organizationId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "rec_applications_employeeId_key" ON "rec_applications"("employeeId");

-- CreateIndex
CREATE INDEX "rec_applications_organizationId_stage_idx" ON "rec_applications"("organizationId", "stage");

-- CreateIndex
CREATE UNIQUE INDEX "rec_applications_jobId_candidateId_key" ON "rec_applications"("jobId", "candidateId");

-- CreateIndex
CREATE INDEX "rec_interviews_applicationId_idx" ON "rec_interviews"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "form_definitions_publicToken_key" ON "form_definitions"("publicToken");

-- CreateIndex
CREATE INDEX "form_definitions_organizationId_status_idx" ON "form_definitions"("organizationId", "status");

-- CreateIndex
CREATE INDEX "form_submissions_formId_createdAt_idx" ON "form_submissions"("formId", "createdAt");

-- AddForeignKey
ALTER TABLE "exp_lines" ADD CONSTRAINT "exp_lines_claimId_fkey" FOREIGN KEY ("claimId") REFERENCES "exp_claims"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rec_applications" ADD CONSTRAINT "rec_applications_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "rec_jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rec_applications" ADD CONSTRAINT "rec_applications_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "rec_candidates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rec_interviews" ADD CONSTRAINT "rec_interviews_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "rec_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "form_submissions" ADD CONSTRAINT "form_submissions_formId_fkey" FOREIGN KEY ("formId") REFERENCES "form_definitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ───────── integrity ─────────
ALTER TABLE "exp_claims" ADD CONSTRAINT "exp_claim_status" CHECK ("status" IN ('DRAFT','SUBMITTED','APPROVED','REJECTED','REIMBURSED') AND "totalPaise" >= 0);
ALTER TABLE "exp_lines" ADD CONSTRAINT "exp_line_amount" CHECK ("amountPaise" > 0);
ALTER TABLE "rec_jobs" ADD CONSTRAINT "rec_job_valid" CHECK ("status" IN ('OPEN','ON_HOLD','CLOSED') AND "openings" >= 1);
ALTER TABLE "rec_applications" ADD CONSTRAINT "rec_app_stage" CHECK ("stage" IN ('APPLIED','SCREENING','INTERVIEW','OFFER','HIRED','REJECTED') AND ("stage" <> 'HIRED' OR "employeeId" IS NOT NULL));
ALTER TABLE "rec_interviews" ADD CONSTRAINT "rec_interview_rating" CHECK ("rating" IS NULL OR "rating" BETWEEN 1 AND 5);
ALTER TABLE "hr_pay_components" ADD CONSTRAINT "hr_component_valid" CHECK ("kind" IN ('EARNING','DEDUCTION') AND "calc" IN ('FIXED','PERCENT_GROSS','PERCENT_BASIC') AND "value" > 0 AND ("calc" = 'FIXED' OR "value" <= 10000));

-- Lines of a claim that has been submitted or decided cannot change.
CREATE OR REPLACE FUNCTION exp_lines_frozen() RETURNS trigger AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM exp_claims c WHERE c.id = COALESCE(NEW."claimId", OLD."claimId") AND c.status NOT IN ('DRAFT','REJECTED')) THEN
    RAISE EXCEPTION 'Lines of a submitted expense claim cannot be changed';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$ LANGUAGE plpgsql;
CREATE TRIGGER exp_lines_frozen BEFORE INSERT OR UPDATE OR DELETE ON "exp_lines" FOR EACH ROW EXECUTE FUNCTION exp_lines_frozen();

-- ───────── new products for organizations that already exist ─────────
INSERT INTO "products" ("id", "key", "name", "description", "isActive") VALUES
  (gen_random_uuid(), 'expense', 'Global Expense', 'Expense claims and reimbursements', true),
  (gen_random_uuid(), 'recruit', 'Global Recruit', 'Recruitment and applicant tracking', true)
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "permissions" ("id", "key", "product")
SELECT gen_random_uuid(), p || '.' || a, p FROM unnest(ARRAY['expense','recruit']) p, unnest(ARRAY['read','write','admin']) a
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "role_permissions" ("roleId", "permissionId")
SELECT r.id, p.id FROM "roles" r JOIN (VALUES
  ('ORG_ADMIN','expense','admin'), ('ORG_ADMIN','recruit','admin'),
  ('BUSINESS_OWNER','expense','admin'), ('BUSINESS_OWNER','recruit','admin'),
  ('ACCOUNTANT','expense','admin'), ('HR_MANAGER','recruit','admin'), ('HR_MANAGER','expense','write'),
  ('MANAGER','expense','write'), ('MANAGER','recruit','write'),
  ('DEPARTMENT_HEAD','expense','write'), ('DEPARTMENT_HEAD','recruit','write'),
  ('EMPLOYEE','expense','write'), ('SALES_EXECUTIVE','expense','write'), ('SUPPORT_AGENT','expense','write')
) g(role, product, level) ON r."key" = g.role AND r."isSystem"
JOIN "permissions" p ON p.product = g.product AND (
  p."key" = g.product || '.read' OR (p."key" = g.product || '.write' AND g.level IN ('write','admin')) OR (p."key" = g.product || '.admin' AND g.level = 'admin'))
ON CONFLICT DO NOTHING;

INSERT INTO "subscriptions" ("id", "organizationId", "productId", "plan", "status", "seats", "startedAt", "createdAt", "updatedAt")
SELECT gen_random_uuid(), o.id, p.id, 'TRIAL', 'ACTIVE', 10, now(), now(), now() FROM "organizations" o CROSS JOIN "products" p WHERE p."key" IN ('expense','recruit')
ON CONFLICT ("organizationId", "productId") DO NOTHING;

-- Access goes to members whose roles already give them a permission in the product.
INSERT INTO "product_access" ("id", "organizationId", "userId", "productId", "createdAt")
SELECT gen_random_uuid(), x."organizationId", x."userId", p.id, now()
FROM (SELECT DISTINCT ur."organizationId", ur."userId", pm.product FROM "user_roles" ur
      JOIN "role_permissions" rp ON rp."roleId" = ur."roleId" JOIN "permissions" pm ON pm.id = rp."permissionId"
      WHERE pm.product IN ('expense','recruit')) x
JOIN "products" p ON p."key" = x.product
ON CONFLICT ("organizationId", "userId", "productId") DO NOTHING;
