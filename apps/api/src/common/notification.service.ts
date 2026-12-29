import { Injectable, Logger } from '@nestjs/common';
import { Subject } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';
import { isLocale, translate } from '../i18n/translate';

export interface Notice { title: string; body?: string; /** In-app path, e.g. /desk/tickets/<id>. */ link?: string }

@Injectable()
export class NotificationService {
  private log = new Logger('Notifications');
  /** Told whenever someone here gets a notification. Open pages on other servers still find out by polling. */
  readonly added = new Subject<{ organizationId: string; userId: string }>();
  constructor(private prisma: PrismaService) {}

  /**
   * Notifies active members of the organization, skipping whoever performed the action.
   * Call after the business change has committed: a failure here is logged and never undoes it.
   */
  async notify(organizationId: string, userIds: (string | null | undefined)[], notice: Notice, actorId?: string) {
    const ids = [...new Set(userIds.filter((id): id is string => !!id && id !== actorId))];
    if (!ids.length) return;
    try {
      const members = await this.prisma.organizationUser.findMany({ where: { organizationId, userId: { in: ids }, status: 'ACTIVE' }, select: { userId: true, mutedModules: true, user: { select: { locale: true } }, organization: { select: { locale: true } } } });
      // The link's first segment names the module. A notice without a link cannot be muted.
      const module = notice.link?.split('/')[1];
      for (let i = members.length - 1; i >= 0; i--) if (module && members[i].mutedModules.includes(module)) members.splice(i, 1);
      await this.prisma.notification.createMany({
        // Written in the reader's language at the time it is sent.
        data: members.map((m) => {
          const chosen = m.user.locale ?? m.organization.locale, locale = isLocale(chosen) ? chosen : 'en';
          return { organizationId, userId: m.userId, title: translate(notice.title, locale).slice(0, 200), body: translate(notice.body ?? '', locale).slice(0, 500), link: notice.link };
        }),
      });
      for (const m of members) this.added.next({ organizationId, userId: m.userId });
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
