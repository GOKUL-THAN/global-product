import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface Notice { title: string; body?: string; /** In-app path, e.g. /desk/tickets/<id>. */ link?: string }

@Injectable()
export class NotificationService {
  private log = new Logger('Notifications');
  constructor(private prisma: PrismaService) {}

  /**
   * Notifies active members of the organization, skipping whoever performed the action.
   * Call after the business change has committed: a failure here is logged and never undoes it.
   */
  async notify(organizationId: string, userIds: (string | null | undefined)[], notice: Notice, actorId?: string) {
    const ids = [...new Set(userIds.filter((id): id is string => !!id && id !== actorId))];
    if (!ids.length) return;
    try {
      const members = await this.prisma.organizationUser.findMany({ where: { organizationId, userId: { in: ids }, status: 'ACTIVE' }, select: { userId: true } });
      await this.prisma.notification.createMany({
        data: members.map((m) => ({ organizationId, userId: m.userId, title: notice.title.slice(0, 200), body: (notice.body ?? '').slice(0, 500), link: notice.link })),
      });
    } catch (e) {
      this.log.error(`Could not notify: ${(e as Error).message}`);
    }
  }

  async usersWithPermission(organizationId: string, permission: string) {
    const rows = await this.prisma.userRole.findMany({
      where: { organizationId, role: { permissions: { some: { permission: { key: permission } } } } },
      select: { userId: true },
    });
    return rows.map((r) => r.userId);
  }
}
