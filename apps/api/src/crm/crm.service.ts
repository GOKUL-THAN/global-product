import { NotificationService } from '../common/notification.service';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import * as d from './crm.dto';
import { parseCsv, toCsv } from './csv';

type Entity = 'lead' | 'contact' | 'account' | 'deal';
const CFG: Record<Entity, { model: string; search: string[]; sorts: string[]; label: string }> = {
  lead: { model: 'crmLead', search: ['firstName', 'lastName', 'company', 'email'], sorts: ['createdAt', 'updatedAt', 'lastName', 'score'], label: 'lead' },
  contact: { model: 'crmContact', search: ['firstName', 'lastName', 'email', 'phone'], sorts: ['createdAt', 'updatedAt', 'lastName'], label: 'contact' },
  account: { model: 'crmAccount', search: ['name', 'industry', 'city'], sorts: ['createdAt', 'updatedAt', 'name'], label: 'account' },
  deal: { model: 'crmDeal', search: ['name'], sorts: ['createdAt', 'updatedAt', 'name', 'amountPaise'], label: 'deal' },
};
const ser = (r: any) => (r && typeof r.amountPaise === 'bigint' ? { ...r, amountPaise: Number(r.amountPaise) } : r);

export function scoreLead(l: { email?: string | null; phone?: string | null; company?: string | null; source?: string | null; status?: string | null }) {
  let s = 0;
  if (l.email) s += 20; if (l.phone) s += 15; if (l.company) s += 10;
  s += ({ referral: 25, website: 15, event: 10 } as Record<string, number>)[(l.source ?? '').toLowerCase()] ?? 0;
  if (l.status === 'QUALIFIED') s += 30; else if (l.status === 'CONTACTED') s += 10; else if (l.status === 'UNQUALIFIED') s -= 20;
  return Math.max(0, Math.min(100, s));
}

@Injectable()
export class CrmService {
  constructor(private prisma: PrismaService, private audit: AuditService, private notices: NotificationService) {}
  private m(e: Entity): any { return (this.prisma as any)[CFG[e].model]; }

  // ───────── validation helpers ─────────
  private async checkRefs(u: AuthUser, r: { ownerId?: string; accountId?: string; contactId?: string }) {
    if (r.ownerId && !(await this.prisma.organizationUser.findFirst({ where: { organizationId: u.organizationId, userId: r.ownerId, status: 'ACTIVE' } })))
      throw new BadRequestException('ownerId is not an active member of this organization');
    if (r.accountId && !(await this.prisma.crmAccount.findFirst({ where: { id: r.accountId, organizationId: u.organizationId, deletedAt: null } })))
      throw new BadRequestException('accountId not found');
    if (r.contactId && !(await this.prisma.crmContact.findFirst({ where: { id: r.contactId, organizationId: u.organizationId, deletedAt: null } })))
      throw new BadRequestException('contactId not found');
  }
  private async checkCustom(u: AuthUser, entity: Entity, custom: Record<string, unknown> | undefined, requireAll: boolean) {
    const defs = await this.prisma.crmCustomField.findMany({ where: { organizationId: u.organizationId, entity } });
    const v = custom ?? {};
    for (const k of Object.keys(v)) if (!defs.some((f) => f.key === k)) throw new BadRequestException(`Unknown custom field "${k}"`);
    for (const f of defs) {
      const val = v[f.key];
      if (val === undefined || val === null || val === '') { if (f.required && requireAll) throw new BadRequestException(`Custom field "${f.label}" is required`); continue; }
      const ok = f.type === 'NUMBER' ? typeof val === 'number' : f.type === 'BOOLEAN' ? typeof val === 'boolean' : f.type === 'DATE' ? typeof val === 'string' && !isNaN(Date.parse(val)) : typeof val === 'string';
      if (!ok) throw new BadRequestException(`Custom field "${f.label}" must be ${f.type}`);
    }
  }

  // ───────── generic CRUD ─────────
  async list(u: AuthUser, e: Entity, q: d.ListQuery) {
    const c = CFG[e]; const page = q.page ?? 1, pageSize = q.pageSize ?? 20;
    const where: any = { organizationId: u.organizationId, deletedAt: null };
    if (q.q) where.OR = c.search.map((f) => ({ [f]: { contains: q.q, mode: 'insensitive' } }));
    if (q.ownerId) where.ownerId = q.ownerId;
    if (e === 'lead') { if (q.status) where.status = q.status; if (q.source) where.source = { equals: q.source, mode: 'insensitive' }; }
    if (e === 'deal' && q.stage) where.stage = q.stage;
    if ((e === 'contact' || e === 'deal') && q.accountId) where.accountId = q.accountId;
    const sort = c.sorts.includes(q.sort ?? '') ? q.sort! : 'createdAt';
    const [total, items] = await Promise.all([
      this.m(e).count({ where }),
      this.m(e).findMany({ where, orderBy: { [sort]: q.dir ?? 'desc' }, skip: (page - 1) * pageSize, take: pageSize,
        ...(e === 'deal' ? { include: { account: { select: { id: true, name: true } }, contact: { select: { id: true, firstName: true, lastName: true } } } } : {}),
        ...(e === 'contact' ? { include: { account: { select: { id: true, name: true } } } } : {}) }),
    ]);
    return { total, page, pageSize, items: items.map(ser) };
  }
  async get(u: AuthUser, e: Entity, id: string) {
    const row = await this.m(e).findFirst({ where: { id, organizationId: u.organizationId, deletedAt: null } });
    if (!row) throw new NotFoundException(`${CFG[e].label} not found`);
    const activities = await this.prisma.crmActivity.findMany({ where: { organizationId: u.organizationId, entity: e, entityId: id }, orderBy: { createdAt: 'desc' }, take: 50 });
    return { ...ser(row), activities };
  }
  async create(u: AuthUser, e: Entity, body: any) {
    await this.checkRefs(u, body); await this.checkCustom(u, e, body.custom, true);
    const data: any = { ...body, organizationId: u.organizationId, ownerId: body.ownerId ?? u.id };
    if (e === 'lead') data.score = scoreLead(data);
    if (e === 'deal') { data.stage ??= 'PROSPECTING'; data.probability = d.STAGE_PROB[data.stage]; data.amountPaise = BigInt(data.amountPaise ?? 0); if (data.expectedClose) data.expectedClose = new Date(data.expectedClose); }
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await (tx as any)[CFG[e].model].create({ data });
      if (e === 'lead') await tx.outboxEvent.create({ data: { organizationId: u.organizationId, type: 'crm.lead.created', payload: { leadId: created.id } } });
      return created;
    });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `crm.${e}.created`, entity: `crm_${e}`, entityId: row.id });
    return ser(row);
  }
  async update(u: AuthUser, e: Entity, id: string, rawBody: any) {
    const body = Object.fromEntries(Object.entries(rawBody).filter(([, v]) => v !== undefined)) as any; // DTO fields default to own `undefined` props
    const cur = await this.m(e).findFirst({ where: { id, organizationId: u.organizationId, deletedAt: null } });
    if (!cur) throw new NotFoundException(`${CFG[e].label} not found`);
    if (e === 'lead' && cur.status === 'CONVERTED') throw new ConflictException('Converted leads are read-only');
    if (e === 'deal' && ['WON', 'LOST'].includes(cur.stage)) throw new ConflictException('Closed deals are read-only; reopen via stage change');
    await this.checkRefs(u, body); if (body.custom) await this.checkCustom(u, e, body.custom, false);
    const data: any = { ...body };
    if (e === 'lead') data.score = scoreLead({ ...cur, ...body });
    if (e === 'deal') { if (data.amountPaise !== undefined) data.amountPaise = BigInt(data.amountPaise); if (data.expectedClose) data.expectedClose = new Date(data.expectedClose); }
    const row = await this.m(e).update({ where: { id }, data });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `crm.${e}.updated`, entity: `crm_${e}`, entityId: id, metadata: { fields: Object.keys(body) } });
    return ser(row);
  }
  async remove(u: AuthUser, e: Entity, id: string) {
    const r = await this.m(e).updateMany({ where: { id, organizationId: u.organizationId, deletedAt: null }, data: { deletedAt: new Date() } });
    if (!r.count) throw new NotFoundException(`${CFG[e].label} not found`);
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `crm.${e}.deleted`, entity: `crm_${e}`, entityId: id });
    return { deleted: true };
  }

  // ───────── leads ─────────
  async convertLead(u: AuthUser, id: string, b: d.ConvertDto) {
    return this.prisma.$transaction(async (tx) => {
      const lead = await tx.crmLead.findFirst({ where: { id, organizationId: u.organizationId, deletedAt: null } });
      if (!lead) throw new NotFoundException('lead not found');
      if (lead.status === 'CONVERTED') throw new ConflictException('Lead already converted');
      const account = lead.company ? await tx.crmAccount.create({ data: { organizationId: u.organizationId, name: lead.company, ownerId: lead.ownerId } }) : null;
      const contact = await tx.crmContact.create({ data: { organizationId: u.organizationId, accountId: account?.id, firstName: lead.firstName, lastName: lead.lastName, email: lead.email, phone: lead.phone, ownerId: lead.ownerId, custom: lead.custom ?? undefined } });
      const deal = await tx.crmDeal.create({ data: { organizationId: u.organizationId, name: b.dealName ?? `${lead.company ?? `${lead.firstName} ${lead.lastName}`} – opportunity`, amountPaise: BigInt(b.amountPaise ?? 0), stage: 'QUALIFICATION', probability: d.STAGE_PROB.QUALIFICATION, accountId: account?.id, contactId: contact.id, ownerId: lead.ownerId } });
      await tx.crmLead.update({ where: { id }, data: { status: 'CONVERTED', convertedAt: new Date(), convertedDealId: deal.id } });
      await tx.auditLog.create({ data: { organizationId: u.organizationId, userId: u.id, action: 'crm.lead.converted', entity: 'crm_lead', entityId: id, metadata: { dealId: deal.id } } });
      return { accountId: account?.id ?? null, contactId: contact.id, dealId: deal.id };
    });
  }
  async assign(u: AuthUser, b: d.AssignDto) {
    if (!b.ownerIds.length) throw new BadRequestException('ownerIds required');
    for (const o of b.ownerIds) await this.checkRefs(u, { ownerId: o });
    const leads = await this.prisma.crmLead.findMany({ where: { id: { in: b.leadIds }, organizationId: u.organizationId, deletedAt: null }, select: { id: true } });
    if (leads.length !== new Set(b.leadIds).size) throw new BadRequestException('One or more leads not found');
    await this.prisma.$transaction(leads.map((l, i) => this.prisma.crmLead.update({ where: { id: l.id }, data: { ownerId: b.ownerIds[i % b.ownerIds.length] } })));
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'crm.lead.assigned', metadata: { count: leads.length, owners: b.ownerIds } });
    await this.notices.notify(u.organizationId, b.ownerIds.slice(0, leads.length), { title: 'Leads were assigned to you', link: '/crm/leads' }, u.id);
    return { assigned: leads.length };
  }

  // ───────── deals ─────────
  async setStage(u: AuthUser, id: string, b: d.StageDto) {
    const deal = await this.prisma.crmDeal.findFirst({ where: { id, organizationId: u.organizationId, deletedAt: null } });
    if (!deal) throw new NotFoundException('deal not found');
    if (b.stage === 'LOST' && !b.lostReason) throw new BadRequestException('lostReason is required when marking a deal lost');
    const closing = b.stage === 'WON' || b.stage === 'LOST';
    const row = await this.prisma.$transaction(async (tx) => {
      const r = await tx.crmDeal.update({ where: { id }, data: { stage: b.stage, probability: d.STAGE_PROB[b.stage], closedAt: closing ? new Date() : null, lostReason: b.stage === 'LOST' ? b.lostReason : null } });
      if (b.stage === 'WON' && deal.stage !== 'WON')
        await tx.outboxEvent.create({ data: { organizationId: u.organizationId, type: 'crm.deal.won', payload: { dealId: id, accountId: deal.accountId, contactId: deal.contactId, amountPaise: Number(deal.amountPaise) } } });
      await tx.auditLog.create({ data: { organizationId: u.organizationId, userId: u.id, action: 'crm.deal.stage_changed', entity: 'crm_deal', entityId: id, metadata: { from: deal.stage, to: b.stage } } });
      return r;
    });
    return ser(row);
  }
  async pipeline(u: AuthUser) {
    const g = await this.prisma.crmDeal.groupBy({ by: ['stage'], where: { organizationId: u.organizationId, deletedAt: null }, _count: true, _sum: { amountPaise: true } });
    return d.DEAL_STAGES.map((s) => { const x = g.find((r) => r.stage === s); return { stage: s, count: x?._count ?? 0, amountPaise: Number(x?._sum.amountPaise ?? 0) }; });
  }
  async forecast(u: AuthUser) {
    const open = await this.prisma.crmDeal.findMany({ where: { organizationId: u.organizationId, deletedAt: null, stage: { notIn: ['WON', 'LOST'] } }, select: { amountPaise: true, probability: true, expectedClose: true } });
    const buckets = new Map<string, { month: string; deals: number; totalPaise: number; weightedPaise: number }>();
    for (const x of open) {
      const month = x.expectedClose ? x.expectedClose.toISOString().slice(0, 7) : 'unscheduled';
      const b = buckets.get(month) ?? { month, deals: 0, totalPaise: 0, weightedPaise: 0 };
      b.deals++; b.totalPaise += Number(x.amountPaise); b.weightedPaise += Math.round((Number(x.amountPaise) * x.probability) / 100);
      buckets.set(month, b);
    }
    const months = [...buckets.values()].sort((a, b) => a.month.localeCompare(b.month));
    return { months, totalPaise: months.reduce((s, m) => s + m.totalPaise, 0), weightedPaise: months.reduce((s, m) => s + m.weightedPaise, 0) };
  }

  // ───────── activities ─────────
  async listActivities(u: AuthUser, q: d.ActivityQuery) {
    const where: any = { organizationId: u.organizationId };
    if (q.entity) where.entity = q.entity; if (q.entityId) where.entityId = q.entityId; if (q.mine) where.assigneeId = u.id;
    if (q.state === 'done') where.completedAt = { not: null };
    if (q.state === 'open') where.completedAt = null;
    if (q.state === 'overdue') { where.completedAt = null; where.dueAt = { lt: new Date() }; }
    return this.prisma.crmActivity.findMany({ where, orderBy: [{ dueAt: 'asc' }, { createdAt: 'desc' }], take: 200 });
  }
  async createActivity(u: AuthUser, b: d.ActivityDto) {
    if (!!b.entity !== !!b.entityId) throw new BadRequestException('entity and entityId must be provided together');
    if (b.entity) {
      const exists = await this.m(b.entity as Entity).findFirst({ where: { id: b.entityId, organizationId: u.organizationId, deletedAt: null }, select: { id: true } });
      if (!exists) throw new BadRequestException('Related record not found');
    }
    await this.checkRefs(u, { ownerId: b.assigneeId });
    const a = await this.prisma.crmActivity.create({ data: { ...b, dueAt: b.dueAt ? new Date(b.dueAt) : undefined, organizationId: u.organizationId, assigneeId: b.assigneeId ?? u.id, createdById: u.id } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'crm.activity.created', entity: 'crm_activity', entityId: a.id });
    return a;
  }
  async completeActivity(u: AuthUser, id: string) {
    const r = await this.prisma.crmActivity.updateMany({ where: { id, organizationId: u.organizationId, completedAt: null }, data: { completedAt: new Date() } });
    if (!r.count) throw new NotFoundException('Open activity not found');
    return { completed: true };
  }
  async deleteActivity(u: AuthUser, id: string) {
    const r = await this.prisma.crmActivity.deleteMany({ where: { id, organizationId: u.organizationId } });
    if (!r.count) throw new NotFoundException('Activity not found');
    return { deleted: true };
  }

  // ───────── custom fields ─────────
  listFields(u: AuthUser) { return this.prisma.crmCustomField.findMany({ where: { organizationId: u.organizationId }, orderBy: [{ entity: 'asc' }, { key: 'asc' }] }); }
  async createField(u: AuthUser, b: d.CustomFieldDto) {
    if (!/^[a-z][a-z0-9_]*$/.test(b.key)) throw new BadRequestException('key must be lowercase snake_case');
    try { return await this.prisma.crmCustomField.create({ data: { ...b, organizationId: u.organizationId } }); }
    catch (e: any) { if (e.code === 'P2002') throw new ConflictException('Field key already exists'); throw e; }
  }
  async deleteField(u: AuthUser, id: string) {
    const r = await this.prisma.crmCustomField.deleteMany({ where: { id, organizationId: u.organizationId } });
    if (!r.count) throw new NotFoundException('Field not found');
    return { deleted: true };
  }

  // ───────── import / export ─────────
  async exportCsv(u: AuthUser, e: 'lead' | 'contact') {
    const rows = await this.m(e).findMany({ where: { organizationId: u.organizationId, deletedAt: null }, orderBy: { createdAt: 'asc' }, take: 50000 });
    const cols = e === 'lead' ? ['firstName', 'lastName', 'company', 'email', 'phone', 'source', 'status', 'score'] : ['firstName', 'lastName', 'email', 'phone', 'title'];
    return toCsv(cols, rows.map((r: any) => cols.map((c) => r[c])));
  }
  async importCsv(u: AuthUser, e: 'lead' | 'contact', csv: string) {
    const [header, ...rows] = parseCsv(csv);
    if (!header) throw new BadRequestException('Empty CSV');
    const h = header.map((x) => x.trim());
    for (const need of ['firstName', 'lastName']) if (!h.includes(need)) throw new BadRequestException(`CSV must have a "${need}" column`);
    if (rows.length > 5000) throw new BadRequestException('Maximum 5000 rows per import');
    const allowed = e === 'lead' ? ['firstName', 'lastName', 'company', 'email', 'phone', 'source'] : ['firstName', 'lastName', 'email', 'phone', 'title'];
    const emailRe = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
    const good: any[] = []; const errors: { row: number; error: string }[] = [];
    rows.forEach((r, i) => {
      const rec: any = {}; h.forEach((k, j) => { if (allowed.includes(k) && r[j]?.trim()) rec[k] = r[j].trim(); });
      if (!rec.firstName || !rec.lastName) return errors.push({ row: i + 2, error: 'firstName and lastName are required' });
      if (rec.email && !emailRe.test(rec.email)) return errors.push({ row: i + 2, error: 'invalid email' });
      good.push({ ...rec, organizationId: u.organizationId, ownerId: u.id, ...(e === 'lead' ? { score: scoreLead(rec) } : {}) });
    });
    if (good.length && e === 'contact') await this.prisma.crmContact.createMany({ data: good });
    if (good.length && e === 'lead') await this.prisma.$transaction(async (tx) => {
      const made = await tx.crmLead.createManyAndReturn({ data: good, select: { id: true } });
      await tx.outboxEvent.createMany({ data: made.map((l) => ({ organizationId: u.organizationId, type: 'crm.lead.created', payload: { leadId: l.id } })) });
    });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `crm.${e}.imported`, metadata: { imported: good.length, rejected: errors.length } });
    return { imported: good.length, rejected: errors.length, errors: errors.slice(0, 50) };
  }

  // ───────── dashboard ─────────
  async dashboard(u: AuthUser) {
    const o = u.organizationId; const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const [leadsByStatus, leadsBySource, totalLeads, converted, contacts, accounts, openDeals, wonMonth, overdue, pipeline] = await Promise.all([
      this.prisma.crmLead.groupBy({ by: ['status'], where: { organizationId: o, deletedAt: null }, _count: true }),
      this.prisma.crmLead.groupBy({ by: ['source'], where: { organizationId: o, deletedAt: null }, _count: true }),
      this.prisma.crmLead.count({ where: { organizationId: o, deletedAt: null } }),
      this.prisma.crmLead.count({ where: { organizationId: o, deletedAt: null, status: 'CONVERTED' } }),
      this.prisma.crmContact.count({ where: { organizationId: o, deletedAt: null } }),
      this.prisma.crmAccount.count({ where: { organizationId: o, deletedAt: null } }),
      this.prisma.crmDeal.aggregate({ where: { organizationId: o, deletedAt: null, stage: { notIn: ['WON', 'LOST'] } }, _count: true, _sum: { amountPaise: true } }),
      this.prisma.crmDeal.aggregate({ where: { organizationId: o, deletedAt: null, stage: 'WON', closedAt: { gte: monthStart } }, _count: true, _sum: { amountPaise: true } }),
      this.prisma.crmActivity.count({ where: { organizationId: o, completedAt: null, dueAt: { lt: new Date() } } }),
      this.pipeline(u),
    ]);
    return {
      leads: totalLeads, contacts, accounts,
      conversionRatePct: totalLeads ? Math.round((converted / totalLeads) * 1000) / 10 : 0,
      openDeals: openDeals._count, openPipelinePaise: Number(openDeals._sum.amountPaise ?? 0),
      wonThisMonth: wonMonth._count, wonThisMonthPaise: Number(wonMonth._sum.amountPaise ?? 0),
      overdueActivities: overdue,
      leadsByStatus: leadsByStatus.map((x) => ({ status: x.status, count: x._count })),
      leadsBySource: leadsBySource.map((x) => ({ source: x.source ?? 'Unknown', count: x._count })),
      pipeline,
    };
  }
}
