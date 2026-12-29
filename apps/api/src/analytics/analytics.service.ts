import { textPdf } from '../common/pdf';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { AccessService } from '../common/access.service';
import type { AuthUser } from '../common/auth.types';
import { byKey, canUse, METRICS, Metric } from './catalog';
import * as d from './analytics.dto';

const DAY = 86400e3;
const iso = (t: Date) => t.toISOString().slice(0, 10);
export interface Result { metric: string; label: string; unit: string; kind: string; from: string | null; to: string | null; bucket: string | null; groupBy: string | null; points: { label: string; value: number }[]; total: number }

@Injectable()
export class AnalyticsService {
  constructor(private prisma: PrismaService, private access: AccessService, private audit: AuditService) {}
  private async products(u: AuthUser) { return new Set((await this.access.productsFor(u.id, u.organizationId)).map((p) => p.key)); }
  private async usable(u: AuthUser, key: string) {
    const m = byKey.get(key); if (!m) throw new BadRequestException(`Unknown metric ${key}`);
    if (!canUse(u, m, await this.products(u))) throw new ForbiddenException('You do not have access to this metric');
    return m;
  }
  async catalog(u: AuthUser) {
    const prods = await this.products(u);
    return METRICS.filter((m) => canUse(u, m, prods)).map((m) => ({ key: m.key, product: m.product, label: m.label, unit: m.unit, kind: m.kind, groups: Object.keys(m.groups), scope: m.own && !u.permissions.has(m.own.unless) ? 'own' : 'organization' }));
  }

  private range(from?: string, to?: string, defaultDays = 30) {
    const t = to ? new Date(`${to.slice(0, 10)}T00:00:00Z`) : new Date(`${iso(new Date())}T00:00:00Z`);
    const f = from ? new Date(`${from.slice(0, 10)}T00:00:00Z`) : new Date(t.getTime() - (defaultDays - 1) * DAY);
    if (Number.isNaN(f.getTime()) || Number.isNaN(t.getTime())) throw new BadRequestException('Invalid date');
    if (f > t) throw new BadRequestException('from is after to');
    if (t.getTime() - f.getTime() > 1830 * DAY) throw new BadRequestException('Range cannot exceed 5 years');
    return { f, t, end: new Date(t.getTime() + DAY) }; // the "to" day is included
  }
  private buckets(f: Date, t: Date, bucket: string) {
    const out: string[] = []; let cur = new Date(f);
    if (bucket === 'week') cur = new Date(cur.getTime() - ((cur.getUTCDay() + 6) % 7) * DAY); else if (bucket === 'month') cur = new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth(), 1));
    while (cur <= t) { out.push(iso(cur)); cur = bucket === 'day' ? new Date(cur.getTime() + DAY) : bucket === 'week' ? new Date(cur.getTime() + 7 * DAY) : new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth() + 1, 1)); }
    return out;
  }
  private async filters(u: AuthUser, m: Metric, params: any[], privateCrm?: boolean) {
    params.push(u.organizationId); let w = `t."organizationId" = $1::uuid`;
    if (m.where) w += ` AND ${m.where}`;
    if (m.own && !u.permissions.has(m.own.unless)) { params.push(u.id); w += ` AND ${m.own.column} = $${params.length}::uuid`; }
    // CRM private records: the same rule as CRM's own lists.
    if (m.product === 'crm' && !u.permissions.has('crm.admin') && (privateCrm ?? (await this.privateCrm(u)))) {
      params.push(u.id); w += ` AND t."ownerId" = $${params.length}::uuid`;
    }
    return w;
  }
  private async privateCrm(u: AuthUser) { return !!(await this.prisma.crmSettings.findUnique({ where: { organizationId: u.organizationId } }))?.privateRecords; }
  private agg(m: Metric) { return m.agg === 'avg' ? `AVG(${m.value})` : `COALESCE(SUM(${m.value}), 0)`; }
  private cat(rows: any[]) { return rows.map((r) => ({ label: String(r.label), value: Number(r.value ?? 0) })); }

  private cache = new Map<string, { at: number; value: Result }>();
  async query(u: AuthUser, q: d.QueryDto): Promise<Result> {
    const ttl = Number(process.env.ANALYTICS_CACHE_SECONDS ?? 0) * 1000;
    if (!ttl) return this.compute(u, q);
    const key = JSON.stringify([u.organizationId, u.id, q]);
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < ttl) return hit.value;
    const value = await this.compute(u, q);
    if (this.cache.size > 500) this.cache.clear();
    this.cache.set(key, { at: Date.now(), value });
    return value;
  }

  async timeZone(u: AuthUser) { return (await this.prisma.analyticsSettings.findUnique({ where: { organizationId: u.organizationId } }))?.timeZone ?? 'UTC'; }
  async setTimeZone(u: AuthUser, timeZone: string) {
    try { if (!/^[A-Za-z0-9_+\-/]{1,60}$/.test(timeZone)) throw new Error(); new Intl.DateTimeFormat('en', { timeZone }); }
    catch { throw new BadRequestException('Unknown time zone'); }
    await this.prisma.analyticsSettings.upsert({ where: { organizationId: u.organizationId }, create: { organizationId: u.organizationId, timeZone }, update: { timeZone } });
    this.cache.clear();
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'analytics.timezone.saved', metadata: { timeZone } });
    return { timeZone };
  }

  async exportPdf(u: AuthUser, q: d.QueryDto) {
    const r = await this.query(u, q);
    const val = (v: number) => (r.unit === 'paise' ? `Rs ${(v / 100).toFixed(2)}` : String(v));
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'analytics.exported', entity: 'metric', metadata: { metric: r.metric, format: 'pdf' } });
    return textPdf(r.label, [r.from ? `Period: ${r.from} to ${r.to}` : 'Current state', '', ...r.points.map((p) => `${p.label.padEnd(40)} ${val(p.value)}`), '', `Total: ${val(r.total)}`]);
  }

  private async compute(u: AuthUser, q: d.QueryDto): Promise<Result> {
    const m = await this.usable(u, q.metric);
    if (q.groupBy && !m.groups[q.groupBy]) throw new BadRequestException(`Cannot group ${m.key} by ${q.groupBy}. Options: ${Object.keys(m.groups).join(', ') || 'none'}`);
    if (q.groupBy && q.bucket) throw new BadRequestException('Use either bucket (trend) or groupBy (breakdown), not both');
    const base: Result = { metric: m.key, label: m.label, unit: m.unit, kind: m.kind, from: null, to: null, bucket: null, groupBy: q.groupBy ?? null, points: [], total: 0 };
    const params: any[] = []; const w = await this.filters(u, m, params);
    const run = (sql: string, ps: any[]) => this.prisma.$queryRawUnsafe<any[]>(sql, ...ps);
    if (m.kind === 'snapshot') {
      if (q.bucket) throw new BadRequestException(`${m.key} is a current-state metric; it has no trend. Use groupBy.`);
      const rows = q.groupBy ? await run(`SELECT ${m.groups[q.groupBy]} AS label, ${this.agg(m)}::float8 AS value FROM ${m.from} WHERE ${w} GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 50`, params) : [];
      const tot = (await run(`SELECT ${this.agg(m)}::float8 AS value FROM ${m.from} WHERE ${w}`, params))[0]?.value ?? 0;
      return { ...base, points: this.cat(rows), total: Number(tot) };
    }
    // Timestamps are shifted to the organization's time zone; date-only columns already mean a local day.
    const tz = await this.timeZone(u);
    const date = tz === 'UTC' || m.date!.includes('::timestamp') ? m.date! : `((${m.date} AT TIME ZONE 'UTC') AT TIME ZONE '${tz}')`;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
    const { f, t, end } = this.range(q.from, q.to ?? today); base.from = iso(f); base.to = iso(t);
    // Columns hold UTC without a zone. Say so, or the database compares them in its own time zone.
    params.push(f, end); const utc = (n: number) => `($${n}::timestamptz AT TIME ZONE 'UTC')`;
    const win = `${w} AND ${date} >= ${utc(params.length - 1)} AND ${date} < ${utc(params.length)}`;
    const tot = Number((await run(`SELECT ${this.agg(m)}::float8 AS value FROM ${m.from} WHERE ${win}`, params))[0]?.value ?? 0);
    if (q.groupBy) return { ...base, points: this.cat(await run(`SELECT ${m.groups[q.groupBy]} AS label, ${this.agg(m)}::float8 AS value FROM ${m.from} WHERE ${win} GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 50`, params)), total: tot };
    const bucket = q.bucket ?? (t.getTime() - f.getTime() > 120 * DAY ? 'month' : 'day'); base.bucket = bucket;
    const labels = this.buckets(f, t, bucket); if (labels.length > 400) throw new BadRequestException('Too many points — use a larger bucket or a shorter range');
    const rows = await run(`SELECT to_char(date_trunc($${params.length + 1}::text, ${date}), 'YYYY-MM-DD') AS label, ${this.agg(m)}::float8 AS value FROM ${m.from} WHERE ${win} GROUP BY 1 ORDER BY 1`, [...params, bucket]);
    const got = new Map(rows.map((r) => [r.label, Number(r.value)]));
    return { ...base, points: labels.map((l) => ({ label: l, value: got.get(l) ?? 0 })), total: tot }; // empty buckets show 0 (also for averages: 0 means "no data")
  }

  async exportCsv(u: AuthUser, q: d.QueryDto) {
    const r = await this.query(u, q);
    const cell = (v: string | number) => { const s = String(v); const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; }; // neutralises spreadsheet formulas
    const unit = r.unit === 'paise' ? 'rupees' : r.unit; const val = (v: number) => (r.unit === 'paise' ? (v / 100).toFixed(2) : String(v));
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'analytics.exported', entity: 'metric', metadata: { metric: r.metric } });
    return [[r.groupBy ?? 'period', `${r.label} (${unit})`].map(cell).join(','), ...r.points.map((p) => [cell(p.label), val(p.value)].join(',')), ['Total', val(r.total)].join(',')].join('\n') + '\n';
  }

  /** Headline numbers for the last 30 days vs the 30 days before, limited to what the viewer may see. */
  async overview(u: AuthUser) {
    const [prods, privateCrm] = await Promise.all([this.products(u), this.privateCrm(u)]); const today = iso(new Date());
    const ago = (days: number) => iso(new Date(Date.now() - days * DAY));
    const usable = METRICS.filter((x) => x.card && canUse(u, x, prods));
    const card = async (m: Metric) => {
      const head = { key: m.key, product: m.product, label: m.label, unit: m.unit, kind: m.kind };
      const params: any[] = []; const w = await this.filters(u, m, params, privateCrm);
      const run = async (sql: string) => (await this.prisma.$queryRawUnsafe<any[]>(sql, ...params))[0];
      if (m.kind === 'snapshot') return { ...head, current: Number((await run(`SELECT ${this.agg(m)}::float8 AS value FROM ${m.from} WHERE ${w}`))?.value ?? 0), previous: null, changePct: null };
      // Both periods touch: the previous 30 days end where the current 30 begin.
      params.push(new Date(`${ago(59)}T00:00:00Z`), new Date(`${ago(29)}T00:00:00Z`), new Date(new Date(`${today}T00:00:00Z`).getTime() + DAY));
      const utc = (back: number) => `($${params.length - back}::timestamptz AT TIME ZONE 'UTC')`;
      const agg = (when: string) => (m.agg === 'avg' ? `AVG(${m.value}) FILTER (WHERE ${when})` : `COALESCE(SUM(${m.value}) FILTER (WHERE ${when}), 0)`);
      const r = await run(`SELECT ${agg(`${m.date} >= ${utc(1)}`)}::float8 AS current, ${agg(`${m.date} < ${utc(1)}`)}::float8 AS previous FROM ${m.from} WHERE ${w} AND ${m.date} >= ${utc(2)} AND ${m.date} < ${utc(0)}`);
      const current = Number(r?.current ?? 0), previous = Number(r?.previous ?? 0);
      return { ...head, current, previous, changePct: previous ? Math.round(((current - previous) / previous) * 1000) / 10 : null };
    };
    const cards = [];
    // A few at a time: all at once would let one page take most of the database connections.
    for (let i = 0; i < usable.length; i += 4) cards.push(...(await Promise.all(usable.slice(i, i + 4).map(card))));
    return { period: { from: ago(29), to: today, previousFrom: ago(59), previousTo: ago(30) }, cards };
  }

  // ───────── dashboards ─────────
  private validate(ws: d.WidgetDto[]) {
    for (const w of ws) {
      const m = byKey.get(w.metric); if (!m) throw new BadRequestException(`Unknown metric ${w.metric}`);
      if (w.groupBy && !m.groups[w.groupBy]) throw new BadRequestException(`Cannot group ${w.metric} by ${w.groupBy}`);
      if (w.groupBy && w.bucket) throw new BadRequestException('A widget uses either bucket or groupBy');
      if (m.kind === 'snapshot' && w.bucket) throw new BadRequestException(`${w.metric} has no trend`);
      if (w.type === 'line' && (m.kind === 'snapshot' || w.groupBy)) throw new BadRequestException('Line charts need a trend of a time-based metric');
      if ((w.type === 'bar' || w.type === 'table') && m.kind === 'snapshot' && !w.groupBy) throw new BadRequestException(`${w.type} widgets on ${w.metric} need a groupBy`);
    }
  }
  async dashboards(u: AuthUser) {
    const rows = await this.prisma.analyticsDashboard.findMany({ where: { organizationId: u.organizationId, OR: [{ ownerId: u.id }, { shared: true }] }, orderBy: { updatedAt: 'desc' } });
    return rows.map((x) => ({ id: x.id, name: x.name, shared: x.shared, mine: x.ownerId === u.id, widgetCount: (x.widgets as any[]).length, updatedAt: x.updatedAt }));
  }
  private async load(u: AuthUser, id: string) {
    const x = await this.prisma.analyticsDashboard.findFirst({ where: { id, organizationId: u.organizationId, OR: [{ ownerId: u.id }, { shared: true }] } }); if (!x) throw new NotFoundException('Dashboard not found'); return x;
  }
  async dashboard(u: AuthUser, id: string) {
    const x = await this.load(u, id); const prods = await this.products(u); const widgets = [];
    for (const w of x.widgets as unknown as d.WidgetDto[]) {
      const m = byKey.get(w.metric);
      if (!m || !canUse(u, m, prods)) { widgets.push({ ...w, allowed: false, result: null }); continue; } // a shared dashboard never reveals data the viewer cannot see
      const result = await this.query(u, { metric: w.metric, from: iso(new Date(Date.now() - (w.rangeDays - 1) * DAY)), to: iso(new Date()), bucket: w.groupBy || m.kind === 'snapshot' ? undefined : w.bucket, groupBy: w.groupBy });
      widgets.push({ ...w, allowed: true, result });
    }
    return { id: x.id, name: x.name, shared: x.shared, mine: x.ownerId === u.id, widgets };
  }
  async createDashboard(u: AuthUser, b: d.DashboardDto) {
    this.validate(b.widgets); if (b.shared && !u.permissions.has('analytics.write')) throw new ForbiddenException('Sharing dashboards needs analytics.write');
    try {
      const x = await this.prisma.analyticsDashboard.create({ data: { organizationId: u.organizationId, ownerId: u.id, name: b.name, shared: !!b.shared, widgets: b.widgets as any } });
      await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'analytics.dashboard.created', entity: 'dashboard', entityId: x.id }); return x;
    } catch (e: any) { if (e?.code === 'P2002') throw new ConflictException('You already have a dashboard with that name'); throw e; }
  }
  async patchDashboard(u: AuthUser, id: string, b: d.DashboardPatchDto) {
    const x = await this.load(u, id); if (x.ownerId !== u.id && !u.permissions.has('analytics.admin')) throw new ForbiddenException('Only the owner can change this dashboard');
    if (b.widgets) this.validate(b.widgets); if (b.shared && !u.permissions.has('analytics.write')) throw new ForbiddenException('Sharing dashboards needs analytics.write');
    try { return await this.prisma.analyticsDashboard.update({ where: { id }, data: { name: b.name, shared: b.shared, widgets: b.widgets as any } }); }
    catch (e: any) { if (e?.code === 'P2002') throw new ConflictException('You already have a dashboard with that name'); throw e; }
  }
  async deleteDashboard(u: AuthUser, id: string) {
    const x = await this.load(u, id); if (x.ownerId !== u.id && !u.permissions.has('analytics.admin')) throw new ForbiddenException('Only the owner can delete this dashboard');
    await this.prisma.analyticsDashboard.delete({ where: { id } }); return { deleted: true };
  }
}
