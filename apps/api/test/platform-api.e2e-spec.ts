import { createHmac } from 'crypto';
import * as http_ from 'http';
import { OutboxService } from '../src/integration/outbox.service';
import { isPublicIp } from '../src/platform/net-guard';
import { WebhookService } from '../src/platform/webhooks';
import { bearer, createApp, registerOrg } from './helpers';

describe('API keys and webhooks (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  let receiver: http_.Server; let base = ''; let status = 200;
  const got: { headers: any; body: string }[] = [];
  beforeAll(async () => {
    process.env.WEBHOOK_ALLOW_PRIVATE = 'true';
    ctx = await createApp();
    receiver = http_.createServer((req, res) => { let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => { got.push({ headers: req.headers, body }); res.statusCode = status; res.end(); }); });
    await new Promise<void>((r) => receiver.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(receiver.address() as any).port}`;
  });
  afterAll(async () => { delete process.env.WEBHOOK_ALLOW_PRIVATE; receiver.close(); await ctx.app.close(); });
  const http = () => ctx.http();

  it('an API key works only within its scopes and only on product routes', async () => {
    const a = await registerOrg(http); const t = bearer(a.accessToken);
    await http().post('/admin/api-keys').set(t).send({ name: 'bad', scopes: ['admin.users.manage'] }).expect(400);
    await http().post('/admin/api-keys').set(t).send({ name: 'bad', scopes: ['ai.read'] }).expect(400);
    const k = (await http().post('/admin/api-keys').set(t).send({ name: 'reader', scopes: ['crm.read'], expiresInDays: 30 }).expect(201)).body;
    const key = bearer(k.key);
    await http().get('/crm/leads').set(key).expect(200);
    await http().post('/crm/leads').set(key).send({ firstName: 'No', lastName: 'Write' }).expect(403);
    await http().get('/books/invoices').set(key).expect(403); // no books scope
    await http().get('/admin/users').set(key).expect(403);
    await http().get('/auth/me').set(key).expect(403);
    await http().get('/search?q=ab').set(key).expect(403);
    const empty = (await http().post('/admin/api-keys').set(t).send({ name: 'none' }).expect(201)).body;
    await http().get('/crm/leads').set(bearer(empty.key)).expect(403);
    await http().delete(`/admin/api-keys/${k.id}`).set(t).expect(200);
    await http().get('/crm/leads').set(key).expect(401);
    await http().get('/crm/leads').set(bearer('gmk_nonsense')).expect(401);
  });

  it('rejects private addresses as webhook targets', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1']) expect([ip, isPublicIp(ip)]).toEqual([ip, false]);
    for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700::1111']) expect([ip, isPublicIp(ip)]).toEqual([ip, true]);
  });

  it('delivers signed events once, retries failures, and keeps tenants apart', async () => {
    const a = await registerOrg(http); const t = bearer(a.accessToken);
    const outbox = ctx.app.get(OutboxService), hooks = ctx.app.get(WebhookService);
    const w = (await http().post('/admin/webhooks').set(t).send({ url: `${base}/in`, events: ['crm.lead.created'] }).expect(201)).body;
    expect(w.secret).toMatch(/^whsec_/);
    expect((await http().get('/admin/webhooks').set(t).expect(200)).body.items[0].secret).toBeUndefined();
    await http().post('/crm/leads').set(t).send({ firstName: 'Hook', lastName: 'Lead' }).expect(201);
    await outbox.processAll(); got.length = 0; await hooks.processPending();
    expect(got).toHaveLength(1);
    const [, ts, v1] = /^t=(\d+),v1=([0-9a-f]+)$/.exec(got[0].headers['x-gm-signature'])!;
    expect(v1).toBe(createHmac('sha256', w.secret).update(`${ts}.${got[0].body}`).digest('hex'));
    expect(JSON.parse(got[0].body).type).toBe('crm.lead.created');
    await hooks.processPending(); expect(got).toHaveLength(1); // not sent twice

    status = 500; await http().post(`/admin/webhooks/${w.id}/ping`).set(t).expect(201); await hooks.processPending(); status = 200;
    const list = (await http().get(`/admin/webhooks/${w.id}/deliveries`).set(t).expect(200)).body.items;
    const failed = list.find((d: any) => d.type === 'ping');
    expect([failed.status, failed.attempts, failed.responseCode]).toEqual(['PENDING', 1, 500]);
    await ctx.prisma.webhookDelivery.update({ where: { id: failed.id }, data: { nextAttemptAt: new Date(0) } });
    await hooks.processPending();
    expect((await ctx.prisma.webhookDelivery.findUnique({ where: { id: failed.id } }))!.status).toBe('DELIVERED');

    const b = await registerOrg(http);
    await http().get(`/admin/webhooks/${w.id}/deliveries`).set(bearer(b.accessToken)).expect(404);
    await http().delete(`/admin/webhooks/${w.id}`).set(bearer(b.accessToken)).expect(404);
  });

  it('refuses plain http and private hosts when local targets are not allowed', async () => {
    const a = await registerOrg(http); const t = bearer(a.accessToken);
    delete process.env.WEBHOOK_ALLOW_PRIVATE;
    try {
      await http().post('/admin/webhooks').set(t).send({ url: 'http://example.com/x', events: ['crm.deal.won'] }).expect(400);
      await http().post('/admin/webhooks').set(t).send({ url: 'https://127.0.0.1/x', events: ['crm.deal.won'] }).expect(400);
      await http().post('/admin/webhooks').set(t).send({ url: 'https://169.254.169.254/latest', events: ['crm.deal.won'] }).expect(400);
    } finally { process.env.WEBHOOK_ALLOW_PRIVATE = 'true'; }
  });
});
