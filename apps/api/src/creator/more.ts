import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsObject, IsOptional, IsString, IsUUID, Length, ValidateNested } from 'class-validator';
import { randomBytes } from 'crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/guards';
import { Public, RequirePermissions, RequireProduct, type AuthUser } from '../common/auth.types';
import { attachment, MAX_UPLOAD_BYTES, StorageService, type UploadedBlob } from '../common/storage.service';
import { appLevel, CreatorService, visible, type FieldDto } from './creator';
import { parseFormula } from './formula';

export class RuleDto {
  @IsString() @Length(1, 200) left: string;
  @IsIn(['<', '<=', '>', '>=', '=', '!=']) op: string;
  @IsString() @Length(1, 200) right: string;
  @IsString() @Length(1, 200) message: string;
}
export class RulesDto { @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => RuleDto) rules: RuleDto[]; }
export class PublicLinkDto { @IsBoolean() enabled: boolean; }
export class PublicSubmitDto { @IsObject() data: Record<string, unknown>; }
export class BlockDto {
  @IsIn(['text', 'report', 'list']) type: 'text' | 'report' | 'list';
  @IsOptional() @IsString() @Length(0, 2000) text?: string;
  @IsOptional() @IsUUID() tableId?: string;
  @IsOptional() @IsString() @Length(1, 40) groupBy?: string;
  @IsOptional() @IsString() @Length(1, 40) sum?: string;
}
export class AppPageDto {
  @IsString() @Length(1, 80) name: string;
  @IsArray() @ArrayMaxSize(12) @ValidateNested({ each: true }) @Type(() => BlockDto) blocks: BlockDto[];
}

/** Public forms offer only plain fields that anyone filling the table in may set. */
const publicFields = (fields: FieldDto[]) => visible(fields, 'EDIT').filter((f) => !f.readOnly && !['formula', 'link', 'file'].includes(f.type));

@Injectable()
export class CreatorMoreService {
  constructor(private prisma: PrismaService, private audit: AuditService, private storage: StorageService, private creator: CreatorService) {}

  private async app(u: AuthUser, appId: string, need: 'VIEW' | 'EDIT' | 'MANAGE') {
    const app = await this.prisma.creatorApp.findFirst({ where: { id: appId, organizationId: u.organizationId } });
    const level = app ? await appLevel(this.prisma, app, u.id, u.permissions.has('creator.admin')) : 'NONE';
    const order = ['NONE', 'VIEW', 'EDIT', 'MANAGE'];
    if (!app || level === 'NONE') throw new NotFoundException('App not found');
    if (order.indexOf(level) < order.indexOf(need)) throw new ForbiddenException(`This needs ${need.toLowerCase()} access to the app`);
    return { app, level };
  }
  private async table(u: AuthUser, id: string, need: 'VIEW' | 'EDIT' | 'MANAGE') {
    const table = await this.prisma.creatorTable.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!table) throw new NotFoundException('Table not found');
    const { level } = await this.app(u, table.appId, need);
    return { table, level, fields: table.fields as unknown as FieldDto[] };
  }
  private log(u: AuthUser, action: string, entityId: string) { return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `creator.${action}`, entity: 'creator', entityId }); }

  // ───────── validation rules (no scripts: two formulas and a comparison) ─────────
  async setRules(u: AuthUser, tableId: string, b: RulesDto) {
    const { fields } = await this.table(u, tableId, 'MANAGE');
    const numeric = fields.filter((f) => f.type === 'number').map((f) => f.key);
    for (const r of b.rules) for (const side of [r.left, r.right]) {
      try {
        const unknown = parseFormula(side).fields.find((k) => !numeric.includes(k));
        if (unknown) throw new Error(`"${unknown}" is not a number field`);
      } catch (e) { throw new BadRequestException((e as Error).message); }
    }
    await this.prisma.creatorTable.update({ where: { id: tableId }, data: { rules: b.rules as unknown as Prisma.InputJsonValue } });
    await this.log(u, 'table.rules', tableId);
    return { rules: b.rules };
  }

  // ───────── files ─────────
  async upload(u: AuthUser, tableId: string, fieldKey: string, file?: UploadedBlob) {
    const { fields, level } = await this.table(u, tableId, 'EDIT');
    if (!visible(fields, level).some((f) => f.key === fieldKey && f.type === 'file' && (level === 'MANAGE' || !f.readOnly))) throw new BadRequestException('That is not a file field you can set');
    const s = await this.storage.put(u.organizationId, file);
    const row = await this.prisma.creatorFile.create({ data: { organizationId: u.organizationId, tableId, fieldKey, name: s.name, mimeType: s.mimeType, sizeBytes: s.sizeBytes, storageKey: s.storageKey } });
    return { id: row.id, name: row.name };
  }
  async download(u: AuthUser, id: string) {
    const f = await this.prisma.creatorFile.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!f) throw new NotFoundException('File not found');
    const { fields, level } = await this.table(u, f.tableId, 'VIEW');
    if (!visible(fields, level).some((x) => x.key === f.fieldKey)) throw new NotFoundException('File not found');
    return attachment(await this.storage.get(u.organizationId, f.storageKey), f.name, f.mimeType);
  }

  // ───────── public forms ─────────
  async publicLink(u: AuthUser, tableId: string, enabled: boolean) {
    const { table, fields } = await this.table(u, tableId, 'MANAGE');
    if (enabled && publicFields(fields).length === 0) throw new BadRequestException('This table has no fields a public form can show');
    if (enabled && fields.some((f) => f.required && !publicFields(fields).includes(f) && f.type !== 'formula')) throw new BadRequestException('A required field cannot be shown publicly');
    const publicToken = enabled ? table.publicToken ?? randomBytes(24).toString('base64url') : null;
    await this.prisma.creatorTable.update({ where: { id: tableId }, data: { publicToken } });
    await this.log(u, enabled ? 'table.published' : 'table.unpublished', tableId);
    return { token: publicToken };
  }
  private async byToken(token: string) {
    const t = await this.prisma.creatorTable.findUnique({ where: { publicToken: token } });
    if (!t) throw new NotFoundException('This form is not available');
    return t;
  }
  async publicView(token: string) {
    const t = await this.byToken(token);
    return { name: t.name, fields: publicFields(t.fields as unknown as FieldDto[]).map(({ key, label, type, required, options }) => ({ key, label, type, required, options })) };
  }
  async publicSubmit(token: string, b: PublicSubmitDto) {
    const t = await this.byToken(token);
    const app = await this.prisma.creatorApp.findUniqueOrThrow({ where: { id: t.appId } });
    await this.creator.insert(t, publicFields(t.fields as unknown as FieldDto[]), b.data, app.ownerId);
    return { received: true };
  }

  // ───────── app pages ─────────
  async pages(u: AuthUser, appId: string) {
    await this.app(u, appId, 'VIEW');
    return this.prisma.creatorPage.findMany({ where: { appId, organizationId: u.organizationId }, orderBy: { createdAt: 'asc' } });
  }
  async savePage(u: AuthUser, appId: string, b: AppPageDto, id?: string) {
    await this.app(u, appId, 'MANAGE');
    for (const block of b.blocks.filter((x) => x.type !== 'text')) {
      if (!block.tableId || !(await this.prisma.creatorTable.findFirst({ where: { id: block.tableId, appId } }))) throw new BadRequestException('Each list or chart needs a table in this app');
      if (block.type === 'report' && !block.groupBy) throw new BadRequestException('A chart needs a field to group by');
    }
    const data = { name: b.name, blocks: b.blocks as unknown as Prisma.InputJsonValue };
    if (id) {
      const r = await this.prisma.creatorPage.updateMany({ where: { id, appId, organizationId: u.organizationId }, data });
      if (!r.count) throw new NotFoundException('Page not found');
      return { id };
    }
    return this.prisma.creatorPage.create({ data: { ...data, appId, organizationId: u.organizationId } });
  }
  async removePage(u: AuthUser, id: string) {
    const p = await this.prisma.creatorPage.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!p) throw new NotFoundException('Page not found');
    await this.app(u, p.appId, 'MANAGE');
    await this.prisma.creatorPage.delete({ where: { id } });
    return { deleted: true };
  }
  /** The page with each block's data, read with the viewer's own access. */
  async page(u: AuthUser, id: string) {
    const p = await this.prisma.creatorPage.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!p) throw new NotFoundException('Page not found');
    await this.app(u, p.appId, 'VIEW');
    const blocks = [];
    for (const b of p.blocks as unknown as BlockDto[]) {
      try {
        if (b.type === 'report') blocks.push({ ...b, data: await this.creator.report(u, b.tableId!, { groupBy: b.groupBy!, sum: b.sum }) });
        else if (b.type === 'list') blocks.push({ ...b, data: await this.creator.records(u, b.tableId!, { pageSize: 10 }) });
        else blocks.push(b);
      } catch (e) { blocks.push({ ...b, error: (e as Error).message }); }
    }
    return { id: p.id, name: p.name, blocks };
  }
}

const R = RequirePermissions('creator.read'), W = RequirePermissions('creator.write');
const Id = () => Param('id', ParseUUIDPipe);
const Limit = Throttle({ default: { limit: Number(process.env.AUTH_THROTTLE_LIMIT ?? 10), ttl: 60_000 } });

@ApiTags('creator') @ApiBearerAuth() @RequireProduct('creator')
@Controller('creator')
export class CreatorMoreController {
  constructor(private s: CreatorMoreService) {}
  @Post('tables/:id/rules') @W @HttpCode(200) rules(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: RulesDto) { return this.s.setRules(u, id, b); }
  @Post('tables/:id/public-link') @W @HttpCode(200) link(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: PublicLinkDto) { return this.s.publicLink(u, id, b.enabled); }
  @Post('tables/:id/files/:field') @R @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  upload(@CurrentUser() u: AuthUser, @Id() id: string, @Param('field') field: string, @UploadedFile() f?: UploadedBlob) { return this.s.upload(u, id, field, f); }
  @Get('files/:id') @R download(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.download(u, id); }
  @Get('apps/:id/pages') @R pages(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.pages(u, id); }
  @Post('apps/:id/pages') @W create(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: AppPageDto) { return this.s.savePage(u, id, b); }
  @Post('apps/:id/pages/:pageId') @W @HttpCode(200) update(@CurrentUser() u: AuthUser, @Id() id: string, @Param('pageId', ParseUUIDPipe) pageId: string, @Body() b: AppPageDto) { return this.s.savePage(u, id, b, pageId); }
  @Get('pages/:id') @R page(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.page(u, id); }
  @Delete('pages/:id') @W removePage(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.removePage(u, id); }
}

@ApiTags('public') @Controller('public/creator')
export class PublicCreatorController {
  constructor(private s: CreatorMoreService) {}
  @Public() @Get(':token') view(@Param('token') t: string) { return this.s.publicView(t); }
  @Public() @Limit @Post(':token') @HttpCode(200) submit(@Param('token') t: string, @Body() b: PublicSubmitDto) { return this.s.publicSubmit(t, b); }
}
