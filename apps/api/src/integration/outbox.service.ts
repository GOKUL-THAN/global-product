import { NotificationService } from '../common/notification.service';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { BooksIntegration } from './books-integration.service';
import { DriveIntegration } from './drive-integration.service';
import { CrmIntegration } from './crm-integration.service';
import { FlowService } from '../automation/flow';
import { WebhookService } from '../platform/webhooks';

export type Tx = Prisma.TransactionClient;
export type Handler = (tx: Tx, orgId: string, payload: any, eventId: string) => Promise<void>;
export const MAX_ATTEMPTS = 5;

/**
 * Transactional-outbox dispatcher. Events are written in the same DB transaction as the business change.
 * Each event is handled in its own transaction together with marking it published, so a handler's effects
 * and the "published" flag commit atomically (and handlers are idempotent on top of that).
 * Failures back off exponentially and are dead-lettered after MAX_ATTEMPTS; one poisoned event never blocks others.
 */
@Injectable()
export class OutboxService implements OnModuleInit, OnModuleDestroy {
  private log = new Logger('Outbox');
  private timer?: NodeJS.Timeout; private running = false;
  private handlers: Record<string, Handler>;

  constructor(private prisma: PrismaService, books: BooksIntegration, private notices: NotificationService, drive: DriveIntegration, crm: CrmIntegration, private flows: FlowService, private hooks: WebhookService) {
    this.handlers = {
      'crm.deal.won': (tx, org, p, id) => books.onDealWon(tx, org, p, id),
      'inventory.value': (tx, org, p, id) => books.onInventoryValue(tx, org, p, id),
      'projects.time.billed': (tx, org, p, id) => books.onTimeBilled(tx, org, p, id),
      'people.payroll.finalized': (tx, org, p, id) => books.onPayrollFinalized(tx, org, p, id),
      'people.payroll.reversed': (tx, org, p, id) => books.onPayrollReversed(tx, org, p, id),
      'expense.claim.approved': (tx, org, p, id) => books.onClaimApproved(tx, org, p, id),
      'sign.request.completed': (tx, org, p) => drive.onSignCompleted(tx, org, p),
      'forms.submitted': (tx, org, p) => crm.onFormSubmitted(tx, org, p),
      'inventory.so.shipped': (tx, org, p, id) => books.onShipment(tx, org, p, id),
    };
  }

  onModuleInit() {
    const ms = Number(process.env.OUTBOX_POLL_MS ?? 2000);
    if (ms > 0) {
      this.timer = setInterval(() => { if (!this.running) { this.running = true; this.processAll().catch((e) => this.log.error(e)).finally(() => (this.running = false)); } }, ms);
      this.timer.unref();
    }
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  async processAll(max = 500): Promise<number> {
    let n = 0;
    while (n < max && (await this.processOne())) n++;
    await this.flows.runPending();
    await this.flows.enqueueScheduled();
    return n;
  }

  private async processOne(): Promise<boolean> {
    let claimed: { id: string; org: string; type: string; attempts: number; payload: unknown } | null = null;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<{ id: string; org: string; type: string; payload: any; attempts: number }[]>`
          SELECT id, "organizationId" AS org, type, payload, attempts FROM outbox_events
          WHERE "publishedAt" IS NULL AND "failedAt" IS NULL AND "nextAttemptAt" <= timezone('utc', now())
          ORDER BY "createdAt" LIMIT 1 FOR UPDATE SKIP LOCKED`;
        if (!rows.length) return false;
        const ev = rows[0]; claimed = { id: ev.id, org: ev.org, type: ev.type, attempts: ev.attempts, payload: ev.payload };
        const h = this.handlers[ev.type];
        if (h) await h(tx, ev.org, ev.payload, ev.id);
        // Only queued here; flows run in their own transactions so they can never undo an integration.
        await this.flows.enqueue(tx, ev.org, ev.type, ev.id, ev.payload);
        await this.hooks.enqueue(tx, ev.org, ev.type, ev.id, ev.payload);
        await tx.$executeRaw`UPDATE outbox_events SET "publishedAt" = timezone('utc', now()), "lastError" = NULL WHERE id = ${ev.id}::uuid`;
        return true;
      }, { timeout: 30000 });
    } catch (e: any) {
      if (!claimed) throw e;
      const c = claimed as { id: string; org: string; attempts: number; type: string; payload: unknown };
      // A failing integration must not stop the organization's flows from seeing the event.
      await this.flows.enqueue(this.prisma, c.org, c.type, c.id, c.payload);
      await this.hooks.enqueue(this.prisma, c.org, c.type, c.id, c.payload);
      const attempts = c.attempts + 1; const dead = attempts >= MAX_ATTEMPTS;
      const msg = String(e?.response?.message ?? e?.message ?? e).slice(0, 500);
      this.log.warn(`event ${c.id} (${c.type}) failed attempt ${attempts}: ${msg}`);
      const delaySec = Math.min(3600, 5 * 2 ** attempts);
      await this.prisma.$executeRaw`UPDATE outbox_events SET attempts = ${attempts}::int, "lastError" = ${msg},
        "failedAt" = ${dead ? new Date() : null}::timestamp, "nextAttemptAt" = timezone('utc', now()) + (${delaySec}::int * interval '1 second') WHERE id = ${c.id}::uuid`;
      if (dead) await this.notices.notify(c.org, await this.notices.usersWithPermission(c.org, 'admin.audit.read'), { title: 'An integration event failed', body: `${c.type}: ${msg}`, link: '/admin/integration' });
      return true;
    }
  }

  // ───── admin operations ─────
  async list(orgId: string, status: string | undefined, page = 1, pageSize = 20) {
    const where: Prisma.OutboxEventWhereInput = { organizationId: orgId };
    if (status === 'pending') Object.assign(where, { publishedAt: null, attempts: 0 });
    else if (status === 'failed') Object.assign(where, { publishedAt: null, attempts: { gt: 0 } }); // retrying or given up
    else if (status === 'published') Object.assign(where, { publishedAt: { not: null } });
    const [total, items] = await Promise.all([this.prisma.outboxEvent.count({ where }), this.prisma.outboxEvent.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize, select: { id: true, type: true, attempts: true, lastError: true, failedAt: true, publishedAt: true, createdAt: true } })]);
    return { total, page, pageSize, items };
  }
  async retry(orgId: string, id: string) {
    const r = await this.prisma.outboxEvent.updateMany({ where: { id, organizationId: orgId, publishedAt: null }, data: { failedAt: null, attempts: 0, nextAttemptAt: new Date(), lastError: null } });
    return { retried: r.count };
  }
}
