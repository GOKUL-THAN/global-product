import { Prisma } from '@prisma/client';
import { NotificationService } from '../common/notification.service';
import { definitionError, recordError, withDefaults } from '../common/fields';
import { checkStageRules, territoryFor } from './stage-rules';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import * as d from './crm.dto';
import { stagesFor } from './pipelines';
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

const CRM_ENTITIES = ['lead', 'contact', 'account', 'deal'];

@Injectable()
export class CrmService {
  constructor(private prisma: PrismaService, private audit: AuditService, private notices: NotificationService) {}
  private m(e: Entity): any { return (this.prisma as any)[CFG[e].model]; }

  /** With private records on, people without crm.admin only see what they own. */
  private async scope(u: AuthUser, field: 'ownerId' | 'assigneeId' = 'ownerId'): Promise<Record<string, string>> {
    if (u.permissions.has('crm.admin')) return {};
    const s = await this.prisma.crmSettings.findUnique({ where: { organizationId: u.organizationId } });
    return s?.privateRecords ? { [field]: u.id } : {};
  }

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
    // Defaults apply to new records only; editing never puts back a value someone cleared.
    const v = requireAll ? withDefaults(defs, custom) : (custom ?? {});
    const problem = recordError(defs, v, requireAll);
    if (problem) throw new BadRequestException(problem);
    return { values: v, keys: new Set(defs.map((f) => f.key)) };
  }

  // ───────── generic CRUD ─────────
  async list(u: AuthUser, e: Entity, q: d.ListQuery) {
    const c = CFG[e]; const page = q.page ?? 1, pageSize = q.pageSize ?? 20;
    const where: any = { organizationId: u.organizationId, deletedAt: null };
    const own = await this.scope(u);
    if (q.q) where.OR = c.search.map((f) => ({ [f]: { contains: q.q, mode: 'insensitive' } }));
    if (q.ownerId) where.ownerId = q.ownerId;
    if (e === 'lead') { if (q.status) where.status = q.status; if (q.source) where.source = { equals: q.source, mode: 'insensitive' }; }
    if (e === 'deal' && q.stage) where.stage = q.stage;
    if (e === 'deal' && q.pipelineId) where.pipelineId = q.pipelineId === 'default' ? null : q.pipelineId;
    if ((e === 'contact' || e === 'deal') && q.accountId) where.accountId = q.accountId;
    Object.assign(where, own);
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
    const row = await this.m(e).findFirst({ where: { id, organizationId: u.organizationId, deletedAt: null, ...(await this.scope(u)) } });
    if (!row) throw new NotFoundException(`${CFG[e].label} not found`);
    const activities = await this.prisma.crmActivity.findMany({ where: { organizationId: u.organizationId, entity: e, entityId: id }, orderBy: { createdAt: 'desc' }, take: 50 });
    return { ...ser(row), activities };
  }
  async create(u: AuthUser, e: Entity, body: any) {
    await this.checkRefs(u, body);
    const { values } = await this.checkCustom(u, e, body.custom, true);
    const data: any = { ...body, organizationId: u.organizationId, ownerId: body.ownerId ?? u.id, ...(Object.keys(values).length ? { custom: values } : {}) };
    // A lead from a territory's state goes to that territory's owner unless someone was named.
    if (e === 'lead' && !body.ownerId && data.stateCode) {
      const t = await territoryFor(this.prisma, u.organizationId, data.stateCode);
      if (t && (await this.prisma.organizationUser.findFirst({ where: { organizationId: u.organizationId, userId: t.ownerId, status: 'ACTIVE' } }))) data.ownerId = t.ownerId;
    }
    if (e === 'lead') data.score = scoreLead(data);
    if (e === 'deal') {
      const stages = await stagesFor(this.prisma, u.organizationId, data.pipelineId);
      data.stage ??= stages[0].key;
      await checkStageRules(this.prisma, u.organizationId, data.pipelineId, data.stage, data);
      const stage = stages.find((x) => x.key === data.stage && x.key !== 'WON' && x.key !== 'LOST');
      if (!stage) throw new BadRequestException('That stage is not an open stage of the pipeline');
      data.probability = stage.probability; data.amountPaise = BigInt(data.amountPaise ?? 0); if (data.expectedClose) data.expectedClose = new Date(data.expectedClose); }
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
    const cur = await this.m(e).findFirst({ where: { id, organizationId: u.organizationId, deletedAt: null, ...(await this.scope(u)) } });
    if (!cur) throw new NotFoundException(`${CFG[e].label} not found`);
    if (e === 'lead' && cur.status === 'CONVERTED') throw new ConflictException('Converted leads are read-only');
    if (e === 'deal' && ['WON', 'LOST'].includes(cur.stage)) throw new ConflictException('Closed deals are read-only; reopen via stage change');
    await this.checkRefs(u, body);
    const data: any = { ...body };
    if (body.custom) {
      const { values, keys } = await this.checkCustom(u, e, body.custom, false);
      // What was stored under a since-deleted field stays on the record.
      const kept = Object.entries((cur.custom ?? {}) as Record<string, unknown>).filter(([k]) => !keys.has(k));
      data.custom = { ...Object.fromEntries(kept), ...values };
    }
    if (e === 'lead') data.score = scoreLead({ ...cur, ...body });
    if (e === 'deal') { if (data.amountPaise !== undefined) data.amountPaise = BigInt(data.amountPaise); if (data.expectedClose) data.expectedClose = new Date(data.expectedClose); }
    const row = await this.m(e).update({ where: { id }, data });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `crm.${e}.updated`, entity: `crm_${e}`, entityId: id, metadata: { fields: Object.keys(body) } });
    return ser(row);
  }
  async remove(u: AuthUser, e: Entity, id: string) {
    const r = await this.m(e).updateMany({ where: { id, organizationId: u.organizationId, deletedAt: null, ...(await this.scope(u)) }, data: { deletedAt: new Date() } });
    if (!r.count) throw new NotFoundException(`${CFG[e].label} not found`);
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `crm.${e}.deleted`, entity: `crm_${e}`, entityId: id });
    return { deleted: true };
  }

  // ───────── leads ─────────
  async convertLead(u: AuthUser, id: string, b: d.ConvertDto) {
    const own = await this.scope(u);
    return this.prisma.$transaction(async (tx) => {
      const lead = await tx.crmLead.findFirst({ where: { id, organizationId: u.organizationId, deletedAt: null, ...own } });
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
    const deal = await this.prisma.crmDeal.findFirst({ where: { id, organizationId: u.organizationId, deletedAt: null, ...(await this.scope(u)) } });
    if (!deal) throw new NotFoundException('deal not found');
    if (b.stage === 'LOST' && !b.lostReason) throw new BadRequestException('lostReason is required when marking a deal lost');
    const closing = b.stage === 'WON' || b.stage === 'LOST';
    const stage = (await stagesFor(this.prisma, u.organizationId, deal.pipelineId)).find((x) => x.key === b.stage);
    if (!stage) throw new BadRequestException('That stage is not part of this deal’s pipeline');
    if (b.stage !== 'LOST' && b.stage !== deal.stage) await checkStageRules(this.prisma, u.organizationId, deal.pipelineId, b.stage, deal);
    const row = await this.prisma.$transaction(async (tx) => {
      const r = await tx.crmDeal.update({ where: { id }, data: { stage: b.stage, probability: stage.probability, closedAt: closing ? new Date() : null, lostReason: b.stage === 'LOST' ? b.lostReason : null } });
      if (b.stage === 'WON' && deal.stage !== 'WON')
        await tx.outboxEvent.create({ data: { organizationId: u.organizationId, type: 'crm.deal.won', payload: { dealId: id, accountId: deal.accountId, contactId: deal.contactId, amountPaise: Number(deal.amountPaise) } } });
      await tx.auditLog.create({ data: { organizationId: u.organizationId, userId: u.id, action: 'crm.deal.stage_changed', entity: 'crm_deal', entityId: id, metadata: { from: deal.stage, to: b.stage } } });
      return r;
    });
    return ser(row);
  }
  async pipeline(u: AuthUser, pipelineId?: string) {
    const stages = await stagesFor(this.prisma, u.organizationId, pipelineId);
    const g = await this.prisma.crmDeal.groupBy({ by: ['stage'], where: { organizationId: u.organizationId, pipelineId: pipelineId ?? null, deletedAt: null, ...(await this.scope(u)) }, _count: true, _sum: { amountPaise: true } });
    return stages.map(({ key: s }) => { const x = g.find((r) => r.stage === s); return { stage: s, count: x?._count ?? 0, amountPaise: Number(x?._sum.amountPaise ?? 0) }; });
  }
  async forecast(u: AuthUser) {
    const open = await this.prisma.crmDeal.findMany({ where: { organizationId: u.organizationId, deletedAt: null, ...(await this.scope(u)), stage: { notIn: ['WON', 'LOST'] } }, select: { amountPaise: true, probability: true, expectedClose: true } });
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
    Object.assign(where, await this.scope(u, 'assigneeId'));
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
  listFields(u: AuthUser) { return this.prisma.crmCustomField.findMany({ where: { organizationId: u.organizationId, entity: { in: CRM_ENTITIES } }, orderBy: [{ entity: 'asc' }, { key: 'asc' }] }); }
  async createField(u: AuthUser, b: d.CustomFieldDto) {
    if (!/^[a-z][a-z0-9_]*$/.test(b.key)) throw new BadRequestException('key must be lowercase snake_case');
    const others = await this.prisma.crmCustomField.findMany({ where: { organizationId: u.organizationId, entity: b.entity } });
    const problem = definitionError(b, others);
    if (problem) throw new BadRequestException(problem);
    const { showWhen, defaultValue, ...rest } = b;
    try {
      return await this.prisma.crmCustomField.create({ data: { ...rest, showWhen: showWhen ? { key: showWhen.key, equals: showWhen.equals } : undefined, defaultValue: (defaultValue ?? undefined) as any, organizationId: u.organizationId } });
    }
    catch (e: any) { if (e.code === 'P2002') throw new ConflictException('Field key already exists'); throw e; }
  }
  async deleteField(u: AuthUser, id: string) {
    const field = await this.prisma.crmCustomField.findFirst({ where: { id, organizationId: u.organizationId, entity: { in: CRM_ENTITIES } } });
    if (!field) throw new NotFoundException('Field not found');
    const siblings = await this.prisma.crmCustomField.findMany({ where: { organizationId: u.organizationId, entity: field.entity } });
    const dependent = siblings.find((f) => (f.showWhen as { key?: string } | null)?.key === field.key);
    if (dependent) throw new ConflictException(`"${dependent.label}" is shown based on this field; delete it first`);
    await this.prisma.crmCustomField.delete({ where: { id } });
    return { deleted: true };
  }

  // ───────── import / export ─────────
  async exportCsv(u: AuthUser, e: 'lead' | 'contact') {
    const rows = await this.m(e).findMany({ where: { organizationId: u.organizationId, deletedAt: null, ...(await this.scope(u)) }, orderBy: { createdAt: 'asc' }, take: 50000 });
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

  /** Records sharing an email address, or the last ten digits of a phone number. */
  async duplicates(u: AuthUser, e: 'lead' | 'contact') {
    const own = (await this.scope(u)).ownerId;
    const table = Prisma.raw(e === 'lead' ? 'crm_leads' : 'crm_contacts');
    // Grouped in the database, so every record is compared, however many there are.
    const groups = await this.prisma.$queryRaw<{ key: string; ids: string[] }[]>`
      WITH r AS (
        SELECT id, "createdAt", lower(trim(email)) AS email, regexp_replace(phone, '[^0-9]', '', 'g') AS digits
        FROM ${table} WHERE "organizationId" = ${u.organizationId}::uuid AND "deletedAt" IS NULL ${own ? Prisma.sql`AND "ownerId" = ${own}::uuid` : Prisma.empty}
      ), k AS (
        SELECT 'email:' || email AS key, id, "createdAt" FROM r WHERE email <> ''
        UNION ALL SELECT 'phone:' || right(digits, 10), id, "createdAt" FROM r WHERE length(digits) >= 7
      )
      SELECT key, array_agg(id::text ORDER BY "createdAt", id) AS ids FROM k GROUP BY key HAVING COUNT(*) > 1 ORDER BY MIN("createdAt"), key LIMIT 200`;
    const args = { where: { organizationId: u.organizationId, id: { in: groups.flatMap((g) => g.ids) } }, select: { id: true, firstName: true, lastName: true, email: true, phone: true } };
    const rows = e === 'lead' ? await this.prisma.crmLead.findMany(args) : await this.prisma.crmContact.findMany(args);
    const byId = new Map(rows.map((x) => [x.id, x]));
    return groups.map(({ key, ids }) => ({ by: key.slice(0, key.indexOf(':')), value: key.slice(key.indexOf(':') + 1), records: ids.map((id) => byId.get(id)!) }));
  }

  /** Folds one duplicate into another: links move, blanks are filled, and the other is soft-deleted. */
  async merge(u: AuthUser, e: 'lead' | 'contact', keepId: string, mergeId: string) {
    if (keepId === mergeId) throw new BadRequestException('Choose two different records');
    const org = u.organizationId;
    const where = { organizationId: org, deletedAt: null, ...(await this.scope(u)) };
    await this.prisma.$transaction(async (tx) => {
      for (const id of [keepId, mergeId].sort()) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'merge' + id}))`;
      const table: any = e === 'lead' ? tx.crmLead : tx.crmContact;
      const keep = await table.findFirst({ where: { ...where, id: keepId } });
      const gone = await table.findFirst({ where: { ...where, id: mergeId } });
      if (!keep || !gone) throw new NotFoundException('Record not found');
      if (e === 'lead' && gone.status === 'CONVERTED') throw new ConflictException('Keep the converted lead and merge the other one into it');
      const fill: Record<string, unknown> = {};
      for (const k of e === 'lead' ? ['company', 'email', 'phone', 'source', 'stateCode'] : ['email', 'phone', 'title', 'accountId']) if (!keep[k] && gone[k]) fill[k] = gone[k];
      const custom = { ...(gone.custom ?? {}), ...(keep.custom ?? {}) };
      if (Object.keys(custom).length) fill.custom = custom;
      if (e === 'contact') {
        // Consent follows the person: an opt-out or bounce on either record stays.
        fill.marketingOptOut = keep.marketingOptOut || gone.marketingOptOut;
        fill.emailBouncedAt = keep.emailBouncedAt ?? gone.emailBouncedAt;
        await tx.crmDeal.updateMany({ where: { organizationId: org, contactId: mergeId }, data: { contactId: keepId } });
        const already = (await tx.campaignSegmentMember.findMany({ where: { contactId: keepId }, select: { segmentId: true } })).map((m) => m.segmentId);
        await tx.campaignSegmentMember.deleteMany({ where: { contactId: mergeId, segmentId: { in: already } } });
        await tx.campaignSegmentMember.updateMany({ where: { contactId: mergeId }, data: { contactId: keepId } });
      } else {
        await tx.formSubmission.updateMany({ where: { organizationId: org, leadId: mergeId }, data: { leadId: keepId } });
      }
      await tx.crmActivity.updateMany({ where: { organizationId: org, entity: e, entityId: mergeId }, data: { entityId: keepId } });
      await table.update({ where: { id: keepId }, data: fill });
      await table.update({ where: { id: mergeId }, data: { deletedAt: new Date() } });
    });
    await this.audit.record({ organizationId: org, userId: u.id, action: `crm.${e}.merged`, entity: e, entityId: keepId, metadata: { merged: mergeId } });
    return this.get(u, e, keepId);
  }

  // ───────── dashboard ─────────
  async dashboard(u: AuthUser) {
    const o = u.organizationId; const own = await this.scope(u); const mine = await this.scope(u, 'assigneeId'); const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const [leadsByStatus, leadsBySource, totalLeads, converted, contacts, accounts, openDeals, wonMonth, overdue, pipeline] = await Promise.all([
      this.prisma.crmLead.groupBy({ by: ['status'], where: { organizationId: o, deletedAt: null, ...own }, _count: true }),
      this.prisma.crmLead.groupBy({ by: ['source'], where: { organizationId: o, deletedAt: null, ...own }, _count: true }),
      this.prisma.crmLead.count({ where: { organizationId: o, deletedAt: null, ...own } }),
      this.prisma.crmLead.count({ where: { organizationId: o, deletedAt: null, ...own, status: 'CONVERTED' } }),
      this.prisma.crmContact.count({ where: { organizationId: o, deletedAt: null, ...own } }),
      this.prisma.crmAccount.count({ where: { organizationId: o, deletedAt: null, ...own } }),
      this.prisma.crmDeal.aggregate({ where: { organizationId: o, deletedAt: null, ...own, stage: { notIn: ['WON', 'LOST'] } }, _count: true, _sum: { amountPaise: true } }),
      this.prisma.crmDeal.aggregate({ where: { organizationId: o, deletedAt: null, ...own, stage: 'WON', closedAt: { gte: monthStart } }, _count: true, _sum: { amountPaise: true } }),
      this.prisma.crmActivity.count({ where: { organizationId: o, completedAt: null, ...mine, dueAt: { lt: new Date() } } }),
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
