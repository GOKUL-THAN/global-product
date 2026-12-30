import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Injectable, NotFoundException, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEmail, IsIn, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct, type AuthUser } from '../common/auth.types';

export class MailRuleDto {
  @IsIn(['from', 'subject', 'body']) field: 'from' | 'subject' | 'body';
  @IsString() @Length(1, 100) contains: string;
  @IsIn(['LABEL', 'ARCHIVE', 'TRASH', 'STAR', 'READ']) action: string;
  @IsOptional() @IsString() @Length(1, 30) label?: string;
}
export class MailGroupDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value)) @IsEmail() address: string;
  @IsString() @Length(2, 60) name: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @IsUUID(undefined, { each: true }) memberIds: string[];
}

/** Files incoming copies according to each recipient's own rules. */
export async function applyRules(tx: Prisma.TransactionClient, org: string, messageId: string, message: { from: string; subject: string; body: string }) {
  const entries = await tx.mailEntry.findMany({ where: { messageId, inbound: true } });
  const rules = await tx.mailRule.findMany({ where: { organizationId: org, userId: { in: entries.map((e) => e.userId) } }, orderBy: { createdAt: 'asc' } });
  for (const e of entries) {
    const hits = rules.filter((r) => r.userId === e.userId && message[r.field as 'from' | 'subject' | 'body'].toLowerCase().includes(r.contains.toLowerCase()));
    if (!hits.length) continue;
    const data: { labels: string[]; folder?: string; isStarred?: boolean; isRead?: boolean } = { labels: [...new Set([...e.labels, ...hits.filter((h) => h.action === 'LABEL').map((h) => h.label!)])] };
    for (const h of hits) {
      if (h.action === 'ARCHIVE') data.folder = 'ARCHIVE';
      else if (h.action === 'TRASH') data.folder = 'TRASH';
      else if (h.action === 'STAR') data.isStarred = true;
      else if (h.action === 'READ') data.isRead = true;
    }
    await tx.mailEntry.update({ where: { id: e.id }, data });
  }
}

@Injectable()
export class MailRulesService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}
  private mine(u: AuthUser) { return { organizationId: u.organizationId, userId: u.id }; }
  rules(u: AuthUser) { return this.prisma.mailRule.findMany({ where: this.mine(u), orderBy: { createdAt: 'asc' } }); }
  async addRule(u: AuthUser, b: MailRuleDto) {
    if (b.action === 'LABEL' && !b.label) throw new BadRequestException('Name the label to apply');
    if ((await this.prisma.mailRule.count({ where: this.mine(u) })) >= 50) throw new BadRequestException('At most 50 rules');
    return this.prisma.mailRule.create({ data: { ...b, ...this.mine(u) } });
  }
  async removeRule(u: AuthUser, id: string) {
    const r = await this.prisma.mailRule.deleteMany({ where: { id, ...this.mine(u) } });
    if (!r.count) throw new NotFoundException('Rule not found');
    return { deleted: true };
  }
  groups(u: AuthUser) { return this.prisma.mailGroup.findMany({ where: { organizationId: u.organizationId }, orderBy: { address: 'asc' } }); }
  async saveGroup(u: AuthUser, b: MailGroupDto) {
    if (await this.prisma.user.findFirst({ where: { email: b.address } })) throw new ConflictException('That address belongs to a person');
    const members = await this.prisma.organizationUser.count({ where: { organizationId: u.organizationId, userId: { in: b.memberIds }, status: 'ACTIVE' } });
    if (members !== new Set(b.memberIds).size) throw new BadRequestException('Every member must be an active member of the organization');
    const key = { organizationId: u.organizationId, address: b.address };
    const row = await this.prisma.mailGroup.upsert({ where: { organizationId_address: key }, create: { ...key, name: b.name, memberIds: b.memberIds }, update: { name: b.name, memberIds: b.memberIds } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'mail.group.saved', entity: 'mail_groups', entityId: row.id });
    return row;
  }
  async removeGroup(u: AuthUser, id: string) {
    const r = await this.prisma.mailGroup.deleteMany({ where: { id, organizationId: u.organizationId } });
    if (!r.count) throw new NotFoundException('Shared address not found');
    return { deleted: true };
  }
}

@ApiTags('mail') @ApiBearerAuth() @RequireProduct('mail')
@Controller('mail')
export class MailRulesController {
  constructor(private s: MailRulesService) {}
  @Get('rules') @RequirePermissions('mail.read') rules(@CurrentUser() u: AuthUser) { return this.s.rules(u); }
  @Post('rules') @RequirePermissions('mail.write') add(@CurrentUser() u: AuthUser, @Body() b: MailRuleDto) { return this.s.addRule(u, b); }
  @Delete('rules/:id') @RequirePermissions('mail.write') remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.removeRule(u, id); }
  @Get('groups') @RequirePermissions('mail.read') groups(@CurrentUser() u: AuthUser) { return this.s.groups(u); }
  @Post('groups') @RequirePermissions('mail.admin') save(@CurrentUser() u: AuthUser, @Body() b: MailGroupDto) { return this.s.saveGroup(u, b); }
  @Delete('groups/:id') @RequirePermissions('mail.admin') removeGroup(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.removeGroup(u, id); }
}
