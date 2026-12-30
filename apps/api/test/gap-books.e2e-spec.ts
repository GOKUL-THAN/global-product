import { bearer, createApp, registerOrg } from './helpers';

const today = () => new Date().toISOString().slice(0, 10);

describe('Gap: credit, reverse charge, cess, split match, sign-off, GSTR-3B (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });

  async function setup() {
    const a = await registerOrg(() => ctx.http());
    const call = (m: 'get' | 'post' | 'patch', ok: number) => async (url: string, body?: object, code = ok) =>
      (await ctx.http()[m](url).set(bearer(a.accessToken)).send(body).expect(code)).body;
    const get = call('get', 200), post = call('post', 201), patch = call('patch', 200);
    await patch('/admin/organization', { gstin: '27AAPFU0939F1ZV' });
    const accounts = await get('/books/accounts');
    const acct = (code: string) => accounts.find((x: any) => x.code === code).id as string;
    const customer = (await post('/books/parties', { kind: 'CUSTOMER', name: 'C', stateCode: '27' })).id;
    const vendor = (await post('/books/parties', { kind: 'VENDOR', name: 'V', stateCode: '27' })).id;
    const invoice = async (ratePaise: number, extra: object = {}) => {
      const inv = await post('/books/invoices', { customerId: customer, issueDate: today(), dueDate: today(), lines: [{ description: 'x', quantity: 1, ratePaise, gstRate: 18, ...extra }] });
      return post(`/books/invoices/${inv.id}/send`);
    };
    const balance = async (code: string) => { const r = (await get('/books/reports/trial-balance')).rows.find((x: any) => x.code === code); return r ? r.debitPaise - r.creditPaise : 0; };
    return { ...a, get, post, acct, customer, vendor, invoice, balance };
  }

  it('takes an advance, applies it, and refunds the rest', async () => {
    const s = await setup();
    const credit = await s.post('/books/credits', { customerId: s.customer, accountId: s.acct('1010'), amountPaise: 200000, date: today() });
    const inv = await s.invoice(100000);
    await s.post(`/books/credits/${credit.id}/apply`, { invoiceId: inv.id, amountPaise: 118000, date: today() }, 200);
    await s.post(`/books/credits/${credit.id}/apply`, { invoiceId: inv.id, amountPaise: 1, date: today() }, 409);
    await s.post(`/books/credits/${credit.id}/refund`, { accountId: s.acct('1010'), amountPaise: 90000, date: today() }, 409);
    await s.post(`/books/credits/${credit.id}/refund`, { accountId: s.acct('1010'), amountPaise: 82000, date: today() }, 200);
    expect((await s.get(`/books/invoices/${inv.id}`)).status).toBe('PAID');
    expect(await s.balance('2400')).toBe(0);
    expect(await s.balance('1100')).toBe(0);
  });

  it('keeps the excess of a credit note on a paid invoice as customer credit', async () => {
    const s = await setup();
    const inv = await s.invoice(100000);
    await s.post('/books/payments', { kind: 'RECEIVED', documentId: inv.id, amountPaise: 118000, date: today(), accountId: s.acct('1010') });
    const body = { documentId: inv.id, date: today(), reason: 'returned', lines: [{ description: 'x', quantity: 1, ratePaise: 50000, gstRate: 18 }] };
    await s.post('/books/credit-notes', body, 409);
    const note = await s.post('/books/credit-notes', { ...body, keepExcessAsCredit: true });
    expect((await s.get('/books/credits')).items[0]).toMatchObject({ kind: 'NOTE', availablePaise: 59000 });
    await s.post(`/books/credit-notes/${note.id}/void`);
    expect((await s.get('/books/credits')).items[0].availablePaise).toBe(0);
    expect(await s.balance('2400')).toBe(0);
  });

  it('books reverse charge and cess, and shows them in the GSTR-3B working', async () => {
    const s = await setup();
    const bill = await s.post('/books/bills', { vendorId: s.vendor, expenseAccountId: s.acct('5100'), issueDate: today(), dueDate: today(), reverseCharge: true, lines: [{ description: 'freight', quantity: 1, ratePaise: 10000, gstRate: 18 }] });
    expect(bill.totalPaise).toBe(10000);
    await s.post(`/books/bills/${bill.id}/approve`);
    expect(await s.balance('2130')).toBe(-1800);
    expect(await s.balance('2000')).toBe(-10000);
    const inv = await s.invoice(100000, { cessRate: 12 });
    expect(inv.totalPaise).toBe(130000);
    expect(await s.balance('2140')).toBe(-12000);
    const r = await s.get('/books/reports/gstr3b');
    expect(r.outwardTaxable).toMatchObject({ taxablePaise: 100000, cgstPaise: 9000, cessPaise: 12000 });
    expect(r.inwardReverseCharge).toMatchObject({ taxablePaise: 10000, cgstPaise: 900 });
    expect(r.estimatedCashPayablePaise).toBe(30000 - 1800 + 1800);
    const c = await s.get('/books/reports/consolidated');
    expect(c.totalIncomePaise).toBe(100000);
  });

  it('matches one statement line to two entries and signs the statement off', async () => {
    const s = await setup();
    const bank = s.acct('1010');
    for (const amountPaise of [100000, 50000]) {
      const inv = await s.invoice(amountPaise);
      await s.post('/books/payments', { kind: 'RECEIVED', documentId: inv.id, amountPaise: amountPaise * 1.18, date: today(), accountId: bank });
    }
    await s.post('/books/bank/import', { accountId: bank, lines: [{ date: today(), description: 'deposit', amountPaise: 177000 }] });
    const line = (await s.get(`/books/bank/lines?accountId=${bank}`)).items[0];
    await s.post('/books/bank/reconciliations', { accountId: bank, statementDate: today(), statementBalancePaise: 177000 }, 409);
    const open = (await s.get(`/books/bank/unclaimed/${bank}`)).items;
    await s.post(`/books/bank/lines/${line.id}/split-match`, { journalLineIds: open.map((x: any) => x.id) }, 200);
    expect((await s.get(`/books/bank/unclaimed/${bank}`)).items).toHaveLength(0);
    await s.post('/books/bank/reconciliations', { accountId: bank, statementDate: today(), statementBalancePaise: 1 }, 409);
    const signed = await s.post('/books/bank/reconciliations', { accountId: bank, statementDate: today(), statementBalancePaise: 177000 });
    await s.post(`/books/bank/lines/${line.id}/unmatch`, {}, 409);
    await s.post(`/books/bank/reconciliations/${signed.id}/reopen`, {}, 200);
    await s.post(`/books/bank/lines/${line.id}/unmatch`);
    expect((await s.get(`/books/bank/unclaimed/${bank}`)).items).toHaveLength(2);
  });
});
