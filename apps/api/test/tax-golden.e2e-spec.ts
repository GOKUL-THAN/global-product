/**
 * Golden amounts for every path that computes GST. The snapshot was captured on the code as it stood before the tax
 * engine and must never be updated to make a change pass: stored headers, lines, journals and GST returns are compared.
 */
import { randomUUID } from 'crypto';
import { PrismaClient } from '@prisma/client';
import { OutboxService } from '../src/integration/outbox.service';
import { bearer, createApp, registerOrg, uniq } from './helpers';

const today = new Date().toISOString().slice(0, 10);
const later = new Date(Date.now() + 14 * 86400e3).toISOString().slice(0, 10);

describe('GST golden amounts on every path', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>; let outbox: OutboxService;
  const raw = new PrismaClient();
  beforeAll(async () => { ctx = await createApp(); outbox = ctx.app.get(OutboxService); });
  afterAll(async () => { await ctx.app.close(); await raw.$disconnect(); });
  const http = () => ctx.http();

  async function org() {
    const a = await registerOrg(http); const tok = a.accessToken;
    await http().patch('/admin/organization').set(bearer(tok)).send({ gstin: '27AAPFU0939F1ZV' }).expect(200);
    const post = async (url: string, body: any = {}, code = 201) => (await http().post(url).set(bearer(tok)).send(body).expect(code)).body;
    const get = async (url: string) => (await http().get(url).set(bearer(tok)).expect(200)).body;
    return { tok, post, get, id: a.organizationId };
  }
  type O = Awaited<ReturnType<typeof org>>;

  const HEAD = ['subtotalPaise', 'cgstPaise', 'sgstPaise', 'igstPaise', 'cessPaise', 'totalPaise', 'foreignTotal', 'taxPaise', 'discountPaise', 'shippingPaise'];
  const LINE = ['quantity', 'ratePaise', 'gstRate', 'cessRate', 'taxablePaise', 'taxPaise', 'cessPaise'];
  const pick = (r: any, keys: string[]) => Object.fromEntries(keys.filter((k) => r[k] !== undefined && r[k] !== null).map((k) => [k, String(r[k])]));
  const sorted = <T>(rows: T[]) => [...rows].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  const doc = (r: any) => ({ ...pick(r, HEAD), placeOfSupply: r.placeOfSupply ?? undefined, lines: sorted((r.lines ?? []).map((l: any) => pick(l, LINE))) });

  /** Every stored document and journal of one organization. */
  async function stored(o: O) {
    const where = { organizationId: o.id };
    const [invoices, bills, notes, quotes, orders, journals] = await Promise.all([
      raw.booksInvoice.findMany({ where, include: { lines: true } }),
      raw.booksBill.findMany({ where, include: { lines: true } }),
      raw.booksNote.findMany({ where, include: { lines: true } }),
      raw.crmQuote.findMany({ where, include: { lines: true } }),
      raw.comOrder.findMany({ where }),
      raw.booksJournalEntry.findMany({ where, include: { lines: { include: { account: { select: { code: true } } } } } }),
    ]);
    return {
      invoices: sorted(invoices.map(doc)), bills: sorted(bills.map(doc)), notes: sorted(notes.map(doc)), quotes: sorted(quotes.map(doc)),
      orders: sorted(orders.map((x) => pick(x, HEAD))),
      journals: sorted(journals.map((j) => ({ source: j.source, lines: sorted(j.lines.map((l) => `${l.account.code} ${l.debitPaise} ${l.creditPaise}`)) }))),
    };
  }

  const line = (ratePaise: number, gstRate: number, extra: object = {}) => ({ description: 'Item', quantity: 1, ratePaise, gstRate, ...extra });

  it('invoices, bills, reverse charge, foreign currency, notes and GST returns', async () => {
    const o = await org();
    const home = (await o.post('/books/parties', { kind: 'CUSTOMER', name: 'Home', stateCode: '27' })).id;
    const away = (await o.post('/books/parties', { kind: 'CUSTOMER', name: 'Away', stateCode: '29' })).id;
    const vendor = (await o.post('/books/parties', { kind: 'VENDOR', name: 'Vendor', stateCode: '27' })).id;
    const expense = ((await o.get('/books/accounts')) as any[]).find((a) => a.code === '5100').id;
    const lines = [line(1005, 18), line(1005, 18), line(33333, 18, { quantity: 2.555 }), line(123457, 28, { quantity: 3, cessRate: 12 }), line(5000, 0), line(999, 5), line(77777, 12)];
    const dates = { issueDate: today, dueDate: later };
    const invoice = async (customerId: string, extra: object = {}) => {
      const d = await o.post('/books/invoices', { customerId, ...dates, lines, ...extra });
      await o.post(`/books/invoices/${d.id}/send`);
      return d.id as string;
    };
    const inv = await invoice(home);
    await invoice(away);
    await invoice(away, { currency: 'USD', fxRate: 83.123456, lines: [line(1999, 18, { quantity: 1.5 }), line(101, 5)] });
    const bill = async (extra: object = {}) => {
      const d = await o.post('/books/bills', { vendorId: vendor, expenseAccountId: expense, ...dates, lines, ...extra });
      await o.post(`/books/bills/${d.id}/approve`);
      return d.id as string;
    };
    const b = await bill();
    await bill({ reverseCharge: true, placeOfSupply: '29' });
    // A draft edited without new lines is recomputed from the stored ones.
    const draft = await o.post('/books/invoices', { customerId: home, ...dates, lines });
    await http().patch(`/books/invoices/${draft.id}`).set(bearer(o.tok)).send({ placeOfSupply: '29' }).expect(200);
    await o.post('/books/credit-notes', { documentId: inv, date: today, reason: 'Part returned', lines: [line(1005, 18), line(3333, 28, { cessRate: 12 })] });
    await o.post('/books/debit-notes', { documentId: b, date: today, reason: 'Part returned', lines: [line(1005, 18), line(777, 5)] });
    expect(await stored(o)).toMatchSnapshot('documents');

    const { from: _f, to: _t, ...gstr3b } = await o.get(`/books/reports/gstr3b?from=${today}&to=${today}`);
    expect(gstr3b).toMatchSnapshot('gstr3b');
    const csv = (await http().get(`/books/reports/gstr1.csv?from=${today}&to=${today}`).set(bearer(o.tok)).expect(200)).text;
    expect(sorted(csv.split(/\r?\n/).map((r) => r.replace(today, 'DATE').replace(/INV-\d+/, 'INV')))).toMatchSnapshot('gstr1');
    const summary = await o.get(`/books/reports/gst-summary?from=${today}&to=${today}`);
    expect({ output: summary.output, input: summary.input }).toMatchSnapshot('gst summary');
  });

  it('purchase-order bills, quotes, subscriptions, shop orders, shipments and time billing', async () => {
    const o = await org();
    // bill from a purchase order
    const wh = (await o.post('/inventory/warehouses', { code: 'MAIN', name: 'Main' })).id;
    const mug = (await o.post('/inventory/products', { sku: 'MUG', name: 'Mug', sellPaise: 20333, gstRate: 12 })).id;
    const sup = (await o.post('/inventory/partners', { kind: 'SUPPLIER', name: 'Supplier' })).id;
    const po = await o.post('/inventory/purchase-orders', { supplierId: sup, warehouseId: wh, lines: [{ productId: mug, qty: 7, unitCostPaise: 8333 }] });
    await o.post(`/inventory/purchase-orders/${po.id}/place`);
    await o.post(`/inventory/purchase-orders/${po.id}/receive`, { lines: [{ lineId: po.lines[0].id, qty: 7 }] });
    await o.post('/books/bills/from-po', { purchaseOrderId: po.id, issueDate: today, dueDate: later });
    // foreign quote, accepted and invoiced
    const account = (await o.post('/crm/accounts', { name: 'Zenith' })).id;
    const deal = (await o.post('/crm/deals', { name: 'Deal', amountPaise: 1, accountId: account, stage: 'PROPOSAL' })).id;
    const quote = await o.post('/crm/quotes', { dealId: deal, title: 'Support', validUntil: later, stateCode: '29', currency: 'USD', fxRate: 83.5551, lines: [line(1005, 18, { quantity: 3 }), line(33333, 5, { quantity: 1.333 })] });
    await o.post(`/crm/quotes/${quote.id}/duplicate`);
    await o.post(`/crm/quotes/${quote.id}/send`);
    await o.post(`/crm/quotes/${quote.id}/accept`);
    await outbox.processAll();
    // subscription
    const customer = (await o.post('/books/parties', { kind: 'CUSTOMER', name: 'Sub', stateCode: '27' })).id;
    const plan = (await o.post('/billing/plans', { code: 'PRO', name: 'Pro plan', amountPaise: 33333, gstRate: 18, interval: 'MONTHLY' })).id;
    await o.post('/billing/subscriptions', { customerId: customer, planId: plan, startDate: today, quantity: 3 });
    await o.post('/billing/run', {}, 200);
    // shop checkout with a discount, then the shipment bill
    const slug = uniq('gold').toLowerCase().slice(0, 30);
    await http().put('/commerce/store').set(bearer(o.tok)).send({ slug, name: 'Shop', warehouseId: wh, isOpen: true }).expect(200);
    const listing = (await o.post('/commerce/listings', { productId: mug })).id;
    await o.post('/commerce/coupons', { code: 'OFF7', percent: 7 });
    await http().post(`/public/shop/${slug}/orders`).send({ requestId: randomUUID(), customerName: 'Ravi', email: 'ravi@shop.test', phone: '9876543210', address: '12 MG Road, Bengaluru', stateCode: '29', couponCode: 'OFF7', lines: [{ listingId: listing, quantity: 3 }] }).expect(200);
    const [order] = await o.get('/commerce/orders');
    await o.post(`/commerce/orders/${order.id}/decision`, { action: 'accept' }, 200);
    const so = await raw.invSalesOrder.findFirstOrThrow({ where: { organizationId: o.id }, include: { lines: true } });
    await o.post(`/inventory/sales-orders/${so.id}/fulfil`, { lines: [{ lineId: so.lines[0].id, qty: 3 }] });
    // time billing, as Projects publishes it
    await raw.outboxEvent.create({ data: { organizationId: o.id, type: 'projects.time.billed', payload: { batchId: randomUUID(), batchNumber: 'TB-1', projectId: randomUUID(), projectCode: 'PRJ', projectName: 'Project', clientName: 'Client', lines: [{ description: 'Work', minutes: 100, ratePaise: 123457 }] } } });
    await outbox.processAll();
    const all = await stored(o);
    expect(all.invoices).toHaveLength(4);
    expect(all).toMatchSnapshot('documents');
  });
});
