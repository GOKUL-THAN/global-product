import { Controller, Get, Headers, UnauthorizedException } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'crypto';
import { CampaignsService } from '../campaigns/campaigns.service';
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

/** Runs the background jobs once, for hosts without long-running timers. Off unless CRON_SECRET is set. */
@Controller('cron')
export class CronController {
  constructor(private outbox: OutboxService, private hooks: WebhookService, private mail: MailService, private desk: DeskWatch, private billing: BillingService, private recurring: RecurringService, private campaigns: CampaignsService, private analytics: CustomAnalyticsService, private reorder: PurchaseRequestService, private people: PeopleService) {}

  @Public() @Get('tick')
  async tick(@Headers('authorization') auth?: string) {
    const secret = process.env.CRON_SECRET;
    if (!secret || !timingSafeEqual(hash(auth ?? ''), hash(`Bearer ${secret}`))) throw new UnauthorizedException();
    return {
      events: await this.outbox.processAll(), webhooks: await this.hooks.processPending(),
      mail: await this.mail.retryDue(), desk: await this.desk.runDue(), billing: await this.billing.runDue(), recurring: await this.recurring.runDue(), campaigns: await this.campaigns.runDue(), schedules: await this.analytics.runDue(), reorder: await this.reorder.runDue(), leave: await this.people.accrueDue(),
    };
  }
}
