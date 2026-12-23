import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsObject, IsOptional, IsString, Length, Matches, ValidateNested } from 'class-validator';
import type { Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/guards';
import { Public, RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import type { FormField } from '../integration/crm-integration.service';

const TYPES = ['text', 'email', 'phone', 'textarea', 'number', 'date', 'select', 'checkbox'];
const LEAD_FIELDS = ['fullName', 'firstName', 'lastName', 'email', 'phone', 'company'];

export class FieldDto {
  @Matches(/^[a-z][a-z0-9_]{0,39}$/, { message: 'key must be lower-case letters, digits or _' }) key: string;
  @IsString() @Length(1, 120) label: string;
  @IsIn(TYPES) type: string;
  @IsOptional() @IsBoolean() required?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) options?: string[];
  @IsOptional() @IsIn(LEAD_FIELDS) leadField?: string;
}
export class FormDto {
  @IsString() @Length(2, 120) name: string;
  @IsOptional() @IsString() @Length(1, 1000) description?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(40) @ValidateNested({ each: true }) @Type(() => FieldDto) fields: FieldDto[];
  @IsOptional() @IsBoolean() createLead?: boolean;
}
export class FormStatusDto { @IsIn(['PUBLISHED', 'CLOSED']) status: string }
export class SubmitDto { @IsObject() data: Record<string, unknown> }

/** Checks a submission against the form definition; unknown keys are refused. */
export function validateSubmission(fields: FormField[], data: Record<string, unknown>) {
  const out: Record<string, string> = {};
  const unknown = Object.keys(data).filter((k) => !fields.some((f) => f.key === k));
  if (unknown.length) throw new BadRequestException(`Unknown field: ${unknown[0].slice(0, 40)}`);
  for (const f of fields) {
    const raw = data[f.key];
    if (raw !== undefined && !['string', 'number', 'boolean'].includes(typeof raw)) throw new BadRequestException(`${f.label} is not valid`);
    const v = raw === undefined ? '' : String(raw).trim();
    if (f.required && (!v || (f.type === 'checkbox' && v !== 'true'))) throw new BadRequestException(`${f.label} is required`);
    if (!v) continue;
    const bad =
      v.length > (f.type === 'textarea' ? 5000 : 500) ||
      (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) ||
      (f.type === 'phone' && !/^[0-9+() -]{5,20}$/.test(v)) ||
      (f.type === 'number' && !Number.isFinite(Number(v))) ||
      (f.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) ||
      (f.type === 'select' && !f.options?.includes(v)) ||
      (f.type === 'checkbox' && !['true', 'false'].includes(v));
    if (bad) throw new BadRequestException(`${f.label} is not valid`);
    out[f.key] = v;
  }
  return out;
}

@Injectable()
export class FormsService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  private check(u: AuthUser, b: FormDto) {
    if (new Set(b.fields.map((f) => f.key)).size !== b.fields.length) throw new BadRequestException('Field keys must be unique');
    if (b.fields.some((f) => f.type === 'select' && !f.options?.length)) throw new BadRequestException('A select field needs options');
    if (b.createLead) {
      if (!u.permissions.has('crm.write')) throw new ForbiddenException('Creating CRM leads from a form needs CRM write access');
      if (!b.fields.some((f) => f.required && (f.leadField === 'lastName' || f.leadField === 'fullName'))) throw new BadRequestException('A lead form needs a required field mapped to the last name or full name');
    }
  }
  private async load(u: AuthUser, id: string) {
    const f = await this.prisma.formDef.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!f) throw new NotFoundException('Form not found');
    return f;
  }
  async list(u: AuthUser) {
    return this.prisma.formDef.findMany({ where: { organizationId: u.organizationId }, orderBy: { createdAt: 'desc' }, include: { _count: { select: { submissions: true } } } });
  }
  async get(u: AuthUser, id: string) {
    const form = await this.load(u, id);
    const submissions = await this.prisma.formSubmission.findMany({ where: { formId: id }, orderBy: { createdAt: 'desc' }, take: 200 });
    return { ...form, submissions };
  }
  async create(u: AuthUser, b: FormDto) {
    this.check(u, b);
    const f = await this.prisma.formDef.create({ data: { organizationId: u.organizationId, createdById: u.id, name: b.name, description: b.description, createLead: !!b.createLead, fields: b.fields as unknown as Prisma.InputJsonValue, publicToken: randomBytes(18).toString('base64url') } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'forms.created', entity: 'form_definitions', entityId: f.id });
    return f;
  }
  async setStatus(u: AuthUser, id: string, status: string) {
    await this.load(u, id);
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `forms.${status.toLowerCase()}`, entity: 'form_definitions', entityId: id });
    return this.prisma.formDef.update({ where: { id }, data: { status } });
  }
  async remove(u: AuthUser, id: string) {
    await this.load(u, id);
    if (await this.prisma.formSubmission.count({ where: { formId: id } })) throw new ConflictException('A form with submissions cannot be deleted — close it instead');
    await this.prisma.formDef.delete({ where: { id } });
    return { deleted: true };
  }

  /** A form is reachable publicly only while published and the organization still has Forms. */
  private async published(token: string) {
    const f = await this.prisma.formDef.findUnique({ where: { publicToken: token } });
    if (!f || f.status !== 'PUBLISHED' || !(await this.prisma.subscription.count({ where: { organizationId: f.organizationId, status: 'ACTIVE', product: { key: 'forms' } } }))) throw new NotFoundException('This form is not available');
    return f;
  }
  async publicView(token: string) {
    const f = await this.published(token);
    const org = await this.prisma.organization.findUnique({ where: { id: f.organizationId }, select: { name: true } });
    return { name: f.name, description: f.description, from: org?.name, fields: (f.fields as unknown as FormField[]).map(({ leadField: _private, ...x }) => x) };
  }
  async submit(token: string, data: Record<string, unknown>) {
    const f = await this.published(token);
    const clean = validateSubmission(f.fields as unknown as FormField[], data);
    await this.prisma.$transaction(async (tx) => {
      const s = await tx.formSubmission.create({ data: { organizationId: f.organizationId, formId: f.id, data: clean } });
      await tx.outboxEvent.create({ data: { organizationId: f.organizationId, type: 'forms.submitted', payload: { submissionId: s.id } } });
    });
    return { received: true };
  }
}

const R = RequirePermissions('forms.read'), W = RequirePermissions('forms.write');

@ApiTags('forms') @ApiBearerAuth() @RequireProduct('forms')
@Controller('forms')
export class FormsController {
  constructor(private s: FormsService) {}
  @Get() @R list(@CurrentUser() u: AuthUser) { return this.s.list(u); }
  // Submissions contain personal data, so reading them needs write access.
  @Get(':id') @W get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.get(u, id); }
  @Post() @W create(@CurrentUser() u: AuthUser, @Body() b: FormDto) { return this.s.create(u, b); }
  @Patch(':id/status') @W status(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() b: FormStatusDto) { return this.s.setStatus(u, id, b.status); }
  @Delete(':id') @W remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.remove(u, id); }
}

@ApiTags('forms (public)')
@Controller('public/forms')
export class PublicFormsController {
  constructor(private s: FormsService) {}
  @Public() @Get(':token') view(@Param('token') t: string) { return this.s.publicView(t); }
  @Public() @Throttle({ default: { limit: Number(process.env.AUTH_THROTTLE_LIMIT ?? 10), ttl: 60_000 } }) @Post(':token') @HttpCode(200)
  submit(@Param('token') t: string, @Body() b: SubmitDto) { return this.s.submit(t, b.data); }
}
