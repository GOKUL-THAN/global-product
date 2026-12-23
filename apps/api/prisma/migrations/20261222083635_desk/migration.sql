-- CreateTable
CREATE TABLE "desk_tickets" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "channel" TEXT NOT NULL DEFAULT 'WEB',
    "category" TEXT,
    "requesterName" TEXT NOT NULL,
    "requesterEmail" TEXT NOT NULL,
    "assigneeId" UUID,
    "createdById" UUID,
    "firstResponseDueAt" TIMESTAMP(3),
    "resolutionDueAt" TIMESTAMP(3),
    "firstRespondedAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "reopenCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "desk_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "desk_messages" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "ticketId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "authorId" UUID,
    "authorName" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "emailed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "desk_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "desk_sla_policies" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "priority" TEXT NOT NULL,
    "firstResponseMinutes" INTEGER NOT NULL,
    "resolutionMinutes" INTEGER NOT NULL,

    CONSTRAINT "desk_sla_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "desk_canned" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "desk_canned_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "desk_articles" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "category" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "authorId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "desk_articles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "desk_sequences" (
    "organizationId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "next" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "desk_sequences_pkey" PRIMARY KEY ("organizationId","key")
);

-- CreateIndex
CREATE INDEX "desk_tickets_organizationId_status_priority_idx" ON "desk_tickets"("organizationId", "status", "priority");

-- CreateIndex
CREATE INDEX "desk_tickets_organizationId_assigneeId_idx" ON "desk_tickets"("organizationId", "assigneeId");

-- CreateIndex
CREATE INDEX "desk_tickets_organizationId_requesterEmail_idx" ON "desk_tickets"("organizationId", "requesterEmail");

-- CreateIndex
CREATE UNIQUE INDEX "desk_tickets_organizationId_code_key" ON "desk_tickets"("organizationId", "code");

-- CreateIndex
CREATE INDEX "desk_messages_ticketId_createdAt_idx" ON "desk_messages"("ticketId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "desk_sla_policies_organizationId_priority_key" ON "desk_sla_policies"("organizationId", "priority");

-- CreateIndex
CREATE UNIQUE INDEX "desk_canned_organizationId_name_key" ON "desk_canned"("organizationId", "name");

-- CreateIndex
CREATE INDEX "desk_articles_organizationId_status_idx" ON "desk_articles"("organizationId", "status");

-- ───── Desk integrity enforced by the database ─────
ALTER TABLE "desk_tickets" ADD CONSTRAINT "desk_t_status" CHECK ("status" IN ('OPEN','PENDING','ON_HOLD','RESOLVED','CLOSED'));
ALTER TABLE "desk_tickets" ADD CONSTRAINT "desk_t_priority" CHECK ("priority" IN ('LOW','MEDIUM','HIGH','URGENT'));
ALTER TABLE "desk_tickets" ADD CONSTRAINT "desk_t_channel" CHECK ("channel" IN ('WEB','EMAIL','PHONE','CHAT'));
ALTER TABLE "desk_tickets" ADD CONSTRAINT "desk_t_resolved" CHECK (("status" IN ('RESOLVED','CLOSED')) = ("resolvedAt" IS NOT NULL));
ALTER TABLE "desk_tickets" ADD CONSTRAINT "desk_t_closed" CHECK (("status" = 'CLOSED') = ("closedAt" IS NOT NULL));
ALTER TABLE "desk_messages" ADD CONSTRAINT "desk_m_kind" CHECK ("kind" IN ('REPLY','NOTE','CUSTOMER'));
ALTER TABLE "desk_sla_policies" ADD CONSTRAINT "desk_sla_vals" CHECK ("priority" IN ('LOW','MEDIUM','HIGH','URGENT') AND "firstResponseMinutes" BETWEEN 1 AND 43200 AND "resolutionMinutes" BETWEEN "firstResponseMinutes" AND 129600);
ALTER TABLE "desk_articles" ADD CONSTRAINT "desk_a_status" CHECK ("status" IN ('DRAFT','PUBLISHED'));

-- messages are an append-only record, and nothing can be added to a closed ticket
CREATE OR REPLACE FUNCTION desk_msg_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'Ticket messages are immutable'; END IF;
  IF EXISTS (SELECT 1 FROM desk_tickets t WHERE t.id = NEW."ticketId" AND t."status" = 'CLOSED') THEN RAISE EXCEPTION 'Ticket is closed'; END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER desk_msg_guard BEFORE INSERT OR UPDATE OR DELETE ON "desk_messages" FOR EACH ROW EXECUTE FUNCTION desk_msg_guard();

-- a closed ticket is final
CREATE OR REPLACE FUNCTION desk_ticket_closed() RETURNS trigger AS $$
BEGIN IF OLD."status" = 'CLOSED' THEN RAISE EXCEPTION 'Closed tickets are immutable'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF; RETURN NEW; END; $$ LANGUAGE plpgsql;
CREATE TRIGGER desk_ticket_closed BEFORE UPDATE OR DELETE ON "desk_tickets" FOR EACH ROW EXECUTE FUNCTION desk_ticket_closed();
