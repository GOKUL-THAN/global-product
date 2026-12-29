import { BadRequestException, Controller, Delete, Get, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { CurrentUser } from '../common/guards';
import { attachment, MAX_UPLOAD_BYTES, StorageService, type UploadedBlob } from '../common/storage.service';
import { PrismaService } from '../prisma/prisma.service';
import { ProjectsService } from './projects.service';
import { criticalPath } from './critical-path';

@Injectable()
export class ProjectExtrasService {
  constructor(private prisma: PrismaService, private projects: ProjectsService, private storage: StorageService) {}

  /** The chain of tasks that sets how long the project takes. */
  async path(u: AuthUser, projectId: string) {
    await this.projects.load(u, projectId);
    const tasks = await this.prisma.projTask.findMany({ where: { projectId, organizationId: u.organizationId, parentId: null }, include: { dependencies: true }, orderBy: { number: 'asc' } });
    const result = criticalPath(tasks.map((t) => ({
      id: t.id,
      days: t.startDate && t.dueDate ? Math.round((t.dueDate.getTime() - t.startDate.getTime()) / 86400e3) + 1 : t.estimateMinutes ? Math.max(1, Math.ceil(t.estimateMinutes / 480)) : 1,
      after: t.dependencies.map((d) => d.dependsOnId),
    })));
    return { durationDays: result.duration, tasks: tasks.map((t) => ({ id: t.id, number: t.number, title: t.title, status: t.status, dependsOn: t.dependencies.map((d) => d.dependsOnId), ...result.byId.get(t.id)! })) };
  }

  private async task(u: AuthUser, taskId: string) {
    const t = await this.prisma.projTask.findFirst({ where: { id: taskId, organizationId: u.organizationId } });
    if (!t) throw new NotFoundException('Task not found');
    await this.projects.load(u, t.projectId);
    return t;
  }
  async files(u: AuthUser, taskId: string) {
    await this.task(u, taskId);
    return { items: await this.prisma.projAttachment.findMany({ where: { taskId }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, sizeBytes: true, createdAt: true, uploadedById: true } }) };
  }
  async add(u: AuthUser, taskId: string, file?: UploadedBlob) {
    await this.task(u, taskId);
    if ((await this.prisma.projAttachment.count({ where: { taskId } })) >= 20) throw new BadRequestException('A task can hold at most 20 files');
    const f = await this.storage.put(u.organizationId, file);
    const a = await this.prisma.projAttachment.create({ data: { organizationId: u.organizationId, taskId, storageKey: f.storageKey, name: f.name, mimeType: f.mimeType, sizeBytes: f.sizeBytes, uploadedById: u.id } });
    return { id: a.id, name: a.name, sizeBytes: a.sizeBytes };
  }
  private async file(u: AuthUser, id: string) {
    const a = await this.prisma.projAttachment.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!a) throw new NotFoundException('File not found');
    await this.task(u, a.taskId);
    return a;
  }
  async download(u: AuthUser, id: string) {
    const a = await this.file(u, id);
    return attachment(await this.storage.get(u.organizationId, a.storageKey), a.name, a.mimeType);
  }
  async remove(u: AuthUser, id: string) {
    const a = await this.file(u, id);
    if (a.uploadedById !== u.id && !u.permissions.has('projects.write')) throw new NotFoundException('File not found');
    await this.prisma.projAttachment.delete({ where: { id } });
    await this.storage.remove(u.organizationId, a.storageKey);
    return { removed: true };
  }
}

const R = RequirePermissions('projects.read');
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('projects') @ApiBearerAuth() @RequireProduct('projects')
@Controller('projects')
export class ProjectExtrasController {
  constructor(private s: ProjectExtrasService) {}
  @Get(':id/critical-path') @R path(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.path(u, id); }
  @Get('tasks/:id/files') @R files(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.files(u, id); }
  @Post('tasks/:id/files') @R @ApiConsumes('multipart/form-data') @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  add(@CurrentUser() u: AuthUser, @Id() id: string, @UploadedFile() file?: UploadedBlob) { return this.s.add(u, id, file); }
  @Get('files/:id/download') @R download(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.download(u, id); }
  @Delete('files/:id') @R remove(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.remove(u, id); }
}
