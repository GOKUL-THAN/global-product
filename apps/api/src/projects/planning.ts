import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsString, IsUUID, Length } from 'class-validator';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { CurrentUser } from '../common/guards';
import { PrismaService } from '../prisma/prisma.service';
import { orgDay } from '../common/time';
import { ProjectsService } from './projects.service';

export class DependencyDto { @IsUUID() dependsOnId: string }
export class MilestoneDto { @IsString() @Length(1, 160) name: string; @IsOptional() @IsDateString() dueDate?: string }
export class MilestonePatchDto {
  @IsOptional() @IsString() @Length(1, 160) name?: string;
  @IsOptional() @IsDateString() dueDate?: string;
  @IsOptional() @IsString() status?: string;
}
export class TimerDto {
  @IsUUID() projectId: string;
  @IsOptional() @IsUUID() taskId?: string;
  @IsOptional() @IsString() @Length(1, 500) note?: string;
}
const dayOf = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00.000Z`);

/** Dependencies, milestones and timers. Project membership rules come from ProjectsService. */
@Injectable()
export class PlanningService {
  constructor(private prisma: PrismaService, private projects: ProjectsService) {}

  async addDependency(u: AuthUser, taskId: string, b: DependencyDto) {
    const { t, manage } = await this.projects.loadTask(u, taskId);
    if (!manage) throw new ForbiddenException('Only project managers can change dependencies');
    if (b.dependsOnId === taskId) throw new BadRequestException('A task cannot depend on itself');
    const other = await this.prisma.projTask.findFirst({ where: { id: b.dependsOnId, projectId: t.projectId } });
    if (!other) throw new BadRequestException('Both tasks must belong to the same project');
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM proj_projects WHERE id = ${t.projectId}::uuid FOR UPDATE`; // two edits cannot together form a loop
      const edges = await tx.projTaskDependency.findMany({ where: { task: { projectId: t.projectId } } });
      const seen = new Set<string>(); const queue = [b.dependsOnId];
      while (queue.length) {
        const id = queue.pop()!;
        if (id === taskId) throw new BadRequestException('That would create a circular dependency');
        if (seen.has(id)) continue; seen.add(id);
        queue.push(...edges.filter((e) => e.taskId === id).map((e) => e.dependsOnId));
      }
      await tx.projTaskDependency.createMany({ data: [{ taskId, dependsOnId: b.dependsOnId }], skipDuplicates: true });
    });
    return { added: true };
  }
  async removeDependency(u: AuthUser, taskId: string, dependsOnId: string) {
    const { manage } = await this.projects.loadTask(u, taskId);
    if (!manage) throw new ForbiddenException('Only project managers can change dependencies');
    await this.prisma.projTaskDependency.deleteMany({ where: { taskId, dependsOnId } });
    return { removed: true };
  }

  async milestones(u: AuthUser, projectId: string) {
    await this.projects.load(u, projectId);
    const rows = await this.prisma.projMilestone.findMany({ where: { projectId }, orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }], include: { tasks: { select: { status: true } } } });
    return { items: rows.map(({ tasks, ...m }) => ({ ...m, totalTasks: tasks.length, doneTasks: tasks.filter((t) => t.status === 'DONE').length })) };
  }
  async createMilestone(u: AuthUser, projectId: string, b: MilestoneDto) {
    await this.projects.needManage(u, projectId);
    return this.prisma.projMilestone.create({ data: { organizationId: u.organizationId, projectId, name: b.name, dueDate: b.dueDate ? dayOf(b.dueDate) : null } });
  }
  private async milestone(u: AuthUser, id: string) {
    const m = await this.prisma.projMilestone.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!m) throw new NotFoundException('Milestone not found');
    await this.projects.needManage(u, m.projectId);
    return m;
  }
  async patchMilestone(u: AuthUser, id: string, b: MilestonePatchDto) {
    const m = await this.milestone(u, id);
    if (b.status && !['OPEN', 'COMPLETED'].includes(b.status)) throw new BadRequestException('status must be OPEN or COMPLETED');
    if (b.status === 'COMPLETED' && (await this.prisma.projTask.count({ where: { milestoneId: id, status: { not: 'DONE' } } }))) throw new ConflictException('Finish the milestone tasks first');
    return this.prisma.projMilestone.update({ where: { id: m.id }, data: { name: b.name, dueDate: b.dueDate ? dayOf(b.dueDate) : undefined, status: b.status } });
  }
  async deleteMilestone(u: AuthUser, id: string) {
    await this.milestone(u, id);
    await this.prisma.projMilestone.delete({ where: { id } }); // tasks stay; their milestone is cleared
    return { deleted: true };
  }

  async timer(u: AuthUser) {
    const t = await this.prisma.projTimer.findUnique({ where: { organizationId_userId: { organizationId: u.organizationId, userId: u.id } } });
    if (!t) return { timer: null };
    const p = await this.prisma.projProject.findUnique({ where: { id: t.projectId }, select: { code: true, name: true } });
    return { timer: { ...t, project: p } };
  }
  async start(u: AuthUser, b: TimerDto) {
    const { p, me } = await this.projects.load(u, b.projectId);
    if (!me) throw new ForbiddenException('Join the project (ask a manager) before logging time');
    if (p.status !== 'ACTIVE') throw new ConflictException('Time can only be logged on active projects');
    if (b.taskId && !(await this.prisma.projTask.findFirst({ where: { id: b.taskId, projectId: b.projectId } }))) throw new BadRequestException('Task does not belong to this project');
    try { await this.prisma.projTimer.create({ data: { organizationId: u.organizationId, userId: u.id, projectId: b.projectId, taskId: b.taskId, note: b.note } }); }
    catch (e: any) { if (e?.code === 'P2002') throw new ConflictException('A timer is already running — stop it first'); throw e; }
    return this.timer(u);
  }
  /** Turns the running timer into an ordinary time entry, with every rule that applies to typed entries. */
  async stop(u: AuthUser) {
    const t = await this.prisma.projTimer.findUnique({ where: { organizationId_userId: { organizationId: u.organizationId, userId: u.id } } });
    if (!t) throw new NotFoundException('No timer is running');
    if (!(await this.prisma.projTimer.deleteMany({ where: { id: t.id } })).count) throw new ConflictException('The timer was already stopped');
    const minutes = Math.min(1440, Math.max(1, Math.round((Date.now() - t.startedAt.getTime()) / 60000)));
    try {
      return await this.projects.timeCreate(u, { projectId: t.projectId, taskId: t.taskId ?? undefined, date: await orgDay(this.prisma, u.organizationId), minutes, note: t.note ?? undefined });
    } catch (e) {
      await this.prisma.projTimer.create({ data: t }); // keep the measured time if it could not be saved
      throw e;
    }
  }
  async discard(u: AuthUser) { await this.prisma.projTimer.deleteMany({ where: { organizationId: u.organizationId, userId: u.id } }); return { discarded: true }; }
}

const R = RequirePermissions('projects.read');
const Id = (n = 'id') => Param(n, ParseUUIDPipe);

@ApiTags('projects') @ApiBearerAuth() @RequireProduct('projects')
@Controller('projects')
export class PlanningController {
  constructor(private s: PlanningService) {}
  @Get('timer') @R timer(@CurrentUser() u: AuthUser) { return this.s.timer(u); }
  @Post('timer/start') @R start(@CurrentUser() u: AuthUser, @Body() b: TimerDto) { return this.s.start(u, b); }
  @Post('timer/stop') @R stop(@CurrentUser() u: AuthUser) { return this.s.stop(u); }
  @Delete('timer') @R discard(@CurrentUser() u: AuthUser) { return this.s.discard(u); }
  @Post('tasks/:taskId/dependencies') @R add(@CurrentUser() u: AuthUser, @Id('taskId') t: string, @Body() b: DependencyDto) { return this.s.addDependency(u, t, b); }
  @Delete('tasks/:taskId/dependencies/:dependsOnId') @R remove(@CurrentUser() u: AuthUser, @Id('taskId') t: string, @Id('dependsOnId') d: string) { return this.s.removeDependency(u, t, d); }
  @Patch('milestones/:id') @R patch(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: MilestonePatchDto) { return this.s.patchMilestone(u, id, b); }
  @Delete('milestones/:id') @R del(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.deleteMilestone(u, id); }
  @Get(':id/milestones') @R list(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.milestones(u, id); }
  @Post(':id/milestones') @R create(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: MilestoneDto) { return this.s.createMilestone(u, id, b); }
}
