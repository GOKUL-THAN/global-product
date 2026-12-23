import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

const GSTIN_MH = '27AAPFU0939F1ZV'; // state 27 (Maharashtra)
const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * 86400e3).toISOString().slice(0, 10);
const ISSUE = iso(-120), DUE = iso(-100); // invoices are well past due
const line = (o: any = {}) => ({ description: 'Consulting', quantity: 2, ratePaise: 50000, gstRate: 18, ...o });

describe('Books (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });
  const http = () => ctx.http();

  async function setup(withGstin = true) {
    const a = await registerOrg(http);
    if (withGstin) await http().patch('/admin/organization').set(bearer(a.accessToken)).send({ gstin: GSTIN_MH }).expect(200);
    const accts = (await http().get('/books/accounts').set(bearer(a.accessToken)).expect(200)).body as any[];
    const acct = (code: string) => accts.find((x) => x.code === code).id as string;
    const cust = async (name: string, stateCode = '27') => (await http().post('/books/parties').set(bearer(a.accessToken)).send({ kind: 'CUSTOMER', name, stateCode }).expect(201)).body.id as string;
    const vend = async (name: string, stateCode = '27') => (await http().post('/books/parties').set(bearer(a.accessToken)).send({ kind: 'VENDOR', name, stateCode }).expect(201)).body.id as string;
    return { a, acct, cust, vend, tok: a.accessToken };
  }
  const invoice = (s: any, customerId: string, lines: any[] = [line()], extra: any = {}) =>
    http().post('/books/invoices').set(bearer(s.tok)).send({ customerId, issueDate: ISSUE, dueDate: DUE, lines, ...extra });
  const issue = async (s: any, customerId: string, lines?: any[], extra?: any) => {
    const inv = (await invoice(s, customerId, lines, extra).expect(201)).body;
    return (await http().post(`/books/invoices/${inv.id}/send`).set(bearer(s.tok)).expect(201)).body;
  };
  const bal = async (s: any, code: string) => (await http().get('/books/reports/trial-balance').set(bearer(s.tok))).body.rows.find((r: any) => r.code === code);

  describe('access & prerequisites', () => {
    it('enforces product access and permissions', async () => {
      const s = await setup();
      const roles = (await http().get('/admin/roles').set(bearer(s.tok))).body;
      const mk = async (role: string, products: string[]) => {
        const email = `${uniq('b')}@test.dev`;
        await http().post('/admin/invitations').set(bearer(s.tok)).send({ email, roleId: roles.find((r: any) => r.key === role).id, products }).expect(201);
        const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
        await http().post('/auth/invitations/accept').send({ token, fullName: 'Member Name', password: PW }).expect(200);
        return (await http().post('/auth/login').send({ email, password: PW, organizationId: s.a.organizationId }).expect(200)).body.accessToken as string;
      };
      const support = await mk('SUPPORT_AGENT', ['desk']);
      await http().get('/books/dashboard').set(bearer(support)).expect(403);
      const sales = await mk('SALES_EXECUTIVE', ['books']); // books.read only
      await http().get('/books/invoices').set(bearer(sales)).expect(200);
      await http().post('/books/parties').set(bearer(sales)).send({ kind: 'CUSTOMER', name: 'X' }).expect(403);
      const acc = await mk('ACCOUNTANT', ['books']);
      await http().post('/books/parties').set(bearer(acc)).send({ kind: 'CUSTOMER', name: 'X', stateCode: '27' }).expect(201);
      await http().post('/books/accounts').set(bearer(acc)).send({ code: '6000', name: 'New', type: 'EXPENSE' }).expect(403); // books.admin only
      await http().get('/books/dashboard').expect(401);
    });
    it('requires organization state/GSTIN before tax documents', async () => {
      const s = await setup(false);
      const c = await s.cust('NoState');
      const r = await invoice(s, c).expect(400);
      expect(r.body.message).toContain('GSTIN');
      await http().patch('/admin/organization').set(bearer(s.tok)).send({ gstin: 'bad' }).expect(400);
      await http().patch('/admin/organization').set(bearer(s.tok)).send({ gstin: GSTIN_MH }).expect(200);
      await invoice(s, c).expect(201);
    });
  });

  describe('chart of accounts & parties', () => {
    it('seeds the default chart; custom accounts; system accounts protected', async () => {
      const s = await setup();
      const list = (await http().get('/books/accounts').set(bearer(s.tok))).body;
      expect(list.length).toBeGreaterThanOrEqual(19);
      await http().post('/books/accounts').set(bearer(s.tok)).send({ code: '5800', name: 'Travel', type: 'EXPENSE' }).expect(201);
      await http().post('/books/accounts').set(bearer(s.tok)).send({ code: '5800', name: 'Dup', type: 'EXPENSE' }).expect(409);
      await http().post('/books/accounts').set(bearer(s.tok)).send({ code: '54', name: 'Bad', type: 'EXPENSE' }).expect(400);
      await http().patch(`/books/accounts/${s.acct('1100')}`).set(bearer(s.tok)).send({ active: 'false' }).expect(400);
    });
    it('validates GSTIN, derives state, blocks deleting parties with documents', async () => {
      const s = await setup();
      await http().post('/books/parties').set(bearer(s.tok)).send({ kind: 'CUSTOMER', name: 'Bad', gstin: '123' }).expect(400);
      await http().post('/books/parties').set(bearer(s.tok)).send({ kind: 'CUSTOMER', name: 'Mismatch', gstin: '29AABCU9603R1ZX', stateCode: '27' }).expect(400);
      const p = (await http().post('/books/parties').set(bearer(s.tok)).send({ kind: 'CUSTOMER', name: 'Karnataka Co', gstin: '29AABCU9603R1ZX' }).expect(201)).body;
      expect(p.stateCode).toBe('29');
      expect((await http().get('/books/parties?kind=CUSTOMER&q=karnataka').set(bearer(s.tok))).body.total).toBe(1);
      await invoice(s, p.id).expect(201);
      await http().delete(`/books/parties/${p.id}`).set(bearer(s.tok)).expect(409);
      const free = await s.vend('Free');
      await http().delete(`/books/parties/${free}`).set(bearer(s.tok)).expect(200);
    });
  });

  describe('GST calculation', () => {
    it('intra-state → CGST+SGST; inter-state → IGST; exact integer maths', async () => {
      const s = await setup();
      const intra = (await invoice(s, await s.cust('MH', '27')).expect(201)).body;
      expect(intra).toMatchObject({ subtotalPaise: 100000, cgstPaise: 9000, sgstPaise: 9000, igstPaise: 0, totalPaise: 118000, placeOfSupply: '27' });
      const inter = (await invoice(s, await s.cust('KA', '29')).expect(201)).body;
      expect(inter).toMatchObject({ cgstPaise: 0, sgstPaise: 0, igstPaise: 18000, totalPaise: 118000 });
      const odd = (await invoice(s, await s.cust('Odd', '27'), [line({ quantity: 3, ratePaise: 3333, gstRate: 5 }), line({ quantity: 1, ratePaise: 10001, gstRate: 5 })]).expect(201)).body;
      // line1 taxable 9999 tax 500 (250/250); line2 taxable 10001 tax 500 (250/250)
      expect(odd).toMatchObject({ subtotalPaise: 20000, cgstPaise: 500, sgstPaise: 500, totalPaise: 21000 });
      const odd2 = (await invoice(s, await s.cust('Odd2', '27'), [line({ quantity: 1, ratePaise: 10020, gstRate: 5 })]).expect(201)).body; // tax 501 → 250 + 251
      expect(odd2.cgstPaise + odd2.sgstPaise).toBe(501); expect(odd2.sgstPaise - odd2.cgstPaise).toBe(1);
      const override = (await invoice(s, await s.cust('Ovr', '27'), undefined, { placeOfSupply: '29' }).expect(201)).body;
      expect(override.igstPaise).toBe(18000);
    });
    it('rejects invalid documents', async () => {
      const s = await setup(); const c = await s.cust('V');
      await invoice(s, c, [line({ gstRate: 7 })]).expect(400);
      await invoice(s, c, [line({ quantity: 0 })]).expect(400);
      await invoice(s, c, [line({ ratePaise: -1 })]).expect(400);
      await invoice(s, c, []).expect(400);
      await invoice(s, c, [line()], { dueDate: iso(-121) }).expect(400);
      await invoice(s, c, [line()], { totalPaise: 1 }).expect(400); // clients cannot set totals
      await invoice(s, 'b5b3a3a6-0000-4000-8000-000000000000').expect(400);
      await invoice(s, await s.vend('A vendor')).expect(400); // a vendor is not a customer
    });
  });

  describe('invoice lifecycle & ledger', () => {
    it('draft → send posts a balanced entry with gapless numbering', async () => {
      const s = await setup(); const c = await s.cust('Acme');
      const draft = (await invoice(s, c).expect(201)).body;
      expect(draft.number).toBeNull(); expect(draft.status).toBe('DRAFT');
      const upd = await http().patch(`/books/invoices/${draft.id}`).set(bearer(s.tok)).send({ lines: [line({ quantity: 1 })] }).expect(200);
      expect(upd.body.totalPaise).toBe(59000);
      const sent = (await http().post(`/books/invoices/${draft.id}/send`).set(bearer(s.tok)).expect(201)).body;
      expect(sent).toMatchObject({ status: 'SENT', number: 'INV-00001' });
      await http().post(`/books/invoices/${draft.id}/send`).set(bearer(s.tok)).expect(409);
      await http().patch(`/books/invoices/${draft.id}`).set(bearer(s.tok)).send({ notes: 'x' }).expect(409);
      await http().delete(`/books/invoices/${draft.id}`).set(bearer(s.tok)).expect(409);
      const second = await issue(s, c); expect(second.number).toBe('INV-00002');
      const gone = (await invoice(s, c).expect(201)).body; await http().delete(`/books/invoices/${gone.id}`).set(bearer(s.tok)).expect(200);
      expect((await issue(s, c)).number).toBe('INV-00003'); // deleted draft consumed no number
      const je = (await http().get('/books/journal').set(bearer(s.tok))).body.items.find((e: any) => e.sourceId === draft.id);
      const sum = (k: string) => je.lines.reduce((t: number, l: any) => t + l[k], 0);
      expect(sum('debitPaise')).toBe(59000); expect(sum('creditPaise')).toBe(59000);
      expect((await bal(s, '1100')).debitPaise).toBe(59000 + 118000 * 2);
      expect((await bal(s, '4000')).creditPaise).toBe(50000 + 100000 * 2);
    });
    it('void reverses the ledger; paid invoices cannot be voided', async () => {
      const s = await setup(); const c = await s.cust('Acme');
      const inv = await issue(s, c);
      await http().post(`/books/invoices/${inv.id}/void`).set(bearer(s.tok)).expect(201);
      expect((await http().get(`/books/invoices/${inv.id}`).set(bearer(s.tok))).body.status).toBe('VOID');
      expect(await bal(s, '1100')).toMatchObject({ debitPaise: 0, creditPaise: 0 }); // reversal nets AR to zero
    });
  });

  describe('payments', () => {
    it('partial and full payments update status and ledger; overpayment blocked', async () => {
      const s = await setup(); const c = await s.cust('Payer'); const inv = await issue(s, c); // total 118000
      const pay = (amountPaise: number, extra: any = {}) => http().post('/books/payments').set(bearer(s.tok)).send({ kind: 'RECEIVED', documentId: inv.id, amountPaise, date: '2026-12-05', accountId: s.acct('1010'), ...extra });
      await pay(50000).expect(201);
      expect((await http().get(`/books/invoices/${inv.id}`).set(bearer(s.tok))).body).toMatchObject({ status: 'PARTIAL', paidPaise: 50000 });
      await pay(68001).expect(409);
      await pay(1, { accountId: s.acct('1100') }).expect(400);  // AR is not a bank account
      await pay(1, { accountId: s.acct('4000') }).expect(400);
      await pay(68000).expect(201);
      expect((await http().get(`/books/invoices/${inv.id}`).set(bearer(s.tok))).body).toMatchObject({ status: 'PAID', paidPaise: 118000 });
      await pay(1).expect(409);
      expect((await bal(s, '1010')).debitPaise).toBe(118000);
      expect(await bal(s, '1100')).toMatchObject({ debitPaise: 0, creditPaise: 0 }); // AR fully cleared
      await http().post(`/books/invoices/${inv.id}/void`).set(bearer(s.tok)).expect(409);
      expect((await http().get('/books/payments').set(bearer(s.tok))).body.total).toBe(2);
    });
    it('cannot pay drafts; concurrent payments never overpay', async () => {
      const s = await setup(); const c = await s.cust('Race');
      const draft = (await invoice(s, c).expect(201)).body;
      await http().post('/books/payments').set(bearer(s.tok)).send({ kind: 'RECEIVED', documentId: draft.id, amountPaise: 1, date: '2026-12-05', accountId: s.acct('1010') }).expect(409);
      const inv = await issue(s, c); // 118000
      const results = await Promise.all(Array.from({ length: 6 }, () => http().post('/books/payments').set(bearer(s.tok)).send({ kind: 'RECEIVED', documentId: inv.id, amountPaise: 50000, date: '2026-12-05', accountId: s.acct('1010') })));
      expect(results.filter((r) => r.status === 201)).toHaveLength(2);
      const after = (await http().get(`/books/invoices/${inv.id}`).set(bearer(s.tok))).body;
      expect(after.paidPaise).toBe(100000); expect(after.status).toBe('PARTIAL');
    });
  });

  describe('bills, expenses, manual journal', () => {
    it('bill approval posts input GST and AP; payment clears AP', async () => {
      const s = await setup(); const v = await s.vend('Supplier', '27');
      const bill = (await http().post('/books/bills').set(bearer(s.tok)).send({ vendorId: v, vendorRef: 'S-77', expenseAccountId: s.acct('5100'), issueDate: '2026-12-02', dueDate: '2026-12-20', lines: [line({ quantity: 1, ratePaise: 100000, gstRate: 18 })] }).expect(201)).body;
      expect(bill).toMatchObject({ cgstPaise: 9000, sgstPaise: 9000, totalPaise: 118000 });
      const ap = (await http().post(`/books/bills/${bill.id}/approve`).set(bearer(s.tok)).expect(201)).body;
      expect(ap).toMatchObject({ status: 'OPEN', number: 'BILL-00001' });
      expect((await bal(s, '2000')).creditPaise).toBe(118000);
      expect((await bal(s, '1200')).debitPaise).toBe(9000);
      expect((await bal(s, '5100')).debitPaise).toBe(100000);
      await http().post('/books/payments').set(bearer(s.tok)).send({ kind: 'MADE', documentId: bill.id, amountPaise: 118000, date: '2026-12-10', accountId: s.acct('1010') }).expect(201);
      expect((await http().get(`/books/bills/${bill.id}`).set(bearer(s.tok))).body.status).toBe('PAID');
      expect(await bal(s, '2000')).toMatchObject({ debitPaise: 0, creditPaise: 0 });
      await http().post('/books/bills').set(bearer(s.tok)).send({ vendorId: v, expenseAccountId: s.acct('4000'), issueDate: '2026-12-02', dueDate: '2026-12-20', lines: [line()] }).expect(400); // income acct not allowed
    });
    it('expenses post Dr expense / Cr bank', async () => {
      const s = await setup();
      await http().post('/books/expenses').set(bearer(s.tok)).send({ date: '2026-12-03', expenseAccountId: s.acct('5300'), paidFromId: s.acct('1000'), amountPaise: 25000, description: 'Electricity' }).expect(201);
      expect((await bal(s, '5300')).debitPaise).toBe(25000); expect((await bal(s, '1000')).creditPaise).toBe(25000);
      await http().post('/books/expenses').set(bearer(s.tok)).send({ date: '2026-12-03', expenseAccountId: s.acct('4000'), paidFromId: s.acct('1000'), amountPaise: 1, description: 'x' }).expect(400);
    });
    it('manual journals must balance; reversal works; database enforces immutability and balance', async () => {
      const s = await setup();
      const body = (lines: any[]) => ({ date: '2026-12-04', memo: 'Capital introduced', lines });
      await http().post('/books/journal').set(bearer(s.tok)).send(body([{ accountId: s.acct('1010'), debitPaise: 100 }, { accountId: s.acct('3000'), creditPaise: 99 }])).expect(400);
      await http().post('/books/journal').set(bearer(s.tok)).send(body([{ accountId: s.acct('1010'), debitPaise: 100, creditPaise: 100 }, { accountId: s.acct('3000'), creditPaise: 0 }])).expect(400);
      const je = (await http().post('/books/journal').set(bearer(s.tok)).send(body([{ accountId: s.acct('1010'), debitPaise: 500000 }, { accountId: s.acct('3000'), creditPaise: 500000 }])).expect(201)).body;
      expect((await bal(s, '1010')).debitPaise).toBe(500000);
      await http().post(`/books/journal/${je.id}/reverse`).set(bearer(s.tok)).expect(201);
      await http().post(`/books/journal/${je.id}/reverse`).set(bearer(s.tok)).expect(400);
      expect(await bal(s, '1010')).toMatchObject({ debitPaise: 0, creditPaise: 0 });
      // DB-level guarantees (bypass the application layer):
      await expect(ctx.prisma.$executeRawUnsafe(`UPDATE books_journal_lines SET "debitPaise" = 1 WHERE "entryId" = '${je.id}'::uuid AND "debitPaise" > 0`)).rejects.toThrow(/immutable/);
      await expect(ctx.prisma.$executeRawUnsafe(`DELETE FROM books_journal_entries WHERE id = '${je.id}'::uuid`)).rejects.toThrow(/immutable/);
      await expect(ctx.prisma.booksJournalEntry.create({ data: { organizationId: s.a.organizationId, number: 'RAW-1', date: new Date(), memo: 'bad', source: 'MANUAL',
        lines: { create: [{ accountId: s.acct('1010'), debitPaise: 10n }, { accountId: s.acct('3000'), creditPaise: 9n }] } } })).rejects.toThrow(/unbalanced/);
    });
  });

  describe('reports', () => {
    it('trial balance, P&L, balance sheet, GL, aging and GST summary reconcile', async () => {
      const s = await setup(); const c = await s.cust('Rep'); const v = await s.vend('Sup');
      const inv = await issue(s, c, [line({ quantity: 1, ratePaise: 1000000, gstRate: 18 })]); // 1,000,000 + 180,000 GST
      await http().post('/books/payments').set(bearer(s.tok)).send({ kind: 'RECEIVED', documentId: inv.id, amountPaise: 400000, date: '2026-12-10', accountId: s.acct('1010') }).expect(201);
      const bill = (await http().post('/books/bills').set(bearer(s.tok)).send({ vendorId: v, expenseAccountId: s.acct('5100'), issueDate: '2026-12-02', dueDate: '2026-12-20', lines: [line({ quantity: 1, ratePaise: 200000, gstRate: 18 })] }).expect(201)).body;
      await http().post(`/books/bills/${bill.id}/approve`).set(bearer(s.tok)).expect(201);
      await http().post('/books/expenses').set(bearer(s.tok)).send({ date: '2026-12-11', expenseAccountId: s.acct('5300'), paidFromId: s.acct('1000'), amountPaise: 50000, description: 'Power' }).expect(201);
      await http().post('/books/journal').set(bearer(s.tok)).send({ date: '2026-12-01', memo: 'Capital', lines: [{ accountId: s.acct('1000'), debitPaise: 1000000 }, { accountId: s.acct('3000'), creditPaise: 1000000 }] }).expect(201);

      const tb = (await http().get('/books/reports/trial-balance').set(bearer(s.tok)).expect(200)).body;
      expect(tb.balanced).toBe(true); expect(tb.totalDebitPaise).toBe(tb.totalCreditPaise);
      const pl = (await http().get('/books/reports/profit-loss').set(bearer(s.tok)).expect(200)).body;
      expect(pl).toMatchObject({ totalIncomePaise: 1000000, totalExpensesPaise: 250000, netProfitPaise: 750000 });
      const bs = (await http().get('/books/reports/balance-sheet').set(bearer(s.tok)).expect(200)).body;
      expect(bs.balanced).toBe(true); expect(bs.currentEarningsPaise).toBe(750000);
      // assets: cash 1,000,000−50,000 + bank 400,000 + AR 780,000 + GST input 36,000
      expect(bs.totalAssetsPaise).toBe(950000 + 400000 + 780000 + 36000);
      const gst = (await http().get('/books/reports/gst-summary').set(bearer(s.tok)).expect(200)).body;
      expect(gst).toMatchObject({ totalOutputPaise: 180000, totalInputPaise: 36000, netPayablePaise: 144000 });
      const gl = (await http().get(`/books/reports/general-ledger?accountId=${s.acct('1010')}`).set(bearer(s.tok)).expect(200)).body;
      expect(gl.closingPaise).toBe(400000); expect(gl.rows).toHaveLength(1);
      const aging = (await http().get('/books/reports/receivables-aging').set(bearer(s.tok)).expect(200)).body;
      expect(aging.totals.totalPaise).toBe(780000); expect(aging.rows[0].customer).toBe('Rep'); expect(aging.totals.d90plus).toBe(780000); // due 100 days ago
    });
    it('date filters apply', async () => {
      const s = await setup();
      await http().post('/books/expenses').set(bearer(s.tok)).send({ date: '2026-01-15', expenseAccountId: s.acct('5300'), paidFromId: s.acct('1000'), amountPaise: 1000, description: 'Jan' }).expect(201);
      await http().post('/books/expenses').set(bearer(s.tok)).send({ date: '2026-03-15', expenseAccountId: s.acct('5300'), paidFromId: s.acct('1000'), amountPaise: 2000, description: 'Mar' }).expect(201);
      const q = async (from: string, to: string) => (await http().get(`/books/reports/profit-loss?from=${from}&to=${to}`).set(bearer(s.tok))).body.totalExpensesPaise;
      expect(await q('2026-01-01', '2026-02-28')).toBe(1000);
      expect(await q('2026-03-01', '2026-03-31')).toBe(2000);
      const gl = (await http().get(`/books/reports/general-ledger?accountId=${s.acct('5300')}&from=2026-03-01`).set(bearer(s.tok))).body;
      expect(gl.openingPaise).toBe(1000); expect(gl.closingPaise).toBe(3000);
      await http().get('/books/reports/general-ledger').set(bearer(s.tok)).expect(400);
    });
    it('dashboard reports real balances', async () => {
      const s = await setup(); const c = await s.cust('Dash');
      await issue(s, c); // 118000 receivable, due 100 days ago
      const d = (await http().get('/books/dashboard').set(bearer(s.tok)).expect(200)).body;
      expect(d.receivablesPaise).toBe(118000); expect(d.payablesPaise).toBe(0);
      expect(d.overdueInvoices).toBe(1); expect(d.overduePaise).toBe(118000);
    });
  });

  describe('tenant isolation', () => {
    it('org B cannot see or use org A books data', async () => {
      const A = await setup(); const B = await setup();
      const cA = await A.cust('A-cust'); const inv = await issue(A, cA);
      for (const path of [`/books/invoices/${inv.id}`, `/books/parties`]) {
        const r = await http().get(path).set(bearer(B.tok));
        if (path.includes(inv.id)) expect(r.status).toBe(404); else expect(r.body.items.map((p: any) => p.name)).not.toContain('A-cust');
      }
      await http().post(`/books/invoices/${inv.id}/send`).set(bearer(B.tok)).expect(409);
      await http().post(`/books/invoices/${inv.id}/void`).set(bearer(B.tok)).expect(404);
      await http().post('/books/payments').set(bearer(B.tok)).send({ kind: 'RECEIVED', documentId: inv.id, amountPaise: 1, date: '2026-12-05', accountId: B.acct('1010') }).expect(404);
      await http().post('/books/payments').set(bearer(A.tok)).send({ kind: 'RECEIVED', documentId: inv.id, amountPaise: 1, date: '2026-12-05', accountId: B.acct('1010') }).expect(400); // B's bank account
      await invoice(B, cA).expect(400);
      await http().post('/books/journal').set(bearer(B.tok)).send({ date: '2026-12-04', memo: 'x', lines: [{ accountId: A.acct('1010'), debitPaise: 5 }, { accountId: B.acct('3000'), creditPaise: 5 }] }).expect(400);
      await http().get(`/books/reports/general-ledger?accountId=${A.acct('1010')}`).set(bearer(B.tok)).expect(404);
      expect((await http().get('/books/reports/trial-balance').set(bearer(B.tok))).body.rows).toHaveLength(0);
      expect((await http().get('/books/dashboard').set(bearer(B.tok))).body.receivablesPaise).toBe(0);
    });
  });
});
