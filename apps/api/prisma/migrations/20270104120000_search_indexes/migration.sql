-- Text search ("contains") cannot use an ordinary index; trigram indexes can.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX "crm_contacts_organizationId_createdAt_idx" ON "crm_contacts"("organizationId", "createdAt");
CREATE INDEX "desk_tickets_organizationId_createdAt_idx" ON "desk_tickets"("organizationId", "createdAt");
CREATE INDEX "desk_tickets_organizationId_resolvedAt_idx" ON "desk_tickets"("organizationId", "resolvedAt");
CREATE INDEX "books_invoices_organizationId_createdAt_idx" ON "books_invoices"("organizationId", "createdAt");
CREATE INDEX "crm_contacts_firstName_trgm" ON "crm_contacts" USING GIN ("firstName" gin_trgm_ops);
CREATE INDEX "crm_contacts_lastName_trgm" ON "crm_contacts" USING GIN ("lastName" gin_trgm_ops);
CREATE INDEX "crm_contacts_email_trgm" ON "crm_contacts" USING GIN ("email" gin_trgm_ops);
CREATE INDEX "crm_contacts_phone_trgm" ON "crm_contacts" USING GIN ("phone" gin_trgm_ops);
CREATE INDEX "crm_leads_firstName_trgm" ON "crm_leads" USING GIN ("firstName" gin_trgm_ops);
CREATE INDEX "crm_leads_lastName_trgm" ON "crm_leads" USING GIN ("lastName" gin_trgm_ops);
CREATE INDEX "crm_leads_company_trgm" ON "crm_leads" USING GIN ("company" gin_trgm_ops);
CREATE INDEX "crm_leads_email_trgm" ON "crm_leads" USING GIN ("email" gin_trgm_ops);
CREATE INDEX "desk_tickets_code_trgm" ON "desk_tickets" USING GIN ("code" gin_trgm_ops);
CREATE INDEX "desk_tickets_subject_trgm" ON "desk_tickets" USING GIN ("subject" gin_trgm_ops);
CREATE INDEX "desk_tickets_requesterName_trgm" ON "desk_tickets" USING GIN ("requesterName" gin_trgm_ops);
CREATE INDEX "desk_tickets_requesterEmail_trgm" ON "desk_tickets" USING GIN ("requesterEmail" gin_trgm_ops);
