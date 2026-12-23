import { bearer, createApp, registerOrg } from './helpers';

describe('Stock takes, product import, cash flow and budgets (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });
  const http = () => ctx.http();

  async function setup() {
    const a = await registerOrg(http); const t = bearer(a.accessToken);
    const call = (method: 'post' | 'put' | 'patch') => async (url: string, body: any = {}, code = method === 'post' ? 201 : 200) => (await http()[method](url).set(t).send(body).expect(code)).body;
    const get = async (url: string, code = 200) => (await http().get(url).set(t).expect(code)).body;
    return { t, get, post: call('post'), put: call('put'), patch: call('patch') };
  }

  it('imports products all-or-nothing and posts count differences as adjustments', async () => {
    const x = await setup();
    await x.post('/inventory/products/import', { csv: 'sku,name,costRupees\nA-1,Widget,10\nB-1,,abc' }, 400);
    expect((await x.get('/inventory/products')).total).toBe(0);
    expect(await x.post('/inventory/products/import', { csv: 'sku,name,costRupees,sellRupees\nA-1,Widget,10.50,20\nB-1,"Bolt, small",1,2' }, 200)).toEqual({ created: 2, updated: 0 });
    expect(await x.post('/inventory/products/import', { csv: 'sku,name\nA-1,Widget Pro' }, 200)).toEqual({ created: 0, updated: 1 });
    const csv = (await http().get('/inventory/products/export').set(x.t).expect(200)).text;
    expect(csv).toContain('A-1,Widget Pro,pcs,,10.50,20.00');
    const items = (await x.get('/inventory/products')).items; const a = items.find((p: any) => p.sku === 'A-1');
    const wh = await x.post('/inventory/warehouses', { code: 'MAIN', name: 'Main' });
    await x.post('/inventory/receipts', { warehouseId: wh.id, lines: [{ productId: a.id, qty: 10, unitCostPaise: 1000 }] });

    const take = await x.post('/inventory/stock-takes', { warehouseId: wh.id });
    expect(take.lines.find((l: any) => l.sku === 'A-1').expectedQty).toBe(10);
    await x.post(`/inventory/stock-takes/${take.id}/post`, {}, 400); // nothing counted
    await x.put(`/inventory/stock-takes/${take.id}/counts`, { lines: [{ productId: a.id, countedQty: 7 }] });
    expect(await x.post(`/inventory/stock-takes/${take.id}/post`, {}, 200)).toEqual({ posted: true, adjusted: 1 });
    expect((await x.get(`/inventory/products/${a.id}`)).onHand).toBe(7);
    await x.post(`/inventory/stock-takes/${take.id}/post`, {}, 409);

    const stale = await x.post('/inventory/stock-takes', { warehouseId: wh.id });
    await x.put(`/inventory/stock-takes/${stale.id}/counts`, { lines: [{ productId: a.id, countedQty: 7 }] });
    await x.post('/inventory/receipts', { warehouseId: wh.id, lines: [{ productId: a.id, qty: 1, unitCostPaise: 1000 }] });
    await x.post(`/inventory/stock-takes/${stale.id}/post`, {}, 409);

    const y = await setup();
    await y.get(`/inventory/stock-takes/${take.id}`, 404);
  });

  it('reports cash movement that ties back to the balance, and budget against actual', async () => {
    const x = await setup();
    await x.patch('/admin/organization', { gstin: '27AAPFU0939F1ZV' });
    const accounts = await x.get('/books/accounts');
    const list = accounts.items ?? accounts;
    const id = (code: string) => list.find((a: any) => a.code === code).id;
    const today = new Date().toISOString().slice(0, 10), month = today.slice(0, 7);
    const journal = (debit: string, credit: string, amountPaise: number) => x.post('/books/journal', { date: today, memo: 'test', lines: [{ accountId: id(debit), debitPaise: amountPaise }, { accountId: id(credit), creditPaise: amountPaise }] });
    await journal('1010', '3000', 100_000); // owner puts money in
    await journal('5100', '1010', 30_000); // rent paid
    await journal('1000', '1010', 5_000); // cash withdrawn: not a flow
    const f = await x.get(`/books/reports/cash-flow?from=${month}-01&to=${today}`);
    expect([f.openingPaise, f.financingPaise, f.operatingPaise, f.closingPaise]).toEqual([0, 100_000, -30_000, 70_000]);

    await x.put('/books/budgets', { month, lines: [{ accountId: id('1010'), amountPaise: 5 }] }, 400);
    const r = await x.put('/books/budgets', { month, lines: [{ accountId: id('5100'), amountPaise: 50_000 }] });
    const rent = r.rows.find((a: any) => a.code === '5100');
    expect([rent.budgetPaise, rent.actualPaise, rent.variancePaise, rent.usedPct]).toEqual([50_000, 30_000, 20_000, 60]);
    await x.get('/books/reports/budget?month=2030-13', 400);
  });
});
