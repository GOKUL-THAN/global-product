import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, Header, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Length, Matches, Max, Min, ValidateNested } from 'class-validator';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { toCsv } from '../crm/csv';
import { evaluate, parseFormula } from './formula';

export const FIELD_TYPES = ['text', 'longtext', 'number', 'date', 'checkbox', 'select', 'email', 'link', 'formula'] as const;
const LEVELS = ['NONE', 'VIEW', 'EDIT', 'MANAGE'] as const;
type Level = (typeof LEVELS)[number];
const rank = (l: string) => LEVELS.indexOf(l as Level);

export class FieldDto {
  @Matches(/^[a-z][a-z0-9_]{0,39}$/, { message: 'key must be lower-case letters, digits or _' }) key: string;
  @IsString() @Length(1, 80) label: string;
  @IsIn(FIELD_TYPES) type: (typeof FIELD_TYPES)[number];
  @IsOptional() @IsBoolean() required?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) options?: string[];
  /** link: the table it points to, in the same app. */
  @IsOptional() @IsUUID() tableId?: string;
  @IsOptional() @IsString() @Length(1, 200) formula?: string;
}
export class AppDto {
  @IsString() @Length(2, 80) name: string;
  @IsOptional() @IsString() @Length(0, 500) description?: string;
}
export class MemberDto { @IsUUID() userId: string; @IsIn(['VIEW', 'EDIT', 'MANAGE']) level: string }
export class SharingDto {
  @IsIn(['NONE', 'VIEW', 'EDIT']) orgAccess: string;
  @IsArray() @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => MemberDto) members: MemberDto[];
}
export class TableDto {
  @IsString() @Length(1, 80) name: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => FieldDto) fields: FieldDto[];
}
export class RecordDto {
  @IsObject() data: Record<string, unknown>;
  @IsOptional() @IsInt() @Min(1) version?: number;
}
export class RecordQuery {
  @IsOptional() @IsString() @Length(0, 80) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

type Field = FieldDto;
const fieldsOf = (t: { fields: Prisma.JsonValue }) => t.fields as unknown as Field[];

/** What a user may do in an app: the best of ownership, personal membership and organization-wide access. */
export async function appLevel(db: Prisma.TransactionClient, app: { id: string; ownerId: string; orgAccess: string }, userId: string, isAdmin: boolean): Promise<Level> {
  if (isAdmin || app.ownerId === userId) return 'MANAGE';
  const m = await db.creatorMember.findUnique({ where: { appId_userId: { appId: app.id, userId } } });
  return LEVELS[Math.max(rank(m?.level ?? 'NONE'), rank(app.orgAccess))];
}

/** Low-code apps made of tables and records. Definitions are data: nothing a builder writes is executed as code. */
@Injectable()
export class CreatorService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  private record(u: AuthUser, action: string, entityId: string) {
    return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `creator.${action}`, entity: 'creator', entityId });
  }
  private isAdmin(u: AuthUser) { return u.permissions.has('creator.admin'); }

  /** 404 for apps the user cannot see at all, 403 when they can see it but need more. */
  private async app(u: AuthUser, id: string, need: Level) {
    const app = await this.prisma.creatorApp.findFirst({ where: { id, organizationId: u.organizationId } });
    const level = app ? await appLevel(this.prisma, app, u.id, this.isAdmin(u)) : 'NONE';
    if (!app || level === 'NONE') throw new NotFoundException('App not found');
    if (rank(level) < rank(need)) throw new ForbiddenException(`This needs ${need.toLowerCase()} access to the app`);
    return { app, level };
  }
  private async table(u: AuthUser, id: string, need: Level) {
    const table = await this.prisma.creatorTable.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!table) throw new NotFoundException('Table not found');
    const { level } = await this.app(u, table.appId, need);
    return { table, level };
  }

  // ───────── apps ─────────
  async apps(u: AuthUser) {
    const all = await this.prisma.creatorApp.findMany({ where: { organizationId: u.organizationId }, orderBy: { name: 'asc' }, include: { members: { where: { userId: u.id } }, _count: { select: { tables: true } } } });
    return all.flatMap(({ members, _count, ...a }) => {
      const level = this.isAdmin(u) || a.ownerId === u.id ? 'MANAGE' : LEVELS[Math.max(rank(members[0]?.level ?? 'NONE'), rank(a.orgAccess))];
      return level === 'NONE' ? [] : [{ ...a, level, tables: _count.tables }];
    });
  }
  async getApp(u: AuthUser, id: string) {
    const { app, level } = await this.app(u, id, 'VIEW');
    const tables = await this.prisma.creatorTable.findMany({ where: { appId: id }, orderBy: { createdAt: 'asc' }, include: { _count: { select: { records: true } } } });
    const manage = level === 'MANAGE';
    const members = manage ? await this.prisma.creatorMember.findMany({ where: { appId: id } }) : [];
    const rows = manage ? await this.prisma.organizationUser.findMany({ where: { organizationId: u.organizationId, status: 'ACTIVE' }, select: { userId: true } }) : [];
    const users = manage ? await this.prisma.user.findMany({ where: { id: { in: rows.map((r) => r.userId) } }, select: { id: true, fullName: true }, orderBy: { fullName: 'asc' } }) : [];
    return { ...app, level, members, users, tables: tables.map(({ _count, ...t }) => ({ ...t, records: _count.records })) };
  }
  async createApp(u: AuthUser, b: AppDto) {
    if ((await this.prisma.creatorApp.count({ where: { organizationId: u.organizationId } })) >= 100) throw new BadRequestException('An organization can have at most 100 apps');
    const a = await this.prisma.creatorApp.create({ data: { ...b, organizationId: u.organizationId, ownerId: u.id } });
    await this.record(u, 'app.created', a.id);
    return a;
  }
  async share(u: AuthUser, id: string, b: SharingDto) {
    await this.app(u, id, 'MANAGE');
    const ids = b.members.map((m) => m.userId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('Each person may appear once');
    if ((await this.prisma.organizationUser.count({ where: { organizationId: u.organizationId, userId: { in: ids }, status: 'ACTIVE' } })) !== ids.length) throw new BadRequestException('Everyone shared with must be an active member');
    await this.prisma.$transaction([
      this.prisma.creatorApp.update({ where: { id }, data: { orgAccess: b.orgAccess } }),
      this.prisma.creatorMember.deleteMany({ where: { appId: id } }),
      this.prisma.creatorMember.createMany({ data: b.members.map((m) => ({ appId: id, userId: m.userId, level: m.level })) }),
    ]);
    await this.record(u, 'app.shared', id);
    return this.getApp(u, id);
  }
  async removeApp(u: AuthUser, id: string) {
    await this.app(u, id, 'MANAGE');
    await this.prisma.creatorApp.delete({ where: { id } });
    await this.record(u, 'app.deleted', id);
    return { deleted: true };
  }

  // ───────── tables ─────────
  private async checkFields(appId: string, fields: Field[], previous: Field[] = []) {
    if (new Set(fields.map((f) => f.key)).size !== fields.length) throw new BadRequestException('Field keys must be unique');
    const numeric = fields.filter((f) => f.type === 'number').map((f) => f.key);
    for (const f of fields) {
      const old = previous.find((p) => p.key === f.key);
      if (old && old.type !== f.type) throw new BadRequestException(`The type of "${f.label}" cannot change — add a new field instead`);
      if (old?.type === 'link' && old.tableId !== f.tableId) throw new BadRequestException(`"${f.label}" cannot point to a different table — add a new field instead`);
      if (f.type === 'select' && !f.options?.length) throw new BadRequestException(`"${f.label}" needs options`);
      if (f.type === 'link' && !(f.tableId && (await this.prisma.creatorTable.findFirst({ where: { id: f.tableId, appId } })))) throw new BadRequestException(`"${f.label}" must point to a table in this app`);
      if (f.type === 'formula') {
        try {
          const unknown = parseFormula(f.formula ?? '').fields.find((k) => !numeric.includes(k));
          if (unknown) throw new Error(`"${unknown}" is not a number field`);
        } catch (e) { throw new BadRequestException(`${f.label}: ${(e as Error).message}`); }
      }
    }
  }
  private async unique<T>(p: Promise<T>) {
    try { return await p; } catch (e: any) { if (e.code === 'P2002') throw new ConflictException('A table with that name already exists'); throw e; }
  }
  async createTable(u: AuthUser, appId: string, b: TableDto) {
    await this.app(u, appId, 'MANAGE');
    if ((await this.prisma.creatorTable.count({ where: { appId } })) >= 30) throw new BadRequestException('An app can have at most 30 tables');
    await this.checkFields(appId, b.fields);
    const t = await this.unique(this.prisma.creatorTable.create({ data: { organizationId: u.organizationId, appId, name: b.name, fields: b.fields as unknown as Prisma.InputJsonValue } }));
    await this.record(u, 'table.created', t.id);
    return t;
  }
  /** Removing a field hides its values; they are kept in case the field comes back. */
  async updateTable(u: AuthUser, id: string, b: TableDto) {
    const { table } = await this.table(u, id, 'MANAGE');
    await this.checkFields(table.appId, b.fields, fieldsOf(table));
    const t = await this.unique(this.prisma.creatorTable.update({ where: { id }, data: { name: b.name, fields: b.fields as unknown as Prisma.InputJsonValue } }));
    await this.record(u, 'table.updated', id);
    return t;
  }
  async removeTable(u: AuthUser, id: string) {
    const { table } = await this.table(u, id, 'MANAGE');
    const others = await this.prisma.creatorTable.findMany({ where: { appId: table.appId, id: { not: id } } });
    if (others.some((o) => fieldsOf(o).some((f) => f.tableId === id))) throw new ConflictException('Another table links to this one');
    await this.prisma.creatorTable.delete({ where: { id } });
    await this.record(u, 'table.deleted', id);
    return { deleted: true };
  }

  // ───────── records ─────────
  /** Validates input against the table and returns what to store. Formula values are never accepted from the client. */
  private async clean(fields: Field[], input: Record<string, unknown>) {
    const unknown = Object.keys(input).find((k) => !fields.some((f) => f.key === k && f.type !== 'formula'));
    if (unknown) throw new BadRequestException(`Unknown or computed field: ${unknown.slice(0, 40)}`);
    const out: Record<string, string | number | boolean> = {};
    for (const f of fields) {
      if (f.type === 'formula') continue;
      const v = input[f.key];
      if (v === undefined || v === null || v === '') { if (f.required) throw new BadRequestException(`${f.label} is required`); continue; }
      const text = typeof v === 'string' ? v.trim() : '';
      const ok =
        f.type === 'number' ? typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e12 :
        f.type === 'checkbox' ? typeof v === 'boolean' && (!f.required || v) :
        typeof v === 'string' && text.length <= (f.type === 'longtext' ? 10000 : 500) && (
          f.type === 'date' ? /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text)) :
          f.type === 'email' ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text) :
          f.type === 'select' ? !!f.options?.includes(text) :
          f.type === 'link' ? /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text) && !!(await this.prisma.creatorRecord.findFirst({ where: { id: text, tableId: f.tableId } })) : true);
      if (!ok) throw new BadRequestException(`${f.label} is not valid`);
      out[f.key] = typeof v === 'string' ? text : (v as number | boolean);
    }
    return out;
  }
  private computed(fields: Field[], data: Record<string, unknown>) {
    const out: Record<string, unknown> = Object.fromEntries(fields.filter((f) => f.type !== 'formula').map((f) => [f.key, data[f.key] ?? null]));
    for (const f of fields.filter((x) => x.type === 'formula')) {
      try { out[f.key] = evaluate(parseFormula(f.formula!).tree, data); } catch { out[f.key] = null; }
    }
    return out;
  }
  /** A record's display name: its first text-like value. */
  private title(fields: Field[], data: Record<string, unknown>) {
    const f = fields.find((x) => ['text', 'email', 'select'].includes(x.type) && data[x.key]);
    return f ? String(data[f.key]) : 'Untitled';
  }

  async records(u: AuthUser, tableId: string, q: RecordQuery) {
    const { table, level } = await this.table(u, tableId, 'VIEW');
    const fields = fieldsOf(table);
    const page = q.page ?? 1, pageSize = q.pageSize ?? 25;
    const like = q.q ? `%${q.q.replace(/[\\%_]/g, '\\$&')}%` : null;
    // Only fields still on the table are searched, so removed fields stay hidden.
    const keys = fields.map((f) => f.key);
    const where = like ? Prisma.sql`"tableId" = ${tableId}::uuid AND EXISTS (SELECT 1 FROM jsonb_each_text(data) e WHERE e.key = ANY(${keys}) AND e.value ILIKE ${like})` : Prisma.sql`"tableId" = ${tableId}::uuid`;
    const [count, rows] = await Promise.all([
      this.prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM creator_records WHERE ${where}`,
      this.prisma.$queryRaw<{ id: string; data: any; version: number; createdAt: Date }[]>`SELECT id, data, version, "createdAt" FROM creator_records WHERE ${where} ORDER BY "createdAt" DESC, id LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
    ]);
    // Names for linked records, and the choices a link field offers.
    const links: Record<string, { id: string; title: string }[]> = {};
    for (const f of fields.filter((x) => x.type === 'link')) {
      const target = await this.prisma.creatorTable.findFirst({ where: { id: f.tableId, appId: table.appId }, include: { records: { orderBy: { createdAt: 'desc' }, take: 1000 } } });
      links[f.key] = (target?.records ?? []).map((r) => ({ id: r.id, title: this.title(fieldsOf(target!), r.data as Record<string, unknown>) }));
    }
    return { table, level, total: count[0].n, page, pageSize, links, items: rows.map((r) => ({ id: r.id, version: r.version, createdAt: r.createdAt, data: this.computed(fields, r.data) })) };
  }
  async createRecord(u: AuthUser, tableId: string, b: RecordDto) {
    const { table } = await this.table(u, tableId, 'EDIT');
    const data = await this.clean(fieldsOf(table), b.data);
    if ((await this.prisma.creatorRecord.count({ where: { tableId } })) >= 10_000) throw new BadRequestException('A table can hold at most 10,000 records');
    const r = await this.prisma.creatorRecord.create({ data: { organizationId: u.organizationId, tableId, data, createdById: u.id, updatedById: u.id } });
    await this.record(u, 'record.created', r.id);
    return { id: r.id, version: r.version, data: this.computed(fieldsOf(table), data) };
  }
  private async existing(u: AuthUser, id: string) {
    const r = await this.prisma.creatorRecord.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!r) throw new NotFoundException('Record not found');
    const { table } = await this.table(u, r.tableId, 'EDIT');
    return { r, table };
  }
  async updateRecord(u: AuthUser, id: string, b: RecordDto) {
    const { r, table } = await this.existing(u, id);
    if (b.version === undefined) throw new BadRequestException('version is required');
    const fields = fieldsOf(table);
    const kept = Object.fromEntries(Object.entries(r.data as Record<string, unknown>).filter(([k]) => !fields.some((f) => f.key === k)));
    const data = { ...kept, ...(await this.clean(fields, b.data)) } as Prisma.InputJsonValue;
    const n = await this.prisma.creatorRecord.updateMany({ where: { id, version: b.version }, data: { data, version: b.version + 1, updatedById: u.id } });
    if (!n.count) throw new ConflictException('Someone else changed this record — reload and try again');
    await this.record(u, 'record.updated', id);
    return { id, version: b.version + 1 };
  }
  async removeRecord(u: AuthUser, id: string) {
    const { r, table } = await this.existing(u, id);
    const tables = await this.prisma.creatorTable.findMany({ where: { appId: table.appId } });
    for (const t of tables) for (const f of fieldsOf(t).filter((x) => x.type === 'link' && x.tableId === r.tableId))
      if (await this.prisma.creatorRecord.count({ where: { tableId: t.id, data: { path: [f.key], equals: id } } })) throw new ConflictException(`A record in ${t.name} links to this one`);
    await this.prisma.creatorRecord.delete({ where: { id } });
    await this.record(u, 'record.deleted', id);
    return { deleted: true };
  }
  async csv(u: AuthUser, tableId: string) {
    const { table } = await this.table(u, tableId, 'VIEW');
    const fields = fieldsOf(table);
    const [rows, { links }] = await Promise.all([this.prisma.creatorRecord.findMany({ where: { tableId }, orderBy: { createdAt: 'asc' }, take: 5000 }), this.records(u, tableId, { pageSize: 1 })]);
    await this.record(u, 'table.exported', tableId);
    return toCsv(fields.map((f) => f.label), rows.map((r) => { const d = this.computed(fields, r.data as Record<string, unknown>); return fields.map((f) => (f.type === 'link' ? links[f.key].find((x) => x.id === d[f.key])?.title ?? '' : d[f.key])); }));
  }
}

const R = RequirePermissions('creator.read'), W = RequirePermissions('creator.write');
const Id = () => Param('id', ParseUUIDPipe);

// Building needs creator.write; using an app needs creator.read plus access to that app, checked in the service.
@ApiTags('creator') @ApiBearerAuth() @RequireProduct('creator')
@Controller('creator')
export class CreatorController {
  constructor(private s: CreatorService) {}
  @Get('apps') @R apps(@CurrentUser() u: AuthUser) { return this.s.apps(u); }
  @Post('apps') @W createApp(@CurrentUser() u: AuthUser, @Body() b: AppDto) { return this.s.createApp(u, b); }
  @Get('apps/:id') @R app(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.getApp(u, id); }
  @Put('apps/:id/sharing') @W share(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: SharingDto) { return this.s.share(u, id, b); }
  @Delete('apps/:id') @W removeApp(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.removeApp(u, id); }
  @Post('apps/:id/tables') @W createTable(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: TableDto) { return this.s.createTable(u, id, b); }
  @Patch('tables/:id') @W updateTable(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: TableDto) { return this.s.updateTable(u, id, b); }
  @Delete('tables/:id') @W removeTable(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.removeTable(u, id); }
  @Get('tables/:id/records') @R records(@CurrentUser() u: AuthUser, @Id() id: string, @Query() q: RecordQuery) { return this.s.records(u, id, q); }
  @Get('tables/:id/export') @R @Header('Content-Type', 'text/csv; charset=utf-8') async csv(@CurrentUser() u: AuthUser, @Id() id: string) { return new StreamableFile(Buffer.from(await this.s.csv(u, id))); }
  @Post('tables/:id/records') @R createRecord(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: RecordDto) { return this.s.createRecord(u, id, b); }
  @Patch('records/:id') @R updateRecord(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: RecordDto) { return this.s.updateRecord(u, id, b); }
  @Delete('records/:id') @R @HttpCode(200) removeRecord(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.removeRecord(u, id); }
}
