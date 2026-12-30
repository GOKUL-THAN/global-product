import { OutboxService } from '../src/integration/outbox.service';
import { bearer, createApp, registerOrg } from './helpers';

const ymd = (n: number) => new Date(Date.now() + n * 86400e3).toISOString().slice(0, 10);

describe('Quote → invoice → sales order → shipment (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>; let outbox: OutboxService;
  beforeAll(async () => { ctx = await createApp(); outbox = ctx.app.get(OutboxService); });
  afterAll(async () => { await ctx.app.close(); });

  async function quotedOrder() {
    const tok = (await registerOrg(() => ctx.http())).accessToken;
    await ctx.http().patch('/admin/organization').set(bearer(tok)).send({ gstin: '27AAPFU0939F1ZV' }).expect(200);
    const post = async (url: string, body: object = {}) => {
      const r = await ctx.http().post(url).set(bearer(tok)).send(body);
      if (r.status >= 300) throw new Error(`${url} → ${r.status} ${JSON.stringify(r.body)}`);
      return r.body;
    };
    const get = async (url: string) => (await ctx.http().get(url).set(bearer(tok)).expect(200)).body;
    const account = await post('/crm/accounts', { name: 'Zenith Industries' });
    const deal = await post('/crm/deals', { name: 'Pump supply', amountPaise: 1, accountId: account.id, stage: 'PROPOSAL' });
    const quote = await post('/crm/quotes', { dealId: deal.id, title: 'Pumps', validUntil: ymd(14), lines: [{ description: 'Pump', quantity: 2, ratePaise: 500000, gstRate: 18 }] });
    await post(`/crm/quotes/${quote.id}/send`);
    await post(`/crm/quotes/${quote.id}/accept`);
    const warehouse = await post('/inventory/warehouses', { code: 'W1', name: 'Main' });
    const product = await post('/inventory/products', { sku: 'PUMP', name: 'Pump', costPaise: 300000 });
    await post('/inventory/receipts', { warehouseId: warehouse.id, lines: [{ productId: product.id, qty: 5 }] });
    const ship = async () => {
      const made = await post(`/crm/quotes/${quote.id}/sales-order`, { warehouseId: warehouse.id, lines: [{ quoteLineId: quote.lines[0].id, productId: product.id }] });
      const order = await get(`/inventory/sales-orders/${made.salesOrderId}`);
      for (const qty of [1, 1]) await post(`/inventory/sales-orders/${order.id}/fulfil`, { lines: [{ lineId: order.lines[0].id, qty }] });
    };
    const invoices = async () => (await get('/books/invoices')).items as { id: string; totalPaise: number }[];
    return { post, get, ship, invoices };
  }

  it('bills the accepted quote once, however many shipments follow, and still books cost of goods', async () => {
    const o = await quotedOrder();
    await outbox.processAll();
    await o.ship();
    await outbox.processAll();
    expect(await o.invoices()).toMatchObject([{ totalPaise: 1180000 }]);
    const tb = await o.get('/books/reports/trial-balance');
    const cogs = tb.rows.filter((r: any) => r.type === 'EXPENSE').reduce((s: number, r: any) => s + r.debitPaise, 0);
    expect(cogs).toBe(600000);
  });

  it('bills once when the order is shipped before the acceptance has been processed', async () => {
    const o = await quotedOrder();
    await o.ship(); // nothing has been dispatched yet: the events are processed in the order they were raised
    await outbox.processAll();
    expect(await o.invoices()).toHaveLength(1);
  });

  it('bills the shipment if the quote invoice was voided', async () => {
    const o = await quotedOrder();
    await outbox.processAll();
    const [first] = await o.invoices();
    await o.post(`/books/invoices/${first.id}/send`);
    await o.post(`/books/invoices/${first.id}/void`);
    await o.ship();
    await outbox.processAll();
    expect((await o.invoices()).length).toBeGreaterThan(1);
  });
});
