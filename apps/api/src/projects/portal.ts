import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsInt, Max, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/guards';
import { Public, RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { randomToken, sha256 } from '../common/crypto.util';
import { ProjectsService } from './projects.service';

export class MilestonePriceDto { @IsInt() @Min(0) @Max(1_000_000_000_000) amountPaise: number; }

/** Fixed-price billing by milestone, and a read-only progress page for the client. */
@Injectable()
export class ProjectPortalService {
  constructor(private prisma: PrismaService, private projects: ProjectsService, private audit: AuditService) {}

  private async milestone(u: AuthUser, id: string) {
    const m = await this.prisma.projMilestone.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!m) throw new NotFoundException('Milestone not found');
    const { p } = await this.projects.needManage(u, m.projectId);
    return { m, p };
  }
  async price(u: AuthUser, id: string, b: MilestonePriceDto) {
    const { m } = await this.milestone(u, id);
    if (m.batchId) throw new ConflictException('This milestone has already been invoiced');
    return this.prisma.projMilestone.update({ where: { id }, data: { amountPaise: BigInt(b.amountPaise) } });
  }
  /** Raises a draft Books invoice for the milestone's fixed price, once. */
  async invoice(u: AuthUser, id: string) {
    const { m, p } = await this.milestone(u, id);
    if (!p.billable) throw new ConflictException('This project is not billable');
    if (!p.clientName) throw new BadRequestException('Set a client name on the project before billing');
    if (m.status !== 'COMPLETED') throw new ConflictException('Complete the milestone before invoicing it');
    if (m.amountPaise <= 0n) throw new BadRequestException('Give the milestone a price first');
    const batch = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM proj_projects WHERE id = ${p.id}::uuid FOR UPDATE`;
      const fresh = await tx.projMilestone.findUniqueOrThrow({ where: { id } });
      if (fresh.batchId) throw new ConflictException('This milestone has already been invoiced');
      const r = await tx.$queryRaw<{ n: number }[]>`INSERT INTO proj_sequences ("organizationId", key, next) VALUES (${u.organizationId}::uuid, 'PB', 2) ON CONFLICT ("organizationId", key) DO UPDATE SET next = proj_sequences.next + 1 RETURNING next - 1 AS n`;
      const b = await tx.projBillingBatch.create({ data: { organizationId: u.organizationId, projectId: p.id, number: `PB-${String(r[0].n).padStart(5, '0')}`, totalMinutes: 0, amountPaise: fresh.amountPaise, createdById: u.id } });
      await tx.projMilestone.update({ where: { id }, data: { batchId: b.id } });
      // One unit (60 minutes) at the fixed price makes the invoice line exactly the milestone amount.
      await tx.outboxEvent.create({ data: { organizationId: u.organizationId, type: 'projects.time.billed', payload: { batchId: b.id, batchNumber: b.number, projectId: p.id, projectCode: p.code, projectName: p.name, clientName: p.clientName, clientEmail: p.clientEmail,
        lines: [{ description: `${p.name} – milestone: ${fresh.name}`, minutes: 60, ratePaise: Number(fresh.amountPaise) }] } } });
      return b;
    });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'projects.milestone.billed', entity: 'projects', entityId: id });
    return batch;
  }
  async portalLink(u: AuthUser, projectId: string) {
    await this.projects.needManage(u, projectId);
    const token = randomToken();
    await this.prisma.projProject.update({ where: { id: projectId }, data: { portalTokenHash: sha256(token) } });
    return { token };
  }
  /** Progress only: no hours, rates, people or comments. */
  async portal(token: string) {
    const p = await this.prisma.projProject.findUnique({ where: { portalTokenHash: sha256(token) } });
    if (!p) throw new NotFoundException('This link is not valid');
    const [org, milestones, tasks] = await Promise.all([
      this.prisma.organization.findUnique({ where: { id: p.organizationId }, select: { name: true } }),
      this.prisma.projMilestone.findMany({ where: { projectId: p.id }, orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }], include: { tasks: { select: { status: true } } } }),
      this.prisma.projTask.groupBy({ by: ['status'], where: { projectId: p.id }, _count: true }),
    ]);
    return { company: org?.name, name: p.name, status: p.status, startDate: p.startDate, endDate: p.endDate, tasks: tasks.map((t) => ({ status: t.status, count: t._count })),
      milestones: milestones.map((m) => ({ name: m.name, dueDate: m.dueDate, status: m.status, total: m.tasks.length, done: m.tasks.filter((t) => t.status === 'DONE').length })) };
  }
}

const W = RequirePermissions('projects.write');
@ApiTags('projects') @ApiBearerAuth() @RequireProduct('projects')
@Controller('projects')
export class ProjectPortalController {
  constructor(private s: ProjectPortalService) {}
  @Put('milestones/:id/price') @W price(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() b: MilestonePriceDto) { return this.s.price(u, id, b); }
  @Post('milestones/:id/invoice') @W invoice(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.invoice(u, id); }
  @Post(':id/portal-link') @W @HttpCode(200) link(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.portalLink(u, id); }
}
@ApiTags('projects (public)')
@Controller('public/projects')
export class PublicProjectController {
  constructor(private s: ProjectPortalService) {}
  @Public() @Get(':token') get(@Param('token') token: string) { return this.s.portal(token); }
}
