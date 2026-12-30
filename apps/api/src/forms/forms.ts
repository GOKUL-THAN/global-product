import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, Max, Min, IsObject, IsOptional, IsString, Length, Matches, ValidateNested } from 'class-validator';
import type { Prisma } from '@prisma/client';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { attachment, MAX_UPLOAD_BYTES, StorageService, type UploadedBlob } from '../common/storage.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/guards';
import { Public, RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import type { FormField } from '../integration/crm-integration.service';

const TYPES = ['text', 'email', 'phone', 'textarea', 'number', 'date', 'select', 'checkbox', 'file'];
const LEAD_FIELDS = ['fullName', 'firstName', 'lastName', 'email', 'phone', 'company'];

export class ShowIfDto {
  @IsString() @Length(1, 40) key: string;
  @IsString() @Length(1, 200) equals: string;
}
export class FieldDto {
  @Matches(/^[a-z][a-z0-9_]{0,39}$/, { message: 'key must be lower-case letters, digits or _' }) key: string;
  @IsString() @Length(1, 120) label: string;
  @IsIn(TYPES) type: string;
  @IsOptional() @IsBoolean() required?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) options?: string[];
  @IsOptional() @IsIn(LEAD_FIELDS) leadField?: string;
  /** Page of a multi-page form; 1 when left out. */
  @IsOptional() @IsInt() @Min(1) @Max(10) page?: number;
  /** Show this field only when an earlier field has this value. */
  @IsOptional() @ValidateNested() @Type(() => ShowIfDto) showIf?: ShowIfDto;
}
export class FormDto {
  @IsString() @Length(2, 120) name: string;
  @IsOptional() @IsString() @Length(1, 1000) description?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(40) @ValidateNested({ each: true }) @Type(() => FieldDto) fields: FieldDto[];
  @IsOptional() @IsBoolean() createLead?: boolean;
  /** Make the visitor's browser solve a small puzzle before submitting. */
  @IsOptional() @IsBoolean() captcha?: boolean;
}
export class FormStatusDto { @IsIn(['PUBLISHED', 'CLOSED']) status: string }
export class SubmitDto {
  @IsObject() data: Record<string, unknown>;
  @IsOptional() @IsString() @Length(1, 200) challenge?: string;
  @IsOptional() @IsString() @Length(1, 40) solution?: string;
}

const CHALLENGE_BITS = 12;
const mac = (s: string) => createHmac('sha256', `forms:${process.env.JWT_ACCESS_SECRET}`).update(s).digest('base64url');
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
/** An uploaded file is referred to by a signed value, so a visitor cannot name someone else's storage key. */
const fileRef = (formId: string, key: string, name: string, type: string) => { const body = Buffer.from(JSON.stringify([formId, key, name, type])).toString('base64url'); return `file.${body}.${mac(body)}`; };
export function readFileRef(v: string) {
  const [tag, body, sig] = v.split('.');
  if (tag !== 'file' || !body || !sig || !same(sig, mac(body))) return null;
  const [formId, key, name, type] = JSON.parse(Buffer.from(body, 'base64url').toString()) as string[];
  return { formId, key, name, type };
}
export const solves = (challenge: string, solution: string) => createHash('sha256').update(`${challenge}:${solution}`).digest().readUInt32BE(0) >>> (32 - CHALLENGE_BITS) === 0;

/** Checks a submission against the form definition; unknown keys are refused. */
export function validateSubmission(fields: FormField[], data: Record<string, unknown>) {
  const out: Record<string, string> = {};
  const unknown = Object.keys(data).filter((k) => !fields.some((f) => f.key === k));
  if (unknown.length) throw new BadRequestException(`Unknown field: ${unknown[0].slice(0, 40)}`);
  for (const f of fields) {
    // A hidden field is neither required nor stored.
    if (f.showIf && (out[f.showIf.key] ?? '') !== f.showIf.equals) continue;
    const raw = data[f.key];
    if (raw !== undefined && !['string', 'number', 'boolean'].includes(typeof raw)) throw new BadRequestException(`${f.label} is not valid`);
    const v = raw === undefined ? '' : String(raw).trim();
    if (f.required && (!v || (f.type === 'checkbox' && v !== 'true'))) throw new BadRequestException(`${f.label} is required`);
    if (!v) continue;
    const bad =
      v.length > (f.type === 'textarea' ? 5000 : f.type === 'file' ? 1000 : 500) ||
      (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) ||
      (f.type === 'phone' && !/^[0-9+() -]{5,20}$/.test(v)) ||
      (f.type === 'number' && !Number.isFinite(Number(v))) ||
      (f.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) ||
      (f.type === 'select' && !f.options?.includes(v)) ||
      (f.type === 'checkbox' && !['true', 'false'].includes(v)) ||
      (f.type === 'file' && !readFileRef(v));
    if (bad) throw new BadRequestException(`${f.label} is not valid`);
    out[f.key] = v;
  }
  return out;
}

@Injectable()
export class FormsService {
  constructor(private prisma: PrismaService, private audit: AuditService, private storage: StorageService) {}

  private check(u: AuthUser, b: FormDto) {
    if (new Set(b.fields.map((f) => f.key)).size !== b.fields.length) throw new BadRequestException('Field keys must be unique');
    if (b.fields.some((f) => f.type === 'select' && !f.options?.length)) throw new BadRequestException('A select field needs options');
    const earlier = new Set<string>();
    for (const f of b.fields) {
      if (f.showIf && !earlier.has(f.showIf.key)) throw new BadRequestException(`"${f.label}" can only depend on a field above it`);
      earlier.add(f.key);
    }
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
    const f = await this.prisma.formDef.create({ data: { organizationId: u.organizationId, createdById: u.id, name: b.name, description: b.description, createLead: !!b.createLead, captcha: !!b.captcha, fields: b.fields as unknown as Prisma.InputJsonValue, publicToken: randomBytes(18).toString('base64url') } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'forms.created', entity: 'form_definitions', entityId: f.id });
    return f;
  }
  /** Published forms can be changed too; answers already received keep the keys they were given under. */
  async update(u: AuthUser, id: string, b: FormDto) {
    this.check(u, b);
    await this.load(u, id);
    const f = await this.prisma.formDef.update({ where: { id }, data: { name: b.name, description: b.description ?? null, createLead: !!b.createLead, captcha: !!b.captcha, fields: b.fields as unknown as Prisma.InputJsonValue } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'forms.updated', entity: 'form_definitions', entityId: id });
    return f;
  }
  async submissionFile(u: AuthUser, id: string, submissionId: string, key: string) {
    await this.load(u, id);
    const s = await this.prisma.formSubmission.findFirst({ where: { id: submissionId, formId: id } });
    const ref = readFileRef(String((s?.data as Record<string, unknown> | undefined)?.[key] ?? ''));
    if (!ref) throw new NotFoundException('File not found');
    return attachment(await this.storage.get(u.organizationId, ref.key), ref.name, ref.type);
  }
  async upload(token: string, file?: UploadedBlob) {
    const f = await this.published(token);
    if (!(f.fields as unknown as FormField[]).some((x) => x.type === 'file')) throw new BadRequestException('This form takes no files');
    const s = await this.storage.put(f.organizationId, file, { allow: ['application/pdf', 'image/png', 'image/jpeg'] });
    return { ref: fileRef(f.id, s.storageKey, s.name, s.mimeType), name: s.name };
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
    const issued = `${f.id}.${Date.now()}.${randomBytes(8).toString('hex')}`;
    return { challenge: f.captcha ? `${issued}.${mac(issued)}` : undefined, challengeBits: f.captcha ? CHALLENGE_BITS : undefined, name: f.name, description: f.description, from: org?.name, fields: (f.fields as unknown as FormField[]).map(({ leadField: _private, ...x }) => x) };
  }
  private async checkChallenge(f: { id: string; organizationId: string }, challenge?: string, solution?: string) {
    const [formId, at, nonce, sig] = (challenge ?? '').split('.');
    if (formId !== f.id || !sig || !same(sig, mac(`${formId}.${at}.${nonce}`)) || Date.now() - Number(at) > 3600_000 || !solution || !solves(challenge!, solution)) throw new BadRequestException('The spam check failed — reload the page and try again');
    const used = await this.prisma.integrationLink.createMany({ data: [{ organizationId: f.organizationId, key: `forms.challenge:${nonce}`, entityType: 'form_challenge' }], skipDuplicates: true });
    if (!used.count) throw new BadRequestException('This page was already submitted — reload it and try again');
  }
  async submit(token: string, data: Record<string, unknown>, challenge?: string, solution?: string) {
    const f = await this.published(token);
    const clean = validateSubmission(f.fields as unknown as FormField[], data);
    for (const [k, v] of Object.entries(clean)) if ((f.fields as unknown as FormField[]).find((x) => x.key === k)?.type === 'file' && readFileRef(v)!.formId !== f.id) throw new BadRequestException('That file belongs to another form');
    if (f.captcha) await this.checkChallenge(f, challenge, solution);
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
  @Patch(':id') @W update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() b: FormDto) { return this.s.update(u, id, b); }
  @Get(':id/submissions/:submissionId/files/:key') @W file(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('submissionId', ParseUUIDPipe) s: string, @Param('key') key: string) { return this.s.submissionFile(u, id, s, key); }
  @Patch(':id/status') @W status(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() b: FormStatusDto) { return this.s.setStatus(u, id, b.status); }
  @Delete(':id') @W remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.remove(u, id); }
}

@ApiTags('forms (public)')
@Controller('public/forms')
export class PublicFormsController {
  constructor(private s: FormsService) {}
  @Public() @Get(':token') view(@Param('token') t: string) { return this.s.publicView(t); }
  @Public() @Throttle({ default: { limit: Number(process.env.AUTH_THROTTLE_LIMIT ?? 10), ttl: 60_000 } }) @Post(':token') @HttpCode(200)
  submit(@Param('token') t: string, @Body() b: SubmitDto) { return this.s.submit(t, b.data, b.challenge, b.solution); }
  @Public() @Throttle({ default: { limit: Number(process.env.AUTH_THROTTLE_LIMIT ?? 10), ttl: 60_000 } }) @Post(':token/files') @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  upload(@Param('token') t: string, @UploadedFile() f?: UploadedBlob) { return this.s.upload(t, f); }
}
