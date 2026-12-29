import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Header, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Put, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsObject, IsOptional, IsString, Length, Matches, ValidateIf } from 'class-validator';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/guards';
import { RequirePermissions } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { isTimeZone } from '../common/time';

export class BrandingDto {
  /** A #rrggbb colour, or null for the default. */
  @ValidateIf((_o, v) => v !== null) @Matches(/^#[0-9a-fA-F]{6}$/) brandColor: string | null;
}
export class TimeZoneSettingDto {
  /** An IANA zone, or null for the server default. */
  @ValidateIf((_o, v) => v !== null) @IsString() @Length(1, 60) timeZone: string | null;
}
export class MenuDto {
  /** Shown instead of the product name; null for the default. */
  @ValidateIf((_o, v) => v !== null) @IsString() @Length(1, 40) appName: string | null;
  @IsArray() @ArrayMaxSize(200) @Matches(/^\/[a-z0-9/-]{0,80}$/, { each: true }) hidden: string[];
  /** New names, keyed by page path or by "group:<key>". */
  @IsObject() labels: Record<string, string>;
  @IsArray() @ArrayMaxSize(50) @Matches(/^[a-z]{1,20}$/, { each: true }) order: string[];
}
/** Pages that stay in the menu, so it can always be changed back. */
const FIXED = ['/dashboard', '/admin/workspace', '/settings/security'];
export class BranchDto {
  @IsString() @Length(1, 20) code: string;
  @IsString() @Length(2, 120) name: string;
  @IsOptional() @IsString() @Length(0, 300) address?: string;
  @IsOptional() @Matches(/^\d{2}$/) stateCode?: string;
}

/** Left out of exports: credentials, link secrets and encrypted blobs. */
const SECRET = /hash|secret|token|password|payload|encrypted|widgetkey/i;
const SKIP_MODELS = new Set(['Session', 'ApiKey', 'SystemEmail', 'OutboxEvent', 'ComShopper', 'ApiIdempotency', 'OauthCode', 'OauthToken']);
/** Personal to one person: an administrator's export does not read other people's mail or assistant chats. */
const PRIVATE_MODELS = new Set(['MailMessage', 'MailEntry', 'MailAttachment', 'MailSignature', 'MailDelivery', 'AiConversation', 'Notification']);
const MAX_ROWS = 50_000;

@Injectable()
export class WorkspaceService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  async branding(u: AuthUser) {
    const o = await this.prisma.organization.findUniqueOrThrow({ where: { id: u.organizationId }, select: { brandColor: true, appName: true, menu: true } });
    return o;
  }
  async setBranding(u: AuthUser, b: BrandingDto) {
    await this.prisma.organization.update({ where: { id: u.organizationId }, data: { brandColor: b.brandColor } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'organization.branding', entity: 'organization', entityId: u.organizationId });
    return { brandColor: b.brandColor };
  }

  async setTimeZone(u: AuthUser, b: TimeZoneSettingDto) {
    if (b.timeZone !== null && !isTimeZone(b.timeZone)) throw new BadRequestException('Unknown time zone');
    await this.prisma.organization.update({ where: { id: u.organizationId }, data: { timeZone: b.timeZone } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'organization.timezone', entity: 'organization', entityId: u.organizationId, metadata: { timeZone: b.timeZone } });
    return { timeZone: b.timeZone };
  }

  async setMenu(u: AuthUser, b: MenuDto) {
    const labels = Object.entries(b.labels);
    if (labels.length > 300 || labels.some(([k, v]) => !/^(group:[a-z]{1,20}|\/[a-z0-9/-]{0,80})$/.test(k) || typeof v !== 'string' || !v.trim() || v.length > 40))
      throw new BadRequestException('Names must be 1 to 40 characters');
    if (b.hidden.some((h) => FIXED.includes(h))) throw new BadRequestException('Dashboard, Workspace and Security cannot be hidden');
    const menu = { hidden: b.hidden, labels: b.labels, order: b.order };
    await this.prisma.organization.update({ where: { id: u.organizationId }, data: { appName: b.appName, menu } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'organization.menu', entity: 'organization', entityId: u.organizationId });
    return { appName: b.appName, menu };
  }

  branches(u: AuthUser) { return this.prisma.branch.findMany({ where: { organizationId: u.organizationId }, orderBy: { code: 'asc' } }); }
  async addBranch(u: AuthUser, b: BranchDto) {
    try { return await this.prisma.branch.create({ data: { ...b, organizationId: u.organizationId } }); }
    catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('A branch with this code already exists');
      throw e;
    }
  }
  /** Says which employees and warehouses belong to a branch; anyone listed elsewhere moves here. */
  async assign(u: AuthUser, id: string, kind: string, targetId: string) {
    const org = u.organizationId;
    if (!(await this.prisma.branch.findFirst({ where: { id, organizationId: org } }))) throw new NotFoundException('Branch not found');
    const where = { id: targetId, organizationId: org };
    const n = kind === 'employee' ? await this.prisma.hrEmployee.updateMany({ where, data: { branchId: id } })
      : kind === 'warehouse' ? await this.prisma.invWarehouse.updateMany({ where, data: { branchId: id } }) : null;
    if (!n) throw new BadRequestException('Assign an employee or a warehouse');
    if (!n.count) throw new NotFoundException('Not found');
    return { assigned: true };
  }
  async branch(u: AuthUser, id: string) {
    const org = u.organizationId;
    const b = await this.prisma.branch.findFirst({ where: { id, organizationId: org } });
    if (!b) throw new NotFoundException('Branch not found');
    const [employees, warehouses, allEmployees, allWarehouses] = await Promise.all([
      this.prisma.hrEmployee.findMany({ where: { organizationId: org, branchId: id }, select: { id: true, code: true, fullName: true } }),
      this.prisma.invWarehouse.findMany({ where: { organizationId: org, branchId: id }, select: { id: true, code: true, name: true } }),
      this.prisma.hrEmployee.findMany({ where: { organizationId: org, status: 'ACTIVE' }, select: { id: true, code: true, fullName: true }, orderBy: { fullName: 'asc' } }),
      this.prisma.invWarehouse.findMany({ where: { organizationId: org, isActive: true }, select: { id: true, code: true, name: true }, orderBy: { name: 'asc' } }),
    ]);
    return { ...b, employees, warehouses, options: { employees: allEmployees, warehouses: allWarehouses } };
  }
  async removeBranch(u: AuthUser, id: string) {
    const org = u.organizationId;
    const r = await this.prisma.branch.deleteMany({ where: { id, organizationId: org } });
    if (!r.count) throw new NotFoundException('Branch not found');
    await this.prisma.hrEmployee.updateMany({ where: { organizationId: org, branchId: id }, data: { branchId: null } });
    await this.prisma.invWarehouse.updateMany({ where: { organizationId: org, branchId: id }, data: { branchId: null } });
    return { deleted: true };
  }

  /** Every business record of the organization as JSON, for backup or moving away. Files are not included. */
  async exportAll(u: AuthUser) {
    const out: Record<string, unknown[]> = {};
    const truncated: string[] = [];
    for (const model of Prisma.dmmf.datamodel.models) {
      if (SKIP_MODELS.has(model.name) || PRIVATE_MODELS.has(model.name)) continue;
      if (!model.fields.some((f) => f.name === 'organizationId')) continue;
      const select = Object.fromEntries(model.fields.filter((f) => f.kind !== 'object' && !SECRET.test(f.name) && !f.name.endsWith('Enc')).map((f) => [f.name, true]));
      const delegate = (this.prisma as unknown as Record<string, { findMany: (a: unknown) => Promise<unknown[]> }>)[model.name[0].toLowerCase() + model.name.slice(1)];
      const rows = await delegate.findMany({ where: { organizationId: u.organizationId }, select, take: MAX_ROWS + 1 });
      if (rows.length > MAX_ROWS) truncated.push(model.name);
      if (rows.length) out[model.name] = rows.slice(0, MAX_ROWS);
    }
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'organization.exported', entity: 'organization', entityId: u.organizationId });
    return { exportedAt: new Date().toISOString(), truncated, data: out };
  }
}

const ORG = RequirePermissions('admin.organization.manage');
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('workspace') @ApiBearerAuth()
@Controller('workspace')
export class WorkspaceController {
  constructor(private s: WorkspaceService) {}
  @Get('branding') branding(@CurrentUser() u: AuthUser) { return this.s.branding(u); }
  @Put('branding') @ORG setBranding(@CurrentUser() u: AuthUser, @Body() b: BrandingDto) { return this.s.setBranding(u, b); }
  @Put('time-zone') @ORG setTimeZone(@CurrentUser() u: AuthUser, @Body() b: TimeZoneSettingDto) { return this.s.setTimeZone(u, b); }
  @Put('menu') @ORG setMenu(@CurrentUser() u: AuthUser, @Body() b: MenuDto) { return this.s.setMenu(u, b); }
  @Get('branches') @ORG branches(@CurrentUser() u: AuthUser) { return this.s.branches(u); }
  @Post('branches') @ORG addBranch(@CurrentUser() u: AuthUser, @Body() b: BranchDto) { return this.s.addBranch(u, b); }
  @Get('branches/:id') @ORG branch(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.branch(u, id); }
  @Put('branches/:id/:kind/:targetId') @ORG assign(@CurrentUser() u: AuthUser, @Id() id: string, @Param('kind') kind: string, @Param('targetId', ParseUUIDPipe) t: string) { return this.s.assign(u, id, kind, t); }
  @Delete('branches/:id') @ORG remove(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.removeBranch(u, id); }
  @Get('export') @ORG @Header('Content-Disposition', 'attachment; filename="organization-export.json"') @Header('Content-Type', 'application/json')
  async export(@CurrentUser() u: AuthUser) { return new StreamableFile(Buffer.from(JSON.stringify(await this.s.exportAll(u)))); }
}
