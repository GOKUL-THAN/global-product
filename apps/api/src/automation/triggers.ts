import type { Prisma } from '@prisma/client';

type Tx = Prisma.TransactionClient;
export type Record_ = Record<string, string | number>;
export interface Loaded { data: Record_; /** CRM record a follow-up task can be attached to. */ crm?: { entity: 'lead' | 'deal'; id: string }; contact?: { name: string; email: string } }
export interface Trigger {
  label: string; product: string; /** The flow owner needs this to receive the record's data. */ permission: string;
  fields: Record<string, 'text' | 'number'>;
  hasContact?: boolean; hasCrmRecord?: boolean;
  load(tx: Tx, org: string, payload: any): Promise<Loaded | null>;
}

const rupees = (p: bigint) => Number(p) / 100;
const person = async (tx: Tx, id: string | null | undefined) => (id ? (await tx.user.findUnique({ where: { id }, select: { fullName: true } }))?.fullName ?? '' : '');
const contact = (name: string, email: string | null | undefined) => (email ? { name: name.trim().length >= 2 ? name.trim() : email, email: email.toLowerCase() } : undefined);

/** Events a flow can start from. Amounts are in rupees, as people type them. */
export const TRIGGERS: Record<string, Trigger> = {
  'crm.lead.created': {
    label: 'A lead is created', product: 'crm', permission: 'crm.read', hasContact: true, hasCrmRecord: true,
    fields: { name: 'text', company: 'text', email: 'text', source: 'text', score: 'number' },
    async load(tx, org, p) {
      const l = await tx.crmLead.findFirst({ where: { id: p.leadId, organizationId: org, deletedAt: null } });
      if (!l) return null;
      const name = `${l.firstName} ${l.lastName}`.trim();
      return { data: { name, company: l.company ?? '', email: l.email ?? '', source: l.source ?? '', score: l.score }, crm: { entity: 'lead', id: l.id }, contact: contact(name, l.email) };
    },
  },
  'creator.record.created': {
    // Needs creator.admin because app data can be private to its members.
    label: 'A Creator record is added', product: 'creator', permission: 'creator.admin',
    fields: { app: 'text', table: 'text', title: 'text' },
    async load(tx, org, p) {
      const r = await tx.creatorRecord.findFirst({ where: { id: p.recordId, organizationId: org }, include: { table: { include: { app: true } } } });
      if (!r) return null;
      const first = Object.values(r.data as Record<string, unknown>).find((v) => typeof v === 'string');
      return { data: { app: r.table.app.name, table: r.table.name, title: String(first ?? 'Untitled') } };
    },
  },
  'crm.deal.won': {
    label: 'A deal is won', product: 'crm', permission: 'crm.read', hasContact: true, hasCrmRecord: true,
    fields: { name: 'text', account: 'text', amount: 'number' },
    async load(tx, org, p) {
      const d = await tx.crmDeal.findFirst({ where: { id: p.dealId, organizationId: org, deletedAt: null }, include: { account: true, contact: true } });
      if (!d) return null;
      return { data: { name: d.name, account: d.account?.name ?? '', amount: rupees(d.amountPaise) }, crm: { entity: 'deal', id: d.id }, contact: d.contact ? contact(`${d.contact.firstName} ${d.contact.lastName}`, d.contact.email) : undefined };
    },
  },
  'desk.ticket.created': {
    label: 'A support ticket is created', product: 'desk', permission: 'desk.read',
    fields: { code: 'text', subject: 'text', priority: 'text', requester: 'text' },
    async load(tx, org, p) {
      const t = await tx.deskTicket.findFirst({ where: { id: p.ticketId, organizationId: org } });
      return t && { data: { code: t.code, subject: t.subject, priority: t.priority, requester: t.requesterName } };
    },
  },
  'forms.submitted': {
    label: 'A form is submitted', product: 'forms', permission: 'forms.write', hasContact: true,
    fields: { form: 'text', name: 'text', email: 'text' },
    async load(tx, org, p) {
      const s = await tx.formSubmission.findFirst({ where: { id: p.submissionId, organizationId: org }, include: { form: true } });
      if (!s) return null;
      const fields = s.form.fields as unknown as { key: string; type: string; leadField?: string }[];
      const answers = s.data as Record<string, string>;
      const email = answers[fields.find((f) => f.type === 'email')?.key ?? ''] ?? '';
      const name = answers[fields.find((f) => f.leadField === 'fullName' || f.key === 'name')?.key ?? ''] ?? '';
      return { data: { form: s.form.name, name, email }, contact: contact(name, email) };
    },
  },
  'people.leave.requested': {
    label: 'Leave is requested', product: 'people', permission: 'people.write',
    fields: { employee: 'text', days: 'number', startDate: 'text' },
    async load(tx, org, p) {
      const r = await tx.hrLeaveRequest.findFirst({ where: { id: p.requestId, organizationId: org } });
      if (!r) return null;
      const e = await tx.hrEmployee.findUnique({ where: { id: r.employeeId }, select: { fullName: true } });
      return { data: { employee: e?.fullName ?? '', days: r.halfDays / 2, startDate: r.startDate.toISOString().slice(0, 10) } };
    },
  },
  'recruit.application.hired': {
    label: 'A candidate is hired', product: 'recruit', permission: 'recruit.read',
    fields: { candidate: 'text', job: 'text' },
    async load(tx, org, p) {
      const a = await tx.recApplication.findFirst({ where: { id: p.applicationId, organizationId: org }, include: { candidate: true, job: true } });
      return a && { data: { candidate: a.candidate.fullName, job: a.job.title } };
    },
  },
  'expense.claim.approved': {
    label: 'An expense claim is approved', product: 'expense', permission: 'expense.admin',
    fields: { code: 'text', title: 'text', claimant: 'text', amount: 'number' },
    async load(tx, org, p) {
      const c = await tx.expClaim.findFirst({ where: { id: p.claimId, organizationId: org } });
      return c && { data: { code: c.code, title: c.title, claimant: await person(tx, c.userId), amount: rupees(c.totalPaise) } };
    },
  },
  'billing.invoice.created': {
    label: 'A subscription invoice is raised', product: 'billing', permission: 'billing.read',
    fields: { subscription: 'text', customer: 'text', plan: 'text', amount: 'number' },
    async load(tx, org, p) {
      const c = await tx.billCharge.findFirst({ where: { id: p.chargeId, organizationId: org }, include: { subscription: { include: { plan: true } } } });
      if (!c) return null;
      const party = await tx.booksParty.findFirst({ where: { id: c.subscription.customerId, organizationId: org } });
      return { data: { subscription: c.subscription.code, customer: party?.name ?? '', plan: c.subscription.plan.name, amount: rupees(c.amountPaise) } };
    },
  },
  'commerce.order.placed': {
    label: 'An online order is placed', product: 'commerce', permission: 'commerce.read', hasContact: true,
    fields: { code: 'text', customer: 'text', email: 'text', total: 'number' },
    async load(tx, org, p) {
      const o = await tx.comOrder.findFirst({ where: { id: p.orderId, organizationId: org } });
      return o && { data: { code: o.code, customer: o.customerName, email: o.email, total: rupees(o.totalPaise) }, contact: contact(o.customerName, o.email) };
    },
  },
  'sign.request.completed': {
    label: 'A document is fully signed', product: 'sign', permission: 'sign.write',
    fields: { title: 'text', document: 'text' },
    async load(tx, org, p) {
      const r = await tx.signSignatureRequest.findFirst({ where: { id: p.requestId, organizationId: org }, include: { document: true } });
      return r && { data: { title: (r as any).title ?? r.document.title, document: r.document.title } };
    },
  },

  /** Scheduled interval trigger: fires on a time schedule, not from a record event. No record is loaded. */
  'schedule.interval': {
    label: 'On a schedule', product: 'automation', permission: 'automation.write',
    fields: {},
    async load() { return null; },
  },
};

export const OPERATORS = ['equals', 'not_equals', 'contains', 'greater_than', 'less_than', 'is_empty', 'is_not_empty'] as const;
export interface Condition { field: string; op: (typeof OPERATORS)[number]; value?: string }

export function matches(conditions: Condition[], data: Record_) {
  return conditions.every(({ field, op, value = '' }) => {
    const a = String(data[field] ?? '').trim().toLowerCase(), b = value.trim().toLowerCase();
    switch (op) {
      case 'equals': return a === b;
      case 'not_equals': return a !== b;
      case 'contains': return a.includes(b);
      case 'greater_than': return a !== '' && Number(a) > Number(b);
      case 'less_than': return a !== '' && Number(a) < Number(b);
      case 'is_empty': return a === '';
      case 'is_not_empty': return a !== '';
      default: return false;
    }
  });
}

/** Replaces {{field}} with the record's value; unknown names are rejected when the flow is saved. */
export const fill = (template: string, data: Record_) => template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => String(data[k] ?? ''));
export const placeholders = (template: string) => [...template.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]);
