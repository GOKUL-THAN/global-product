import { PrismaClient } from '@prisma/client';
import { OutboxService } from '../src/integration/outbox.service';
import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

const GSTIN_MH = '27AAPFU0939F1ZV';
const today = () => new Date().toISOString().slice(0, 10);
const prevMonth = () => { const n = new Date(); return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - 1, 1)).toISOString().slice(0, 7); };

describe('Books: credit/debit notes, PO bills (GRNI), salary payments (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>; let outbox: OutboxService;
  const raw = new PrismaClient();
  beforeAll(async () => { ctx = await createApp(); outbox = ctx.app.get(OutboxService); });
  afterAll(async () => { await ctx.app.close(); await raw.$disconnect(); });
  const http = () => ctx.http();

  async function org() {
    const a = await registerOrg(http); const tok = a.accessToken;
    await http().patch('/admin/organization').set(bearer(tok)).send({ gstin: GSTIN_MH }).expect(200);
    const as = (t: string) => ({
      post: async (url: string, body: any = {}, code = 201) => (await http().post(url).set(bearer(t)).send(body).expect(code)).body,
      get: async (url: string, code = 200) => (await http().get(url).set(bearer(t)).expect(code)).body,
      del: async (url: string, code = 200) => (await http().delete(url).set(bearer(t)).expect(code)).body,
      patch: async (url: string, body: any = {}, code = 200) => (await http().patch(url).set(bearer(t)).send(body).expect(code)).body,
    });
    const o = as(tok); const accts = await o.get('/books/accounts');
    const acct = (key: string) => accts.find((x: any) => x.systemKey === key).id as string;
    const byCode = (c: string) => accts.find((x: any) => x.code === c).id as string;
    const staff = async (role: string) => {
      const roles = await o.get('/admin/roles'); const email = `${uniq('n')}@test.dev`;
      await http().post('/admin/invitations').set(bearer(tok)).send({ email, roleId: roles.find((r: any) => r.key === role).id, products: ['books'] }).expect(201);
      const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
      await http().post('/auth/invitations/accept').send({ token, fullName: 'Acct', password: PW }).expect(200);
      return as((await http().post('/auth/login').send({ email, password: PW, organizationId: a.organizationId }).expect(200)).body.accessToken);
    };
    const tb = async () => { const t = await o.get('/books/reports/trial-balance'); return { balanced: t.balanced, net: (code: string) => { const r = t.rows.find((x: any) => x.code === code); return r ? r.debitPaise - r.creditPaise : 0; } }; };
    return { a, tok, o, acct, byCode, staff, tb, orgId: a.organizationId };
  }
  type O = Awaited<ReturnType<typeof org>>;
  const line = (rate: number, qty = 1) => ({ description: 'Service', quantity: qty, ratePaise: rate, gstRate: 18 });
  async function invoice(x: O, rate = 1000000, paid = 0) {
    const c = await x.o.post('/books/parties', { kind: 'CUSTOMER', name: uniq('Cust'), stateCode: '27' });
    const i = await x.o.post('/books/invoices', { customerId: c.id, issueDate: today(), dueDate: today(), lines: [line(rate)] });
    await x.o.post(`/books/invoices/${i.id}/send`);
    if (paid) await x.o.post('/books/payments', { kind: 'RECEIVED', documentId: i.id, amountPaise: paid, date: today(), accountId: x.acct('BANK') });
    return i;
  }

  describe('credit notes', () => {
    it('a note with compensation cess is accepted, totals include the cess and the books stay balanced', async () => {
      const x = await org(); const inv = await invoice(x, 1000000);
      const cn = await x.o.post('/books/credit-notes', { documentId: inv.id, date: today(), reason: 'Returned', lines: [{ ...line(100000), cessRate: 12 }] });
      expect(cn).toMatchObject({ subtotalPaise: 100000, cessPaise: 12000, totalPaise: 130000 });
      expect((await x.tb()).balanced).toBe(true);
    });

    it('reduce the outstanding amount, post a balanced journal, and settle with later payments', async () => {
      const x = await org(); const inv = await invoice(x, 1000000, 400000); // total 11,80,000 paise, ₹4,000 paid
      expect(inv.totalPaise).toBe(1180000);
      const cn = await x.o.post('/books/credit-notes', { documentId: inv.id, date: today(), reason: 'Service partly not delivered', lines: [line(300000)] });
      expect(cn).toMatchObject({ number: 'CN-00001', totalPaise: 354000, status: 'ISSUED', kind: 'CREDIT' });
      let g = await x.o.get(`/books/invoices/${inv.id}`); expect(g).toMatchObject({ creditedPaise: 354000, status: 'PARTIAL' });
      // SALES is debited by the subtotal, AR credited by the total
      let t = await x.tb(); expect(t.balanced).toBe(true); expect(t.net('4000')).toBe(-1000000 + 300000); expect(t.net('1100')).toBe(1180000 - 400000 - 354000);
      await x.o.post('/books/credit-notes', { documentId: inv.id, date: today(), reason: 'Too much', lines: [line(800000)] }, 409); // exceeds the outstanding 4,26,000
      await x.o.post('/books/payments', { kind: 'RECEIVED', documentId: inv.id, amountPaise: 426001, date: today(), accountId: x.acct('BANK') }, 409); // payment can't exceed outstanding net of credits
      await x.o.post('/books/payments', { kind: 'RECEIVED', documentId: inv.id, amountPaise: 426000, date: today(), accountId: x.acct('BANK') });
      g = await x.o.get(`/books/invoices/${inv.id}`); expect(g.status).toBe('PAID');
      await x.o.post('/books/credit-notes', { documentId: inv.id, date: today(), reason: 'Late', lines: [line(1000)] }, 409); // settled
      await x.o.post(`/books/invoices/${inv.id}/void`, {}, 409);
      // voiding the note reopens the balance and reverses its journal
      const v = await x.o.post(`/books/credit-notes/${cn.id}/void`); expect(v.status).toBe('VOID');
      g = await x.o.get(`/books/invoices/${inv.id}`); expect(g).toMatchObject({ creditedPaise: 0, status: 'PARTIAL' });
      t = await x.tb(); expect(t.balanced).toBe(true); expect(t.net('4000')).toBe(-1000000); expect(t.net('1100')).toBe(1180000 - 826000);
      await x.o.post(`/books/credit-notes/${cn.id}/void`, {}, 409);
      await expect(raw.$executeRawUnsafe(`UPDATE books_notes SET "totalPaise" = 1 WHERE id = '${cn.id}'`)).rejects.toThrow();
      await expect(raw.$executeRawUnsafe(`DELETE FROM books_notes WHERE id = '${cn.id}'`)).rejects.toThrow(/void/);
    });

    it('a full credit on an unpaid invoice marks it CREDITED; drafts and other tenants are rejected; concurrent notes cannot over-credit', async () => {
      const x = await org(); const inv = await invoice(x, 100000);
      const c = await x.o.post('/books/parties', { kind: 'CUSTOMER', name: 'Draft Cust' }); const draft = await x.o.post('/books/invoices', { customerId: c.id, issueDate: today(), dueDate: today(), lines: [line(1000)] });
      await x.o.post('/books/credit-notes', { documentId: draft.id, date: today(), reason: 'No issue yet', lines: [line(1000)] }, 409);
      await x.o.post('/books/credit-notes', { documentId: inv.id, date: today(), reason: 'x', lines: [line(1000)] }, 400); // reason too short
      const res = await Promise.all([1, 2, 3, 4].map(() => http().post('/books/credit-notes').set(bearer(x.tok)).send({ documentId: inv.id, date: today(), reason: 'Concurrent credit', lines: [line(60000)] })));
      expect(res.filter((r) => r.status === 201)).toHaveLength(1); // 60% each: only one fits
      const rest = await x.o.post('/books/credit-notes', { documentId: inv.id, date: today(), reason: 'Rest of it', lines: [line(40000)] });
      expect(rest.totalPaise).toBe(47200); expect((await x.o.get(`/books/invoices/${inv.id}`)).status).toBe('CREDITED');
      const other = await org(); await other.o.get(`/books/credit-notes/${rest.id}`, 404); await other.o.post(`/books/credit-notes/${rest.id}/void`, {}, 404);
      expect((await x.o.get('/books/credit-notes')).total).toBe(2); expect((await x.o.get('/books/reports/receivables-aging')).totals.totalPaise).toBe(0);
    });
  });

  describe('debit notes', () => {
    it('reduce what is owed to a vendor and credit the bill’s expense account', async () => {
      const x = await org(); const v = await x.o.post('/books/parties', { kind: 'VENDOR', name: 'Paper Co', stateCode: '27' });
      const bill = await x.o.post('/books/bills', { vendorId: v.id, expenseAccountId: x.byCode('5900'), issueDate: today(), dueDate: today(), lines: [line(1000000)] });
      await x.o.post('/books/debit-notes', { documentId: bill.id, date: today(), reason: 'Goods defective', lines: [line(200000)] }, 409); // not approved yet
      await x.o.post(`/books/bills/${bill.id}/approve`);
      const dn = await x.o.post('/books/debit-notes', { documentId: bill.id, date: today(), reason: 'Goods defective', lines: [line(200000)] });
      expect(dn).toMatchObject({ number: 'DN-00001', totalPaise: 236000, kind: 'DEBIT' });
      expect(await x.o.get(`/books/bills/${bill.id}`)).toMatchObject({ creditedPaise: 236000, status: 'PARTIAL' });
      const t = await x.tb(); expect(t.balanced).toBe(true); expect(t.net('5900')).toBe(1000000 - 200000); expect(t.net('2000')).toBe(-(1180000 - 236000));
      const ag = await x.o.get('/books/reports/payables-aging'); expect(ag.totals.totalPaise).toBe(1180000 - 236000); expect(ag.rows[0].vendor).toBe('Paper Co');
      await x.o.post('/books/debit-notes', { documentId: bill.id, date: today(), reason: 'Too much', lines: [line(900000)] }, 409);
      await x.o.post('/books/payments', { kind: 'MADE', documentId: bill.id, amountPaise: 944000, date: today(), accountId: x.acct('BANK') });
      expect((await x.o.get(`/books/bills/${bill.id}`)).status).toBe('PAID');
      await x.o.post(`/books/debit-notes/${dn.id}/void`); expect((await x.o.get(`/books/bills/${bill.id}`)).creditedPaise).toBe(0);
      await x.o.post('/books/credit-notes', { documentId: bill.id, date: today(), reason: 'wrong kind', lines: [line(100)] }, 404); // a bill is not an invoice
    });
  });

  describe('bills from purchase orders', () => {
    async function po(x: O) {
      const wh = (await x.o.post('/inventory/warehouses', { code: 'W', name: 'W' })).id;
      const prod = (await x.o.post('/inventory/products', { sku: 'WID', name: 'Widget', costPaise: 10000, hsn: '8471', gstRate: 18 })).id;
      const sup = (await x.o.post('/inventory/partners', { kind: 'SUPPLIER', name: 'Widget Supplies' })).id;
      const p = await x.o.post('/inventory/purchase-orders', { supplierId: sup, warehouseId: wh, lines: [{ productId: prod, qty: 20, unitCostPaise: 10000 }] });
      await x.o.post(`/inventory/purchase-orders/${p.id}/place`); return { p, lineId: p.lines[0].id as string };
    }
    const bill = (id: string, extra: any = {}) => ({ purchaseOrderId: id, vendorRef: 'SUP-77', issueDate: today(), dueDate: today(), ...extra });

    it('bills only received goods, debits GRNI instead of an expense, and clears the accrual', async () => {
      const x = await org(); const { p, lineId } = await po(x);
      await x.o.post('/books/bills/from-po', bill(p.id), 409); // nothing received
      await x.o.post(`/inventory/purchase-orders/${p.id}/receive`, { lines: [{ lineId, qty: 12 }] });
      await x.o.post(`/inventory/purchase-orders/${p.id}/return`, { lines: [{ lineId, qty: 2 }] });
      await outbox.processAll();
      let t = await x.tb(); expect(t.net('2050')).toBe(-(12 - 2) * 10000); // receipts less returns sit in GRNI
      const un = await x.o.get('/books/purchase-orders/unbilled'); expect(un).toHaveLength(1); expect(un[0]).toMatchObject({ supplier: 'Widget Supplies', billableValuePaise: 100000 });
      const b = await x.o.post('/books/bills/from-po', bill(p.id));
      expect(b).toMatchObject({ status: 'DRAFT', subtotalPaise: 100000, totalPaise: 118000, cgstPaise: 9000, sgstPaise: 9000, purchaseOrderId: p.id }); expect(b.lines[0]).toMatchObject({ quantity: '10', hsn: '8471' });
      await x.o.post('/books/bills/from-po', bill(p.id), 409); // already reserved by the draft
      await x.o.patch(`/books/bills/${b.id}`, { lines: [line(1)] }, 409); // PO bill lines are fixed
      await x.o.post(`/books/bills/${b.id}/approve`);
      t = await x.tb(); expect(t.balanced).toBe(true); expect(t.net('2050')).toBe(0); expect(t.net('2000')).toBe(-118000); expect(t.net('5900')).toBe(0); // GRNI cleared, nothing expensed
      expect((await x.o.get('/books/reports/grni')).purchaseOrderUnbilledPaise).toBe(0);
      // the vendor was created from the supplier and is reused
      const vendors = (await x.o.get('/books/parties?kind=VENDOR')).items; expect(vendors.map((v: any) => v.name)).toEqual(['Widget Supplies']);
      // later receipts become billable; concurrent requests bill them once
      await x.o.post(`/inventory/purchase-orders/${p.id}/receive`, { lines: [{ lineId, qty: 8 }] }); await outbox.processAll();
      const grni = await x.o.get('/books/reports/grni'); expect(grni.rows[0]).toMatchObject({ number: 'PO-00001', unbilledValuePaise: 80000 });
      const res = await Promise.all([1, 2, 3].map(() => http().post('/books/bills/from-po').set(bearer(x.tok)).send(bill(p.id))));
      expect(res.filter((r) => r.status === 201)).toHaveLength(1);
      expect((await x.o.get('/books/parties?kind=VENDOR')).total).toBe(1);
      // deleting the draft gives the quantity back; voiding an approved bill does too
      const d2 = res.find((r) => r.status === 201)!.body; await x.o.del(`/books/bills/${d2.id}`);
      expect((await x.o.get('/books/purchase-orders/unbilled'))[0].billableValuePaise).toBe(80000);
      await x.o.post(`/books/bills/${b.id}/void`);
      expect((await x.o.get('/books/purchase-orders/unbilled'))[0].billableValuePaise).toBe(180000);
      t = await x.tb(); expect(t.net('2050')).toBe(-(18 * 10000)); expect(t.balanced).toBe(true);
      await expect(raw.$executeRawUnsafe(`UPDATE inv_purchase_lines SET "billedQty" = "receivedQty" + 1 WHERE id = '${lineId}'`)).rejects.toThrow();
    });

    it('a debit note against a PO bill returns goods billed earlier: credits GRNI', async () => {
      const x = await org(); const { p, lineId } = await po(x);
      await x.o.post(`/inventory/purchase-orders/${p.id}/receive`, { lines: [{ lineId, qty: 5 }] });
      const b = await x.o.post('/books/bills/from-po', bill(p.id)); await x.o.post(`/books/bills/${b.id}/approve`);
      await x.o.post(`/inventory/purchase-orders/${p.id}/return`, { lines: [{ lineId, qty: 1 }] }); await outbox.processAll(); // GRNI debited by the return value (₹100) → now over-cleared
      expect((await x.tb()).net('2050')).toBe(10000);
      await x.o.post('/books/debit-notes', { documentId: b.id, date: today(), reason: 'Returned 1 unit', lines: [{ description: 'Widget returned', quantity: 1, ratePaise: 10000, gstRate: 18 }] });
      expect((await x.tb()).net('2050')).toBe(0); // the debit note credited GRNI because the bill's account is GRNI
    });
  });

  describe('salary payments', () => {
    it('pays a finalized run once from a bank account and clears Salaries Payable', async () => {
      const x = await org(); const month = prevMonth();
      await x.o.post('/people/employees', { fullName: 'Asha Rao', email: `${uniq('a')}@test.dev`, joinDate: '2020-01-01', monthlyGrossPaise: 3000000 });
      const run = await x.o.post('/people/payroll', { month });
      await x.o.post('/books/salary-payments', { runId: run.id, accountId: x.acct('BANK'), date: today() }, 409); // still a draft
      await x.o.post(`/people/payroll/${run.id}/finalize`);
      await x.o.post('/books/salary-payments', { runId: run.id, accountId: x.acct('BANK'), date: today() }, 409); // journal not posted yet
      await outbox.processAll();
      const list = await x.o.get('/books/salary-payments'); expect(list[0]).toMatchObject({ month, netPaise: 3000000, journalPosted: true, payment: null });
      await x.o.post('/books/salary-payments', { runId: run.id, accountId: x.acct('AR'), date: today() }, 400); // not a bank/cash account
      const pay = await x.o.post('/books/salary-payments', { runId: run.id, accountId: x.acct('BANK'), date: today(), reference: 'NEFT-1' });
      expect(pay.amountPaise).toBe(3000000);
      await x.o.post('/books/salary-payments', { runId: run.id, accountId: x.acct('BANK'), date: today() }, 409);
      const t = await x.tb(); expect(t.balanced).toBe(true); expect(t.net('2300')).toBe(0); expect(t.net('5250')).toBe(3000000); expect(t.net('1020') + t.net('1010')).toBe(-3000000);
      expect((await x.o.get('/books/salary-payments'))[0].payment.reference).toBe('NEFT-1');
      await expect(raw.$executeRawUnsafe(`UPDATE books_salary_payments SET "amountPaise" = 1 WHERE id = '${pay.id}'`)).rejects.toThrow(/immutable/);
      const acc = await x.staff('ACCOUNTANT'); await acc.get('/books/salary-payments', 403); // books.admin only
      const other = await org(); await other.o.post('/books/salary-payments', { runId: run.id, accountId: other.acct('BANK'), date: today() }, 404);
    });
  });
});
