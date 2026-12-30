import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import { DEAL_STAGES, STAGE_PROB, PipelineDto } from './crm.dto';

export interface Stage { key: string; name: string; probability: number }
type Db = PrismaService | Prisma.TransactionClient;

/** WON and LOST close a deal in every pipeline; only the open stages differ. */
const CLOSED: Stage[] = [{ key: 'WON', name: 'Won', probability: STAGE_PROB.WON }, { key: 'LOST', name: 'Lost', probability: STAGE_PROB.LOST }];
export const DEFAULT_STAGES: Stage[] = DEAL_STAGES.map((key) => ({ key, name: key.charAt(0) + key.slice(1).toLowerCase(), probability: STAGE_PROB[key] }));

/** All stages of a pipeline, closed ones last. A null id is the built-in pipeline. */
export async function stagesFor(db: Db, org: string, pipelineId: string | null | undefined): Promise<Stage[]> {
  if (!pipelineId) return DEFAULT_STAGES;
  const p = await db.crmPipeline.findFirst({ where: { id: pipelineId, organizationId: org } });
  if (!p) throw new BadRequestException('Pipeline not found');
  return [...(p.stages as unknown as Stage[]), ...CLOSED];
}

@Injectable()
export class CrmPipelineService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}
  private log(u: AuthUser, action: string, id: string) { return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `crm.pipeline.${action}`, entity: 'crm_pipeline', entityId: id }); }

  private stages(input: PipelineDto['stages']): Stage[] {
    const out = input.map((s) => ({ key: s.key ?? s.name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, ''), name: s.name.trim(), probability: s.probability }));
    if (out.some((s) => !s.key || s.key === 'WON' || s.key === 'LOST')) throw new BadRequestException('Stage names must contain letters or numbers; Won and Lost are added automatically');
    if (new Set(out.map((s) => s.key)).size !== out.length) throw new BadRequestException('Stage names must be different from each other');
    return out;
  }
  private taken(e: unknown): never {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('A pipeline with that name already exists');
    throw e;
  }

  /** The built-in pipeline first, then the organization's own. */
  async list(u: AuthUser) {
    const rows = await this.prisma.crmPipeline.findMany({ where: { organizationId: u.organizationId }, orderBy: { createdAt: 'asc' } });
    return [{ id: null, name: 'Sales pipeline', stages: DEFAULT_STAGES }, ...rows.map((r) => ({ id: r.id, name: r.name, stages: [...(r.stages as unknown as Stage[]), ...CLOSED] }))];
  }
  async create(u: AuthUser, b: PipelineDto) {
    const stages = this.stages(b.stages);
    if ((await this.prisma.crmPipeline.count({ where: { organizationId: u.organizationId } })) >= 20) throw new BadRequestException('An organization can have at most 20 pipelines');
    const p = await this.prisma.crmPipeline.create({ data: { organizationId: u.organizationId, name: b.name, stages: stages as unknown as Prisma.InputJsonValue } }).catch((e) => this.taken(e));
    await this.log(u, 'created', p.id); return p;
  }
  async update(u: AuthUser, id: string, b: PipelineDto) {
    const cur = await this.prisma.crmPipeline.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!cur) throw new NotFoundException('Pipeline not found');
    const stages = this.stages(b.stages);
    const kept = new Set([...stages.map((s) => s.key), 'WON', 'LOST']);
    const stranded = await this.prisma.crmDeal.findFirst({ where: { organizationId: u.organizationId, pipelineId: id, deletedAt: null, stage: { notIn: [...kept] } }, select: { stage: true } });
    if (stranded) throw new ConflictException(`Deals are still in the ${stranded.stage} stage; move them before removing it`);
    const p = await this.prisma.crmPipeline.update({ where: { id }, data: { name: b.name, stages: stages as unknown as Prisma.InputJsonValue } }).catch((e) => this.taken(e));
    await this.log(u, 'updated', id); return p;
  }
  async remove(u: AuthUser, id: string) {
    if (await this.prisma.crmDeal.count({ where: { organizationId: u.organizationId, pipelineId: id } })) throw new ConflictException('This pipeline has deals and cannot be deleted');
    const r = await this.prisma.crmPipeline.deleteMany({ where: { id, organizationId: u.organizationId } });
    if (!r.count) throw new NotFoundException('Pipeline not found');
    await this.log(u, 'deleted', id); return { deleted: true };
  }
}
