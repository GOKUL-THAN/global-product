import { BadRequestException, Body, Controller, Get, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct, type AuthUser } from '../common/auth.types';
import { stagesFor } from './pipelines';

const FIELDS = ['amountPaise', 'expectedClose', 'accountId', 'contactId', 'competitor'] as const;
const LABEL: Record<string, string> = { amountPaise: 'amount', expectedClose: 'expected close date', accountId: 'account', contactId: 'contact', competitor: 'competitor' };

export class StageRuleDto {
  @IsOptional() @IsUUID() pipelineId?: string;
  @IsString() @Length(1, 60) stage: string;
  @IsArray() @ArrayMaxSize(FIELDS.length) @IsIn(FIELDS, { each: true }) requiredFields: string[];
}
export class TerritoryParentDto { @IsOptional() @IsUUID() parentId?: string | null; }

/** Stops a deal entering a stage until the fields that stage needs are filled in. */
export async function checkStageRules(db: PrismaService | Prisma.TransactionClient, org: string, pipelineId: string | null | undefined, stage: string, deal: Record<string, unknown>) {
  const rule = await db.crmStageRule.findUnique({ where: { organizationId_pipelineKey_stage: { organizationId: org, pipelineKey: pipelineId ?? '', stage } } });
  const missing = (rule?.requiredFields ?? []).filter((f) => !deal[f] || (f === 'amountPaise' && Number(deal[f]) <= 0));
  if (missing.length) throw new BadRequestException(`Fill in ${missing.map((f) => LABEL[f]).join(', ')} before moving the deal to this stage`);
}

/** The most specific territory (deepest in the tree) that covers a state. */
export async function territoryFor(prisma: PrismaService, org: string, stateCode: string) {
  const all = await prisma.crmTerritory.findMany({ where: { organizationId: org }, orderBy: { createdAt: 'asc' } });
  const depth = (id: string | null, n = 0): number => (!id || n > 20 ? n : depth(all.find((t) => t.id === id)?.parentId ?? null, n + 1));
  return all.filter((t) => t.stateCodes.includes(stateCode)).sort((a, b) => depth(b.parentId) - depth(a.parentId))[0] ?? null;
}

@Injectable()
export class CrmRulesService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}
  rules(u: AuthUser) { return this.prisma.crmStageRule.findMany({ where: { organizationId: u.organizationId }, orderBy: [{ pipelineKey: 'asc' }, { stage: 'asc' }] }); }
  async save(u: AuthUser, b: StageRuleDto) {
    if (!(await stagesFor(this.prisma, u.organizationId, b.pipelineId)).some((s) => s.key === b.stage)) throw new BadRequestException('That stage is not part of this pipeline');
    const key = { organizationId: u.organizationId, pipelineKey: b.pipelineId ?? '', stage: b.stage };
    if (!b.requiredFields.length) await this.prisma.crmStageRule.deleteMany({ where: key });
    else await this.prisma.crmStageRule.upsert({ where: { organizationId_pipelineKey_stage: key }, create: { ...key, requiredFields: b.requiredFields }, update: { requiredFields: b.requiredFields } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'crm.stage_rule.saved', metadata: { stage: b.stage, requiredFields: b.requiredFields } });
    return { ...key, requiredFields: b.requiredFields };
  }

  async setParent(u: AuthUser, id: string, b: TerritoryParentDto) {
    const all = await this.prisma.crmTerritory.findMany({ where: { organizationId: u.organizationId } });
    if (!all.some((t) => t.id === id)) throw new NotFoundException('Territory not found');
    for (let at = b.parentId ?? null, n = 0; at; n++) {
      if (at === id || n > 20) throw new BadRequestException('A territory cannot sit under itself');
      const p = all.find((t) => t.id === at);
      if (!p) throw new BadRequestException('parentId not found');
      at = p.parentId;
    }
    return this.prisma.crmTerritory.update({ where: { id }, data: { parentId: b.parentId ?? null } });
  }

  /** Each territory with the open pipeline of accounts in its own states and, rolled up, its children's. */
  async tree(u: AuthUser) {
    const [all, deals] = await Promise.all([
      this.prisma.crmTerritory.findMany({ where: { organizationId: u.organizationId }, orderBy: { name: 'asc' } }),
      this.prisma.crmDeal.findMany({ where: { organizationId: u.organizationId, deletedAt: null, stage: { notIn: ['WON', 'LOST'] } }, select: { amountPaise: true, account: { select: { gstin: true } } } }),
    ]);
    const node = (t: (typeof all)[number], seen: Set<string>): any => {
      const children = all.filter((c) => c.parentId === t.id && !seen.has(c.id)).map((c) => node(c, new Set([...seen, c.id])));
      const states = new Set([...t.stateCodes, ...children.flatMap((c: any) => c.states)]);
      const own = deals.filter((d) => d.account?.gstin && states.has(d.account.gstin.slice(0, 2)));
      return { id: t.id, name: t.name, parentId: t.parentId, ownerId: t.ownerId, states: [...states], openDeals: own.length, openPaise: own.reduce((s, d) => s + Number(d.amountPaise), 0), children };
    };
    return all.filter((t) => !t.parentId).map((t) => node(t, new Set([t.id])));
  }
}

@ApiTags('crm') @ApiBearerAuth() @RequireProduct('crm')
@Controller('crm')
export class CrmRulesController {
  constructor(private s: CrmRulesService) {}
  @Get('stage-rules') @RequirePermissions('crm.read') rules(@CurrentUser() u: AuthUser) { return this.s.rules(u); }
  @Put('stage-rules') @RequirePermissions('crm.admin') save(@CurrentUser() u: AuthUser, @Body() b: StageRuleDto) { return this.s.save(u, b); }
  @Get('territory-tree') @RequirePermissions('crm.admin') tree(@CurrentUser() u: AuthUser) { return this.s.tree(u); }
  @Patch('territories/:id') @RequirePermissions('crm.admin') parent(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() b: TerritoryParentDto) { return this.s.setParent(u, id, b); }
}
