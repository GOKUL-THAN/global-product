import { Body, Controller, Get, Injectable, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct, type AuthUser } from '../common/auth.types';

export class InstructionsDto { @IsString() @Length(0, 4000) text: string; }

/** The organization's own instructions to the assistant. Every save is a new version; old ones are kept. */
@Injectable()
export class AiInstructionsService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}
  list(u: AuthUser) { return this.prisma.aiPromptVersion.findMany({ where: { organizationId: u.organizationId }, orderBy: { version: 'desc' }, take: 50 }); }
  async save(u: AuthUser, b: InstructionsDto) {
    const last = await this.prisma.aiPromptVersion.findFirst({ where: { organizationId: u.organizationId }, orderBy: { version: 'desc' } });
    const row = await this.prisma.aiPromptVersion.create({ data: { organizationId: u.organizationId, version: (last?.version ?? 0) + 1, text: b.text.trim(), createdById: u.id } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'ai.instructions.saved', metadata: { version: row.version } });
    return row;
  }
}

@ApiTags('ai') @ApiBearerAuth() @RequireProduct('ai')
@Controller('ai/instructions')
export class AiInstructionsController {
  constructor(private s: AiInstructionsService) {}
  @Get() @RequirePermissions('admin.organization.manage') list(@CurrentUser() u: AuthUser) { return this.s.list(u); }
  @Post() @RequirePermissions('admin.organization.manage') save(@CurrentUser() u: AuthUser, @Body() b: InstructionsDto) { return this.s.save(u, b); }
}
