import { Controller, Get, Headers, InternalServerErrorException, Logger, UnauthorizedException } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'crypto';
import { CampaignsService } from '../campaigns/campaigns.service';
import { JourneyService } from '../campaigns/journeys';
import { CustomAnalyticsService } from '../analytics/custom';
import { BillingService } from '../billing/billing';
import { RecurringService } from '../books/recurring';
import { Public } from '../common/auth.types';
import { MailService } from '../common/mail.service';
import { DeskWatch } from '../desk/desk-watch';
import { OutboxService } from '../integration/outbox.service';
import { PurchaseRequestService } from '../inventory/purchase-requests';
import { PeopleService } from '../people/people.service';
import { WebhookService } from './webhooks';

const hash = (s: string) => createHash('sha256').update(s).digest();

/**
 * Runs the background jobs once, for hosts without long-running timers. Off unless CRON_SECRET is set.
 * Every service that starts a timer must be listed here: test/timed-jobs.e2e-spec.ts fails when one is missing.
 */
@Controller('cron')
export class CronController {
  private log = new Logger('Cron');
  constructor(private outbox: OutboxService, private hooks: WebhookService, private mail: MailService, private desk: DeskWatch, private billing: BillingService, private recurring: RecurringService, private campaigns: CampaignsService, private journeys: JourneyService, private analytics: CustomAnalyticsService, private reorder: PurchaseRequestService, private people: PeopleService) {}

  @Public() @Get('tick')
  async tick(@Headers('authorization') auth?: string) {
    const secret = process.env.CRON_SECRET;
    if (!secret || !timingSafeEqual(hash(auth ?? ''), hash(`Bearer ${secret}`))) throw new UnauthorizedException();
    const jobs: Record<string, () => Promise<unknown>> = {
      events: () => this.outbox.processAll(), webhooks: () => this.hooks.processPending(), mail: () => this.mail.retryDue(),
      desk: () => this.desk.runDue(), billing: () => this.billing.runDue(), recurring: () => this.recurring.runDue(),
      campaigns: () => this.campaigns.runDue(), journeys: () => this.journeys.runDue(), schedules: () => this.analytics.runDue(),
      reorder: () => this.reorder.runDue(), leave: () => this.people.accrueDue(),
    };
    const results: Record<string, unknown> = {}, failed: string[] = [];
    // One failing job must not stop the others; the caller still sees an error, so the host reports it.
    for (const [name, run] of Object.entries(jobs)) {
      try { results[name] = await run(); }
      catch (e) { failed.push(name); this.log.error(`${name} failed`, (e as Error)?.stack ?? String(e)); }
    }
    if (failed.length) throw new InternalServerErrorException({ message: 'Some background jobs failed', failed, results });
    return results;
  }
}
