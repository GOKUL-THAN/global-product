import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationService } from '../common/notification.service';

/** Periodic ticket housekeeping: one alert per ticket that passes its resolution due time, and auto-close if configured. */
@Injectable()
export class DeskWatch implements OnModuleInit, OnModuleDestroy {
  private log = new Logger('DeskWatch');
  private timer?: NodeJS.Timeout;
  private running = false;
  constructor(private prisma: PrismaService, private audit: AuditService, private notices: NotificationService) {}

  onModuleInit() {
    if (process.env.OUTBOX_POLL_MS === '0') return; // tests call runDue() themselves
    this.timer = setInterval(() => {
      if (this.running) return;
      this.running = true;
      this.runDue().catch((e) => this.log.error(e)).finally(() => (this.running = false));
    }, 5 * 60_000);
  }
  onModuleDestroy() { clearInterval(this.timer); }

  async runDue(now = new Date()) {
    const late = await this.prisma.deskTicket.findMany({ where: { status: { in: ['OPEN', 'PENDING', 'ON_HOLD'] }, OR: [{ pausedAt: null, resolutionDueAt: { lt: now } }, { resolutionDueAt: { lt: this.prisma.deskTicket.fields.pausedAt } }], slaNotifiedAt: null }, take: 200 });
    let alerted = 0;
    for (const t of late) {
      // Claimed first, so two servers cannot both alert.
      const claim = await this.prisma.deskTicket.updateMany({ where: { id: t.id, slaNotifiedAt: null }, data: { slaNotifiedAt: now } });
      if (!claim.count) continue;
      const to = t.assigneeId ? [t.assigneeId] : await this.notices.usersWithPermission(t.organizationId, 'desk.write');
      await this.notices.notify(t.organizationId, to, { title: `${t.code} is past its resolution time`, body: t.subject, link: `/desk/tickets/${t.id}` });
      alerted++;
    }
    const escalated = await this.escalate(now);
    let closed = 0;
    const days = Number(process.env.DESK_AUTOCLOSE_DAYS ?? 0);
    if (days > 0) {
      const old = await this.prisma.deskTicket.findMany({ where: { status: 'RESOLVED', resolvedAt: { lt: new Date(now.getTime() - days * 86_400_000) } }, take: 200 });
      for (const t of old) {
        const r = await this.prisma.deskTicket.updateMany({ where: { id: t.id, status: 'RESOLVED' }, data: { status: 'CLOSED', closedAt: now } });
        if (!r.count) continue;
        await this.audit.record({ organizationId: t.organizationId, action: 'desk.ticket.auto_closed', entity: 'ticket', entityId: t.id });
        closed++;
      }
    }
    return { alerted, closed, escalated };
  }

  /** Each rule acts on a ticket once. */
  async escalate(now = new Date()) {
    let done = 0;
    for (const rule of await this.prisma.deskEscalationRule.findMany({ where: { isActive: true }, orderBy: { createdAt: 'asc' } })) {
      const due = rule.trigger === 'FIRST_RESPONSE_OVERDUE' ? { firstRespondedAt: null, firstResponseDueAt: { lt: now } }
        : rule.trigger === 'RESOLUTION_OVERDUE' ? { pausedAt: null, resolutionDueAt: { lt: now } }
        : { createdAt: { lt: new Date(now.getTime() - (rule.hours ?? 24) * 3600e3) } };
      const tickets = await this.prisma.deskTicket.findMany({ where: { organizationId: rule.organizationId, status: { in: ['OPEN', 'PENDING', 'ON_HOLD'] }, ...(rule.whenPriority ? { priority: rule.whenPriority } : {}), NOT: { escalatedRuleIds: { has: rule.id } }, ...due }, take: 200 });
      for (const t of tickets) {
        const claim = await this.prisma.deskTicket.updateMany({ where: { id: t.id, NOT: { escalatedRuleIds: { has: rule.id } } }, data: { escalatedRuleIds: { push: rule.id }, ...(rule.setPriority ? { priority: rule.setPriority } : {}), ...(rule.teamId ? { teamId: rule.teamId } : {}) } });
        if (!claim.count) continue;
        const to = rule.notifyUserId ? [rule.notifyUserId] : rule.teamId ? (await this.prisma.deskTeam.findUnique({ where: { id: rule.teamId } }))?.memberIds ?? [] : [];
        await this.notices.notify(t.organizationId, to, { title: `${t.code} escalated: ${rule.name}`, body: t.subject, link: `/desk/tickets/${t.id}` });
        await this.audit.record({ organizationId: t.organizationId, action: 'desk.ticket.escalated', entity: 'ticket', entityId: t.id, metadata: { rule: rule.name } });
        done++;
      }
    }
    return done;
  }
}
