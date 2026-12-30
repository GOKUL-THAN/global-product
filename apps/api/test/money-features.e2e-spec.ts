import { randomUUID } from 'crypto';
import { RecurringService } from '../src/books/recurring';
import { BillingService } from '../src/billing/billing';
import { monthlyDepreciation } from '../src/books/assets';
import { parseMt940, parseOfx, toPaise } from '../src/books/statement-parsers';
import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

const today = new Date().toISOString().slice(0, 10);

describe('statement parsers', () => {
  it('reads amounts exactly', () => {
    expect([toPaise('-1234.5'), toPaise('99,05'), toPaise('12'), toPaise('abc')]).toEqual([-123450, 9905, 1200, null]);
  });
  it('reads OFX', () => {
    expect(parseOfx('<OFX><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260105120000<TRNAMT>-250.75<FITID>A1<NAME>Stationery</STMTTRN></OFX>'))
      .toEqual([{ date: '2026-01-05', description: 'Stationery', amountPaise: -25075, reference: 'A1' }]);
  });
  it('reads MT940, including reversals', () => {
    const rows = parseMt940(':20:X\n:61:2601050105C1000,00NTRFREF1\n:86:Payment from Ravi\n:61:260106D20,50NCHGNONREF\n:86:Charges');
    expect(rows).toEqual([
      { date: '2026-01-05', description: 'Payment from Ravi', amountPaise: 100000, reference: 'REF1' },
      { date: '2026-01-06', description: 'Charges', amountPaise: -2050 },
    ]);
  });
  it('never depreciates below salvage', () => {
    const a = { costPaise: 1000n, salvagePaise: 100n, accumulatedPaise: 0n, method: 'STRAIGHT_LINE', usefulLifeMonths: 7, annualRatePct: null };
    let total = 0n;
    for (let i = 0; i < 12; i++) total += monthlyDepreciation({ ...a, accumulatedPaise: total });
    expect(total).toBe(900n);
  });
});

describe('Money features (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });
  const http = () => ctx.http();

  const client = (token: string, orgId: string, id: string) => ({
    token, orgId, id,
    post: async (url: string, body: any = {}, code = 201) => (await http().post(url).set(bearer(token)).send(body).expect(code)).body,
    put: async (url: string, body: any, code = 200) => (await http().put(url).set(bearer(token)).send(body).expect(code)).body,
    patch: async (url: string, body: any, code = 200) => (await http().patch(url).set(bearer(token)).send(body).expect(code)).body,
    get: async (url: string, code = 200) => (await http().get(url).set(bearer(token)).expect(code)).body,
  });
  type C = ReturnType<typeof client>;
  async function org() {
    const a = await registerOrg(http);
    const me = (await http().get('/auth/me').set(bearer(a.accessToken))).body;
    const o = client(a.accessToken, a.organizationId, me.user.id);
    await o.patch('/admin/organization', { gstin: '27AAPFU0939F1ZV' });
    return o;
  }
  async function member(owner: C, role: string, products: string[]) {
    const roles = await owner.get('/admin/roles');
    const email = `${uniq('p')}@test.dev`;
    await owner.post('/admin/invitations', { email, roleId: roles.find((r: any) => r.key === role).id, products });
    const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
    await http().post('/auth/invitations/accept').send({ token, fullName: `${role} user`, password: PW }).expect(200);
    const l = await http().post('/auth/login').send({ email, password: PW, organizationId: owner.orgId }).expect(200);
    const me = (await http().get('/auth/me').set(bearer(l.body.accessToken))).body;
    return client(l.body.accessToken, owner.orgId, me.user.id);
  }
  const accounts = async (o: C) => { const list = await o.get('/books/accounts'); return (code: string) => list.find((a: any) => a.code === code).id as string; };
  const line = (ratePaise: number, gstRate = 0) => [{ description: 'Service', quantity: 1, ratePaise, gstRate }];
  const balance = async (o: C, accountId: string) => {
    const j = await o.get('/books/journal?pageSize=100');
    return j.items.flatMap((e: any) => e.lines).filter((l: any) => l.accountId === accountId).reduce((n: number, l: any) => n + l.debitPaise - l.creditPaise, 0);
  };

  it('raises recurring invoices once per date', async () => {
    const o = await org();
    const customer = await o.post('/books/parties', { kind: 'CUSTOMER', name: 'Retainer Ltd' });
    const start = new Date(Date.now() - 40 * 86400e3).toISOString().slice(0, 10);
    await o.post('/books/recurring', { kind: 'invoice', name: 'Retainer', interval: 'MONTHLY', startDate: start, partyId: customer.id, autoIssue: true, lines: line(500000, 18) });
    const svc = ctx.app.get(RecurringService);
    const [a, b] = await Promise.all([svc.runDue(o.orgId), svc.runDue(o.orgId)]);
    expect(a.created + b.created).toBe(2);
    const inv = await o.get('/books/invoices');
    expect(inv.total).toBe(2);
    expect(inv.items.every((i: any) => i.status === 'SENT' && i.totalPaise === 590000)).toBe(true);
    expect((await o.post('/books/recurring/run', {}, 200)).created).toBe(0);
  });

  it('splits TDS out of a payment', async () => {
    const o = await org(); const acc = await accounts(o);
    const customer = await o.post('/books/parties', { kind: 'CUSTOMER', name: 'TDS Co' });
    const inv = await o.post('/books/invoices', { customerId: customer.id, issueDate: today, dueDate: today, lines: line(100000) });
    await o.post(`/books/invoices/${inv.id}/send`, {}, 201);
    await o.post('/books/payments', { kind: 'RECEIVED', documentId: inv.id, amountPaise: 100000, tdsPaise: 10000, date: today, accountId: acc('1010') });
    expect((await o.get(`/books/invoices/${inv.id}`)).status).toBe('PAID');
    expect(await balance(o, acc('1010'))).toBe(90000);
    const fresh = await accounts(o);
    expect(await balance(o, fresh('1400'))).toBe(10000);
    expect(await balance(o, fresh('1100'))).toBe(0);
  });

  it('books a foreign invoice in rupees and posts the exchange difference', async () => {
    const o = await org(); const acc = await accounts(o);
    const customer = await o.post('/books/parties', { kind: 'CUSTOMER', name: 'US Client' });
    const inv = await o.post('/books/invoices', { customerId: customer.id, issueDate: today, dueDate: today, currency: 'USD', fxRate: 80, lines: line(10000) });
    expect(inv.totalPaise).toBe(800000);
    await o.post(`/books/invoices/${inv.id}/send`, {}, 201);
    await o.post('/books/payments', { kind: 'RECEIVED', documentId: inv.id, amountPaise: 5, date: today, accountId: acc('1010') }, 400);
    await o.post('/books/payments', { kind: 'RECEIVED', documentId: inv.id, foreignAmount: 4000, fxRate: 82, date: today, accountId: acc('1010') });
    await o.post('/books/payments', { kind: 'RECEIVED', documentId: inv.id, foreignAmount: 6001, fxRate: 79, date: today, accountId: acc('1010') }, 409);
    await o.post('/books/payments', { kind: 'RECEIVED', documentId: inv.id, foreignAmount: 6000, fxRate: 79, date: today, accountId: acc('1010') });
    expect((await o.get(`/books/invoices/${inv.id}`)).status).toBe('PAID');
    expect(await balance(o, acc('1010'))).toBe(4000 * 82 + 6000 * 79);
    const fresh = await accounts(o);
    expect(await balance(o, fresh('1100'))).toBe(0);
    expect(await balance(o, fresh('4300'))).toBe(-(4000 * 2 - 6000 * 1));
  });

  it('depreciates and disposes of an asset', async () => {
    const o = await org(); const acc = await accounts(o);
    const month = today.slice(0, 7);
    const asset = await o.post('/books/assets', { name: 'Laptop', costPaise: 6000000, method: 'STRAIGHT_LINE', usefulLifeMonths: 36, acquiredOn: today, paidFromId: acc('1010') });
    expect((await o.post('/books/assets/depreciate', { month }, 200)).totalPaise).toBe(166666);
    expect((await o.post('/books/assets/depreciate', { month }, 200)).assets).toBe(0);
    const gone = await o.post(`/books/assets/${asset.id}/dispose`, { date: today, proceedsPaise: 5000000, receivedInId: acc('1010') }, 200);
    expect(gone.gainPaise).toBe(5000000 - (6000000 - 166666));
    const fresh = await accounts(o);
    expect([await balance(o, fresh('1500')), await balance(o, fresh('1590'))]).toEqual([0, 0]);
  });

  it('imports an OFX statement', async () => {
    const o = await org(); const acc = await accounts(o);
    const content = `<OFX><STMTTRN><DTPOSTED>${today.replace(/-/g, '')}<TRNAMT>100.00<FITID>F1<NAME>Deposit</STMTTRN></OFX>`;
    expect((await o.post('/books/bank/import-file', { accountId: acc('1010'), format: 'ofx', content })).added).toBe(1);
    await o.post('/books/bank/import-file', { accountId: acc('1010'), format: 'ofx', content: 'nothing to see here' }, 400);
  });

  it('keeps CRM records private when asked, and routes leads by territory', async () => {
    const o = await org();
    const rep = await member(o, 'SALES_EXECUTIVE', ['crm']);
    const mine = await rep.post('/crm/leads', { firstName: 'Own', lastName: 'Lead' });
    const boss = await o.post('/crm/leads', { firstName: 'Boss', lastName: 'Lead' });
    expect((await rep.get('/crm/leads')).total).toBe(2);
    await rep.put('/crm/settings', { privateRecords: true }, 403);
    await o.put('/crm/settings', { privateRecords: true });
    expect((await rep.get('/crm/leads')).items.map((l: any) => l.id)).toEqual([mine.id]);
    await rep.get(`/crm/leads/${boss.id}`, 404);
    await rep.patch(`/crm/leads/${boss.id}`, { firstName: 'Hack' }, 404);
    expect((await rep.get('/crm/dashboard')).leads).toBe(1);
    expect((await o.get('/crm/leads')).total).toBe(2);
    await o.post('/crm/territories', { name: 'South', stateCodes: ['29'], ownerId: rep.id });
    expect((await o.post('/crm/leads', { firstName: 'South', lastName: 'Lead', stateCode: '29' })).ownerId).toBe(rep.id);
  });

  it('turns an accepted quote into one sales order', async () => {
    const o = await org();
    const wh = await o.post('/inventory/warehouses', { code: 'MAIN', name: 'Main' });
    const product = await o.post('/inventory/products', { sku: 'P1', name: 'Widget', sellPaise: 1000 });
    const deal = await o.post('/crm/deals', { name: 'Widgets', amountPaise: 5000 });
    const q = await o.post('/crm/quotes', { dealId: deal.id, title: 'Widgets', validUntil: today, lines: [{ description: 'Widget', quantity: 5, ratePaise: 1000, gstRate: 18 }] });
    const body = { warehouseId: wh.id, lines: [{ quoteLineId: q.lines[0].id, productId: product.id }] };
    await o.post(`/crm/quotes/${q.id}/sales-order`, body, 400);
    await o.post(`/crm/quotes/${q.id}/send`, {}, 201);
    await o.post(`/crm/quotes/${q.id}/accept`, {}, 201);
    expect((await o.post(`/crm/quotes/${q.id}/sales-order`, body)).number).toMatch(/^SO-/);
    await o.post(`/crm/quotes/${q.id}/sales-order`, body, 409);
  });

  it('applies coupons, usage and proration to subscription invoices, and offers a customer link', async () => {
    const o = await org(); const billing = ctx.app.get(BillingService);
    const customer = await o.post('/books/parties', { kind: 'CUSTOMER', name: 'Sub Co' });
    const plan = await o.post('/billing/plans', { code: 'PRO', name: 'Pro', amountPaise: 100000, gstRate: 0, interval: 'MONTHLY', usageUnit: 'GB', usagePricePaise: 500 });
    await o.post('/billing/coupons', { code: 'HALF', percent: 50, cycles: 1 });
    await o.post('/billing/subscriptions', { customerId: customer.id, planId: plan.id, startDate: today, couponCode: 'NOPE' }, 400);
    const sub = await o.post('/billing/subscriptions', { customerId: customer.id, planId: plan.id, startDate: today, couponCode: 'HALF', autoIssue: true });
    await o.post(`/billing/subscriptions/${sub.id}/usage`, { quantity: 10 });
    expect((await billing.runDue(o.orgId)).invoices).toBe(1);
    const first = (await o.get(`/billing/subscriptions/${sub.id}`)).charges[0];
    expect(first.amountPaise).toBe(50000 + 5000);
    const changed = await o.patch(`/billing/subscriptions/${sub.id}`, { quantity: 2, prorate: true });
    expect(changed.adjustmentPaise).toBeGreaterThan(90000);

    const { token } = await o.post(`/billing/subscriptions/${sub.id}/portal-link`, {}, 200);
    const view = (await http().get(`/public/subscriptions/${token}`).expect(200)).body;
    expect([view.plan, view.invoices.length, view.cancelRequested]).toEqual(['Pro', 1, false]);
    await http().post(`/public/subscriptions/${token}/cancel-request`).expect(200);
    expect((await http().get(`/public/subscriptions/${token}`)).body.cancelRequested).toBe(true);
    await http().get('/public/subscriptions/nope').expect(404);
  });

  it('charges shipping, applies discounts, respects stock and takes returns in the shop', async () => {
    const o = await org();
    const wh = await o.post('/inventory/warehouses', { code: 'MAIN', name: 'Main' });
    const mug = await o.post('/inventory/products', { sku: 'MUG', name: 'Mug', sellPaise: 20000, gstRate: 12 });
    await o.post('/inventory/receipts', { warehouseId: wh.id, lines: [{ productId: mug.id, qty: 5, unitCostPaise: 8000 }] });
    const slug = uniq('shop').toLowerCase();
    await o.put('/commerce/store', { slug, name: 'Mugs', warehouseId: wh.id, isOpen: true, shippingPaise: 5000, requireStock: true });
    const listing = await o.post('/commerce/listings', { productId: mug.id });
    await o.post('/commerce/coupons', { code: 'TEN', percent: 10, maxUses: 1 });
    const place = (quantity: number, couponCode: string | undefined, code = 200) => http().post(`/public/shop/${slug}/orders`)
      .send({ requestId: randomUUID(), customerName: 'Ravi', email: `${uniq('r')}@shop.test`, phone: '9876543210', address: '12 MG Road, Bengaluru', stateCode: '29', couponCode, lines: [{ listingId: listing.id, quantity }] }).expect(code);
    await place(6, undefined, 409);
    const order = (await place(2, 'ten')).body;
    expect(order.totalPaise).toBe(36000 + 4320 + 5000);
    await place(1, 'TEN', 400);

    const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    await http().post(`/commerce/listings/${listing.id}/image`).set(bearer(o.token)).attach('file', png, 'mug.png').expect(201);
    const img = await http().get(`/public/shop/${slug}/images/${listing.id}`).expect(200);
    expect(img.headers['content-type']).toContain('image/png');
    expect(img.headers['cross-origin-resource-policy']).toBe('cross-origin');

    await http().post(`/public/orders/${order.token}/return`).send({ reason: 'Arrived broken' }).expect(409);
    const id = (await o.get('/commerce/orders'))[0].id;
    const { salesOrderId } = await o.post(`/commerce/orders/${id}/decision`, { action: 'accept' }, 200);
    // The two ordered mugs are now promised: only three of the five can still be sold.
    await place(4, undefined, 409);
    const so = await o.get(`/inventory/sales-orders/${salesOrderId}`);
    await o.post(`/inventory/sales-orders/${salesOrderId}/fulfil`, { lines: so.lines.map((l: any) => ({ lineId: l.id, qty: l.qty })) }, 201);
    await http().post(`/public/orders/${order.token}/return`).send({ reason: 'Arrived broken' }).expect(200);
    await o.post(`/commerce/orders/${id}/return`, { action: 'approve' }, 200);
    expect((await http().get(`/public/orders/${order.token}`)).body.returnStatus).toBe('APPROVED');
  });
});
