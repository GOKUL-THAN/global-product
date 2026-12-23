import { isIP } from 'net';
import { isPublicIp } from '../platform/net-guard';
import { checkTarget, send } from '../platform/webhooks';
import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Injectable, Logger, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min, ValidateNested } from 'class-validator';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { AccessService } from '../common/access.service';
import { NotificationService } from '../common/notification.service';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { DeskService } from '../desk/desk.service';
import { fill, matches, OPERATORS, placeholders, TRIGGERS, type Condition, type Loaded, type Trigger } from './triggers';

type Tx = Prisma.TransactionClient;
const ACTION_TYPES = ['notify', 'crm_task', 'desk_ticket', 'project_task', 'webhook'] as const;
const MAX_FLOWS = 50, MAX_ATTEMPTS = 5;

/** Cheap checks for the save form. The address itself is resolved and checked again at send time by checkTarget. */
function validateWebhookUrl(raw?: string): string {
  if (!raw) throw new BadRequestException('Webhook URL is required');
  let u: URL;
  try { u = new URL(raw); } catch { throw new BadRequestException('Invalid webhook URL'); }
  if (u.protocol !== 'https:') throw new BadRequestException('Webhook URL must use https');
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (u.username || u.password || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || (isIP(h) && !isPublicIp(h)))
    throw new BadRequestException('Private or loopback webhook URLs are blocked');
  return u.toString();
}

export class ConditionDto {
  @IsString() field: string;
  @IsIn(OPERATORS) op: Condition['op'];
  @IsOptional() @IsString() @Length(0, 200) value?: string;
}
export class ActionDto {
  @IsIn(ACTION_TYPES) type: (typeof ACTION_TYPES)[number];
  /** notify: title. Others: subject / task title. May use {{field}}. */
  @IsString() @Length(2, 200) title: string;
  @IsOptional() @IsString() @Length(0, 500) message?: string;
  @IsOptional() @IsUUID() userId?: string;
  @IsOptional() @IsUUID() projectId?: string;
  @IsOptional() @IsIn(['LOW', 'MEDIUM', 'HIGH', 'URGENT']) priority?: string;
  @IsOptional() @IsInt() @Min(0) @Max(365) dueInDays?: number;
  @IsOptional() @IsString() @Length(0, 500) webhookUrl?: string;
}
export class FlowDto {
  @IsString() @Length(2, 120) name: string;
  @IsString() trigger: string;
  /** Cron-style interval in minutes for scheduled flows (e.g. "15", "60", "1440"). Null = event-driven. */
  @IsOptional() @IsString() @Matches(/^\d+$/) cron?: string;
  @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => ConditionDto) conditions: ConditionDto[];
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(5) @ValidateNested({ each: true }) @Type(() => ActionDto) actions: ActionDto[];
}
export class FlowActiveDto { @IsBoolean() isActive: boolean }

const due = (days?: number) => (days === undefined ? undefined : new Date(new Date(Date.now() + days * 86400e3).toISOString().slice(0, 10)));

/**
 * Workflow automation on top of the outbox. A flow acts as its owner: every run re-checks that the owner may still
 * read the triggering record and perform each action. Records created by a flow raise no events, so flows cannot loop.
 */
@Injectable()
export class FlowService {
  private log = new Logger('Flows');
  constructor(private prisma: PrismaService, private audit: AuditService, private access: AccessService,
    private notices: NotificationService, private desk: DeskService) {}

  // ───────── access ─────────
  private async rights(userId: string, org: string) {
    const member = await this.prisma.organizationUser.findFirst({ where: { organizationId: org, userId, status: 'ACTIVE' } });
    const [permissions, products] = member ? await Promise.all([this.access.permissionsFor(userId, org), this.access.productsFor(userId, org)]) : [new Set<string>(), []];
    return { can: (product: string, permission: string) => permissions.has(permission) && products.some((p) => p.key === product) };
  }
  private trigger(key: string) {
    const t = Object.prototype.hasOwnProperty.call(TRIGGERS, key) ? TRIGGERS[key] : undefined;
    if (!t) throw new BadRequestException('Unknown trigger');
    return t;
  }

  /** Throws unless `ownerId` may run this definition right now. Returns the trigger. */
  private async authorize(org: string, ownerId: string, f: { trigger: string; actions: ActionDto[] }, db: Tx | PrismaService = this.prisma) {
    const t = this.trigger(f.trigger); const me = await this.rights(ownerId, org);
    const scheduled = f.trigger === 'schedule.interval';
    if (!me.can('automation', 'automation.write')) throw new ForbiddenException('The flow owner no longer has Automation access');
    if (!scheduled && !me.can(t.product, t.permission)) throw new ForbiddenException(`This trigger needs ${t.permission} access`);
    for (const a of f.actions) {
      if (scheduled && a.type !== 'notify' && a.type !== 'webhook') throw new BadRequestException('Scheduled flows only support notify and webhook actions');
      if (a.type === 'notify') {
        const to = await this.rights(a.userId ?? ownerId, org);
        // The message can carry the record's data, so the recipient must be allowed to see it too.
        if (!scheduled && !to.can(t.product, t.permission)) throw new ForbiddenException(`The person to notify needs ${t.permission} access`);
      } else if (a.type === 'crm_task') {
        if (!t.hasCrmRecord) throw new BadRequestException('A CRM task needs a lead or deal trigger');
        if (!me.can('crm', 'crm.write')) throw new ForbiddenException('Creating CRM tasks needs crm.write access');
      } else if (a.type === 'desk_ticket') {
        if (!t.hasContact) throw new BadRequestException('A ticket needs a trigger that has a contact email');
        if (!me.can('desk', 'desk.write')) throw new ForbiddenException('Creating tickets needs desk.write access');
      } else if (a.type === 'webhook') {
        if (!me.can('automation', 'automation.write')) throw new ForbiddenException('Webhook actions require automation.write');
        validateWebhookUrl(a.webhookUrl);
      } else {
        if (!me.can('projects', 'projects.write')) throw new ForbiddenException('Creating project tasks needs projects.write access');
        const p = a.projectId ? await db.projProject.findFirst({ where: { id: a.projectId, organizationId: org }, include: { members: true } }) : null;
        const manages = p && (p.members.some((m) => m.userId === ownerId && m.role === 'MANAGER') || me.can('projects', 'projects.admin'));
        if (!p || !manages) throw new ForbiddenException('Pick a project you manage');
        if (p.status !== 'ACTIVE' && p.status !== 'ON_HOLD') throw new BadRequestException('That project is closed');
      }
    }
    return t;
  }

  private check(f: FlowDto) {
    const t = this.trigger(f.trigger);
    const scheduled = f.trigger === 'schedule.interval';
    if (!scheduled) {
      for (const c of f.conditions) {
        if (!(c.field in t.fields)) throw new BadRequestException(`Unknown field "${c.field}"`);
        if (['greater_than', 'less_than'].includes(c.op) && (t.fields[c.field] !== 'number' || !Number.isFinite(Number(c.value || NaN)))) throw new BadRequestException(`${c.op} needs a number field and a number`);
        if (!['is_empty', 'is_not_empty'].includes(c.op) && !c.value) throw new BadRequestException('A condition value is required');
      }
      for (const a of f.actions) for (const p of placeholders(`${a.title} ${a.message ?? ''}`)) if (!(p in t.fields)) throw new BadRequestException(`Unknown placeholder {{${p}}}`);
    }
    // Scheduled flows: validate the cron interval is present and reasonable.
    if (scheduled && !f.cron) throw new BadRequestException('A scheduled flow needs a cron interval in minutes');
    if (scheduled && f.cron) {
      const minutes = Number(f.cron);
      if (!Number.isFinite(minutes) || minutes < 1 || minutes > 525600) throw new BadRequestException('Cron interval must be between 1 and 525600 minutes (one year)');
    }
  }

  // ───────── definitions ─────────
  private log_(u: AuthUser, action: string, entityId: string) {
    return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `automation.${action}`, entity: 'flow_definitions', entityId });
  }
  /** What the current user can build with. */
  async meta(u: AuthUser) {
    const me = await this.rights(u.id, u.organizationId);
    const [members, projects] = await Promise.all([
      this.prisma.organizationUser.findMany({ where: { organizationId: u.organizationId, status: 'ACTIVE' }, select: { userId: true } }),
      me.can('projects', 'projects.write') ? this.prisma.projProject.findMany({ where: { organizationId: u.organizationId, status: { in: ['ACTIVE', 'ON_HOLD'] }, ...(me.can('projects', 'projects.admin') ? {} : { members: { some: { userId: u.id, role: 'MANAGER' } } }) }, select: { id: true, code: true, name: true } }) : [],
    ]);
    return {
      operators: OPERATORS, projects,
      users: await this.prisma.user.findMany({ where: { id: { in: members.map((m) => m.userId) } }, select: { id: true, fullName: true }, orderBy: { fullName: 'asc' } }),
      triggers: Object.entries(TRIGGERS).filter(([, t]) => me.can(t.product, t.permission)).map(([key, t]: [string, Trigger]) => ({
        key, label: t.label, fields: t.fields,
        actions: ['notify', 'webhook', ...(t.hasCrmRecord && me.can('crm', 'crm.write') ? ['crm_task'] : []), ...(t.hasContact && me.can('desk', 'desk.write') ? ['desk_ticket'] : []), ...(me.can('projects', 'projects.write') ? ['project_task'] : [])],
      })),
    };
  }
  async list(u: AuthUser) {
    const rows = await this.prisma.flowDef.findMany({ where: { organizationId: u.organizationId }, orderBy: { createdAt: 'desc' } });
    const [owners, stats] = await Promise.all([
      this.prisma.user.findMany({ where: { id: { in: rows.map((r) => r.ownerId) } }, select: { id: true, fullName: true } }),
      this.prisma.flowRun.groupBy({ by: ['flowId', 'status'], where: { organizationId: u.organizationId }, _count: true }),
    ]);
    const count = (id: string, s: string) => stats.find((x) => x.flowId === id && x.status === s)?._count ?? 0;
    return rows.map((r) => ({ ...r, triggerLabel: TRIGGERS[r.trigger]?.label ?? r.trigger, owner: owners.find((o) => o.id === r.ownerId)?.fullName, mine: r.ownerId === u.id, succeeded: count(r.id, 'SUCCESS'), failed: count(r.id, 'FAILED') }));
  }
  private async load(u: AuthUser, id: string) {
    const f = await this.prisma.flowDef.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!f) throw new NotFoundException('Flow not found');
    return f;
  }
  /** Run history without record data: outcome and reason only. */
  async runs(u: AuthUser, id: string) {
    await this.load(u, id);
    return this.prisma.flowRun.findMany({ where: { flowId: id }, orderBy: { createdAt: 'desc' }, take: 100, select: { id: true, status: true, detail: true, attempts: true, createdAt: true, finishedAt: true } });
  }
  async create(u: AuthUser, b: FlowDto) {
    this.check(b); await this.authorize(u.organizationId, u.id, b);
    if ((await this.prisma.flowDef.count({ where: { organizationId: u.organizationId } })) >= MAX_FLOWS) throw new BadRequestException(`An organization can have at most ${MAX_FLOWS} flows`);
    const data: any = { organizationId: u.organizationId, ownerId: u.id, name: b.name, trigger: b.trigger, conditions: b.conditions as unknown as Prisma.InputJsonValue, actions: b.actions as unknown as Prisma.InputJsonValue };
    if (b.cron) data.nextRunAt = new Date(Date.now() + Number(b.cron) * 60_000);
    const f = await this.prisma.flowDef.create({ data });
    await this.log_(u, 'flow.created', f.id);
    return f;
  }
  async update(u: AuthUser, id: string, b: FlowDto) {
    const cur = await this.load(u, id);
    // Editing someone else's flow would borrow their permissions.
    if (cur.ownerId !== u.id) throw new ForbiddenException('Only the owner can edit a flow');
    this.check(b); await this.authorize(u.organizationId, u.id, b);
    const data: any = { name: b.name, trigger: b.trigger, conditions: b.conditions as unknown as Prisma.InputJsonValue, actions: b.actions as unknown as Prisma.InputJsonValue };
    if (b.cron !== undefined) {
      data.cron = b.cron;
      data.nextRunAt = b.cron ? new Date(Date.now() + Number(b.cron) * 60_000) : null;
    }
    const f = await this.prisma.flowDef.update({ where: { id }, data });
    await this.log_(u, 'flow.updated', id);
    return f;
  }
  private assertControl(u: AuthUser, f: { ownerId: string }) {
    if (f.ownerId !== u.id && !u.permissions.has('automation.admin')) throw new ForbiddenException('Only the owner or an Automation admin can do this');
  }
  async setActive(u: AuthUser, id: string, isActive: boolean) {
    const f = await this.load(u, id); this.assertControl(u, f);
    if (isActive && f.ownerId !== u.id) throw new ForbiddenException('Only the owner can switch a flow on');
    await this.log_(u, isActive ? 'flow.enabled' : 'flow.disabled', id);
    return this.prisma.flowDef.update({ where: { id }, data: { isActive } });
  }
  async remove(u: AuthUser, id: string) {
    const f = await this.load(u, id); this.assertControl(u, f);
    await this.prisma.flowDef.delete({ where: { id } });
    await this.log_(u, 'flow.deleted', id);
    return { deleted: true };
  }

  // ───────── execution ─────────
  /** Records which flows an event should start. Safe to call more than once for the same event. */
  async enqueue(db: Tx | PrismaService, org: string, type: string, eventId: string, payload: unknown) {
    if (!Object.prototype.hasOwnProperty.call(TRIGGERS, type)) return;
    const flows = await db.flowDef.findMany({ where: { organizationId: org, trigger: type, isActive: true }, select: { id: true } });
    if (flows.length) await db.flowRun.createMany({ data: flows.map((f) => ({ organizationId: org, flowId: f.id, eventId, payload: payload as Prisma.InputJsonValue })), skipDuplicates: true });
  }

  /** Creates flow runs for scheduled flows whose nextRunAt is due, and advances their nextRunAt. */
  async enqueueScheduled(db: Tx | PrismaService = this.prisma) {
    const now = new Date();
    const flows = await db.flowDef.findMany({
      where: { trigger: 'schedule.interval', isActive: true, cron: { not: null }, nextRunAt: { lte: now } },
      select: { id: true, organizationId: true, cron: true },
    });
    if (!flows.length) return 0;
    const created: string[] = [];
    for (const f of flows) {
      const intervalMinutes = Number(f.cron!);
      const nextRun = new Date(now.getTime() + intervalMinutes * 60_000);
      await db.flowDef.update({ where: { id: f.id }, data: { nextRunAt: nextRun } });
      const existing = await db.flowRun.findFirst({ where: { flowId: f.id, status: 'PENDING' } });
      if (existing) continue; // don't double-queue a pending run
      await db.flowRun.create({
        data: { organizationId: f.organizationId, flowId: f.id, eventId: f.id, payload: { scheduled: true } as Prisma.InputJsonValue },
      });
      created.push(f.id);
    }
    return created.length;
  }

  async runPending(max = 200) {
    let n = 0;
    while (n < max && (await this.runOne())) n++;
    return n;
  }
  /** One run per transaction, so its actions and its outcome commit together. */
  private async runOne(): Promise<boolean> {
    let claimed: { id: string; attempts: number; org: string; owner: string; name: string; flowId: string; isScheduled: boolean } | null = null;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM flow_runs WHERE status = 'PENDING' AND "nextAttemptAt" <= now() ORDER BY "createdAt" LIMIT 1 FOR UPDATE SKIP LOCKED`;
        if (!rows.length) return false;
        const run = await tx.flowRun.findUniqueOrThrow({ where: { id: rows[0].id }, include: { flow: true } });
        const { flow } = run;
        claimed = { id: run.id, attempts: run.attempts, org: run.organizationId, owner: flow.ownerId, name: flow.name, flowId: flow.id, isScheduled: flow.trigger === 'schedule.interval' };
        const finish = (status: string, detail: string) => tx.flowRun.update({ where: { id: run.id }, data: { status, detail: detail.slice(0, 500), finishedAt: new Date() } });
        if (!flow.isActive) { await finish('SKIPPED', 'The flow was switched off'); return true; }
        const actions = flow.actions as unknown as ActionDto[];
        const isScheduled = flow.trigger === 'schedule.interval';
        let record: Loaded | null = null;
        if (!isScheduled) {
          const trigger = await this.authorize(run.organizationId, flow.ownerId, { trigger: flow.trigger, actions }, tx);
          record = await trigger.load(tx, run.organizationId, run.payload);
          if (!record) { await finish('SKIPPED', 'The record no longer exists'); return true; }
          if (!matches(flow.conditions as unknown as Condition[], record.data)) { await finish('SKIPPED', 'Conditions not met'); return true; }
        } else {
          // Scheduled flows re-check the owner may still run them.
          await this.authorize(run.organizationId, flow.ownerId, { trigger: flow.trigger, actions }, tx);
        }
        const done: string[] = [];
        for (const a of actions) done.push(await this.perform(tx, run.organizationId, flow.ownerId, a, record ?? ({ data: {} } as Loaded)));
        await finish('SUCCESS', done.join('; '));
        if (isScheduled) {
          const intervalMinutes = Number(flow.cron!);
          await tx.flowDef.update({ where: { id: flow.id }, data: { nextRunAt: new Date(Date.now() + intervalMinutes * 60_000) } });
        }
        return true;
      }, { timeout: 30000 });
    } catch (e: any) {
      if (!claimed) throw e;
      const c = claimed as { id: string; attempts: number; org: string; owner: string; name: string; flowId: string; isScheduled: boolean };
      // A refused permission will not fix itself by retrying.
      const attempts = c.attempts + 1; const dead = attempts >= MAX_ATTEMPTS || e?.status === 403 || e?.status === 400;
      const detail = String(e?.response?.message ?? e?.message ?? e).slice(0, 500);
      this.log.warn(`run ${c.id} failed attempt ${attempts}: ${detail}`);
      await this.prisma.flowRun.updateMany({ where: { id: c.id }, data: { attempts, detail, status: dead ? 'FAILED' : 'PENDING', finishedAt: dead ? new Date() : null, nextAttemptAt: new Date(Date.now() + Math.min(3600, 5 * 2 ** attempts) * 1000) } });
      if (dead) await this.notices.notify(c.org, [c.owner], { title: `Flow "${c.name}" failed`, body: detail, link: `/automation/${c.flowId}` });
      return true;
    }
  }

  private async perform(tx: Tx, org: string, ownerId: string, a: ActionDto, r: Loaded): Promise<string> {
    const title = fill(a.title, r.data).slice(0, 200) || a.title;
    const message = fill(a.message ?? '', r.data).slice(0, 500);
    if (a.type === 'notify') {
      await tx.notification.create({ data: { organizationId: org, userId: a.userId ?? ownerId, title, body: message } });
      return 'Notification sent';
    }
    if (a.type === 'crm_task') {
      await tx.crmActivity.create({ data: { organizationId: org, type: 'TASK', subject: title, notes: message || null, dueAt: due(a.dueInDays), entity: r.crm!.entity, entityId: r.crm!.id, assigneeId: a.userId ?? ownerId, createdById: ownerId } });
      return 'CRM task created';
    }
    if (a.type === 'desk_ticket') {
      if (!r.contact) return 'No ticket: the record has no email address';
      const t = await this.desk.createFromFlow(tx, org, ownerId, { subject: title, description: message, priority: a.priority ?? 'MEDIUM', requesterName: r.contact.name, requesterEmail: r.contact.email });
      return `Ticket ${t.code} created`;
    }
    if (a.type === 'webhook') {
      const body = JSON.stringify({ title, message, data: r.data });
      const status = await send(await checkTarget(validateWebhookUrl(a.webhookUrl)), { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body)) }, body);
      if (status < 200 || status >= 300) throw new Error(`Webhook returned ${status}`);
      return `Webhook ${status}`;
    }
    await tx.$queryRaw`SELECT id FROM proj_projects WHERE id = ${a.projectId}::uuid FOR UPDATE`; // serialises numbering
    const last = await tx.projTask.aggregate({ where: { projectId: a.projectId }, _max: { number: true } });
    await tx.projTask.create({ data: { organizationId: org, projectId: a.projectId!, number: (last._max.number ?? 0) + 1, title, description: message || null, dueDate: due(a.dueInDays), createdById: ownerId } });
    return 'Project task created';
  }
}

const R = RequirePermissions('automation.read'), W = RequirePermissions('automation.write');
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('automation') @ApiBearerAuth() @RequireProduct('automation')
@Controller('automation')
export class FlowController {
  constructor(private s: FlowService) {}
  @Get('meta') @W meta(@CurrentUser() u: AuthUser) { return this.s.meta(u); }
  @Get('flows') @R list(@CurrentUser() u: AuthUser) { return this.s.list(u); }
  @Get('flows/:id/runs') @R runs(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.runs(u, id); }
  @Post('flows') @W create(@CurrentUser() u: AuthUser, @Body() b: FlowDto) { return this.s.create(u, b); }
  @Patch('flows/:id') @W update(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: FlowDto) { return this.s.update(u, id, b); }
  @Patch('flows/:id/active') @W active(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: FlowActiveDto) { return this.s.setActive(u, id, b.isActive); }
  @Delete('flows/:id') @W remove(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.remove(u, id); }
}
