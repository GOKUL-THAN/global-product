import { INestApplication, Logger } from '@nestjs/common';
import { waitUntil } from '@vercel/functions';
import { OutboxService } from '../integration/outbox.service';
import { WebhookService } from './webhooks';

/**
 * Serverless hosts freeze the process between requests, so interval timers cannot be relied on. After each request
 * that may have changed data, pending events and webhooks are processed while the function is kept alive.
 */
export function runAfterRequests(app: INestApplication) {
  const log = new Logger('Serverless');
  app.use((req: any, res: any, next: () => void) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      waitUntil(new Promise<void>((done) => res.once('close', done))
        .then(async () => { await app.get(OutboxService).processAll(); await app.get(WebhookService).processPending(); })
        .catch((e) => log.error(e)));
    }
    next();
  });
}
