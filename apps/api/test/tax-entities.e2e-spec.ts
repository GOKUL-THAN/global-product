import { OutboxService } from '../src/integration/outbox.service';
import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

const today = new Date().toISOString().slice(0, 10);
const later = new Date(Date.now() + 14 * 86400e3).toISOString().slice(0, 10);

describe('Legal entities, exchange rates and VAT / sales tax (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>; let outbox: OutboxService;
  beforeAll(async () => { ctx = await createApp(); outbox = ctx.app.get(OutboxService); });
  afterAll(async () => { await ctx.app.close(); });
  const http = () => ctx.http();

  const client = (token: string) => ({
    token,
    post: async (url: string, body: any = {}, code = 201) => (await http().post(url).set(bearer(token)).send(body).expect(code)).body,
    put: async (url: string, body: any, code = 200) => (await http().put(url).set(bearer(token)).send(body).expect(code)).body,
    patch: async (url: string, body: any, code = 200) => (await http().patch(url).set(bearer(token)).send(body).expect(code)).body,
    del: async (url: string, code = 200) => (await http().delete(url).set(bearer(token)).expect(code)).body,
    get: async (url: string, code = 200) => (await http().get(url).set(bearer(token)).expect(code)).body,
  });
  type C = ReturnType<typeof client>;
  async function org() {
    const a = await registerOrg(http);
    return { ...client(a.accessToken), id: a.organizationId };
  }
  const company = { name: 'Acme Ltd', country: 'GB', taxRegime: 'VAT', baseCurrency: 'GBP', taxNumber: 'GB123456789' };
  async function vatOrg(regime = 'VAT') {
    const o = await org();
    await o.put('/books/entity', { ...company, taxRegime: regime });
    await o.post('/books/tax-codes', { code: 'STD', name: 'Standard', rateBps: 2000, effectiveFrom: '2020-01-01' });
    await o.post('/books/tax-codes', { code: 'TWO', name: 'State and city', rateBps: 875, effectiveFrom: '2020-01-01', components: [{ name: 'State', rateBps: 625 }, { name: 'City', rateBps: 250 }] });
    const customer = (await o.post('/books/parties', { kind: 'CUSTOMER', name: 'Buyer' })).id;
    const vendor = (await o.post('/books/parties', { kind: 'VENDOR', name: 'Seller' })).id;
    const accounts = (await o.get('/books/accounts')) as any[];
    const expense = accounts.find((a) => a.code === '5100').id, bank = accounts.find((a) => a.systemKey === 'BANK').id;
    return { o, customer, vendor, expense, bank };
  }
  const line = (ratePaise: number, extra: object = { taxCode: 'STD' }) => ({ description: 'Work', quantity: 1, ratePaise, ...extra });
  const balances = async (o: C) => Object.fromEntries(((await o.get('/books/reports/trial-balance')).rows as any[]).map((r) => [r.code, r.debitPaise - r.creditPaise]).filter((r) => r[1] !== 0));

  it('gives every organization one Indian GST company by default', async () => {
    const o = await org();
    expect(await o.get('/books/entity')).toMatchObject({ country: 'IN', baseCurrency: 'INR', taxRegime: 'IN_GST', locked: false });
    await o.put('/books/entity', { name: 'X', country: 'IN', taxRegime: 'IN_GST', baseCurrency: 'USD' }, 400);
    await o.put('/books/entity', { name: 'X', country: 'IN', taxRegime: 'IN_GST', baseCurrency: 'INR', taxNumber: 'A' }, 400);
    await o.put('/books/entity', { ...company, baseCurrency: 'JPY' }, 400);
    await o.put('/books/entity', { ...company, taxRegime: 'NONE' }, 400);
    await o.post('/books/tax-codes', { code: 'STD', name: 'S', rateBps: 2000, effectiveFrom: today }, 400); // GST uses gstRate
    await o.get('/books/reports/tax-summary', 400);
    expect((await o.get('/books/accounts') as any[]).some((a) => a.systemKey === 'TAX_OUT')).toBe(false);
  });

  it('works out VAT per line and posts it to its own accounts', async () => {
    const { o, customer, vendor, expense, bank } = await vatOrg();
    // 20% of 1003 = 200.6, rounded per line to 201; 20% of 3009 in one go would give 602
    const inv = await o.post('/books/invoices', { customerId: customer, issueDate: today, dueDate: later, lines: [line(1003), line(1003), line(1003)] });
    expect(inv).toMatchObject({ currency: 'GBP', taxRegime: 'VAT', subtotalPaise: 3009, otherTaxPaise: 603, cgstPaise: 0, igstPaise: 0, totalPaise: 3612 });
    expect(inv.lines[0]).toMatchObject({ taxCode: 'STD', taxRateBps: 2000, gstRate: 0, taxPaise: 201 });
    await o.post(`/books/invoices/${inv.id}/send`);
    expect(await balances(o)).toEqual({ '1100': 3612, '4000': -3009, '2150': -603 });
    const note = await o.post('/books/credit-notes', { documentId: inv.id, date: today, reason: 'Returned', lines: [line(1003)] });
    expect(note).toMatchObject({ otherTaxPaise: 201, totalPaise: 1204, taxRegime: 'VAT' });
    expect(await balances(o)).toEqual({ '1100': 2408, '4000': -2006, '2150': -402 });
    const bill = await o.post('/books/bills', { vendorId: vendor, expenseAccountId: expense, issueDate: today, dueDate: later, lines: [line(10000)] });
    await o.post(`/books/bills/${bill.id}/approve`);
    expect(await o.get('/books/reports/tax-summary')).toMatchObject({ currency: 'GBP', outputPaise: 402, inputPaise: 2000, netPaise: -1598 });
    await o.post('/books/payments', { kind: 'MADE', documentId: bill.id, amountPaise: 12000, date: today, accountId: bank });
    await o.put('/books/entity', { ...company, baseCurrency: 'EUR' }, 409); // documents exist
    await o.put('/books/entity', { ...company, name: 'Renamed Ltd' });
    for (const url of ['/books/reports/gstr3b', '/books/reports/gstr1.csv', '/books/reports/gst-summary']) await o.get(url, 400);
  });

  it('keeps sales tax paid on purchases as part of the cost, with components shown', async () => {
    const { o, vendor, customer, expense } = await vatOrg('SALES_TAX');
    const bill = await o.post('/books/bills', { vendorId: vendor, expenseAccountId: expense, issueDate: today, dueDate: later, lines: [line(10000, { taxCode: 'TWO' })] });
    expect(bill.lines[0].taxBreakdown).toEqual([{ name: 'State', rateBps: 625, amountPaise: 625 }, { name: 'City', rateBps: 250, amountPaise: 250 }]);
    await o.post(`/books/bills/${bill.id}/approve`);
    expect(await balances(o)).toEqual({ '5100': 10875, '2000': -10875 });
    const inv = await o.post('/books/invoices', { customerId: customer, issueDate: today, dueDate: later, lines: [line(10000, { taxCode: 'TWO' })] });
    await http().patch(`/books/invoices/${inv.id}`).set(bearer(o.token)).send({ notes: 'edited' }).expect(200);
    expect(await o.get(`/books/invoices/${inv.id}`)).toMatchObject({ otherTaxPaise: 875, totalPaise: 10875 });
  });

  it('keeps the rate in force on the document date', async () => {
    const { o, customer } = await vatOrg();
    await o.post('/books/tax-codes', { code: 'STD', name: 'Standard', rateBps: 2500, effectiveFrom: today });
    await o.post('/books/tax-codes', { code: 'STD', name: 'Standard', rateBps: 2500, effectiveFrom: today }, 409);
    const at = async (issueDate: string) => (await o.post('/books/invoices', { customerId: customer, issueDate, dueDate: later, lines: [line(1000)] })).otherTaxPaise;
    expect(await at('2021-06-01')).toBe(200);
    expect(await at(today)).toBe(250);
  });

  it('rejects input that does not fit the tax system', async () => {
    const { o, customer, vendor, expense } = await vatOrg();
    const bad = (extra: object, lines: object[] = [line(100)]) => o.post('/books/invoices', { customerId: customer, issueDate: today, dueDate: later, lines, ...extra }, 400);
    await bad({}, [line(100, {})]);
    await bad({}, [line(100, { gstRate: 18 })]);
    await bad({}, [line(100, { taxCode: 'NOPE' })]);
    await bad({}, [line(100, { taxCode: 'STD', cessRate: 1 })]);
    await bad({ placeOfSupply: '27' });
    await bad({ currency: 'USD' }); // no rate typed or stored
    await o.post('/books/bills', { vendorId: vendor, expenseAccountId: expense, issueDate: today, dueDate: later, reverseCharge: true, lines: [line(100)] }, 400);
    await o.post('/books/tax-codes', { code: 'bad code', name: 'x', rateBps: 1, effectiveFrom: today }, 400);
    await o.post('/books/tax-codes', { code: 'X', name: 'x', rateBps: 20000, effectiveFrom: today }, 400);
    await o.post('/books/tax-codes', { code: 'X', name: 'x', rateBps: 1000, effectiveFrom: today, components: [{ name: 'a', rateBps: 1 }] }, 400);
    await o.post('/books/exchange-rates', { currency: 'GBP', rateDate: today, rate: 1 }, 400);
    await o.post('/books/exchange-rates', { currency: 'USD', rateDate: today, rate: 0 }, 400);
    await o.post('/books/exchange-rates', { currency: 'KWD', rateDate: today, rate: 2 }, 400);
    // a GST company refuses tax codes
    const g = await org();
    await g.patch('/admin/organization', { gstin: '27AAPFU0939F1ZV' });
    const c = (await g.post('/books/parties', { kind: 'CUSTOMER', name: 'C', stateCode: '27' })).id;
    await g.post('/books/invoices', { customerId: c, issueDate: today, dueDate: later, lines: [line(100, { gstRate: 18, taxCode: 'STD' })] }, 400);
    await g.post('/books/invoices', { customerId: c, issueDate: today, dueDate: later, lines: [line(100, {})] }, 400);
  });

  it('uses the stored exchange rate when none is typed, and lets a typed one win', async () => {
    const { o, customer, bank } = await vatOrg();
    await o.post('/books/exchange-rates', { currency: 'USD', rateDate: '2020-01-01', rate: 0.5 });
    await o.post('/books/exchange-rates', { currency: 'USD', rateDate: today, rate: 0.7 });
    await o.post('/books/exchange-rates', { currency: 'USD', rateDate: today, rate: 0.8 }); // replaces the day's rate
    expect((await o.get('/books/exchange-rates?q=usd')).total).toBe(2);
    const make = (extra: object = {}, issueDate = today) => o.post('/books/invoices', { customerId: customer, issueDate, dueDate: later, currency: 'USD', lines: [line(1000)], ...extra });
    const inv = await make();
    expect(inv).toMatchObject({ currency: 'USD', foreignTotal: 1200, subtotalPaise: 800, otherTaxPaise: 160, totalPaise: 960 });
    expect(await make({}, '2021-01-01')).toMatchObject({ subtotalPaise: 500 });
    expect(await make({ fxRate: 0.9 })).toMatchObject({ subtotalPaise: 900 });
    await o.post(`/books/invoices/${inv.id}/send`);
    const pay = await o.post('/books/payments', { kind: 'RECEIVED', documentId: inv.id, foreignAmount: 1200, date: today, accountId: bank });
    expect(Number(pay.fxRate)).toBe(0.8);
  });

  it('drafts documents from other products without tax, and turns away GST-only features', async () => {
    const { o } = await vatOrg();
    const account = (await o.post('/crm/accounts', { name: 'Zenith' })).id;
    const deal = (await o.post('/crm/deals', { name: 'Deal', amountPaise: 100000, accountId: account, stage: 'PROPOSAL' })).id;
    await o.post('/crm/quotes', { dealId: deal, title: 'Q', validUntil: later, lines: [line(1000, { gstRate: 18 })] }, 400);
    await o.post(`/crm/deals/${deal}/stage`, { stage: 'WON' });
    await outbox.processAll();
    const [inv] = (await o.get('/books/invoices')).items;
    expect(inv).toMatchObject({ status: 'DRAFT', currency: 'GBP', taxRegime: 'VAT', subtotalPaise: 100000, otherTaxPaise: 0, cgstPaise: 0, totalPaise: 100000 });
    expect(inv.notes).toContain('No tax has been added');
  });

  it('will not add up companies that keep their books in different currencies', async () => {
    const a = await registerOrg(http);
    const o = client(a.accessToken);
    expect((await o.get('/books/reports/consolidated')).companies[0].currency).toBe('INR');
    const second = await vatOrg();
    // the same person is made an accountant of the second company
    const roles = await second.o.get('/admin/roles');
    await second.o.post('/admin/invitations', { email: a.email, roleId: roles.find((r: any) => r.key === 'ACCOUNTANT').id, products: ['books'] });
    const token = ctx.mail.sent.filter((m) => m.to === a.email).pop()!.text.split(': ')[1];
    await http().post('/auth/invitations/accept').send({ token, fullName: 'Test Admin', password: PW }).expect(200);
    await o.get('/books/reports/consolidated', 400);
    await o.get(`/books/reports/consolidated?orgs=${a.organizationId}`);
  });

  it('keeps each organization to its own settings, codes and rates, and needs books.admin to change them', async () => {
    const mine = await vatOrg(), other = await vatOrg();
    const code = (await mine.o.get('/books/tax-codes?q=STD')).items[0];
    const rate = await mine.o.post('/books/exchange-rates', { currency: 'USD', rateDate: today, rate: 0.8 });
    expect((await other.o.get('/books/tax-codes')).items.map((c: any) => c.id)).not.toContain(code.id);
    expect((await other.o.get('/books/exchange-rates')).total).toBe(0);
    await other.o.patch(`/books/tax-codes/${code.id}`, { isActive: false }, 404);
    await other.o.del(`/books/exchange-rates/${rate.id}`, 404);
    expect((await mine.o.get('/books/tax-codes?q=STD')).items[0].isActive).toBe(true);
    expect((await mine.o.get('/books/entity')).name).toBe('Acme Ltd');

    const roles = await mine.o.get('/admin/roles');
    const email = `${uniq('s')}@test.dev`;
    await mine.o.post('/admin/invitations', { email, roleId: roles.find((r: any) => r.key === 'SALES_EXECUTIVE').id, products: ['books'] }); // books.read only
    const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
    await http().post('/auth/invitations/accept').send({ token, fullName: 'Reader', password: PW }).expect(200);
    const reader = client((await http().post('/auth/login').send({ email, password: PW, organizationId: mine.o.id }).expect(200)).body.accessToken);
    await reader.get('/books/entity');
    await reader.get('/books/tax-codes');
    await reader.put('/books/entity', company, 403);
    await reader.post('/books/tax-codes', { code: 'Z', name: 'z', rateBps: 1, effectiveFrom: today }, 403);
    await reader.patch(`/books/tax-codes/${code.id}`, { isActive: false }, 403);
    await reader.post('/books/exchange-rates', { currency: 'USD', rateDate: today, rate: 1 }, 403);
    await reader.del(`/books/exchange-rates/${rate.id}`, 403);
    await http().get('/books/entity').expect(401);
  });
});
