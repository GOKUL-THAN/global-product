import { Body, Controller, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, Sse, type MessageEvent } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { CurrentUser } from '../common/guards';
import type { AuthUser } from '../common/auth.types';
import { NotificationService } from '../common/notification.service';
import { filter, interval, map, merge, takeUntil, timer, type Observable } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';

export const MUTABLE = ['automation', 'commerce', 'crm', 'desk', 'expense', 'inventory', 'people', 'projects', 'recruit', 'sign', 'workdrive'];
class PreferencesDto { @IsArray() @ArrayMaxSize(20) @IsIn(MUTABLE, { each: true }) muted: string[] }
class ListQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
  @IsOptional() @IsIn(['true', 'false']) unread?: string;
}

/** Every route is limited to the caller's own notifications in the current organization. */
@ApiTags('notifications') @ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private prisma: PrismaService, private notices: NotificationService) {}

  /** Server-sent events: one line whenever the caller has something new, plus a heartbeat. */
  @Sse('stream')
  stream(@CurrentUser() u: AuthUser): Observable<MessageEvent> {
    // Closed after 10 minutes, so a signed-out or disabled account does not stay connected; the page reconnects.
    return merge(
      this.notices.added.pipe(filter((e) => e.userId === u.id && e.organizationId === u.organizationId), map(() => ({ data: 'new' }))),
      interval(25_000).pipe(map(() => ({ data: 'ping' }))),
    ).pipe(takeUntil(timer(10 * 60_000)));
  }

  private mine = (u: AuthUser) => ({ organizationId: u.organizationId, userId: u.id });

  @Get('preferences')
  async preferences(@CurrentUser() u: AuthUser) {
    const m = await this.prisma.organizationUser.findFirst({ where: this.mine(u), select: { mutedModules: true } });
    return { modules: MUTABLE, muted: m?.mutedModules ?? [] };
  }

  @Put('preferences')
  async savePreferences(@CurrentUser() u: AuthUser, @Body() b: PreferencesDto) {
    await this.prisma.organizationUser.updateMany({ where: this.mine(u), data: { mutedModules: [...new Set(b.muted)] } });
    return this.preferences(u);
  }

  @Get()
  async list(@CurrentUser() u: AuthUser, @Query() q: ListQuery) {
    const page = q.page ?? 1, pageSize = q.pageSize ?? 20;
    const where = { ...this.mine(u), ...(q.unread === 'true' ? { readAt: null } : {}) };
    const [total, unread, items] = await Promise.all([
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { ...this.mine(u), readAt: null } }),
      this.prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
    ]);
    return { total, unread, page, pageSize, items };
  }

  @Post('read-all') @HttpCode(200)
  async readAll(@CurrentUser() u: AuthUser) {
    const r = await this.prisma.notification.updateMany({ where: { ...this.mine(u), readAt: null }, data: { readAt: new Date() } });
    return { read: r.count };
  }

  @Post(':id/read') @HttpCode(200)
  async read(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    const row = await this.prisma.notification.findFirst({ where: { id, ...this.mine(u) } });
    if (!row) throw new NotFoundException('Notification not found');
    return row.readAt ? row : this.prisma.notification.update({ where: { id }, data: { readAt: new Date() } });
  }
}
