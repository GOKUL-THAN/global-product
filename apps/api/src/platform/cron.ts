import { Controller, Get, Headers, UnauthorizedException } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'crypto';
import { BillingService } from '../billing/billing';
import { Public } from '../common/auth.types';
import { MailService } from '../common/mail.service';
import { DeskWatch } from '../desk/desk-watch';
import { OutboxService } from '../integration/outbox.service';
import { WebhookService } from './webhooks';

const hash = (s: string) => createHash('sha256').update(s).digest();

/** Runs the background jobs once, for hosts without long-running timers. Off unless CRON_SECRET is set. */
@Controller('cron')
export class CronController {
  constructor(private outbox: OutboxService, private hooks: WebhookService, private mail: MailService, private desk: DeskWatch, private billing: BillingService) {}

  @Public() @Get('tick')
  async tick(@Headers('authorization') auth?: string) {
    const secret = process.env.CRON_SECRET;
    if (!secret || !timingSafeEqual(hash(auth ?? ''), hash(`Bearer ${secret}`))) throw new UnauthorizedException();
    return {
      events: await this.outbox.processAll(), webhooks: await this.hooks.processPending(),
      mail: await this.mail.retryDue(), desk: await this.desk.runDue(), billing: await this.billing.runDue(),
    };
  }
}
