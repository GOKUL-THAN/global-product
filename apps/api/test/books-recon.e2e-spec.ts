import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

const today = () => new Date().toISOString().slice(0, 10);
const ago = (n: number) => new Date(Date.now() - n * 86400e3).toISOString().slice(0, 10);

describe('Books bank reconciliation & period lock (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });

  async function org() {
    const a = await registerOrg(() => ctx.http()); const tok = a.accessToken;
    await ctx.http().patch('/admin/organization').set(bearer(tok)).send({ gstin: '27AAPFU0939F1ZV' }).expect(200);
    const as = (t: string) => ({
      post: async (url: string, body: any = {}, code = 201) => (await ctx.http().post(url).set(bearer(t)).send(body).expect(code)).body,
      put: async (url: string, body: any = {}, code = 200) => (await ctx.http().put(url).set(bearer(t)).send(body).expect(code)).body,
      get: async (url: string, code = 200) => (await ctx.http().get(url).set(bearer(t)).expect(code)).body,
    });
    const x = as(tok); const accts = await x.get('/books/accounts');
    const id = (k: string) => accts.find((a: any) => a.systemKey === k).id as string;
    const sub = async (role: string) => {
      const roles = await x.get('/admin/roles'); const email = `${uniq('r')}@test.dev`;
      await ctx.http().post('/admin/invitations').set(bearer(tok)).send({ email, roleId: roles.find((r: any) => r.key === role).id, products: ['books'] }).expect(201);
      const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
      await ctx.http().post('/auth/invitations/accept').send({ token, fullName: 'Sub Person', password: PW }).expect(200);
      return as((await ctx.http().post('/auth/login').send({ email, password: PW, organizationId: a.organizationId }).expect(200)).body.accessToken);
    };
    const manual = (date: string, amount: number, bank: string, other: string, memo = 'Manual') => x.post('/books/journal', { date, memo, lines: [{ accountId: bank, debitPaise: amount }, { accountId: other, creditPaise: amount }] });
    return { x, id, sub, manual, orgId: a.organizationId as string };
  }

  it('imports statements idempotently and validates input', async () => {
    const { x, id } = await org(); const bank = id('BANK');
    const line = { date: ago(3), description: 'NEFT from Zenith', reference: 'N1', amountPaise: 500000 };
    expect(await x.post('/books/bank/import', { accountId: bank, lines: [line, { ...line, date: ago(2), description: 'Cheque 101', amountPaise: -120000 }] })).toMatchObject({ added: 2, skippedDuplicates: 0 });
    expect(await x.post('/books/bank/import', { accountId: bank, lines: [line] })).toMatchObject({ added: 0, skippedDuplicates: 1 }); // same file again
    // two genuinely identical lines in one file are both kept
    expect((await x.post('/books/bank/import', { accountId: bank, lines: [{ date: ago(1), description: 'UPI', amountPaise: 100 }, { date: ago(1), description: 'UPI', amountPaise: 100 }] })).added).toBe(2);
    expect((await x.get(`/books/bank/lines?accountId=${bank}`)).total).toBe(4);
    await x.post('/books/bank/import', { accountId: bank, lines: [] }, 400);
    await x.post('/books/bank/import', { accountId: bank, lines: [{ ...line, amountPaise: 0 }] }, 400);
    await x.post('/books/bank/import', { accountId: bank, lines: [{ ...line, date: '2030-01-01' }] }, 400);
    await x.post('/books/bank/import', { accountId: bank, lines: [{ ...line, date: '31/01/2026' }] }, 400);
    await x.post('/books/bank/import', { accountId: bank, lines: [{ ...line, date: '2026-02-30' }] }, 400);
    await x.post('/books/bank/import', { accountId: id('SALES'), lines: [line] }, 400); // income account
    await x.post('/books/bank/import', { accountId: '00000000-0000-4000-8000-000000000000', lines: [line] }, 404);
  });

  it('matches exactly, suggests candidates, auto-matches only the unambiguous, and unmatches', async () => {
    const { x, id, manual } = await org(); const bank = id('BANK'), sales = id('SALES');
    await manual(ago(3), 500000, bank, sales, 'Sale A'); await manual(ago(2), 70000, bank, sales, 'Sale B1'); await manual(ago(2), 70000, bank, sales, 'Sale B2'); // B is ambiguous
    await x.post('/books/bank/import', { accountId: bank, lines: [
      { date: ago(3), description: 'Deposit A', amountPaise: 500000 }, { date: ago(1), description: 'Deposit B', amountPaise: 70000 }, { date: ago(1), description: 'Unknown', amountPaise: 4242 }] });
    const lines = (await x.get(`/books/bank/lines?accountId=${bank}`)).items; const by = (d: string) => lines.find((l: any) => l.description === d);
    const candA = await x.get(`/books/bank/lines/${by('Deposit A').id}/candidates`); expect(candA).toHaveLength(1); expect(candA[0]).toMatchObject({ memo: 'Sale A', amountPaise: 500000, daysApart: 0 });
    expect(await x.get(`/books/bank/lines/${by('Deposit B').id}/candidates`)).toHaveLength(2);
    expect(await x.get(`/books/bank/lines/${by('Unknown').id}/candidates`)).toHaveLength(0);
    expect(await x.post('/books/bank/auto-match', { accountId: bank })).toEqual({ matched: 1, remaining: 2 }); // A only; B ambiguous, Unknown has none
    expect((await x.get(`/books/bank/lines?accountId=${bank}&status=matched`)).items.map((l: any) => l.description)).toEqual(['Deposit A']);
    // manual match of the ambiguous one; wrong amount and double use are refused
    const b1 = (await x.get(`/books/bank/lines/${by('Deposit B').id}/candidates`)); expect(b1).toHaveLength(2);
    await x.post(`/books/bank/lines/${by('Deposit B').id}/match`, { journalLineId: candA[0].journalLineId }, 400); // already used / wrong amount
    await x.post(`/books/bank/lines/${by('Unknown').id}/match`, { journalLineId: b1[0].journalLineId }, 400); // amount differs
    await x.post(`/books/bank/lines/${by('Deposit B').id}/match`, { journalLineId: b1[0].journalLineId });
    await x.post(`/books/bank/lines/${by('Deposit B').id}/match`, { journalLineId: b1[1].journalLineId }, 409); // line already matched
    await x.post('/books/bank/import', { accountId: bank, lines: [{ date: ago(1), description: 'Deposit B twin', amountPaise: 70000 }] });
    const twin = (await x.get(`/books/bank/lines?accountId=${bank}&status=unmatched`)).items.find((l: any) => l.description === 'Deposit B twin');
    await x.post(`/books/bank/lines/${twin.id}/match`, { journalLineId: b1[0].journalLineId }, 409); // ledger line already claimed by another statement line
    await x.post(`/books/bank/lines/${by('Deposit A').id}/match`, { journalLineId: b1[0].journalLineId }, 400); // different amount
    expect(await x.get(`/books/bank/lines/${by('Deposit B').id}/candidates`, 400)).toBeTruthy();
    // unmatch frees both sides
    await x.post(`/books/bank/lines/${by('Deposit B').id}/unmatch`); await x.post(`/books/bank/lines/${by('Deposit B').id}/unmatch`, {}, 400);
    expect(await x.get(`/books/bank/lines/${by('Deposit B').id}/candidates`)).toHaveLength(2);
    await x.post('/books/bank/lines/00000000-0000-4000-8000-000000000000/unmatch', {}, 404);
  });

  it('posts an entry from a statement line (bank charge) and matches it atomically; summary reconciles', async () => {
    const { x, id, manual } = await org(); const bank = id('BANK'); const expense = (await x.get('/books/accounts')).find((a: any) => a.type === 'EXPENSE').id;
    await manual(ago(5), 1000000, bank, id('SALES'), 'Opening deposit');
    await x.post('/books/bank/import', { accountId: bank, lines: [{ date: ago(5), description: 'Deposit', amountPaise: 1000000 }, { date: ago(1), description: 'SMS charges', amountPaise: -23600 }] });
    await x.post('/books/bank/auto-match', { accountId: bank });
    let s = await x.get(`/books/bank/summary?accountId=${bank}`);
    expect(s).toMatchObject({ bookBalancePaise: 1000000, clearedBalancePaise: 1000000, reconciled: false, unclearedLedger: { count: 0, netPaise: 0 }, statement: { matchedCount: 1, unmatchedCount: 1, unmatchedNetPaise: -23600 } });
    const charge = (await x.get(`/books/bank/lines?accountId=${bank}&status=unmatched`)).items[0];
    await x.post(`/books/bank/lines/${charge.id}/entry`, { counterAccountId: bank }, 400); // same account
    const r = await x.post(`/books/bank/lines/${charge.id}/entry`, { counterAccountId: expense, memo: 'Bank SMS charges' });
    expect(r.entryNumber).toMatch(/^JE-/); expect(r.line.matched).toBe(true);
    await x.post(`/books/bank/lines/${charge.id}/entry`, { counterAccountId: expense }, 400); // already matched
    s = await x.get(`/books/bank/summary?accountId=${bank}`);
    expect(s).toMatchObject({ bookBalancePaise: 976400, clearedBalancePaise: 976400, reconciled: true, statement: { totalPaise: 976400, unmatchedCount: 0 } }); // book balance agrees with the statement
    // an un-cleared ledger item shows as uncleared
    await manual(ago(0), 5000, bank, id('SALES'), 'In transit'); s = await x.get(`/books/bank/summary?accountId=${bank}`);
    expect(s).toMatchObject({ bookBalancePaise: 981400, clearedBalancePaise: 976400, unclearedLedger: { count: 1, netPaise: 5000 } });
  });

  it('locks a period: nothing can be posted into it, reopening needs a reason and is audited', async () => {
    const { x, id, manual, sub, orgId } = await org(); const bank = id('BANK'), sales = id('SALES');
    await manual(ago(10), 100, bank, sales, 'Old');
    expect(await x.get('/books/period-lock')).toMatchObject({ lockedThrough: null });
    await x.put('/books/period-lock', { lockedThrough: ago(-3) }, 400); // future
    await x.put('/books/period-lock', { lockedThrough: '2026-13-01' }, 400);
    await x.put('/books/period-lock', { lockedThrough: 'x' }, 400);
    const l = await x.put('/books/period-lock', { lockedThrough: ago(5) }); expect(l).toMatchObject({ lockedThrough: ago(5), reopened: false });
    const e = await x.post('/books/journal', { date: ago(7), memo: 'Backdated', lines: [{ accountId: bank, debitPaise: 1 }, { accountId: sales, creditPaise: 1 }] }, 400);
    expect(JSON.stringify(e)).toMatch(/locked through/);
    await x.post('/books/journal', { date: ago(5), memo: 'On the lock date', lines: [{ accountId: bank, debitPaise: 1 }, { accountId: sales, creditPaise: 1 }] }, 400);
    await manual(ago(4), 100, bank, sales, 'After lock'); // open period still works
    // invoices dated inside the period cannot be issued
    const c = await x.post('/books/parties', { kind: 'CUSTOMER', name: 'Zenith', stateCode: '27' });
    const inv = await x.post('/books/invoices', { customerId: c.id, issueDate: ago(8), dueDate: today(), lines: [{ description: 'S', quantity: 1, ratePaise: 10000, gstRate: 18 }] });
    await x.post(`/books/invoices/${inv.id}/send`, {}, 400);
    // the database refuses too, even bypassing the service
    await expect((async () => { const { PrismaClient } = await import('@prisma/client'); const p = new PrismaClient(); try { await p.$executeRawUnsafe(`INSERT INTO books_journal_entries (id, "organizationId", number, date, memo, source) SELECT gen_random_uuid(), "organizationId", 'JE-RAW', '${ago(8)}', 'raw', 'MANUAL' FROM books_period_locks WHERE "organizationId" = '${orgId}'::uuid`); } finally { await p.$disconnect(); } })()).rejects.toThrow(/locked/);
    // moving the lock later is fine; earlier needs a reason; accountants (write) cannot change it
    await x.put('/books/period-lock', { lockedThrough: ago(2) });
    await x.put('/books/period-lock', { lockedThrough: ago(9) }, 400);
    const re = await x.put('/books/period-lock', { lockedThrough: ago(9), reason: 'Correcting a missed invoice' }); expect(re).toMatchObject({ reopened: true, lockedThrough: ago(9) });
    await x.post(`/books/invoices/${inv.id}/send`); // now allowed (dated ago(8) > ago(9))
    const acct = await sub('ACCOUNTANT'); await acct.get('/books/period-lock'); await acct.put('/books/period-lock', { lockedThrough: ago(30) }, 403);
    const audit = (await x.get('/admin/audit-logs?pageSize=100')).items.map((a: any) => a.action); expect(audit).toEqual(expect.arrayContaining(['books.period.locked', 'books.period.reopened']));
  });

  it('isolates tenants', async () => {
    const a = await org(); const b = await org();
    await a.x.post('/books/bank/import', { accountId: a.id('BANK'), lines: [{ date: ago(1), description: 'Mine', amountPaise: 1 }] });
    const line = (await a.x.get(`/books/bank/lines?accountId=${a.id('BANK')}`)).items[0];
    await b.x.get(`/books/bank/lines?accountId=${a.id('BANK')}`, 404); await b.x.post(`/books/bank/lines/${line.id}/unmatch`, {}, 404); await b.x.get(`/books/bank/lines/${line.id}/candidates`, 404);
    await b.x.post('/books/bank/import', { accountId: a.id('BANK'), lines: [{ date: ago(1), description: 'x', amountPaise: 1 }] }, 404);
    await b.manual(ago(9), 5, b.id('BANK'), b.id('SALES')); await b.x.put('/books/period-lock', { lockedThrough: ago(1) });
    await a.manual(ago(3), 5, a.id('BANK'), a.id('SALES')); // a's books are unaffected by b's lock
  });
});
