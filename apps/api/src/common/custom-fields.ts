import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, StreamableFile, Header, Type } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { OmitType } from '@nestjs/swagger';
import { IsObject, Matches } from 'class-validator';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CustomFieldDto } from '../crm/crm.dto';
import { toCsv } from '../crm/csv';
import { AuditService } from './audit.service';
import { CurrentUser } from './guards';
import { RequirePermissions, RequireProduct } from './auth.types';
import type { AuthUser } from './auth.types';
import { definitionError, recordError, withDefaults } from './fields';
import { primaryEntity } from '../books/tax/entity';

/**
 * Custom fields for records outside CRM. Definitions share the CRM table; values are kept beside the
 * record, so no product's own queries or responses change. "Required" applies when the values are saved:
 * records made by flows, billing or forms are never refused for lacking them.
 */
export const CUSTOM_ENTITIES = {
  invoice: { product: 'books', read: 'books.read', write: 'books.write', admin: 'books.admin' },
  product: { product: 'inventory', read: 'inventory.read', write: 'inventory.write', admin: 'inventory.admin' },
  ticket: { product: 'desk', read: 'desk.read', write: 'desk.write', admin: 'desk.admin' },
  // HR data: People administrators only.
  employee: { product: 'people', read: 'people.admin', write: 'people.admin', admin: 'people.admin' },
} as const;
export type CustomEntity = keyof typeof CUSTOM_ENTITIES;
const MAX_FIELDS = 50;

export class NewFieldDto extends OmitType(CustomFieldDto, ['entity'] as const) {}
export class ValuesDto { @IsObject() values: Record<string, unknown> }
/** Up to 100 record ids, comma separated. */
export class ColumnsQuery { @Matches(/^[0-9a-f-]{36}(,[0-9a-f-]{36}){0,99}$/i) ids: string }

const cell = (v: unknown) => (Array.isArray(v) ? v.join('; ') : v === true ? 'Yes' : v === false ? 'No' : v);
/** The organization's custom fields as extra CSV columns for the given records. */
export async function customColumns(prisma: PrismaService, organizationId: string, entity: CustomEntity, ids: string[]) {
  const [fields, rows] = await Promise.all([
    prisma.crmCustomField.findMany({ where: { organizationId, entity }, orderBy: { createdAt: 'asc' } }),
    prisma.customValue.findMany({ where: { organizationId, entity, recordId: { in: ids } } }),
  ]);
  const byId = new Map(rows.map((r) => [r.recordId, r.values as Record<string, unknown>]));
  return { header: fields.map((f) => f.label), cells: (id: string) => fields.map((f) => cell(byId.get(id)?.[f.key])) };
}
const day = (d: Date) => d.toISOString().slice(0, 10);
const MAX_EXPORT = 10_000;

@Injectable()
export class CustomFieldsService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  private record(u: AuthUser, action: string, entity: string, entityId: string) {
    return this.audit.record({ organizationId: u.organizationId, userId: u.id, action, entity, entityId });
  }
  fields(u: AuthUser, entity: CustomEntity) { return this.prisma.crmCustomField.findMany({ where: { organizationId: u.organizationId, entity }, orderBy: { createdAt: 'asc' } }); }

  async createField(u: AuthUser, entity: CustomEntity, b: NewFieldDto) {
    if (!/^[a-z][a-z0-9_]*$/.test(b.key)) throw new BadRequestException('key must be lowercase snake_case');
    const others = await this.fields(u, entity);
    if (others.length >= MAX_FIELDS) throw new BadRequestException(`At most ${MAX_FIELDS} custom fields`);
    const problem = definitionError(b, others);
    if (problem) throw new BadRequestException(problem);
    const { showWhen, defaultValue, ...rest } = b;
    try {
      const f = await this.prisma.crmCustomField.create({ data: { ...rest, entity, organizationId: u.organizationId, showWhen: showWhen ? { key: showWhen.key, equals: showWhen.equals } : undefined, defaultValue: (defaultValue ?? undefined) as Prisma.InputJsonValue | undefined } });
      await this.record(u, 'custom_field.created', entity, f.id);
      return f;
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('Field key already exists');
      throw e;
    }
  }
  async removeField(u: AuthUser, entity: CustomEntity, id: string) {
    const all = await this.fields(u, entity);
    const field = all.find((f) => f.id === id);
    if (!field) throw new NotFoundException('Field not found');
    const dependent = all.find((f) => (f.showWhen as { key?: string } | null)?.key === field.key);
    if (dependent) throw new ConflictException(`"${dependent.label}" is shown based on this field; delete it first`);
    await this.prisma.crmCustomField.delete({ where: { id } });
    await this.record(u, 'custom_field.deleted', entity, id);
    return { deleted: true };
  }

  /** 404 unless the record exists in the caller's organization. */
  private async mustExist(u: AuthUser, entity: CustomEntity, id: string) {
    const where = { id, organizationId: u.organizationId };
    const found = entity === 'invoice' ? await this.prisma.booksInvoice.findFirst({ where, select: { id: true } })
      : entity === 'product' ? await this.prisma.invProduct.findFirst({ where: { ...where, deletedAt: null }, select: { id: true } })
      : entity === 'ticket' ? await this.prisma.deskTicket.findFirst({ where, select: { id: true } })
      : await this.prisma.hrEmployee.findFirst({ where, select: { id: true } });
    if (!found) throw new NotFoundException('Record not found');
  }
  private stored(u: AuthUser, entity: CustomEntity, recordId: string) {
    return this.prisma.customValue.findUnique({ where: { organizationId_entity_recordId: { organizationId: u.organizationId, entity, recordId } } });
  }
  async values(u: AuthUser, entity: CustomEntity, id: string) {
    await this.mustExist(u, entity, id);
    const [fields, row] = await Promise.all([this.fields(u, entity), this.stored(u, entity, id)]);
    const all = (row?.values ?? {}) as Record<string, unknown>;
    return { fields, saved: !!row, values: Object.fromEntries(fields.filter((f) => all[f.key] !== undefined).map((f) => [f.key, all[f.key]])) };
  }
  /** Values for the records on one page of a list. */
  async columns(u: AuthUser, entity: CustomEntity, q: ColumnsQuery) {
    const [fields, rows] = await Promise.all([this.fields(u, entity), this.prisma.customValue.findMany({ where: { organizationId: u.organizationId, entity, recordId: { in: q.ids.split(',') } } })]);
    return { fields, values: Object.fromEntries(rows.map((r) => [r.recordId, r.values])) };
  }

  /** Newest first, with the custom fields as extra columns. Products have their own export. */
  async exportCsv(u: AuthUser, entity: CustomEntity) {
    const query = { where: { organizationId: u.organizationId }, orderBy: { createdAt: 'desc' as const }, take: MAX_EXPORT };
    let header: string[]; let rows: { id: string; cells: unknown[] }[];
    if (entity === 'invoice') {
      const { baseCurrency } = await primaryEntity(this.prisma, u.organizationId);
      header = ['number', 'customer', 'issued', 'due', 'status', 'currency', 'total'];
      rows = (await this.prisma.booksInvoice.findMany({ ...query, include: { customer: { select: { name: true } } } }))
        .map((r) => ({ id: r.id, cells: [r.number, r.customer.name, day(r.issueDate), day(r.dueDate), r.status, baseCurrency, (Number(r.totalPaise) / 100).toFixed(2)] }));
    } else if (entity === 'ticket') {
      header = ['code', 'subject', 'requester', 'email', 'priority', 'status', 'created'];
      rows = (await this.prisma.deskTicket.findMany(query)).map((r) => ({ id: r.id, cells: [r.code, r.subject, r.requesterName, r.requesterEmail, r.priority, r.status, day(r.createdAt)] }));
    } else if (entity === 'employee') {
      // No pay, date of birth or personal contact details.
      header = ['code', 'name', 'email', 'designation', 'status', 'joined'];
      rows = (await this.prisma.hrEmployee.findMany(query)).map((r) => ({ id: r.id, cells: [r.code, r.fullName, r.email, r.designation, r.status, day(r.joinDate)] }));
    } else throw new NotFoundException('Use /inventory/products/export');
    const custom = await customColumns(this.prisma, u.organizationId, entity, rows.map((r) => r.id));
    await this.record(u, 'custom_values.exported', entity, u.organizationId);
    return toCsv([...header, ...custom.header], rows.map((r) => [...r.cells, ...custom.cells(r.id)]));
  }

  /** Replaces the values of the fields that exist now; values of deleted fields are left as they were. */
  async setValues(u: AuthUser, entity: CustomEntity, id: string, b: ValuesDto) {
    await this.mustExist(u, entity, id);
    const [fields, row] = await Promise.all([this.fields(u, entity), this.stored(u, entity, id)]);
    const input = row ? b.values : withDefaults(fields, b.values);
    const problem = recordError(fields, input, true);
    if (problem) throw new BadRequestException(problem);
    const gone = Object.fromEntries(Object.entries((row?.values ?? {}) as Record<string, unknown>).filter(([k]) => !fields.some((f) => f.key === k)));
    const values = { ...gone, ...input } as Prisma.InputJsonValue;
    await this.prisma.customValue.upsert({ where: { organizationId_entity_recordId: { organizationId: u.organizationId, entity, recordId: id } }, create: { organizationId: u.organizationId, entity, recordId: id, values }, update: { values } });
    await this.record(u, 'custom_values.saved', entity, id);
    return this.values(u, entity, id);
  }
}

/** One controller per record type, so the usual product and permission guards apply. */
function controllerFor(entity: CustomEntity): Type<unknown> {
  const { product, read, write, admin } = CUSTOM_ENTITIES[entity];
  const Id = () => Param('id', ParseUUIDPipe);
  @ApiTags('custom-fields') @ApiBearerAuth() @RequireProduct(product)
  @Controller(`custom-fields/${entity}`)
  class CustomFieldsController {
    constructor(readonly s: CustomFieldsService) {}
    @Get() @RequirePermissions(read) list(@CurrentUser() u: AuthUser) { return this.s.fields(u, entity); }
    @Post() @RequirePermissions(admin) create(@CurrentUser() u: AuthUser, @Body() b: NewFieldDto) { return this.s.createField(u, entity, b); }
    @Delete(':id') @RequirePermissions(admin) remove(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.removeField(u, entity, id); }
    @Get('columns') @RequirePermissions(read) columns(@CurrentUser() u: AuthUser, @Query() q: ColumnsQuery) { return this.s.columns(u, entity, q); }
    @Get('export') @RequirePermissions(read) @Header('Content-Type', 'text/csv; charset=utf-8') async csv(@CurrentUser() u: AuthUser) { return new StreamableFile(Buffer.from(await this.s.exportCsv(u, entity))); }
    @Get('records/:id') @RequirePermissions(read) values(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.values(u, entity, id); }
    @Put('records/:id') @RequirePermissions(write) save(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: ValuesDto) { return this.s.setValues(u, entity, id, b); }
  }
  Object.defineProperty(CustomFieldsController, 'name', { value: `${entity}CustomFieldsController` });
  return CustomFieldsController;
}
export const customFieldControllers = (Object.keys(CUSTOM_ENTITIES) as CustomEntity[]).map(controllerFor);
