import { PrismaClient } from '@prisma/client';
import { OutboxService } from '../src/integration/outbox.service';
import { bearer, createApp, registerOrg } from './helpers';

const GSTIN_MH = '27AAPFU0939F1ZV';

describe('Cross-product integration via the outbox (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>; let outbox: OutboxService;
  const raw = new PrismaClient();
  beforeAll(async () => { ctx = await createApp(); outbox = ctx.app.get(OutboxService); });
  afterAll(async () => { await ctx.app.close(); await raw.$disconnect(); });
  const http = () => ctx.http();

  async function org(withGstin = true) {
    const a = await registerOrg(http); const tok = a.accessToken;
    if (withGstin) await http().patch('/admin/organization').set(bearer(tok)).send({ gstin: GSTIN_MH }).expect(200);
    const post = async (url: string, body: any = {}, code = 201) => (await http().post(url).set(bearer(tok)).send(body).expect(code)).body;
    const get = async (url: string) => (await http().get(url).set(bearer(tok)).expect(200)).body;
    return { a, tok, post, get, orgId: a.organizationId };
  }
  type O = Awaited<ReturnType<typeof org>>;
  const pending = (orgId: string, type?: string) => raw.outboxEvent.findMany({ where: { organizationId: orgId, ...(type ? { type } : {}) }, orderBy: { createdAt: 'asc' } });
  const tb = async (o: O) => (await o.get('/books/reports/trial-balance')) as { rows: { code: string; debitPaise: number; creditPaise: number }[]; balanced: boolean };
  const net = (t: Awaited<ReturnType<typeof tb>>, code: string) => { const r = t.rows.find((x) => x.code === code); return r ? r.debitPaise - r.creditPaise : 0; };

  describe('CRM → Books', () => {
    it('a won deal creates a Books customer and a draft invoice, exactly once', async () => {
      const o = await org();
      const acc = await o.post('/crm/accounts', { name: 'Zenith Industries', phone: '9876543210' });
      const deal = await o.post('/crm/deals', { name: 'Annual contract', amountPaise: 1000000, accountId: acc.id, stage: 'PROPOSAL' });
      await o.post(`/crm/deals/${deal.id}/stage`, { stage: 'WON' });
      expect((await o.get('/books/invoices')).total).toBe(0); // asynchronous: nothing yet
      await outbox.processAll();
      const inv = (await o.get('/books/invoices')).items;
      expect(inv).toHaveLength(1);
      expect(inv[0]).toMatchObject({ status: 'DRAFT', subtotalPaise: 1000000, totalPaise: 1180000 }); // 18% GST on top
      const parties = (await o.get('/books/parties?kind=CUSTOMER')).items;
      expect(parties.map((p: any) => p.name)).toEqual(['Zenith Industries']);
      // reprocessing and reopening/re-winning the deal never duplicates
      await o.post(`/crm/deals/${deal.id}/stage`, { stage: 'NEGOTIATION' }).catch(() => null);
      await outbox.processAll(); await outbox.processAll();
      expect((await o.get('/books/invoices')).total).toBe(1);
      expect((await pending(o.orgId, 'crm.deal.won')).every((e) => e.publishedAt)).toBe(true);
      // a second won deal for the same account reuses the Books customer
      const d2 = await o.post('/crm/deals', { name: 'Add-on', amountPaise: 200000, accountId: acc.id, stage: 'PROPOSAL' });
      await o.post(`/crm/deals/${d2.id}/stage`, { stage: 'WON' }); await outbox.processAll();
      expect((await o.get('/books/parties?kind=CUSTOMER')).total).toBe(1);
      expect((await o.get('/books/invoices')).total).toBe(2);
    });

    it('failures retry with backoff, dead-letter, surface to admins, and succeed after the cause is fixed', async () => {
      const o = await org(false); // no GSTIN → invoice cannot be drafted
      const acc = await o.post('/crm/accounts', { name: 'Needs Setup Ltd' });
      const deal = await o.post('/crm/deals', { name: 'D', amountPaise: 500000, accountId: acc.id, stage: 'PROPOSAL' });
      await o.post(`/crm/deals/${deal.id}/stage`, { stage: 'WON' });
      await outbox.processAll();
      const [ev] = await pending(o.orgId, 'crm.deal.won');
      expect(ev.publishedAt).toBeNull(); expect(ev.attempts).toBe(1); expect(ev.lastError).toMatch(/GSTIN/);
      expect(ev.nextAttemptAt.getTime()).toBeGreaterThan(Date.now()); // backing off
      expect((await o.get('/books/parties?kind=CUSTOMER')).total).toBe(0); // the failed attempt rolled back completely
      await outbox.processAll(); expect((await pending(o.orgId, 'crm.deal.won'))[0].attempts).toBe(1); // not retried before it is due
      // fast-forward to the final attempt
      await raw.outboxEvent.update({ where: { id: ev.id }, data: { attempts: 4, nextAttemptAt: new Date() } });
      await outbox.processAll();
      const dead = (await pending(o.orgId, 'crm.deal.won'))[0]; expect(dead.failedAt).not.toBeNull(); expect(dead.attempts).toBe(5);
      const failed = await o.get('/admin/integration-events?status=failed');
      expect(failed.items.map((e: any) => e.id)).toEqual([ev.id]); expect(failed.items[0].lastError).toMatch(/GSTIN/);
      // other tenants cannot see or retry it
      const other = await org();
      expect((await other.get('/admin/integration-events?status=failed')).total).toBe(0);
      expect((await other.post(`/admin/integration-events/${ev.id}/retry`)).retried).toBe(0);
      // fix the cause, retry, and it completes
      await http().patch('/admin/organization').set(bearer(o.tok)).send({ gstin: GSTIN_MH }).expect(200);
      expect((await o.post(`/admin/integration-events/${ev.id}/retry`)).retried).toBe(1);
      await outbox.processAll();
      expect((await o.get('/books/invoices')).total).toBe(1);
      expect((await o.get('/admin/integration-events?status=failed')).total).toBe(0);
      expect((await o.get('/admin/integration-events?status=published')).items.some((e: any) => e.id === ev.id)).toBe(true);
    });

    it('system accounts are added to older charts, relocating when a custom account holds the default code', async () => {
      const o = await org();
      await o.get('/books/accounts'); // creates the chart
      const org_ = o.orgId;
      await raw.$executeRawUnsafe(`DELETE FROM books_accounts WHERE "organizationId" = '${org_}' AND "systemKey" = 'INV_ADJ'`); // simulate a chart from before inventory existed
      await raw.booksAccount.create({ data: { organizationId: org_, code: '5400', name: 'Travel', type: 'EXPENSE' } }); // custom account squatting on the default code
      const wh = (await o.post('/inventory/warehouses', { code: 'W', name: 'W' })).id;
      const prod = (await o.post('/inventory/products', { sku: 'A', name: 'A', costPaise: 500 })).id;
      await o.post('/inventory/receipts', { warehouseId: wh, lines: [{ productId: prod, qty: 4 }] });
      await o.post('/inventory/adjustments', { warehouseId: wh, productId: prod, delta: -1, reason: 'Broken' });
      await outbox.processAll();
      const accts = await raw.booksAccount.findMany({ where: { organizationId: org_, code: { in: ['5400', '5401'] } } });
      expect(accts.map((a) => [a.code, a.systemKey]).sort()).toEqual([['5400', null], ['5401', 'INV_ADJ']]);
      expect(net(await tb(o), '5401')).toBe(500);
      expect((await pending(org_, 'inventory.value')).every((e) => e.publishedAt)).toBe(true);
    });

    it('is skipped for organizations whose Books subscription is inactive', async () => {
      const o = await org();
      await raw.subscription.updateMany({ where: { organizationId: o.orgId, product: { key: 'books' } }, data: { status: 'DEACTIVATED' } });
      const acc = await o.post('/crm/accounts', { name: 'NoBooks Co' });
      const deal = await o.post('/crm/deals', { name: 'D', amountPaise: 100, accountId: acc.id, stage: 'PROPOSAL' });
      await o.post(`/crm/deals/${deal.id}/stage`, { stage: 'WON' }); await outbox.processAll();
      expect((await pending(o.orgId, 'crm.deal.won'))[0].publishedAt).not.toBeNull();
      expect(await raw.booksInvoice.count({ where: { organizationId: o.orgId } })).toBe(0);
    });
  });

  describe('Inventory → Books', () => {
    it('stock movements keep the Books Inventory account equal to the stock valuation; shipments post COGS and draft an invoice', async () => {
      const o = await org();
      const wh = (await o.post('/inventory/warehouses', { code: 'MAIN', name: 'Main' })).id;
      const prod = (await o.post('/inventory/products', { sku: 'WID', name: 'Widget', costPaise: 10000, sellPaise: 15000, hsn: '8471', gstRate: 18 })).id;
      const sup = (await o.post('/inventory/partners', { kind: 'SUPPLIER', name: 'Supplier' })).id;
      const cust = (await o.post('/inventory/partners', { kind: 'CUSTOMER', name: 'Retail Buyer', email: 'buyer@example.com' })).id;

      const po = await o.post('/inventory/purchase-orders', { supplierId: sup, warehouseId: wh, lines: [{ productId: prod, qty: 20, unitCostPaise: 10000 }] });
      await o.post(`/inventory/purchase-orders/${po.id}/place`); await o.post(`/inventory/purchase-orders/${po.id}/receive`, { lines: [{ lineId: po.lines[0].id, qty: 20 }] });
      expect(net(await tb(o), '1300')).toBe(0); // async: not booked yet
      await outbox.processAll();
      let t = await tb(o); expect(net(t, '1300')).toBe(200000); expect(net(t, '2050')).toBe(-200000); // Dr Inventory / Cr GRNI

      const so = await o.post('/inventory/sales-orders', { customerId: cust, warehouseId: wh, lines: [{ productId: prod, qty: 8, unitPricePaise: 15000 }] });
      await o.post(`/inventory/sales-orders/${so.id}/confirm`);
      await o.post(`/inventory/sales-orders/${so.id}/fulfil`, { lines: [{ lineId: so.lines[0].id, qty: 5 }] });
      await o.post(`/inventory/sales-orders/${so.id}/return`, { lines: [{ lineId: so.lines[0].id, qty: 2 }] });
      await o.post('/inventory/adjustments', { warehouseId: wh, productId: prod, delta: -1, reason: 'Damaged' });
      await o.post('/inventory/adjustments', { warehouseId: wh, productId: prod, delta: 3, reason: 'Found in recount' });
      await o.post('/inventory/issues', { warehouseId: wh, lines: [{ productId: prod, qty: 2 }] });
      await o.post(`/inventory/purchase-orders/${po.id}/return`, { lines: [{ lineId: po.lines[0].id, qty: 1 }] });
      await outbox.processAll();

      t = await tb(o); expect(t.balanced).toBe(true);
      const valuation = Number((await o.get('/inventory/reports/valuation')).totalValuePaise);
      expect(valuation).toBe((20 - 5 + 2 - 1 + 3 - 2 - 1) * 10000); // 16 units × ₹100
      expect(net(t, '1300')).toBe(valuation); // the subledger reconciles to the GL
      expect(net(t, '5000')).toBe(5 * 10000 - 2 * 10000); // COGS: shipped 5, 2 came back
      expect(net(t, '5400')).toBe(1 * 10000 - 3 * 10000 + 2 * 10000); // adjustments: −1 loss, +3 gain, direct issue 2 → loss
      expect(net(t, '2050')).toBe(-(200000 - 10000)); // GRNI after returning 1 to the supplier

      const invs = (await o.get('/books/invoices')).items;
      expect(invs).toHaveLength(1);
      expect(invs[0]).toMatchObject({ status: 'DRAFT', subtotalPaise: 5 * 15000 });
      const detail = await o.get(`/books/invoices/${invs[0].id}`);
      expect(detail.lines[0]).toMatchObject({ description: 'WID – Widget', hsn: '8471', gstRate: 18 });
      expect((await o.get('/books/parties?kind=CUSTOMER')).items.map((p: any) => p.name)).toEqual(['Retail Buyer']);

      // idempotent: dispatching again changes nothing
      const before = (await o.get('/books/reports/trial-balance')).rows.length; await outbox.processAll();
      expect(await raw.booksJournalEntry.count({ where: { organizationId: o.orgId, source: 'INVENTORY' } })).toBe(7);
      expect((await o.get('/books/reports/trial-balance')).rows.length).toBe(before);
      // a second shipment re-uses the Books customer and creates a second draft
      await o.post(`/inventory/sales-orders/${so.id}/fulfil`, { lines: [{ lineId: so.lines[0].id, qty: 3 }] }); await outbox.processAll();
      expect((await o.get('/books/invoices')).total).toBe(2); expect((await o.get('/books/parties?kind=CUSTOMER')).total).toBe(1);
    });

    it('a failed Books posting never blocks or rolls back the inventory operation, and recovers on retry', async () => {
      const o = await org(false); // shipment invoice needs GSTIN
      const wh = (await o.post('/inventory/warehouses', { code: 'W', name: 'W' })).id;
      const prod = (await o.post('/inventory/products', { sku: 'P', name: 'P', costPaise: 1000 })).id;
      const cust = (await o.post('/inventory/partners', { kind: 'CUSTOMER', name: 'C' })).id;
      await o.post('/inventory/receipts', { warehouseId: wh, lines: [{ productId: prod, qty: 5 }] });
      const so = await o.post('/inventory/sales-orders', { customerId: cust, warehouseId: wh, lines: [{ productId: prod, qty: 2, unitPricePaise: 2000 }] });
      await o.post(`/inventory/sales-orders/${so.id}/confirm`); await o.post(`/inventory/sales-orders/${so.id}/fulfil`, { lines: [{ lineId: so.lines[0].id, qty: 2 }] });
      await outbox.processAll();
      const ship = (await pending(o.orgId, 'inventory.so.shipped'))[0];
      expect(ship.publishedAt).toBeNull(); expect(ship.lastError).toMatch(/GSTIN/);
      expect(Number((await o.get('/inventory/reports/valuation')).totalValuePaise)).toBe(3000); // stock side is intact
      expect(await raw.booksJournalEntry.count({ where: { organizationId: o.orgId, source: 'INVENTORY', memo: { contains: 'Cost of goods' } } })).toBe(0); // COGS rolled back with the invoice
      await http().patch('/admin/organization').set(bearer(o.tok)).send({ gstin: GSTIN_MH }).expect(200);
      await o.post(`/admin/integration-events/${ship.id}/retry`); await outbox.processAll();
      expect((await o.get('/books/invoices')).total).toBe(1);
      expect(net(await tb(o), '5000')).toBe(2000);
    });
  });
});
