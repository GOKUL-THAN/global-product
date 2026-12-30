import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsObject, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import type { AnalyticsMetric } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { inrText } from '../common/time';
import { AccessService } from '../common/access.service';
import { MailService } from '../common/mail.service';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { evaluate, parseFormula } from '../creator/formula';
import { AnalyticsService } from './analytics.service';

const UNITS = ['count', 'paise', 'minutes', 'hours', 'ratio'] as const;
export class MetricDto {
  @IsString() @Length(2, 80) name: string;
  /** Arithmetic over the input names, e.g. "received - paid". */
  @IsString() @Length(1, 200) expression: string;
  /** Input name to catalog metric key. The metrics are lined up (joined) on the same period or group label. */
  @IsObject() inputs: Record<string, string>;
  @IsIn(UNITS) unit: string;
  @IsOptional() @IsBoolean() shared?: boolean;
}
export class MetricQuery {
  @IsOptional() @IsString() from?: string;
  @IsOptional() @IsString() to?: string;
  @IsOptional() @IsIn(['day', 'week', 'month']) bucket?: string;
  @IsOptional() @IsString() groupBy?: string;
}
export class ScheduleDto {
  @IsUUID() dashboardId: string;
  @IsIn(['DAILY', 'WEEKLY', 'MONTHLY']) frequency: string;
}

const next = (from: Date, frequency: string) => {
  const d = new Date(from);
  if (frequency === 'MONTHLY') d.setUTCMonth(d.getUTCMonth() + 1);
  else d.setUTCDate(d.getUTCDate() + (frequency === 'WEEKLY' ? 7 : 1));
  return d;
};

/** Metrics built from catalog metrics, and dashboards emailed on a schedule. Access is always the viewer's own. */
@Injectable()
export class CustomAnalyticsService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(private prisma: PrismaService, private analytics: AnalyticsService, private access: AccessService, private mail: MailService) {}

  onModuleInit() {
    if (process.env.OUTBOX_POLL_MS === '0') return;
    this.timer = setInterval(() => void this.runDue().catch(() => undefined), 15 * 60_000);
  }
  onModuleDestroy() { clearInterval(this.timer); }

  private visible(u: AuthUser) { return { organizationId: u.organizationId, OR: [{ ownerId: u.id }, { shared: true }] }; }
  async list(u: AuthUser) {
    const rows = await this.prisma.analyticsMetric.findMany({ where: this.visible(u), orderBy: { name: 'asc' } });
    return rows.map((r) => ({ ...r, mine: r.ownerId === u.id }));
  }
  async create(u: AuthUser, b: MetricDto) {
    const aliases = Object.keys(b.inputs);
    if (!aliases.length || aliases.length > 6 || aliases.some((a) => !/^[a-z][a-z0-9_]{0,29}$/.test(a))) throw new BadRequestException('Give 1 to 6 inputs with lower-case names');
    let used: string[];
    try { used = parseFormula(b.expression).fields; } catch (e) { throw new BadRequestException((e as Error).message); }
    const unknown = used.find((f) => !aliases.includes(f));
    if (unknown) throw new BadRequestException(`"${unknown}" is not one of the inputs`);
    const catalog = await this.analytics.catalog(u);
    const picked = aliases.map((a) => catalog.find((m) => m.key === b.inputs[a]));
    if (picked.some((m) => !m)) throw new BadRequestException('An input is not a metric you can use');
    if (new Set(picked.map((m) => m!.kind)).size > 1) throw new BadRequestException('Do not mix current-state and time-based metrics');
    if (b.shared && !u.permissions.has('analytics.write')) throw new ForbiddenException('Sharing needs analytics.write');
    try {
      return await this.prisma.analyticsMetric.create({ data: { organizationId: u.organizationId, ownerId: u.id, name: b.name, expression: b.expression, inputs: b.inputs, unit: b.unit, shared: !!b.shared } });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('You already have a metric with that name');
      throw e;
    }
  }
  private async load(u: AuthUser, id: string): Promise<AnalyticsMetric> {
    const m = await this.prisma.analyticsMetric.findFirst({ where: { id, ...this.visible(u) } });
    if (!m) throw new NotFoundException('Metric not found');
    return m;
  }
  async query(u: AuthUser, id: string, q: MetricQuery) {
    const m = await this.load(u, id);
    const inputs = Object.entries(m.inputs as Record<string, string>);
    const results = await Promise.all(inputs.map(([, metric]) => this.analytics.query(u, { metric, ...q })));
    const tree = parseFormula(m.expression).tree;
    const labels = [...new Set(results.flatMap((r) => r.points.map((p) => p.label)))];
    if (!q.groupBy) labels.sort();
    const at = (pick: (i: number) => number) => evaluate(tree, Object.fromEntries(inputs.map(([alias], i) => [alias, pick(i)]))) ?? 0;
    return {
      name: m.name, unit: m.unit, from: results[0].from, to: results[0].to,
      points: labels.map((label) => ({ label, value: at((i) => results[i].points.find((p) => p.label === label)?.value ?? 0) })),
      total: at((i) => results[i].total),
    };
  }
  async remove(u: AuthUser, id: string) {
    const n = await this.prisma.analyticsMetric.deleteMany({ where: { id, organizationId: u.organizationId, ownerId: u.id } });
    if (!n.count) throw new NotFoundException('Metric not found');
    return { deleted: true };
  }

  schedules(u: AuthUser) { return this.prisma.analyticsSchedule.findMany({ where: { organizationId: u.organizationId, ownerId: u.id } }); }
  async schedule(u: AuthUser, b: ScheduleDto) {
    await this.analytics.dashboard(u, b.dashboardId); // must be visible to the person asking
    const key = { ownerId: u.id, dashboardId: b.dashboardId };
    const data = { frequency: b.frequency, nextRunAt: next(new Date(), b.frequency) };
    return this.prisma.analyticsSchedule.upsert({ where: { ownerId_dashboardId: key }, create: { ...key, ...data, organizationId: u.organizationId }, update: data });
  }
  async unschedule(u: AuthUser, id: string) {
    const n = await this.prisma.analyticsSchedule.deleteMany({ where: { id, organizationId: u.organizationId, ownerId: u.id } });
    if (!n.count) throw new NotFoundException('Schedule not found');
    return { deleted: true };
  }

  /** Emails each due dashboard to its owner, computed with the owner's access at the time of sending. */
  async runDue(now = new Date()) {
    let sent = 0;
    for (const s of await this.prisma.analyticsSchedule.findMany({ where: { nextRunAt: { lte: now } }, take: 50 })) {
      const claim = await this.prisma.analyticsSchedule.updateMany({ where: { id: s.id, nextRunAt: s.nextRunAt }, data: { nextRunAt: next(now, s.frequency) } });
      if (!claim.count) continue;
      const user = await this.prisma.user.findFirst({ where: { id: s.ownerId, deletedAt: null, memberships: { some: { organizationId: s.organizationId, status: 'ACTIVE' } } } });
      if (!user) continue;
      const permissions = await this.access.permissionsFor(user.id, s.organizationId);
      const u: AuthUser = { id: user.id, email: user.email, isSuperAdmin: false, organizationId: s.organizationId, sessionId: '', permissions };
      const hasProduct = (await this.access.productsFor(user.id, s.organizationId)).some((p) => p.key === 'analytics');
      if (!hasProduct || !permissions.has('analytics.read')) continue;
      try {
        const d = await this.analytics.dashboard(u, s.dashboardId);
        const lines = d.widgets.filter((w) => w.result).map((w) => {
          const r = w.result!;
          const fmt = (v: number) => (r.unit === 'paise' ? inrText(v) : String(v));
          return `${w.title}: ${fmt(r.total)}${w.groupBy ? '\n' + r.points.slice(0, 10).map((p) => `  ${p.label}: ${fmt(p.value)}`).join('\n') : ''}`;
        });
        await this.mail.send({ to: user.email, subject: `Dashboard: ${d.name}`, text: lines.join('\n') || 'Nothing to show.', organizationId: s.organizationId });
        sent++;
      } catch (e) {
        // Gone, or no longer shared with the owner: stop the schedule. Anything else is a passing fault, so it stays for next time.
        if (e instanceof NotFoundException) await this.prisma.analyticsSchedule.deleteMany({ where: { id: s.id } });
        else new Logger('Schedules').error(`could not send dashboard ${s.dashboardId}: ${(e as Error).message}`);
      }
    }
    return { sent };
  }
}

const R = RequirePermissions('analytics.read');
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('analytics') @ApiBearerAuth() @RequireProduct('analytics')
@Controller('analytics')
export class CustomAnalyticsController {
  constructor(private s: CustomAnalyticsService) {}
  @Get('metrics') @R list(@CurrentUser() u: AuthUser) { return this.s.list(u); }
  @Post('metrics') @R create(@CurrentUser() u: AuthUser, @Body() b: MetricDto) { return this.s.create(u, b); }
  @Get('metrics/:id/query') @R query(@CurrentUser() u: AuthUser, @Id() id: string, @Query() q: MetricQuery) { return this.s.query(u, id, q); }
  @Delete('metrics/:id') @R remove(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.remove(u, id); }
  @Get('schedules') @R schedules(@CurrentUser() u: AuthUser) { return this.s.schedules(u); }
  @Post('schedules') @R schedule(@CurrentUser() u: AuthUser, @Body() b: ScheduleDto) { return this.s.schedule(u, b); }
  @Delete('schedules/:id') @R unschedule(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.unschedule(u, id); }
}
