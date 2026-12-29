import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { scoreLead } from '../crm/crm.service';

type Tx = Prisma.TransactionClient;
export interface FormField { showIf?: { key: string; equals: string }; page?: number; key: string; label: string; type: string; required?: boolean; options?: string[]; leadField?: string }

/** Forms → CRM: a submission to a lead-capture form becomes exactly one lead, owned by the form's creator. */
@Injectable()
export class CrmIntegration {
  async onFormSubmitted(tx: Tx, org: string, p: { submissionId: string }) {
    if (!(await tx.subscription.count({ where: { organizationId: org, status: 'ACTIVE', product: { key: 'crm' } } }))) return;
    const s = await tx.formSubmission.findFirst({ where: { id: p.submissionId, organizationId: org }, include: { form: true } });
    if (!s || s.leadId || !s.form.createLead) return;
    const data = s.data as Record<string, string>;
    const value = (leadField: string) => {
      const f = (s.form.fields as unknown as FormField[]).find((x) => x.leadField === leadField);
      const v = f ? String(data[f.key] ?? '').trim() : '';
      return v || undefined;
    };
    const parts = (value('fullName') ?? '').split(/\s+/).filter(Boolean);
    const firstName = value('firstName') ?? (parts.length > 1 ? parts.slice(0, -1).join(' ') : '');
    const lastName = value('lastName') ?? parts.at(-1) ?? 'Unknown';
    const lead = { firstName, lastName, email: value('email')?.toLowerCase(), phone: value('phone'), company: value('company'), source: `Form: ${s.form.name}`.slice(0, 60) };
    const row = await tx.crmLead.create({ data: { ...lead, organizationId: org, ownerId: s.form.createdById, score: scoreLead(lead) } });
    await tx.outboxEvent.create({ data: { organizationId: org, type: 'crm.lead.created', payload: { leadId: row.id } } });
    await tx.formSubmission.update({ where: { id: s.id }, data: { leadId: row.id } });
    await tx.notification.create({ data: { organizationId: org, userId: s.form.createdById, title: 'New lead from a form', body: `${firstName} ${lastName}`.trim(), link: `/crm/leads/${row.id}` } });
  }
}
