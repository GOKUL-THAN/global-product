import { OutboxService } from '../src/integration/outbox.service';
import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

const ymd = (n: number) => new Date(Date.now() + n * 86400e3).toISOString().slice(0, 10);

describe('CRM quotes (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>; let outbox: OutboxService;
  beforeAll(async () => { ctx = await createApp(); outbox = ctx.app.get(OutboxService); });
  afterAll(async () => { await ctx.app.close(); });

  async function org(gstin = true) {
    const a = await registerOrg(() => ctx.http()); const tok = a.accessToken;
    if (gstin) await ctx.http().patch('/admin/organization').set(bearer(tok)).send({ gstin: '27AAPFU0939F1ZV' }).expect(200);
    const as = (t: string) => ({
      post: async (url: string, body: any = {}, code = 201) => (await ctx.http().post(url).set(bearer(t)).send(body).expect(code)).body,
      patch: async (url: string, body: any = {}, code = 200) => (await ctx.http().patch(url).set(bearer(t)).send(body).expect(code)).body,
      del: async (url: string, code = 200) => (await ctx.http().delete(url).set(bearer(t)).expect(code)).body,
      get: async (url: string, code = 200) => (await ctx.http().get(url).set(bearer(t)).expect(code)).body,
    });
    const x = as(tok);
    const viewer = async () => { // EMPLOYEE has no CRM; use a custom read-only role
      const role = await x.post('/admin/roles', { name: `CRM view ${uniq('')}`, permissions: ['crm.read'] }); const email = `${uniq('v')}@test.dev`;
      await ctx.http().post('/admin/invitations').set(bearer(tok)).send({ email, roleId: role.id, products: ['crm'] }).expect(201);
      const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
      await ctx.http().post('/auth/invitations/accept').send({ token, fullName: 'View Only', password: PW }).expect(200);
      return as((await ctx.http().post('/auth/login').send({ email, password: PW, organizationId: a.organizationId }).expect(200)).body.accessToken);
    };
    const deal = async (stage = 'PROPOSAL') => { const acc = await x.post('/crm/accounts', { name: `Acct ${uniq('')}` }); return x.post('/crm/deals', { name: `Deal ${uniq('')}`, amountPaise: 1, accountId: acc.id, stage }); };
    return { x, a, viewer, deal };
  }
  const line = (rate: number, extra: any = {}) => ({ description: 'Consulting', quantity: 1, ratePaise: rate, gstRate: 18, ...extra });
  const quote = (dealId: string, extra: any = {}) => ({ dealId, title: 'Annual support', validUntil: ymd(14), lines: [line(1000000)], ...extra });

  it('computes GST exactly: intra-state CGST+SGST, inter-state IGST, rounding per line', async () => {
    const { x, deal } = await org(); const d = await deal();
    const q = await x.post('/crm/quotes', quote(d.id, { lines: [line(1000000, { quantity: 2.5 }), line(33333, { quantity: 3, gstRate: 5, hsn: '998313' }), line(5000, { gstRate: 0 })] }));
    // 25,00,000×… : 2.5×10,00,000=2,500,000 (tax 450,000); 3×33,333=99,999 (tax 5,000); 5,000 (0)
    expect(q).toMatchObject({ number: 'QT-00001', status: 'DRAFT', intraState: true, subtotalPaise: 2604999, cgstPaise: 227500, sgstPaise: 227500, igstPaise: 0, totalPaise: 3059999 });
    expect(q.lines.map((l: any) => l.taxablePaise)).toEqual([2500000, 99999, 5000]);
    const inter = await x.post('/crm/quotes', quote(d.id, { stateCode: '29' })); expect(inter).toMatchObject({ number: 'QT-00002', intraState: false, cgstPaise: 0, sgstPaise: 0, igstPaise: 180000, totalPaise: 1180000 });
    expect((await x.post('/crm/quotes', quote(d.id, { stateCode: '27' }))).intraState).toBe(true);
    const noGst = await org(false); const nd = await noGst.deal(); await noGst.x.post('/crm/quotes', quote(nd.id), 400); // org has no state yet
  });

  it('validates input', async () => {
    const { x, deal } = await org(); const d = await deal(); const bad = (extra: any) => x.post('/crm/quotes', quote(d.id, extra), 400);
    await bad({ lines: [] }); await bad({ title: 'x' }); await bad({ validUntil: ymd(-1) }); await bad({ validUntil: '2026-02-30' }); await bad({ validUntil: 'soon' });
    await bad({ lines: [line(100, { gstRate: 7 })] }); await bad({ lines: [line(100, { quantity: 0 })] }); await bad({ lines: [line(-5)] }); await bad({ lines: [line(100, { hsn: 'ab' })] }); await bad({ stateCode: '99X' });
    await x.post('/crm/quotes', quote('00000000-0000-4000-8000-000000000000'), 400);
    await x.post('/crm/quotes', { ...quote(d.id), extra: 1 }, 400);
  });

  it('runs the draft → sent → accepted lifecycle; acceptance wins the deal and creates the Books draft invoice once', async () => {
    const { x, deal } = await org(); const d = await deal(); const q = await x.post('/crm/quotes', quote(d.id));
    await x.post(`/crm/quotes/${q.id}/accept`, {}, 400); await x.post(`/crm/quotes/${q.id}/reject`, { note: 'no' }, 400); // not sent yet
    const upd = await x.patch(`/crm/quotes/${q.id}`, { title: 'Revised', lines: [line(2000000)] }); expect(upd).toMatchObject({ title: 'Revised', subtotalPaise: 2000000, totalPaise: 2360000 }); expect(upd.lines).toHaveLength(1);
    expect((await x.post(`/crm/quotes/${q.id}/send`)).status).toBe('SENT');
    await x.patch(`/crm/quotes/${q.id}`, { title: 'Late edit' }, 400); await x.del(`/crm/quotes/${q.id}`, 400); await x.post(`/crm/quotes/${q.id}/send`, {}, 400);
    const acc = await x.post(`/crm/quotes/${q.id}/accept`, { note: 'PO received' }); expect(acc).toMatchObject({ status: 'ACCEPTED', decisionNote: 'PO received' });
    expect(await x.get(`/crm/deals/${d.id}`)).toMatchObject({ stage: 'WON', amountPaise: 2000000, probability: 100 }); // deal amount = quote subtotal
    await x.post(`/crm/quotes/${q.id}/accept`, {}, 400); await x.post(`/crm/quotes/${q.id}/reject`, { note: 'changed mind' }, 400);
    await outbox.processAll(); await outbox.processAll();
    const inv = (await x.get('/books/invoices')).items; expect(inv).toHaveLength(1); expect(inv[0]).toMatchObject({ status: 'DRAFT', subtotalPaise: 2000000 });
    // closed deals take no new quotes
    await x.post('/crm/quotes', quote(d.id), 400); await x.post(`/crm/quotes/${q.id}/duplicate`, {}, 400);
  });

  it('bills exactly what was quoted: invoice lines, HSN, GST and place of supply come from the accepted quote', async () => {
    const { x, deal } = await org(); const d = await deal();
    const q = await x.post('/crm/quotes', quote(d.id, { stateCode: '29', lines: [line(1000000, { quantity: 2.5, hsn: '998313' }), line(33333, { quantity: 3, gstRate: 5, description: 'Licence' }), line(5000, { gstRate: 0, description: 'Courier' })] }));
    expect(q.intraState).toBe(false); await x.post(`/crm/quotes/${q.id}/send`);
    expect((await x.get(`/crm/quotes/${q.id}`)).invoiceId).toBeNull();
    await x.post(`/crm/quotes/${q.id}/accept`); await outbox.processAll(); await outbox.processAll();
    const list = (await x.get('/books/invoices')).items; expect(list).toHaveLength(1);
    const inv = await x.get(`/books/invoices/${list[0].id}`);
    expect(inv).toMatchObject({ status: 'DRAFT', placeOfSupply: '29', subtotalPaise: q.subtotalPaise, cgstPaise: 0, sgstPaise: 0, igstPaise: q.igstPaise, totalPaise: q.totalPaise }); // identical to the quote, to the paisa
    expect(inv.lines.map((l: any) => [l.description, l.hsn, Number(l.quantity), l.ratePaise, l.gstRate, l.taxablePaise])).toEqual([['Consulting', '998313', 2.5, 1000000, 18, 2500000], ['Licence', null, 3, 33333, 5, 99999], ['Courier', null, 1, 5000, 0, 5000]]);
    expect(inv.notes).toContain(q.number);
    expect((await x.get(`/crm/quotes/${q.id}`)).invoiceId).toBe(list[0].id);
    await outbox.processAll(); expect((await x.get('/books/invoices')).total).toBe(1); // replays create nothing new
  });

  it('a deal won by hand still gets the single-line invoice; a zero-value quote bills nothing', async () => {
    const { x, deal } = await org(); const manual = await deal(); await x.patch(`/crm/deals/${manual.id}`, { amountPaise: 500000 }); await x.post(`/crm/deals/${manual.id}/stage`, { stage: 'WON' });
    const free = await deal(); const q = await x.post('/crm/quotes', quote(free.id, { lines: [line(0)] })); await x.post(`/crm/quotes/${q.id}/send`); await x.post(`/crm/quotes/${q.id}/accept`);
    await outbox.processAll(); await outbox.processAll();
    const inv = (await x.get('/books/invoices')).items; expect(inv).toHaveLength(1); expect(inv[0].subtotalPaise).toBe(500000);
    expect((await x.get(`/crm/quotes/${q.id}`)).invoiceId).toBeNull();
  });

  it('supersedes sibling quotes on acceptance, supports reject and duplicate, and guards expiry', async () => {
    const { x, deal } = await org(); const d = await deal();
    const a = await x.post('/crm/quotes', quote(d.id)); const b = await x.post('/crm/quotes', quote(d.id, { title: 'Option B', lines: [line(300000)] })); const c = await x.post('/crm/quotes', quote(d.id, { title: 'Option C' }));
    await x.post(`/crm/quotes/${a.id}/send`); await x.post(`/crm/quotes/${b.id}/send`);
    await x.post(`/crm/quotes/${a.id}/reject`, { note: 'x' }, 400); // reason too short
    expect((await x.post(`/crm/quotes/${a.id}/reject`, { note: 'Too expensive' }))).toMatchObject({ status: 'REJECTED', decisionNote: 'Too expensive' });
    const copy = await x.post(`/crm/quotes/${a.id}/duplicate`); expect(copy).toMatchObject({ status: 'DRAFT', title: 'Annual support (copy)', totalPaise: a.totalPaise }); expect(copy.number).not.toBe(a.number);
    await x.post(`/crm/quotes/${b.id}/accept`);
    const st = Object.fromEntries((await x.get(`/crm/quotes?dealId=${d.id}&pageSize=50`)).items.map((q: any) => [q.title, q.status]));
    expect(st).toMatchObject({ 'Annual support': 'REJECTED', 'Option B': 'ACCEPTED', 'Option C': 'SUPERSEDED', 'Annual support (copy)': 'SUPERSEDED' });
    expect((await x.get(`/crm/quotes?status=ACCEPTED`)).total).toBe(1); await x.get(`/crm/quotes?status=BOGUS`, 400);
    await x.get(`/crm/quotes/${c.id}`); await x.del(`/crm/quotes/${c.id}`, 400); // superseded drafts are history now
    // expiry: a sent quote whose date has passed cannot be accepted and is flagged
    const d2 = await deal(); const e = await x.post('/crm/quotes', quote(d2.id, { validUntil: ymd(0) })); await x.post(`/crm/quotes/${e.id}/send`);
    const { PrismaClient } = await import('@prisma/client'); const p = new PrismaClient(); try { await p.$executeRawUnsafe(`UPDATE crm_quotes SET "validUntil" = CURRENT_DATE - 2 WHERE id = '${e.id}'`); } finally { await p.$disconnect(); }
    expect((await x.get(`/crm/quotes/${e.id}`)).expired).toBe(true); await x.post(`/crm/quotes/${e.id}/accept`, {}, 400);
  });

  it('blocks accepting a quote on a deal that was lost, and enforces one accepted quote per deal in the database', async () => {
    const { x, deal } = await org(); const d = await deal(); const q = await x.post('/crm/quotes', quote(d.id)); await x.post(`/crm/quotes/${q.id}/send`);
    await x.post(`/crm/deals/${d.id}/stage`, { stage: 'LOST', lostReason: 'Went with a competitor' });
    await x.post(`/crm/quotes/${q.id}/accept`, {}, 400);
    const d3 = await deal(); const q1 = await x.post('/crm/quotes', quote(d3.id)); const q2 = await x.post('/crm/quotes', quote(d3.id));
    const { PrismaClient } = await import('@prisma/client'); const p = new PrismaClient();
    try { await p.$executeRawUnsafe(`UPDATE crm_quotes SET status = 'ACCEPTED' WHERE id = '${q1.id}'`); await expect(p.$executeRawUnsafe(`UPDATE crm_quotes SET status = 'ACCEPTED' WHERE id = '${q2.id}'`)).rejects.toThrow(/23505|duplicate|unique/i); await expect(p.$executeRawUnsafe(`UPDATE crm_quotes SET status = 'WEIRD' WHERE id = '${q2.id}'`)).rejects.toThrow(/23514|status_chk|check/i); } finally { await p.$disconnect(); }
  });

  it('enforces permissions and tenant isolation', async () => {
    const o = await org(); const d = await o.deal(); const q = await o.x.post('/crm/quotes', quote(d.id)); await o.x.post(`/crm/quotes/${q.id}/send`);
    const v = await o.viewer(); expect((await v.get(`/crm/quotes/${q.id}`)).number).toBe(q.number); expect((await v.get('/crm/quotes')).total).toBe(1);
    await v.post('/crm/quotes', quote(d.id), 403); await v.post(`/crm/quotes/${q.id}/accept`, {}, 403); await v.patch(`/crm/quotes/${q.id}`, { title: 'zz' }, 403); await v.del(`/crm/quotes/${q.id}`, 403);
    const other = await org(); const od = await other.deal();
    await other.x.get(`/crm/quotes/${q.id}`, 404); await other.x.post(`/crm/quotes/${q.id}/accept`, {}, 404); await other.x.post(`/crm/quotes/${q.id}/duplicate`, {}, 404); await other.x.post('/crm/quotes', quote(d.id), 400); // someone else's deal
    expect((await other.x.get('/crm/quotes')).total).toBe(0); expect(await other.x.post('/crm/quotes', quote(od.id))).toMatchObject({ number: 'QT-00001' }); // numbering is per organization
    await o.x.get('/crm/quotes/not-a-uuid', 400);
  });
});
