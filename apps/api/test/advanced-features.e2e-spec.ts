import { randomUUID } from 'crypto';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AiModel } from '../src/ai/model';
import type { Params, Reply } from '../src/ai/model';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';
import { NotificationService } from '../src/common/notification.service';
import { OutboxService } from '../src/integration/outbox.service';
import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

const date = (offset: number) => new Date(Date.now() + offset * 86400e3).toISOString().slice(0, 10);

describe('Insights and advanced features (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>; let outbox: OutboxService;
  beforeAll(async () => { ctx = await createApp(); outbox = ctx.app.get(OutboxService); });
  afterAll(async () => { await ctx.app.close(); });
  const http = () => ctx.http();

  async function org() {
    const a = await registerOrg(http);
    const me = (await http().get('/auth/me').set(bearer(a.accessToken))).body;
    const call = (method: 'get' | 'post' | 'put' | 'patch' | 'delete') => async (url: string, body?: any, code = method === 'post' ? 201 : 200) => {
      const r = http()[method](url).set(bearer(a.accessToken));
      return (await (body ? r.send(body) : r).expect(code)).body;
    };
    const o = { token: a.accessToken, orgId: a.organizationId, id: me.user.id as string, post: call('post'), put: call('put'), patch: call('patch'), del: call('delete'), get: async (url: string, code = 200) => (await http().get(url).set(bearer(a.accessToken)).expect(code)).body };
    await o.patch('/admin/organization', { gstin: '27AAPFU0939F1ZV' });
    return o;
  }

  it('forecasts cash, ranks payment and deal risk, suggests restocking and finds duplicate bills', async () => {
    const o = await org();
    const customer = await o.post('/books/parties', { kind: 'CUSTOMER', name: 'Slow Payer' });
    const vendor = await o.post('/books/parties', { kind: 'VENDOR', name: 'Paper Co' });
    const line = (ratePaise: number) => [{ description: 'Work', quantity: 1, ratePaise, gstRate: 0 }];
    const inv = await o.post('/books/invoices', { customerId: customer.id, issueDate: date(-40), dueDate: date(-10), lines: line(100000) });
    await o.post(`/books/invoices/${inv.id}/send`);
    const accounts = await o.get('/books/accounts');
    const expense = accounts.find((a: any) => a.type === 'EXPENSE').id;
    for (let i = 0; i < 2; i++) {
      const bill = await o.post('/books/bills', { vendorId: vendor.id, expenseAccountId: expense, issueDate: date(0), dueDate: date(8), lines: line(30000) });
      await o.post(`/books/bills/${bill.id}/approve`);
    }

    const late = await o.get('/insights/late-payments');
    expect(late[0]).toMatchObject({ customer: 'Slow Payer', outstandingPaise: 100000 });
    expect(late[0].why).toContain('10 days overdue');
    const flow = await o.get('/insights/cash-flow?weeks=4');
    expect(flow.weeks).toHaveLength(4);
    expect([flow.weeks[0].inPaise, flow.weeks[1].outPaise, flow.weeks[3].balancePaise]).toEqual([100000, 60000, 40000]);
    expect((await o.get('/insights/anomalies'))[0].kind).toBe('Possible duplicate bill');
    await o.get('/insights/cash-flow?weeks=99', 400);

    const wh = (await o.post('/inventory/warehouses', { code: 'MAIN', name: 'Main' })).id;
    const pen = (await o.post('/inventory/products', { sku: 'PEN', name: 'Pen', costPaise: 100, sellPaise: 200, reorderLevel: 5, reorderQty: 20 })).id;
    await o.post('/inventory/receipts', { warehouseId: wh, lines: [{ productId: pen, qty: 100, unitCostPaise: 100 }] });
    await o.post('/inventory/issues', { warehouseId: wh, lines: [{ productId: pen, qty: 70 }] });
    const restock = (await o.get('/insights/restock'))[0];
    expect(restock).toMatchObject({ sku: 'PEN', onHand: 30, daysLeft: 3 });
    expect(restock.suggestedQty).toBe(275);

    await o.post('/crm/deals', { name: 'Big deal', amountPaise: 500000, stage: 'PROPOSAL' });
    const deal = (await o.get('/insights/deals'))[0];
    expect(deal.likelihood).toBeGreaterThan(0);
    expect(deal.weightedPaise).toBe(Math.round((500000 * deal.likelihood) / 100));
    expect(await o.get('/insights/churn')).toEqual([]);

    // Someone without Books cannot read the money forecasts.
    const roles = await o.get('/admin/roles');
    const email = `${uniq('p')}@test.dev`;
    await o.post('/admin/invitations', { email, roleId: roles.find((r: any) => r.key === 'EMPLOYEE').id, products: ['crm'] });
    const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
    await http().post('/auth/invitations/accept').send({ token, fullName: 'Staff', password: PW }).expect(200);
    const staff = (await http().post('/auth/login').send({ email, password: PW, organizationId: o.orgId }).expect(200)).body.accessToken;
    await http().get('/insights/cash-flow').set(bearer(staff)).expect(403);
    await http().get('/workspace/export').set(bearer(staff)).expect(403);
  });

  it('keeps branches and branding, exports the organization without secrets and announces notifications', async () => {
    const o = await org(), other = await org();
    await o.put('/workspace/branding', { brandColor: '#0f766e' });
    expect((await o.get('/workspace/branding')).brandColor).toBe('#0f766e');
    await o.put('/workspace/branding', { brandColor: 'red;}' }, 400);

    const branch = await o.post('/workspace/branches', { code: 'BLR', name: 'Bengaluru', stateCode: '29' });
    await o.post('/workspace/branches', { code: 'BLR', name: 'Again' }, 409);
    const wh = (await o.post('/inventory/warehouses', { code: 'MAIN', name: 'Main' })).id;
    await o.put(`/workspace/branches/${branch.id}/warehouse/${wh}`);
    expect((await o.get(`/workspace/branches/${branch.id}`)).warehouses).toHaveLength(1);
    await other.get(`/workspace/branches/${branch.id}`, 404);

    await o.post('/admin/api-keys', { name: 'ci', scopes: ['crm.read'] });
    const dump = await o.get('/workspace/export');
    expect(dump.data.InvWarehouse).toHaveLength(1);
    expect(dump.data.Branch).toHaveLength(1);
    expect(JSON.stringify(dump)).not.toMatch(/passwordHash|tokenHash|keyHash|"secret/);
    expect((await other.get('/workspace/export')).data.InvWarehouse).toBeUndefined();

    const seen: string[] = [];
    const sub = ctx.app.get(NotificationService).added.subscribe((e) => seen.push(e.userId));
    await ctx.app.get(NotificationService).notify(o.orgId, [o.id], { title: 'Hello' });
    sub.unsubscribe();
    expect(seen).toEqual([o.id]);
    await http().get('/notifications/stream').expect(401);
  });

  it('quotes in a foreign currency and books it in rupees', async () => {
    const o = await org();
    const account = await o.post('/crm/accounts', { name: 'Overseas Ltd' });
    const deal = await o.post('/crm/deals', { name: 'Export', accountId: account.id, amountPaise: 0 });
    const body = { dealId: deal.id, title: 'Export quote', validUntil: date(10), currency: 'USD', lines: [{ description: 'Licence', quantity: 2, ratePaise: 5000, gstRate: 0 }] };
    await o.post('/crm/quotes', body, 400);
    const q = await o.post('/crm/quotes', { ...body, fxRate: 80 });
    expect(q).toMatchObject({ totalPaise: 10000, currency: 'USD', fxRate: 80 });
    await o.post(`/crm/quotes/${q.id}/send`);
    await o.post(`/crm/quotes/${q.id}/accept`, {});
    expect((await o.get(`/crm/deals/${deal.id}`)).amountPaise).toBe(800000);
    await outbox.processAll();
    const invoice = await o.get(`/books/invoices/${(await o.get(`/crm/quotes/${q.id}`)).invoiceId}`);
    expect(invoice).toMatchObject({ currency: 'USD', totalPaise: 800000, foreignTotal: 10000 });
  });

  it('lets shoppers keep an account and see only their own orders', async () => {
    const o = await org();
    const wh = (await o.post('/inventory/warehouses', { code: 'MAIN', name: 'Main' })).id;
    const mug = (await o.post('/inventory/products', { sku: 'MUG', name: 'Mug', costPaise: 100, sellPaise: 20000 })).id;
    const slug = uniq('shop').toLowerCase();
    await o.put('/commerce/store', { slug, name: 'Mugs', warehouseId: wh, isOpen: true });
    const listing = await o.post('/commerce/listings', { productId: mug });
    const creds = { email: 'ravi@shop.test', password: 'mug-lover-123' };
    const { token } = (await http().post(`/public/shop/${slug}/register`).send(creds).expect(200)).body;
    await http().post(`/public/shop/${slug}/register`).send(creds).expect(409);
    await http().post(`/public/shop/${slug}/login`).send({ ...creds, password: 'wrong-password' }).expect(401);
    const place = (shopperToken?: string) => http().post(`/public/shop/${slug}/orders`).send({ requestId: randomUUID(), customerName: 'Ravi', email: creds.email, phone: '9876543210', address: '12 MG Road, Bengaluru', stateCode: '29', lines: [{ listingId: listing.id, quantity: 1 }], shopperToken }).expect(200);
    await place(token);
    await place(); // placed by someone who only typed the same email address
    const mine = (await http().get(`/public/shop/${slug}/my-orders`).set('x-shopper-token', token).expect(200)).body;
    expect(mine.orders).toHaveLength(1);
    await http().get(`/public/shop/${slug}/my-orders`).set('x-shopper-token', 'nope').expect(401);
    // Signing in again ends the earlier session.
    await http().post(`/public/shop/${slug}/login`).send(creds).expect(200);
    await http().get(`/public/shop/${slug}/my-orders`).set('x-shopper-token', token).expect(401);
  });
});

describe('AI helpers (e2e)', () => {
  // Stands in for Claude only; uploads, permissions and settings are real.
  const model = { configured: true, calls: [] as Params[], text: '', stop: 'end_turn', async create(p: Params) { this.calls.push(p); return { stop_reason: this.stop, content: [{ type: 'text', text: this.text }] } as unknown as Reply; } };
  let app: Awaited<ReturnType<typeof createApp>>['app'];
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(AiModel).useValue(model).compile();
    app = mod.createNestApplication(); configureApp(app); await app.init();
  });
  afterAll(async () => { await app.close(); });
  const http = () => request(app.getHttpServer());

  it('reads a receipt and drafts a ticket reply without using internal notes', async () => {
    const a = await registerOrg(http);
    const send = (url: string) => http().post(url).set(bearer(a.accessToken));
    model.text = JSON.stringify({ merchant: 'Cafe Blue', date: '2026-01-05', total: 412.5, currency: 'inr', gstin: null, category: 'MEALS' });
    const pdf = Buffer.from('%PDF-1.4 receipt');
    const read = (await send('/ai/receipt').attach('file', pdf, 'r.pdf').expect(200)).body;
    expect(read).toMatchObject({ merchant: 'Cafe Blue', date: '2026-01-05', amountMinor: 41250, currency: 'INR', category: 'MEALS' });
    expect((model.calls[0].messages[0].content as any[])[0].type).toBe('document');
    await send('/ai/receipt').attach('file', Buffer.from('not a receipt'), 'r.pdf').expect(400);
    model.stop = 'max_tokens';
    await send('/ai/receipt').attach('file', pdf, 'r.pdf').expect(502);
    model.stop = 'end_turn';

    const ticket = (await send('/desk/tickets').send({ subject: 'Cannot sign in', description: 'It says wrong password', requesterName: 'Asha', requesterEmail: 'asha@cust.test' }).expect(201)).body;
    await send(`/desk/tickets/${ticket.id}/messages`).send({ kind: 'NOTE', body: 'internal: account flagged' }).expect(201);
    model.text = 'Hello Asha, please try resetting your password.';
    expect((await send(`/ai/tickets/${ticket.id}/reply-draft`).expect(200)).body.draft).toBe(model.text);
    expect(JSON.stringify(model.calls.at(-1)!.messages)).not.toContain('internal: account flagged');

    await http().put('/ai/settings').set(bearer(a.accessToken)).send({ enabled: false }).expect(200);
    await send(`/ai/tickets/${ticket.id}/reply-draft`).expect(403);
  });
});
