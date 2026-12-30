import { NotificationService } from '../common/notification.service';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { orgDate } from '../common/time';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import * as d from './projects.dto';

type Tx = Prisma.TransactionClient;
const dayOf = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00.000Z`);
/** Same day next month, or that month's last day. */
const nextMonth = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, Math.min(d.getUTCDate(), new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 2, 0)).getUTCDate())));
const clean = (o: any) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const pg = (q: d.ListQ, def = 20) => ({ page: q.page ?? 1, pageSize: q.pageSize ?? def });
const ser = (p: any) => p;
/** Billing quantity in thousandths of an hour — identical to how Books will compute the invoice line. */
export const milliHours = (minutes: number) => Math.round((minutes * 1000) / 60);
export const lineAmount = (minutes: number, ratePaise: bigint) => (BigInt(milliHours(minutes)) * ratePaise + 500n) / 1000n;

@Injectable()
export class ProjectsService {
  constructor(private prisma: PrismaService, private audit: AuditService, private notices: NotificationService) {}
  private log(u: AuthUser, action: string, entityId?: string, metadata?: any) { return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `projects.${action}`, entity: 'project', entityId, metadata }); }
  private isAdmin(u: AuthUser) { return u.permissions.has('projects.admin'); }
  private canSeeAll(u: AuthUser) { return this.isAdmin(u) || u.permissions.has('projects.write'); }
  private uniq(e: any, msg: string): never { if (e?.code === 'P2002') throw new ConflictException(msg); throw e; }

  // ───────── access helpers ─────────
  async load(u: AuthUser, id: string) {
    const p = await this.prisma.projProject.findFirst({ where: { id, organizationId: u.organizationId }, include: { members: true } });
    if (!p) throw new NotFoundException('Project not found');
    const me = p.members.find((m) => m.userId === u.id);
    if (!me && !this.canSeeAll(u)) throw new NotFoundException('Project not found'); // existence is not revealed to non-members
    return { p, me, manage: this.isAdmin(u) || me?.role === 'MANAGER' };
  }
  async needManage(u: AuthUser, id: string) { const r = await this.load(u, id); if (!r.manage) throw new ForbiddenException('Only project managers or admins can do this'); return r; }
  private async orgUser(orgId: string, userId: string | undefined) {
    if (!userId) return;
    if (!(await this.prisma.organizationUser.findFirst({ where: { organizationId: orgId, userId, status: 'ACTIVE' } }))) throw new BadRequestException('User is not an active member of this organization');
  }
  private async nextNumber(tx: Tx, org: string, key: string, prefix: string) {
    const r = await tx.$queryRaw<{ n: number }[]>`INSERT INTO proj_sequences ("organizationId", key, next) VALUES (${org}::uuid, ${key}, 2) ON CONFLICT ("organizationId", key) DO UPDATE SET next = proj_sequences.next + 1 RETURNING next - 1 AS n`;
    return `${prefix}-${String(r[0].n).padStart(5, '0')}`;
  }
  private names(ids: string[]) { return this.prisma.user.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, fullName: true, email: true } }); }

  async people(u: AuthUser) {
    const rows = await this.prisma.organizationUser.findMany({ where: { organizationId: u.organizationId, status: 'ACTIVE' }, include: { user: { select: { id: true, fullName: true, email: true } } } });
    return rows.map((r) => r.user).sort((a, b) => a.fullName.localeCompare(b.fullName));
  }

  // ───────── projects ─────────
  async list(u: AuthUser, q: d.ListQ) {
    const { page, pageSize } = pg(q); const where: Prisma.ProjProjectWhereInput = { organizationId: u.organizationId };
    if (!this.canSeeAll(u)) where.members = { some: { userId: u.id } };
    if (q.status) where.status = q.status; if (q.q) where.OR = [{ name: { contains: q.q, mode: 'insensitive' } }, { code: { contains: q.q, mode: 'insensitive' } }, { clientName: { contains: q.q, mode: 'insensitive' } }];
    const [total, items] = await Promise.all([this.prisma.projProject.count({ where }), this.prisma.projProject.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize, include: { _count: { select: { members: true, tasks: true } } } })]);
    const sums = await this.prisma.projTimeEntry.groupBy({ by: ['projectId'], where: { projectId: { in: items.map((i) => i.id) } }, _sum: { minutes: true } });
    return { total, page, pageSize, items: items.map((i) => ({ ...ser(i), loggedMinutes: sums.find((s) => s.projectId === i.id)?._sum.minutes ?? 0 })) };
  }
  async create(u: AuthUser, b: d.ProjectDto) {
    if (b.startDate && b.endDate && dayOf(b.endDate) < dayOf(b.startDate)) throw new BadRequestException('endDate cannot be before startDate');
    const p = await this.prisma.$transaction(async (tx) => {
      const code = await this.nextNumber(tx, u.organizationId, 'PRJ', 'PRJ');
      return tx.projProject.create({ data: { organizationId: u.organizationId, code, name: b.name, description: b.description, clientName: b.clientName, clientEmail: b.clientEmail, billable: b.billable ?? true, defaultRatePaise: BigInt(b.defaultRatePaise ?? 0), budgetMinutes: b.budgetMinutes, startDate: b.startDate ? dayOf(b.startDate) : undefined, endDate: b.endDate ? dayOf(b.endDate) : undefined, createdById: u.id, members: { create: { userId: u.id, role: 'MANAGER' } } } });
    });
    await this.log(u, 'created', p.id); return p;
  }
  async get(u: AuthUser, id: string) {
    const { p, me, manage } = await this.load(u, id);
    const users = await this.names(p.members.map((m) => m.userId));
    return { ...p, members: p.members.map(({ costPaise, ...m }) => ({ ...m, ...(manage ? { costPaise } : {}), fullName: users.find((x) => x.id === m.userId)?.fullName, email: users.find((x) => x.id === m.userId)?.email })), myRole: me?.role ?? null, canManage: manage };
  }
  async patch(u: AuthUser, id: string, b: d.ProjectPatchDto) {
    const { p } = await this.needManage(u, id);
    if (b.status && b.status !== p.status && ['COMPLETED', 'CANCELLED'].includes(b.status)) {
      const open = await this.prisma.projTask.count({ where: { projectId: id, status: { not: 'DONE' } } });
      if (open && b.status === 'COMPLETED') throw new ConflictException(`${open} task(s) are not done yet`);
      const pending = await this.prisma.projTimeEntry.count({ where: { projectId: id, status: { in: ['OPEN', 'SUBMITTED'] } } });
      if (pending) throw new ConflictException(`${pending} time entr${pending === 1 ? 'y is' : 'ies are'} still waiting to be submitted or approved`);
    }
    const data: any = clean(b); if (data.defaultRatePaise !== undefined) data.defaultRatePaise = BigInt(data.defaultRatePaise);
    if (data.startDate) data.startDate = dayOf(data.startDate); if (data.endDate) data.endDate = dayOf(data.endDate);
    const s = data.startDate ?? p.startDate, e = data.endDate ?? p.endDate; if (s && e && e < s) throw new BadRequestException('endDate cannot be before startDate');
    const r = await this.prisma.projProject.update({ where: { id }, data }); await this.log(u, 'updated', id, { status: b.status }); return r;
  }
  async addMember(u: AuthUser, id: string, b: d.MemberDto) {
    await this.needManage(u, id); await this.orgUser(u.organizationId, b.userId);
    try { const m = await this.prisma.projMember.create({ data: { projectId: id, userId: b.userId, role: b.role ?? 'MEMBER', ratePaise: b.ratePaise === undefined ? null : BigInt(b.ratePaise), costPaise: b.costPaise === undefined ? null : BigInt(b.costPaise) } }); await this.log(u, 'member.added', id, { userId: b.userId }); return m; }
    catch (e) { this.uniq(e, 'User is already a member'); }
  }
  async updateMember(u: AuthUser, id: string, userId: string, b: d.MemberPatchDto) {
    const { p } = await this.needManage(u, id);
    const m = p.members.find((x) => x.userId === userId); if (!m) throw new NotFoundException('Member not found');
    if (b.role === 'MEMBER' && m.role === 'MANAGER' && p.members.filter((x) => x.role === 'MANAGER').length === 1) throw new ConflictException('A project needs at least one manager');
    return this.prisma.projMember.update({ where: { id: m.id }, data: { role: b.role, ratePaise: b.ratePaise === undefined ? undefined : BigInt(b.ratePaise), costPaise: b.costPaise === undefined ? undefined : BigInt(b.costPaise) } });
  }
  async removeMember(u: AuthUser, id: string, userId: string) {
    const { p } = await this.needManage(u, id);
    const m = p.members.find((x) => x.userId === userId); if (!m) throw new NotFoundException('Member not found');
    if (m.role === 'MANAGER' && p.members.filter((x) => x.role === 'MANAGER').length === 1) throw new ConflictException('A project needs at least one manager');
    if (await this.prisma.projTimeEntry.count({ where: { projectId: id, userId, status: { in: ['OPEN', 'SUBMITTED', 'APPROVED', 'REJECTED'] } } })) throw new ConflictException('Member has time entries that are not yet billed — approve/bill or delete them first');
    await this.prisma.$transaction([this.prisma.projTask.updateMany({ where: { projectId: id, assigneeId: userId, status: { not: 'DONE' } }, data: { assigneeId: null } }), this.prisma.projMember.delete({ where: { id: m.id } })]);
    await this.log(u, 'member.removed', id, { userId }); return { removed: true };
  }

  // ───────── tasks ─────────
  private async checkMilestone(projectId: string, milestoneId?: string) {
    if (milestoneId && !(await this.prisma.projMilestone.findFirst({ where: { id: milestoneId, projectId } }))) throw new BadRequestException('Milestone does not belong to this project');
  }
  async tasks(u: AuthUser, id: string, q: d.ListQ) {
    await this.load(u, id); const where: Prisma.ProjTaskWhereInput = { projectId: id, organizationId: u.organizationId };
    if (q.status) where.status = q.status; if (q.assigneeId) where.assigneeId = q.assigneeId; if (q.q) where.title = { contains: q.q, mode: 'insensitive' };
    const items = await this.prisma.projTask.findMany({ where, orderBy: [{ number: 'asc' }], include: { _count: { select: { comments: true } }, dependencies: { select: { dependsOnId: true } } } });
    const sums = await this.prisma.projTimeEntry.groupBy({ by: ['taskId'], where: { projectId: id, taskId: { not: null } }, _sum: { minutes: true } });
    return { items: items.map((t) => ({ ...t, loggedMinutes: sums.find((s) => s.taskId === t.id)?._sum.minutes ?? 0 })) };
  }
  async myTasks(u: AuthUser) {
    const items = await this.prisma.projTask.findMany({ where: { organizationId: u.organizationId, assigneeId: u.id, status: { not: 'DONE' }, project: { status: 'ACTIVE' } }, orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }], include: { project: { select: { code: true, name: true } } } });
    return { items };
  }
  async createTask(u: AuthUser, id: string, b: d.TaskDto) {
    const { p } = await this.needManage(u, id);
    if (p.status !== 'ACTIVE' && p.status !== 'ON_HOLD') throw new ConflictException('Project is closed');
    if (b.assigneeId && !p.members.some((m) => m.userId === b.assigneeId)) throw new BadRequestException('Assignee must be a project member');
    if (b.startDate && b.dueDate && dayOf(b.dueDate) < dayOf(b.startDate)) throw new BadRequestException('dueDate cannot be before startDate');
    await this.checkMilestone(id, b.milestoneId);
    if (b.repeatEvery && (b.parentId || !b.dueDate)) throw new BadRequestException('Only a task with a due date, and not a subtask, can repeat');
    if (b.parentId) {
      const parent = await this.prisma.projTask.findFirst({ where: { id: b.parentId, projectId: id } });
      if (!parent) throw new BadRequestException('Parent task does not belong to this project');
      if (parent.parentId) throw new BadRequestException('A subtask cannot have its own subtasks');
      if (parent.status === 'DONE') throw new ConflictException('Reopen the parent task before adding a subtask');
    }
    const t = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM proj_projects WHERE id = ${id}::uuid FOR UPDATE`; // serialises numbering per project
      const n = await tx.$queryRaw<{ n: number }[]>`SELECT COALESCE(MAX(number), 0) + 1 AS n FROM proj_tasks WHERE "projectId" = ${id}::uuid`;
      return tx.projTask.create({ data: { repeatEvery: b.repeatEvery, organizationId: u.organizationId, projectId: id, number: n[0].n, title: b.title, description: b.description, priority: b.priority ?? 'MEDIUM', assigneeId: b.assigneeId, dueDate: b.dueDate ? dayOf(b.dueDate) : undefined, estimateMinutes: b.estimateMinutes, startDate: b.startDate ? dayOf(b.startDate) : undefined, parentId: b.parentId, milestoneId: b.milestoneId, createdById: u.id } });
    }).catch((e) => this.uniq(e, 'Concurrent task creation — please retry'));
    await this.log(u, 'task.created', t.id, { projectId: id });
    await this.notices.notify(u.organizationId, [t.assigneeId], { title: 'A task was assigned to you', body: t.title, link: `/projects/${id}` }, u.id);
    return t;
  }
  async loadTask(u: AuthUser, taskId: string) {
    const t = await this.prisma.projTask.findFirst({ where: { id: taskId, organizationId: u.organizationId }, include: { project: { include: { members: true } } } });
    if (!t) throw new NotFoundException('Task not found');
    const me = t.project.members.find((m) => m.userId === u.id);
    if (!me && !this.canSeeAll(u)) throw new NotFoundException('Task not found');
    return { t, me, manage: this.isAdmin(u) || me?.role === 'MANAGER' };
  }
  async getTask(u: AuthUser, taskId: string) {
    const { t } = await this.loadTask(u, taskId);
    const comments = await this.prisma.projTaskComment.findMany({ where: { taskId }, orderBy: { createdAt: 'asc' } });
    const users = await this.names(comments.map((c) => c.userId));
    const { project, ...task } = t;
    const brief = { id: true, number: true, title: true, status: true } as const;
    const [subtasks, deps] = await Promise.all([
      this.prisma.projTask.findMany({ where: { parentId: taskId }, select: brief, orderBy: { number: 'asc' } }),
      this.prisma.projTaskDependency.findMany({ where: { taskId }, include: { dependsOn: { select: brief } } }),
    ]);
    return { ...task, subtasks, dependsOn: deps.map((x) => x.dependsOn), project: { id: project.id, code: project.code, name: project.name }, comments: comments.map((c) => ({ ...c, author: users.find((x) => x.id === c.userId)?.fullName })) };
  }
  async patchTask(u: AuthUser, taskId: string, b: d.TaskPatchDto) {
    const { t, manage } = await this.loadTask(u, taskId);
    const onlyStatus = Object.keys(clean(b)).every((k) => k === 'status');
    // Managers edit anything; the assignee may move their own task between columns.
    if (!manage && !(onlyStatus && t.assigneeId === u.id)) throw new ForbiddenException('Only project managers (or the assignee, for status) can edit this task');
    if (b.assigneeId && !t.project.members.some((m) => m.userId === b.assigneeId)) throw new BadRequestException('Assignee must be a project member');
    if (['COMPLETED', 'CANCELLED'].includes(t.project.status)) throw new ConflictException('Project is closed');
    const data: any = clean(b); if (data.dueDate) data.dueDate = dayOf(data.dueDate); if (data.startDate) data.startDate = dayOf(data.startDate);
    const from = data.startDate ?? t.startDate, to = data.dueDate ?? t.dueDate;
    if (from && to && to < from) throw new BadRequestException('dueDate cannot be before startDate');
    await this.checkMilestone(t.projectId, b.milestoneId);
    if (b.status && b.status !== 'TODO' && b.status !== t.status) {
      const waiting = await this.prisma.projTaskDependency.count({ where: { taskId, dependsOn: { status: { not: 'DONE' } } } });
      if (waiting) throw new ConflictException(`This task is waiting for ${waiting} other task(s) to be done`);
      if (b.status === 'DONE' && (await this.prisma.projTask.count({ where: { parentId: taskId, status: { not: 'DONE' } } }))) throw new ConflictException('Finish the subtasks first');
    }
    if (b.status) data.completedAt = b.status === 'DONE' ? t.completedAt ?? new Date() : null;
    if (data.repeatEvery === 'NEVER') data.repeatEvery = null;
    const repeat = data.repeatEvery === undefined ? t.repeatEvery : data.repeatEvery;
    if (data.repeatEvery && (t.parentId || !to)) throw new BadRequestException('Only a task with a due date, and not a subtask, can repeat');
    const row = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM proj_projects WHERE id = ${t.projectId}::uuid FOR UPDATE`; // serialises numbering and the hand-over below
      if (b.status !== 'DONE' || !repeat) return tx.projTask.update({ where: { id: taskId }, data });
      // The completed task stops repeating and its copy takes over, so reopening it can never make a second copy.
      const fresh = await tx.projTask.findUniqueOrThrow({ where: { id: taskId } });
      const done = await tx.projTask.update({ where: { id: taskId }, data: { ...data, repeatEvery: null } });
      if (fresh.status !== 'DONE' && done.dueDate) {
        const due = repeat === 'MONTHLY' ? nextMonth(done.dueDate) : new Date(done.dueDate.getTime() + (repeat === 'WEEKLY' ? 7 : 1) * 86400e3);
        const [{ n }] = await tx.$queryRaw<{ n: number }[]>`SELECT COALESCE(MAX(number), 0) + 1 AS n FROM proj_tasks WHERE "projectId" = ${t.projectId}::uuid`;
        await tx.projTask.create({ data: {
          organizationId: done.organizationId, projectId: done.projectId, number: Number(n), title: done.title, description: done.description, priority: done.priority, assigneeId: done.assigneeId,
          estimateMinutes: done.estimateMinutes, dueDate: due, startDate: done.startDate ? new Date(due.getTime() - (done.dueDate.getTime() - done.startDate.getTime())) : null, repeatEvery: repeat, createdById: done.createdById,
        } });
      }
      return done;
    });
    if (row.assigneeId !== t.assigneeId) await this.notices.notify(u.organizationId, [row.assigneeId], { title: 'A task was assigned to you', body: row.title, link: `/projects/${row.projectId}` }, u.id);
    return row;
  }
  async deleteTask(u: AuthUser, taskId: string) {
    const { t, manage } = await this.loadTask(u, taskId); if (!manage) throw new ForbiddenException('Only project managers can delete tasks');
    if (await this.prisma.projTimeEntry.count({ where: { taskId } })) throw new ConflictException('Task has logged time and cannot be deleted');
    if (await this.prisma.projTask.count({ where: { parentId: taskId } })) throw new ConflictException('Delete the subtasks first');
    await this.prisma.projTask.delete({ where: { id: taskId } }); await this.log(u, 'task.deleted', taskId, { projectId: t.projectId }); return { deleted: true };
  }
  async comment(u: AuthUser, taskId: string, b: d.CommentDto) {
    const { t } = await this.loadTask(u, taskId);
    const c = await this.prisma.projTaskComment.create({ data: { taskId, userId: u.id, body: b.body } });
    // "@Full Name" or "@email" notifies that project member; anyone else cannot see the task, so is ignored.
    const text = b.body.toLowerCase();
    const members = await this.prisma.user.findMany({ where: { id: { in: t.project.members.map((m) => m.userId) } }, select: { id: true, fullName: true, email: true } });
    const mentioned = members.filter((m) => [m.fullName, m.email].some((v) => text.includes(`@${v.toLowerCase()}`))).map((m) => m.id);
    await this.notices.notify(u.organizationId, mentioned, { title: 'You were mentioned on a task', body: t.title, link: `/projects/${t.projectId}` }, u.id);
    return c;
  }

  // ───────── time tracking ─────────
  async timeList(u: AuthUser, q: d.ListQ) {
    const { page, pageSize } = pg(q, 50); const where: Prisma.ProjTimeEntryWhereInput = { organizationId: u.organizationId };
    if (this.isAdmin(u) && q.scope === 'all') { if (q.userId) where.userId = q.userId; }
    else if (q.scope === 'all') {
      // non-admins may see everyone's time only on projects they manage
      const managed = await this.prisma.projMember.findMany({ where: { userId: u.id, role: 'MANAGER', project: { organizationId: u.organizationId } }, select: { projectId: true } });
      const ids = managed.map((m) => m.projectId); where.projectId = q.projectId ? (ids.includes(q.projectId) ? q.projectId : { in: [] }) : { in: ids }; if (q.userId) where.userId = q.userId;
    } else { where.userId = u.id; if (q.projectId) where.projectId = q.projectId; }
    if (this.isAdmin(u) && q.scope === 'all' && q.projectId) where.projectId = q.projectId;
    if (q.status) where.status = q.status;
    if (q.from || q.to) where.date = { ...(q.from ? { gte: dayOf(q.from) } : {}), ...(q.to ? { lte: dayOf(q.to) } : {}) };
    const [total, items, agg] = await Promise.all([this.prisma.projTimeEntry.count({ where }), this.prisma.projTimeEntry.findMany({ where, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }), this.prisma.projTimeEntry.aggregate({ where, _sum: { minutes: true } })]);
    const [prjs, users] = await Promise.all([this.prisma.projProject.findMany({ where: { id: { in: items.map((i) => i.projectId) } }, select: { id: true, code: true, name: true } }), this.names(items.map((i) => i.userId))]);
    return { total, page, pageSize, totalMinutes: agg._sum.minutes ?? 0, items: items.map((e) => ({ ...e, project: prjs.find((p) => p.id === e.projectId), userName: users.find((x) => x.id === e.userId)?.fullName })) };
  }
  private async checkDay(tx: Tx, userId: string, date: Date, addMinutes: number, excludeId?: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId + date.toISOString().slice(0, 10)}))`;
    const s = await tx.projTimeEntry.aggregate({ where: { userId, date, ...(excludeId ? { id: { not: excludeId } } : {}) }, _sum: { minutes: true } });
    if ((s._sum.minutes ?? 0) + addMinutes > 1440) throw new ConflictException('More than 24 hours logged for that day');
  }
  private checkDate(date: Date) { if (date.getTime() > Date.now() + 86400e3) throw new BadRequestException('Cannot log time in the future'); }
  async timeCreate(u: AuthUser, b: d.TimeDto) {
    const { p, me } = await this.load(u, b.projectId);
    if (!me) throw new ForbiddenException('Join the project (ask a manager) before logging time');
    if (p.status !== 'ACTIVE') throw new ConflictException('Time can only be logged on active projects');
    const date = dayOf(b.date); this.checkDate(date);
    if (b.taskId && !(await this.prisma.projTask.findFirst({ where: { id: b.taskId, projectId: b.projectId } }))) throw new BadRequestException('Task does not belong to this project');
    const e = await this.prisma.$transaction(async (tx) => {
      await this.checkDay(tx, u.id, date, b.minutes);
      return tx.projTimeEntry.create({ data: { organizationId: u.organizationId, projectId: b.projectId, taskId: b.taskId, userId: u.id, date, minutes: b.minutes, note: b.note, billable: p.billable ? b.billable ?? true : false } });
    });
    return e;
  }
  private async ownEntry(u: AuthUser, id: string) {
    const e = await this.prisma.projTimeEntry.findFirst({ where: { id, organizationId: u.organizationId, userId: u.id } });
    if (!e) throw new NotFoundException('Time entry not found');
    if (!['OPEN', 'REJECTED'].includes(e.status)) throw new ConflictException(`A ${e.status.toLowerCase()} entry cannot be changed`);
    return e;
  }
  async timePatch(u: AuthUser, id: string, b: d.TimePatchDto) {
    const e = await this.ownEntry(u, id); const date = b.date ? dayOf(b.date) : e.date; this.checkDate(date);
    if (b.taskId && !(await this.prisma.projTask.findFirst({ where: { id: b.taskId, projectId: e.projectId } }))) throw new BadRequestException('Task does not belong to this project');
    const proj = await this.prisma.projProject.findUniqueOrThrow({ where: { id: e.projectId } });
    return this.prisma.$transaction(async (tx) => {
      await this.checkDay(tx, u.id, date, b.minutes ?? e.minutes, id);
      return tx.projTimeEntry.update({ where: { id }, data: { ...(clean({ taskId: b.taskId, note: b.note, minutes: b.minutes }) as any), date, billable: proj.billable ? b.billable : false, status: 'OPEN', rejectReason: null } });
    });
  }
  async timeDelete(u: AuthUser, id: string) { await this.ownEntry(u, id); await this.prisma.projTimeEntry.delete({ where: { id } }); return { deleted: true }; }
  async timeSubmit(u: AuthUser, b: d.IdsDto) { // all-or-nothing
    return this.prisma.$transaction(async (tx) => {
      const ids = [...new Set(b.ids)];
      const r = await tx.projTimeEntry.updateMany({ where: { id: { in: ids }, organizationId: u.organizationId, userId: u.id, status: { in: ['OPEN', 'REJECTED'] } }, data: { status: 'SUBMITTED', rejectReason: null } });
      if (r.count !== ids.length) throw new ConflictException('Some entries were not found or are not open — nothing was submitted');
      return { submitted: r.count };
    });
  }
  async timeReview(u: AuthUser, b: d.ReviewDto) {
    if (b.action === 'reject' && !b.reason) throw new BadRequestException('A reason is required to reject time');
    const ids = [...new Set(b.ids)];
    const res = await this.prisma.$transaction(async (tx) => {
      const entries = await tx.projTimeEntry.findMany({ where: { id: { in: ids }, organizationId: u.organizationId, status: 'SUBMITTED' } });
      if (entries.length !== ids.length) throw new ConflictException('Some entries were not found or are not awaiting review — nothing was changed');
      const projects = await tx.projProject.findMany({ where: { id: { in: [...new Set(entries.map((e) => e.projectId))] } }, include: { members: true } });
      for (const e of entries) {
        const p = projects.find((x) => x.id === e.projectId)!;
        const manage = this.isAdmin(u) || p.members.some((m) => m.userId === u.id && m.role === 'MANAGER');
        if (!manage) throw new ForbiddenException('You do not manage one of these projects');
        if (e.userId === u.id && !this.isAdmin(u)) throw new ForbiddenException('You cannot approve your own time');
      }
      for (const e of entries) {
        const p = projects.find((x) => x.id === e.projectId)!; const m = p.members.find((x) => x.userId === e.userId);
        const rate = b.action === 'approve' ? (e.billable && p.billable ? m?.ratePaise ?? p.defaultRatePaise : 0n) : null;
        await tx.projTimeEntry.update({ where: { id: e.id }, data: b.action === 'approve' ? { status: 'APPROVED', ratePaise: rate, reviewedById: u.id, reviewedAt: new Date() } : { status: 'REJECTED', rejectReason: b.reason, reviewedById: u.id, reviewedAt: new Date() } });
      }
      return { [b.action === 'approve' ? 'approved' : 'rejected']: entries.length };
    });
    await this.log(u, `time.${b.action}`, undefined, { count: ids.length });
    const owners = await this.prisma.projTimeEntry.findMany({ where: { id: { in: ids }, organizationId: u.organizationId }, select: { userId: true } });
    await this.notices.notify(u.organizationId, owners.map((e) => e.userId), { title: `Your time entries were ${b.action === 'approve' ? 'approved' : 'rejected'}`, body: b.reason, link: '/projects/timesheet' }, u.id);
    return res;
  }

  // ───────── billing (time → Books draft invoice, via the outbox) ─────────
  async billing(u: AuthUser, id: string) {
    const { p } = await this.needManage(u, id);
    const ready = await this.prisma.projTimeEntry.findMany({ where: { projectId: id, status: 'APPROVED', billable: true, ratePaise: { gt: 0 } } });
    const batches = await this.prisma.projBillingBatch.findMany({ where: { projectId: id }, orderBy: { createdAt: 'desc' } });
    const links = await this.prisma.integrationLink.findMany({ where: { organizationId: u.organizationId, key: { in: batches.map((b) => `proj.bill:${b.id}`) } } });
    const invs = await this.prisma.booksInvoice.findMany({ where: { id: { in: links.map((l) => l.entityId!).filter(Boolean) } }, select: { id: true, number: true, status: true } });
    return {
      readyMinutes: ready.reduce((s, e) => s + e.minutes, 0), readyEntries: ready.length,
      readyAmountPaise: this.groupBill(ready).reduce((s, l) => s + lineAmount(l.minutes, l.ratePaise), 0n), clientName: p.clientName,
      batches: batches.map((b) => { const inv = invs.find((i) => i.id === links.find((l) => l.key === `proj.bill:${b.id}`)?.entityId); return { ...b, invoice: inv ?? null }; }),
    };
  }
  private groupBill(entries: { userId: string; minutes: number; ratePaise: bigint | null }[]) {
    const g = new Map<string, { userId: string; ratePaise: bigint; minutes: number }>();
    for (const e of entries) { const k = `${e.userId}|${e.ratePaise}`; const c = g.get(k) ?? { userId: e.userId, ratePaise: e.ratePaise!, minutes: 0 }; c.minutes += e.minutes; g.set(k, c); }
    return [...g.values()];
  }
  async bill(u: AuthUser, id: string) {
    const { p } = await this.needManage(u, id);
    if (!p.billable) throw new ConflictException('This project is not billable');
    if (!p.clientName) throw new BadRequestException('Set a client name on the project before billing');
    const batch = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM proj_projects WHERE id = ${id}::uuid FOR UPDATE`; // serialises concurrent billing of the same project
      const entries = await tx.projTimeEntry.findMany({ where: { projectId: id, status: 'APPROVED', billable: true, ratePaise: { gt: 0 } } });
      if (!entries.length) throw new ConflictException('There is no approved billable time to invoice');
      const groups = this.groupBill(entries); const users = await tx.user.findMany({ where: { id: { in: groups.map((g) => g.userId) } }, select: { id: true, fullName: true } });
      const amount = groups.reduce((s, g) => s + lineAmount(g.minutes, g.ratePaise), 0n);
      const b = await tx.projBillingBatch.create({ data: { organizationId: u.organizationId, projectId: id, number: await this.nextNumber(tx, u.organizationId, 'PB', 'PB'), totalMinutes: entries.reduce((s, e) => s + e.minutes, 0), amountPaise: amount, createdById: u.id } });
      const r = await tx.projTimeEntry.updateMany({ where: { id: { in: entries.map((e) => e.id) }, status: 'APPROVED' }, data: { status: 'INVOICED', batchId: b.id } });
      if (r.count !== entries.length) throw new ConflictException('Time entries changed while billing — please retry');
      await tx.outboxEvent.create({ data: { organizationId: u.organizationId, type: 'projects.time.billed', payload: { batchId: b.id, batchNumber: b.number, projectId: id, projectCode: p.code, projectName: p.name, clientName: p.clientName, clientEmail: p.clientEmail,
        lines: groups.map((g) => ({ description: `${p.name} – ${users.find((x) => x.id === g.userId)?.fullName ?? 'Team member'}`, minutes: g.minutes, ratePaise: Number(g.ratePaise) })) } } });
      return b;
    });
    await this.log(u, 'billed', id, { batch: batch.number, amountPaise: Number(batch.amountPaise) }); return batch;
  }

  // ───────── summaries ─────────
  async summary(u: AuthUser, id: string) {
    const { p, manage } = await this.load(u, id);
    const byStatus = await this.prisma.projTimeEntry.groupBy({ by: ['status', 'billable'], where: { projectId: id }, _sum: { minutes: true } });
    const sum = (f: (s: (typeof byStatus)[number]) => boolean) => byStatus.filter(f).reduce((a, s) => a + (s._sum.minutes ?? 0), 0);
    const tasks = await this.prisma.projTask.groupBy({ by: ['status'], where: { projectId: id }, _count: true });
    const perUser = await this.prisma.projTimeEntry.groupBy({ by: ['userId'], where: { projectId: id }, _sum: { minutes: true } });
    const users = await this.names(perUser.map((x) => x.userId));
    const logged = sum(() => true);
    const approvedBillable = await this.prisma.projTimeEntry.findMany({ where: { projectId: id, status: { in: ['APPROVED', 'INVOICED'] }, billable: true } });
    const amount = (st: string) => approvedBillable.filter((e) => e.status === st).reduce((s, e) => s + lineAmount(e.minutes, e.ratePaise ?? 0n), 0n);
    const claims = await this.prisma.expClaim.aggregate({ where: { projectId: id, organizationId: u.organizationId, status: { in: ['APPROVED', 'REIMBURSED'] } }, _sum: { totalPaise: true }, _count: true });
    // Margin: what was billed or is ready to bill, less time at each person's cost rate and approved expenses.
    let profit: { costPaise: bigint; marginPaise: bigint; peopleWithoutCost: number } | undefined;
    if (manage) {
      const rate = new Map(p.members.map((m) => [m.userId, m.costPaise]));
      const costPaise = perUser.reduce((s, x) => s + lineAmount(x._sum.minutes ?? 0, rate.get(x.userId) ?? 0n), claims._sum.totalPaise ?? 0n);
      profit = { costPaise, marginPaise: amount('APPROVED') + amount('INVOICED') - costPaise, peopleWithoutCost: perUser.filter((x) => rate.get(x.userId) == null).length };
    }
    return {
      ...profit,
      expensesPaise: claims._sum.totalPaise ?? 0n, expenseClaims: claims._count,
      project: { id: p.id, code: p.code, name: p.name, status: p.status, budgetMinutes: p.budgetMinutes },
      loggedMinutes: logged, billableMinutes: sum((s) => s.billable), nonBillableMinutes: sum((s) => !s.billable),
      budgetUsedPct: p.budgetMinutes ? Math.round((logged / p.budgetMinutes) * 1000) / 10 : null, overBudget: p.budgetMinutes ? logged > p.budgetMinutes : false,
      unbilledAmountPaise: amount('APPROVED'), invoicedAmountPaise: amount('INVOICED'),
      pendingReviewMinutes: sum((s) => s.status === 'SUBMITTED'),
      tasks: Object.fromEntries(['TODO', 'IN_PROGRESS', 'REVIEW', 'DONE'].map((s) => [s, tasks.find((t) => t.status === s)?._count ?? 0])),
      people: perUser.map((x) => ({ userId: x.userId, name: users.find((y) => y.id === x.userId)?.fullName, minutes: x._sum.minutes ?? 0 })).sort((a, b) => b.minutes - a.minutes),
    };
  }
  async utilization(u: AuthUser, q: d.ListQ) {
    const from = q.from ? dayOf(q.from) : new Date(Date.now() - 30 * 86400e3), to = q.to ? dayOf(q.to) : await orgDate(this.prisma, u.organizationId);
    const rows = await this.prisma.projTimeEntry.groupBy({ by: ['userId', 'billable'], where: { organizationId: u.organizationId, date: { gte: from, lte: to } }, _sum: { minutes: true } });
    const users = await this.names(rows.map((r) => r.userId));
    const per = new Map<string, { userId: string; name?: string; billableMinutes: number; nonBillableMinutes: number }>();
    for (const r of rows) { const c = per.get(r.userId) ?? { userId: r.userId, name: users.find((x) => x.id === r.userId)?.fullName, billableMinutes: 0, nonBillableMinutes: 0 }; if (r.billable) c.billableMinutes += r._sum.minutes ?? 0; else c.nonBillableMinutes += r._sum.minutes ?? 0; per.set(r.userId, c); }
    const days = Math.max(1, Math.round((to.getTime() - from.getTime()) / 86400e3) + 1); const weekdays = Math.max(1, Math.round((days * 5) / 7));
    return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10), capacityMinutesPerPerson: weekdays * 480, rows: [...per.values()].map((r) => ({ ...r, utilizationPct: Math.round(((r.billableMinutes + r.nonBillableMinutes) / (weekdays * 480)) * 1000) / 10 })).sort((a, b) => (b.billableMinutes + b.nonBillableMinutes) - (a.billableMinutes + a.nonBillableMinutes)) };
  }
  async dashboard(u: AuthUser) {
    const o = u.organizationId; const now = await orgDate(this.prisma, o); const dow = (now.getUTCDay() + 6) % 7; const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - dow));
    const visible: Prisma.ProjProjectWhereInput = { organizationId: o, status: 'ACTIVE', ...(this.canSeeAll(u) ? {} : { members: { some: { userId: u.id } } }) };
    const managed = this.isAdmin(u) ? {} : { projectId: { in: (await this.prisma.projMember.findMany({ where: { userId: u.id, role: 'MANAGER', project: { organizationId: o } }, select: { projectId: true } })).map((m) => m.projectId) } };
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const [activeProjects, myOpenTasks, overdueTasks, week, pending] = await Promise.all([
      this.prisma.projProject.count({ where: visible }),
      this.prisma.projTask.count({ where: { organizationId: o, assigneeId: u.id, status: { not: 'DONE' }, project: { status: 'ACTIVE' } } }),
      this.prisma.projTask.count({ where: { organizationId: o, assigneeId: u.id, status: { not: 'DONE' }, dueDate: { lt: today }, project: { status: 'ACTIVE' } } }),
      this.prisma.projTimeEntry.aggregate({ where: { organizationId: o, userId: u.id, date: { gte: monday } }, _sum: { minutes: true } }),
      this.prisma.projTimeEntry.count({ where: { organizationId: o, status: 'SUBMITTED', ...managed, userId: { not: u.id } } }),
    ]);
    return { activeProjects, myOpenTasks, overdueTasks, myMinutesThisWeek: week._sum.minutes ?? 0, pendingApprovals: pending };
  }
}
