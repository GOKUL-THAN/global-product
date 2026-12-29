import { breachedWhere, resumeClock } from './sla';
import { NotificationService } from '../common/notification.service';
import { ForbiddenException, BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { orgZone } from '../common/time';
import { AuditService } from '../common/audit.service';
import { AccessService } from '../common/access.service';
import { MailService } from '../common/mail.service';
import type { AuthUser } from '../common/auth.types';
import * as d from './desk.dto';
import { DeskExtrasService } from './desk-extras';
import { addBusinessMinutes } from './business-hours';

type Tx = Prisma.TransactionClient;
const clean = (o: any) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const pg = (q: d.ListQ, def = 20) => ({ page: q.page ?? 1, pageSize: q.pageSize ?? def });
const OPEN_STATES = ['OPEN', 'PENDING', 'ON_HOLD'];
const DEFAULT_SLA: Record<string, [number, number]> = { URGENT: [30, 240], HIGH: [60, 480], MEDIUM: [240, 1440], LOW: [480, 4320] };
/** Allowed manual status moves. CLOSED is final; RESOLVED can be reopened or closed. */
const MOVES: Record<string, string[]> = { OPEN: ['PENDING', 'ON_HOLD', 'RESOLVED'], PENDING: ['OPEN', 'ON_HOLD', 'RESOLVED'], ON_HOLD: ['OPEN', 'PENDING', 'RESOLVED'], RESOLVED: ['OPEN', 'CLOSED'], CLOSED: [] };
const slaState = (due: Date | null, doneAt: Date | null, now: Date, pausedAt: Date | null) => !due ? { state: 'NONE', dueAt: null } : doneAt ? { state: doneAt <= due ? 'MET' : 'BREACHED', dueAt: due } : { state: (pausedAt ?? now) > due ? 'BREACHED' : pausedAt ? 'PAUSED' : 'PENDING', dueAt: due };

@Injectable()
export class DeskService {
  constructor(private prisma: PrismaService, private audit: AuditService, private access: AccessService, private mail: MailService, private notices: NotificationService, private extras: DeskExtrasService) {}
  private isAdmin(u: AuthUser) { return u.permissions.has('desk.admin'); }
  private canWrite(u: AuthUser) { return u.permissions.has('desk.write'); }
  private log(u: AuthUser, action: string, entityId?: string, metadata?: any) { return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `desk.${action}`, entity: 'ticket', entityId, metadata }); }
  private uniq(e: any, msg: string): never { if (e?.code === 'P2002') throw new ConflictException(msg); throw e; }
  private async nextCode(tx: Tx, org: string) {
    const r = await tx.$queryRaw<{ n: number }[]>`INSERT INTO desk_sequences ("organizationId", key, next) VALUES (${org}::uuid, 'TKT', 2) ON CONFLICT ("organizationId", key) DO UPDATE SET next = desk_sequences.next + 1 RETURNING next - 1 AS n`;
    return `TKT-${String(r[0].n).padStart(5, '0')}`;
  }
  private async policies(org: string) {
    let rows = await this.prisma.deskSlaPolicy.findMany({ where: { organizationId: org } });
    if (!rows.length) { await this.prisma.deskSlaPolicy.createMany({ data: Object.entries(DEFAULT_SLA).map(([priority, [f, r]]) => ({ organizationId: org, priority, firstResponseMinutes: f, resolutionMinutes: r })), skipDuplicates: true }); rows = await this.prisma.deskSlaPolicy.findMany({ where: { organizationId: org } }); }
    return rows;
  }
  private async dues(org: string, priority: string, from: Date) {
    const p = (await this.policies(org)).find((x) => x.priority === priority);
    if (!p) return { firstResponseDueAt: null, resolutionDueAt: null };
    const s = await this.extras.settings(org);
    let after = (m: number) => new Date(from.getTime() + m * 60000);
    if (s.businessHoursOnly) {
      const days = await this.prisma.hrHoliday.findMany({ where: { organizationId: org, location: '', date: { gte: new Date(from.getTime() - 86400e3) } }, select: { date: true } });
      const hours = { days: s.businessDays, startMinute: s.startMinute, endMinute: s.endMinute, timeZone: await orgZone(this.prisma, org), holidays: new Set(days.map((x) => x.date.toISOString().slice(0, 10))) };
      after = (m: number) => addBusinessMinutes(from, m, hours);
    }
    return { firstResponseDueAt: after(p.firstResponseMinutes), resolutionDueAt: after(p.resolutionMinutes) };
  }
  /** The agent with the fewest open tickets, or nobody if the desk has no agents. */
  private async leastBusy(u: AuthUser, among?: string[]) {
    let agents = await this.agents(u);
    if (among?.length && agents.some((a) => among.includes(a.id))) agents = agents.filter((a) => among.includes(a.id));
    if (!agents.length) return undefined;
    const load = await this.prisma.deskTicket.groupBy({ by: ['assigneeId'], where: { organizationId: u.organizationId, status: { in: OPEN_STATES }, assigneeId: { in: agents.map((a) => a.id) } }, _count: true });
    const count = (id: string) => load.find((l) => l.assigneeId === id)?._count ?? 0;
    return [...agents].sort((a, b) => count(a.id) - count(b.id) || a.id.localeCompare(b.id))[0].id;
  }
  private view(t: any, names?: Map<string, string>) {
    const now = new Date();
    return { ...t, assignee: t.assigneeId ? names?.get(t.assigneeId) ?? null : null, sla: { firstResponse: slaState(t.firstResponseDueAt, t.firstRespondedAt, now, t.pausedAt), resolution: slaState(t.resolutionDueAt, t.resolvedAt, now, t.pausedAt) } };
  }
  private async names(org: string, ids: (string | null)[]) {
    const uids = [...new Set(ids.filter(Boolean) as string[])];
    const us = await this.prisma.user.findMany({ where: { id: { in: uids } }, select: { id: true, fullName: true } });
    return new Map(us.map((x) => [x.id, x.fullName]));
  }
  private async load(u: AuthUser, id: string, tx: Tx | PrismaService = this.prisma) {
    const t = await tx.deskTicket.findFirst({ where: { id, organizationId: u.organizationId } }); if (!t) throw new NotFoundException('Ticket not found'); return t;
  }
  private async assertAgent(org: string, userId: string) {
    if (!(await this.access.permissionsFor(userId, org)).has('desk.write') || !(await this.access.productsFor(userId, org)).some((p) => p.key === 'desk')) throw new BadRequestException('Assignee is not a Desk agent in this organization');
  }
  async agents(u: AuthUser) {
    const rows = await this.prisma.organizationUser.findMany({ where: { organizationId: u.organizationId, status: 'ACTIVE' }, include: { user: { select: { id: true, fullName: true, email: true } } } });
    const out = [];
    for (const r of rows) if ((await this.access.permissionsFor(r.userId, u.organizationId)).has('desk.write') && (await this.access.productsFor(r.userId, u.organizationId)).some((p) => p.key === 'desk')) out.push(r.user);
    return out.sort((a, b) => a.fullName.localeCompare(b.fullName));
  }

  // ───────── tickets ─────────
  /** Tickets raised from the email address of a CRM contact, or of any contact at a CRM account. */
  async customerHistory(u: AuthUser, contactId?: string, accountId?: string) {
    const id = contactId ?? accountId;
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) throw new BadRequestException('contactId or accountId is required');
    if (!(await this.access.productsFor(u.id, u.organizationId)).some((p) => p.key === 'crm')) throw new ForbiddenException('No access to CRM');
    const contacts = await this.prisma.crmContact.findMany({ where: { organizationId: u.organizationId, deletedAt: null, ...(contactId ? { id: contactId } : { accountId }) }, select: { email: true } });
    const emails = contacts.map((c) => c.email?.toLowerCase()).filter((e): e is string => !!e);
    const items = emails.length ? await this.prisma.deskTicket.findMany({ where: { organizationId: u.organizationId, requesterEmail: { in: emails } }, orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, code: true, subject: true, status: true, priority: true, requesterName: true, createdAt: true } }) : [];
    return { items, open: items.filter((t) => !['RESOLVED', 'CLOSED'].includes(t.status)).length };
  }

  /** Used by Automation, inside its transaction. The caller has checked the flow owner may create tickets. */
  async createFromFlow(tx: Tx, org: string, createdById: string | null, b: { subject: string; description: string; priority: string; requesterName: string; requesterEmail: string }, channel = 'WEB') {
    const now = new Date();
    return tx.deskTicket.create({ data: { organizationId: org, code: await this.nextCode(tx, org), subject: b.subject, description: b.description || null, priority: b.priority, channel, requesterName: b.requesterName, requesterEmail: b.requesterEmail, createdById, createdAt: now, ...(await this.dues(org, b.priority, now)) } });
  }

  async create(u: AuthUser, b: d.TicketDto) {
    if (b.assigneeId) await this.assertAgent(u.organizationId, b.assigneeId);
    // A team that owns this category gets the ticket, and auto-assignment then stays within the team.
    const team = b.category ? await this.prisma.deskTeam.findFirst({ where: { organizationId: u.organizationId, categories: { has: b.category.trim().toLowerCase() } } }) : null;
    const assigneeId = b.assigneeId ?? ((await this.extras.settings(u.organizationId)).autoAssign ? await this.leastBusy(u, team?.memberIds) : undefined);
    const priority = b.priority ?? 'MEDIUM'; const now = new Date(); const dues = await this.dues(u.organizationId, priority, now);
    const t = await this.prisma.$transaction(async (tx) => {
      const t = await tx.deskTicket.create({ data: { organizationId: u.organizationId, code: await this.nextCode(tx, u.organizationId), subject: b.subject, description: b.description, priority, channel: b.channel ?? 'WEB', category: b.category, teamId: team?.id, requesterName: b.requesterName, requesterEmail: b.requesterEmail.toLowerCase(), assigneeId, createdById: u.id, createdAt: now, ...dues } });
      await tx.outboxEvent.create({ data: { organizationId: u.organizationId, type: 'desk.ticket.created', payload: { ticketId: t.id } } });
      if (b.description) await tx.deskMessage.create({ data: { organizationId: u.organizationId, ticketId: t.id, kind: 'CUSTOMER', authorName: b.requesterName, body: b.description } });
      return t;
    });
    await this.log(u, 'ticket.created', t.id, { priority });
    await this.notices.notify(u.organizationId, [t.assigneeId], { title: `Ticket ${t.code} assigned to you`, body: t.subject, link: `/desk/tickets/${t.id}` }, u.id);
    return this.view(t, await this.names(u.organizationId, [t.assigneeId]));
  }
  async list(u: AuthUser, q: d.ListQ) {
    const { page, pageSize } = pg(q); const now = new Date(); const w: Prisma.DeskTicketWhereInput = { organizationId: u.organizationId };
    if (q.status) w.status = q.status; if (q.priority) w.priority = q.priority; if (q.assigneeId) w.assigneeId = q.assigneeId;
    if (q.view === 'open') w.status = { in: OPEN_STATES }; else if (q.view === 'mine') { w.assigneeId = u.id; w.status = { in: OPEN_STATES }; } else if (q.view === 'unassigned') { w.assigneeId = null; w.status = { in: OPEN_STATES }; }
    else if (q.view === 'breached') { w.status = { in: OPEN_STATES }; w.OR = breachedWhere(this.prisma.deskTicket.fields, now); }
    if (q.q) w.AND = [{ OR: [{ subject: { contains: q.q, mode: 'insensitive' } }, { code: { contains: q.q, mode: 'insensitive' } }, { requesterEmail: { contains: q.q, mode: 'insensitive' } }, { requesterName: { contains: q.q, mode: 'insensitive' } }] }];
    const [total, items] = await Promise.all([this.prisma.deskTicket.count({ where: w }), this.prisma.deskTicket.findMany({ where: w, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize })]);
    const names = await this.names(u.organizationId, items.map((i) => i.assigneeId));
    return { total, page, pageSize, items: items.map((t) => this.view(t, names)) };
  }
  async get(u: AuthUser, id: string) {
    const t = await this.load(u, id); const showNotes = this.canWrite(u);
    const msgs = await this.prisma.deskMessage.findMany({ where: { ticketId: id, ...(showNotes ? {} : { kind: { not: 'NOTE' } }) }, orderBy: { createdAt: 'asc' } });
    const [names, history] = await Promise.all([this.names(u.organizationId, [t.assigneeId]), this.prisma.deskTicket.count({ where: { organizationId: u.organizationId, requesterEmail: t.requesterEmail, id: { not: id } } })]);
    return { ...this.view(t, names), messages: msgs, requesterOtherTickets: history, allowedStatuses: MOVES[t.status] };
  }
  async patch(u: AuthUser, id: string, b: d.TicketPatchDto) {
    const t = await this.load(u, id); if (t.status === 'CLOSED') throw new ConflictException('Closed tickets cannot be changed');
    const data: any = clean(b);
    if (b.priority && b.priority !== t.priority) { // SLA targets follow the new priority, measured from creation plus the time spent waiting on the customer
      const next = await this.dues(u.organizationId, b.priority, new Date(t.createdAt.getTime() + t.pausedSeconds * 1000));
      Object.assign(data, next);
    }
    const r = await this.prisma.deskTicket.updateMany({ where: { id, status: { not: 'CLOSED' } }, data });
    if (!r.count) throw new ConflictException('Closed tickets cannot be changed');
    await this.log(u, 'ticket.updated', id, { fields: Object.keys(b) }); return this.get(u, id);
  }
  async assign(u: AuthUser, id: string, b: d.AssignDto) {
    const t = await this.load(u, id); if (t.status === 'CLOSED') throw new ConflictException('Closed tickets cannot be changed');
    if (b.assigneeId) await this.assertAgent(u.organizationId, b.assigneeId);
    const r = await this.prisma.deskTicket.updateMany({ where: { id, status: { not: 'CLOSED' } }, data: { assigneeId: b.assigneeId ?? null } });
    if (!r.count) throw new ConflictException('Closed tickets cannot be changed');
    await this.log(u, 'ticket.assigned', id, { assigneeId: b.assigneeId ?? null });
    if (b.assigneeId !== t.assigneeId) await this.notices.notify(u.organizationId, [b.assigneeId], { title: `Ticket ${t.code} assigned to you`, body: t.subject, link: `/desk/tickets/${id}` }, u.id);
    return this.get(u, id);
  }
  async setStatus(u: AuthUser, id: string, b: d.StatusDto) {
    await this.transition(u, id, b.status); await this.extras.inviteRating(u.organizationId, id); await this.log(u, 'ticket.status', id, { status: b.status }); return this.get(u, id);
  }
  /** Moves a ticket along MOVES with a compare-and-set on the current status so concurrent agents cannot both win. */
  private async transition(u: AuthUser, id: string, to: string, tx: Tx | PrismaService = this.prisma) {
    const t = await this.load(u, id, tx);
    if (t.status === to) return t;
    if (!MOVES[t.status].includes(to)) throw new ConflictException(t.status === 'CLOSED' ? 'Closed tickets cannot be reopened — create a new ticket' : `Cannot move a ${t.status.toLowerCase().replace('_', ' ')} ticket to ${to.toLowerCase().replace('_', ' ')}`);
    if (to === 'RESOLVED' && !t.firstRespondedAt) throw new ConflictException('Reply to the customer before resolving the ticket');
    const now = new Date(); const data: any = { status: to };
    if (to === 'RESOLVED') data.resolvedAt = now; if (to === 'CLOSED') data.closedAt = now;
    if (t.status === 'RESOLVED' && to === 'OPEN') { data.resolvedAt = null; data.reopenCount = { increment: 1 }; }
    if (to === 'PENDING') data.pausedAt = now;
    else if (t.status === 'PENDING') Object.assign(data, resumeClock(t, now));
    const r = await tx.deskTicket.updateMany({ where: { id, status: t.status }, data });
    if (!r.count) throw new ConflictException('The ticket was changed by someone else — refresh and try again');
    return t;
  }

  // ───────── conversation ─────────
  /** A second issue raised inside a ticket becomes its own ticket. The original conversation stays as it was. */
  async split(u: AuthUser, id: string, b: d.SplitDto) {
    const source = await this.load(u, id);
    const m = await this.prisma.deskMessage.findFirst({ where: { id: b.messageId, ticketId: id, organizationId: u.organizationId, kind: { not: 'NOTE' } } });
    if (!m) throw new BadRequestException('Choose a customer message or reply from this ticket');
    const author = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id }, select: { fullName: true } });
    const now = new Date(); const dues = await this.dues(u.organizationId, source.priority, now);
    const t = await this.prisma.$transaction(async (tx) => {
      const t = await tx.deskTicket.create({ data: { organizationId: u.organizationId, code: await this.nextCode(tx, u.organizationId), subject: b.subject, description: m.body, priority: source.priority, channel: source.channel, category: source.category, requesterName: source.requesterName, requesterEmail: source.requesterEmail, assigneeId: source.assigneeId, createdById: u.id, createdAt: now, ...dues } });
      await tx.outboxEvent.create({ data: { organizationId: u.organizationId, type: 'desk.ticket.created', payload: { ticketId: t.id } } });
      const add = (ticketId: string, kind: string, authorId: string | null, authorName: string, body: string) => tx.deskMessage.create({ data: { organizationId: u.organizationId, ticketId, kind, authorId, authorName, body } });
      await add(t.id, m.kind, m.authorId, m.authorName, m.body);
      await add(t.id, 'NOTE', u.id, author.fullName, `Split from ${source.code}.`);
      await add(source.id, 'NOTE', u.id, author.fullName, `Split into ${t.code}: ${b.subject}`);
      return t;
    });
    await this.log(u, 'ticket.split', id, { into: t.id });
    return { id: t.id, code: t.code };
  }

  async addMessage(u: AuthUser, id: string, b: d.MessageDto) {
    if (b.kind === 'NOTE' && b.setStatus) throw new BadRequestException('Internal notes cannot change status');
    if (b.kind === 'CUSTOMER' && b.setStatus) throw new BadRequestException('A logged customer reply sets the status itself');
    const author = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id }, select: { fullName: true } });
    let emailTo: { to: string; code: string; subject: string } | null = null;
    const msgId = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'tkt' + id}))`;
      const t = await this.load(u, id, tx); if (t.status === 'CLOSED') throw new ConflictException('Ticket is closed');
      const m = await tx.deskMessage.create({ data: { organizationId: u.organizationId, ticketId: id, kind: b.kind, authorId: b.kind === 'CUSTOMER' ? null : u.id, authorName: b.kind === 'CUSTOMER' ? t.requesterName : author.fullName, body: b.body, emailed: b.kind === 'REPLY' } });
      if (b.kind === 'REPLY') {
        const upd: any = {};
        if (!t.firstRespondedAt) upd.firstRespondedAt = m.createdAt;
        if (!t.assigneeId) upd.assigneeId = u.id; // replying claims an unassigned ticket
        if (Object.keys(upd).length) await tx.deskTicket.update({ where: { id }, data: upd });
        const to = b.setStatus ?? (t.status === 'OPEN' ? 'PENDING' : t.status); // waiting on the customer by default
        if (to !== t.status) await this.transition(u, id, to, tx);
        emailTo = { to: t.requesterEmail, code: t.code, subject: t.subject };
      } else if (b.kind === 'CUSTOMER' && ['PENDING', 'RESOLVED', 'ON_HOLD'].includes(t.status)) await this.transition(u, id, 'OPEN', tx);
      return m.id;
    });
    if (emailTo) { const e = emailTo as { to: string; code: string; subject: string }; await this.mail.send({ organizationId: u.organizationId, to: e.to, subject: `[${e.code}] ${e.subject}`, text: `${b.body}\n\n— ${author.fullName}, Support\nReply to this message to continue the conversation (ticket ${e.code}).` }); }
    if (b.setStatus === 'RESOLVED') await this.extras.inviteRating(u.organizationId, id);
    await this.log(u, `message.${b.kind.toLowerCase()}`, id); return { id: msgId, ticket: await this.get(u, id) };
  }

  // ───────── SLA, canned replies, knowledge base ─────────
  async slaGet(u: AuthUser) { return (await this.policies(u.organizationId)).sort((a, b) => ['URGENT', 'HIGH', 'MEDIUM', 'LOW'].indexOf(a.priority) - ['URGENT', 'HIGH', 'MEDIUM', 'LOW'].indexOf(b.priority)); }
  async slaPut(u: AuthUser, b: d.SlaDto) {
    const seen = new Set<string>();
    for (const p of b.policies ?? []) { if (seen.has(p.priority)) throw new BadRequestException(`Duplicate priority ${p.priority}`); seen.add(p.priority); if (p.resolutionMinutes < p.firstResponseMinutes) throw new BadRequestException('Resolution time cannot be shorter than first-response time'); }
    if (!seen.size) throw new BadRequestException('Provide at least one policy');
    await this.policies(u.organizationId);
    await this.prisma.$transaction((tx) => Promise.all(b.policies.map((p) => tx.deskSlaPolicy.upsert({ where: { organizationId_priority: { organizationId: u.organizationId, priority: p.priority } }, create: { organizationId: u.organizationId, ...p }, update: { firstResponseMinutes: p.firstResponseMinutes, resolutionMinutes: p.resolutionMinutes } }))));
    await this.log(u, 'sla.updated'); return this.slaGet(u); // applies to new tickets and to tickets whose priority changes; existing targets are not rewritten
  }
  canned(u: AuthUser) { return this.prisma.deskCanned.findMany({ where: { organizationId: u.organizationId }, orderBy: { name: 'asc' } }); }
  async cannedCreate(u: AuthUser, b: d.CannedDto) { try { return await this.prisma.deskCanned.create({ data: { organizationId: u.organizationId, ...b } }); } catch (e) { this.uniq(e, 'A canned reply with that name exists'); } }
  async cannedDelete(u: AuthUser, id: string) { const r = await this.prisma.deskCanned.deleteMany({ where: { id, organizationId: u.organizationId } }); if (!r.count) throw new NotFoundException('Canned reply not found'); return { deleted: true }; }
  async articles(u: AuthUser, q: d.ListQ) {
    const { page, pageSize } = pg(q); const w: Prisma.DeskArticleWhereInput = { organizationId: u.organizationId, ...(this.canWrite(u) ? {} : { status: 'PUBLISHED' }) };
    if (q.status && this.canWrite(u)) w.status = q.status; if (q.q) w.OR = [{ title: { contains: q.q, mode: 'insensitive' } }, { body: { contains: q.q, mode: 'insensitive' } }];
    const [total, items] = await Promise.all([this.prisma.deskArticle.count({ where: w }), this.prisma.deskArticle.findMany({ where: w, orderBy: { updatedAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize })]);
    return { total, page, pageSize, items };
  }
  async article(u: AuthUser, id: string) { const a = await this.prisma.deskArticle.findFirst({ where: { id, organizationId: u.organizationId, ...(this.canWrite(u) ? {} : { status: 'PUBLISHED' }) } }); if (!a) throw new NotFoundException('Article not found'); return a; }
  articleCreate(u: AuthUser, b: d.ArticleDto) { return this.prisma.deskArticle.create({ data: { organizationId: u.organizationId, authorId: u.id, ...clean(b) } as any }); }
  async articlePatch(u: AuthUser, id: string, b: d.ArticlePatchDto) { await this.article(u, id); return this.prisma.deskArticle.update({ where: { id }, data: clean(b) }); }
  async articleDelete(u: AuthUser, id: string) { const r = await this.prisma.deskArticle.deleteMany({ where: { id, organizationId: u.organizationId } }); if (!r.count) throw new NotFoundException('Article not found'); return { deleted: true }; }

  // ───────── dashboard & reports ─────────
  async dashboard(u: AuthUser) {
    const o = u.organizationId; const now = new Date(); const open = { organizationId: o, status: { in: OPEN_STATES } };
    const [openN, unassigned, mine, breached, byPriority, byStatus] = await Promise.all([
      this.prisma.deskTicket.count({ where: open }), this.prisma.deskTicket.count({ where: { ...open, assigneeId: null } }), this.prisma.deskTicket.count({ where: { ...open, assigneeId: u.id } }),
      this.prisma.deskTicket.count({ where: { ...open, OR: breachedWhere(this.prisma.deskTicket.fields, now) } }),
      this.prisma.deskTicket.groupBy({ by: ['priority'], where: open, _count: true }), this.prisma.deskTicket.groupBy({ by: ['status'], where: { organizationId: o }, _count: true }),
    ]);
    return { open: openN, unassigned, mine, breached, byPriority: Object.fromEntries(byPriority.map((r) => [r.priority, r._count])), byStatus: Object.fromEntries(byStatus.map((r) => [r.status, r._count])) };
  }
  async report(u: AuthUser, q: d.ListQ) {
    const to = q.to ? new Date(`${q.to.slice(0, 10)}T23:59:59.999Z`) : new Date(); const from = q.from ? new Date(`${q.from.slice(0, 10)}T00:00:00Z`) : new Date(to.getTime() - 30 * 86400e3);
    if (from > to) throw new BadRequestException('from is after to');
    const ts = await this.prisma.deskTicket.findMany({ where: { organizationId: u.organizationId, createdAt: { gte: from, lte: to } } });
    const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null);
    const resp = ts.filter((t) => t.firstRespondedAt), res = ts.filter((t) => t.resolvedAt);
    const pct = (xs: any[], ok: (t: any) => boolean) => (xs.length ? Math.round((xs.filter(ok).length / xs.length) * 100) : null);
    const names = await this.names(u.organizationId, res.map((t) => t.assigneeId)); const per = new Map<string, number>();
    for (const t of res) if (t.assigneeId) per.set(t.assigneeId, (per.get(t.assigneeId) ?? 0) + 1);
    return { from, to, created: ts.length, resolved: res.length, avgFirstResponseMinutes: avg(resp.map((t) => (t.firstRespondedAt!.getTime() - t.createdAt.getTime()) / 60000)), avgResolutionMinutes: avg(res.map((t) => (t.resolvedAt!.getTime() - t.createdAt.getTime()) / 60000)),
      firstResponseSlaMetPct: pct(resp.filter((t) => t.firstResponseDueAt), (t) => t.firstRespondedAt <= t.firstResponseDueAt), resolutionSlaMetPct: pct(res.filter((t) => t.resolutionDueAt), (t) => t.resolvedAt <= t.resolutionDueAt),
      resolvedByAgent: [...per.entries()].map(([id, n]) => ({ userId: id, name: names.get(id), resolved: n })).sort((a, b) => b.resolved - a.resolved) };
  }
}
