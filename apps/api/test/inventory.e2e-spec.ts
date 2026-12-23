import { PrismaClient } from '@prisma/client';
import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * 86400e3).toISOString().slice(0, 10);

describe('Inventory (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  const raw = new PrismaClient();
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); await raw.$disconnect(); });
  const http = () => ctx.http();

  async function setup() {
    const a = await registerOrg(http); const tok = a.accessToken;
    const post = async (url: string, body: any, code = 201) => (await http().post(url).set(bearer(tok)).send(body).expect(code)).body;
    const get = async (url: string) => (await http().get(url).set(bearer(tok)).expect(200)).body;
    const wh = async (code: string) => (await post('/inventory/warehouses', { code, name: `WH ${code}` })).id as string;
    const prod = async (sku: string, extra: any = {}) => (await post('/inventory/products', { sku, name: `Product ${sku}`, costPaise: 10000, ...extra })).id as string;
    const level = async (productId: string, warehouseId: string) => { const r = await raw.invStockLevel.findFirst({ where: { productId, warehouseId } }); return { qty: r?.qty ?? 0, value: Number(r?.valuePaise ?? 0) }; };
    return { a, tok, post, get, wh, prod, level };
  }
  type S = Awaited<ReturnType<typeof setup>>;
  const receive = (s: S, warehouseId: string, productId: string, qty: number, unitCostPaise?: number, extra: any = {}) =>
    s.post('/inventory/receipts', { warehouseId, lines: [{ productId, qty, unitCostPaise, ...extra }] });

  describe('access & validation', () => {
    it('enforces permissions and product access', async () => {
      const s = await setup();
      const roles = (await http().get('/admin/roles').set(bearer(s.tok))).body;
      const mk = async (role: string, products: string[]) => {
        const email = `${uniq('i')}@test.dev`;
        await http().post('/admin/invitations').set(bearer(s.tok)).send({ email, roleId: roles.find((r: any) => r.key === role).id, products }).expect(201);
        const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
        await http().post('/auth/invitations/accept').send({ token, fullName: 'Member Name', password: PW }).expect(200);
        return (await http().post('/auth/login').send({ email, password: PW, organizationId: s.a.organizationId }).expect(200)).body.accessToken as string;
      };
      const support = await mk('SUPPORT_AGENT', ['desk']);
      await http().get('/inventory/products').set(bearer(support)).expect(403);
      const sales = await mk('SALES_EXECUTIVE', ['inventory']); // read only
      await http().get('/inventory/products').set(bearer(sales)).expect(200);
      await http().post('/inventory/products').set(bearer(sales)).send({ sku: 'A1', name: 'A' }).expect(403);
      const acc = await mk('ACCOUNTANT', ['inventory']); // read+write, no admin
      await http().post('/inventory/products').set(bearer(acc)).send({ sku: 'A1', name: 'A' }).expect(201);
      await http().post('/inventory/warehouses').set(bearer(acc)).send({ code: 'W', name: 'W' }).expect(403);
      await http().get('/inventory/dashboard').expect(401);
    });

    it('validates input and unique keys', async () => {
      const s = await setup();
      await s.post('/inventory/products', { sku: 'bad sku!', name: 'x' }, 400);
      await s.post('/inventory/products', { sku: 'S1', name: 'x', gstRate: 7 }, 400);
      await s.post('/inventory/products', { sku: 'S1', name: 'x', costPaise: -1 }, 400);
      await s.post('/inventory/products', { sku: 'S1', name: 'x', barcode: '12345678' });
      await s.post('/inventory/products', { sku: 'S1', name: 'dup' }, 409);
      await s.post('/inventory/products', { sku: 'S2', name: 'dupbar', barcode: '12345678' }, 409);
      const w = await s.wh('MAIN'); await s.post('/inventory/warehouses', { code: 'main', name: 'again' }, 409);
      const p = (await s.get('/inventory/products/lookup?code=12345678')).id;
      await s.post('/inventory/receipts', { warehouseId: w, lines: [{ productId: p, qty: 0 }] }, 400);
      await s.post('/inventory/receipts', { warehouseId: w, lines: [] }, 400);
      await s.post('/inventory/receipts', { warehouseId: w, lines: [{ productId: p, qty: 1.5 }] }, 400);
      await s.post('/inventory/receipts', { warehouseId: '00000000-0000-4000-8000-000000000000', lines: [{ productId: p, qty: 1 }] }, 400);
      await http().get('/inventory/products/lookup?code=nope').set(bearer(s.tok)).expect(404);
    });
  });

  describe('stock engine', () => {
    it('receives, values at weighted average and issues at that cost', async () => {
      const s = await setup(); const w = await s.wh('A'); const p = await s.prod('WAC');
      await receive(s, w, p, 10, 10000); // 10 @ ₹100
      await receive(s, w, p, 10, 20000); // 10 @ ₹200  → avg ₹150
      expect(await s.level(p, w)).toEqual({ qty: 20, value: 300000 });
      const out = await s.post('/inventory/issues', { warehouseId: w, lines: [{ productId: p, qty: 5 }] });
      expect(out.costPaise).toBe(75000); // 5 × ₹150
      expect(await s.level(p, w)).toEqual({ qty: 15, value: 225000 });
      await s.post('/inventory/issues', { warehouseId: w, lines: [{ productId: p, qty: 15 }] });
      expect(await s.level(p, w)).toEqual({ qty: 0, value: 0 }); // no rounding residue when emptied
      const v = await s.get('/inventory/reports/valuation'); expect(v.rows).toHaveLength(0);
    });

    it('rejects overdraw atomically — parallel issues can never drive stock negative', async () => {
      const s = await setup(); const w = await s.wh('A'); const p = await s.prod('RACE');
      await receive(s, w, p, 10, 10000);
      const rs = await Promise.all(Array.from({ length: 8 }, () => http().post('/inventory/issues').set(bearer(s.tok)).send({ warehouseId: w, lines: [{ productId: p, qty: 3 }] })));
      expect(rs.filter((r) => r.status === 201)).toHaveLength(3); // 3×3=9 ≤ 10
      expect(rs.filter((r) => r.status === 409)).toHaveLength(5);
      expect(await s.level(p, w)).toEqual({ qty: 1, value: 10000 });
    });

    it('a failing line rolls back the whole multi-line operation', async () => {
      const s = await setup(); const w = await s.wh('A'); const p1 = await s.prod('P1'), p2 = await s.prod('P2');
      await receive(s, w, p1, 5, 100);
      await s.post('/inventory/issues', { warehouseId: w, lines: [{ productId: p1, qty: 2 }, { productId: p2, qty: 1 }] }, 409);
      expect((await s.level(p1, w)).qty).toBe(5);
      expect(await raw.invMove.count({ where: { productId: p1, type: 'ISSUE' } })).toBe(0);
    });

    it('transfers between warehouses conserving quantity and value', async () => {
      const s = await setup(); const a = await s.wh('A'), b = await s.wh('B'); const p = await s.prod('TR');
      await receive(s, a, p, 7, 3333); // value 23331
      await s.post('/inventory/transfers', { fromWarehouseId: a, toWarehouseId: b, lines: [{ productId: p, qty: 3 }] });
      const la = await s.level(p, a), lb = await s.level(p, b);
      expect(la.qty + lb.qty).toBe(7); expect(la.value + lb.value).toBe(23331);
      expect(lb.qty).toBe(3);
      await s.post('/inventory/transfers', { fromWarehouseId: a, toWarehouseId: a, lines: [{ productId: p, qty: 1 }] }, 400);
      await s.post('/inventory/transfers', { fromWarehouseId: a, toWarehouseId: b, lines: [{ productId: p, qty: 99 }] }, 409);
      await http().patch(`/inventory/warehouses/${b}`).set(bearer(s.tok)).send({ isActive: false }).expect(409); // still holds stock
    });

    it('adjustments need a reason and admin rights, and show in the ledger', async () => {
      const s = await setup(); const w = await s.wh('A'); const p = await s.prod('ADJ');
      await receive(s, w, p, 4, 5000);
      await s.post('/inventory/adjustments', { warehouseId: w, productId: p, delta: -1, reason: 'Damaged in storage' });
      await s.post('/inventory/adjustments', { warehouseId: w, productId: p, delta: 2, reason: 'Count correction' });
      await s.post('/inventory/adjustments', { warehouseId: w, productId: p, delta: 0, reason: 'nothing' }, 400);
      await s.post('/inventory/adjustments', { warehouseId: w, productId: p, delta: 1, reason: '' }, 400);
      expect(await s.level(p, w)).toEqual({ qty: 5, value: 25000 }); // adjust-in valued at current average
      const m = await s.get(`/inventory/movements?productId=${p}&pageSize=100`);
      expect(m.items.map((x: any) => x.type).sort()).toEqual(['ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'RECEIPT']);
    });
  });


  describe('batch & serial tracking', () => {
    it('issues FEFO, never issues expired batches, and reports expiry', async () => {
      const s = await setup(); const w = await s.wh('A'); const p = await s.prod('MED', { tracking: 'BATCH' });
      await s.post('/inventory/receipts', { warehouseId: w, lines: [{ productId: p, qty: 5 }] }, 400); // batchNo required
      await receive(s, w, p, 5, 1000, { batchNo: 'OLD', expiryDate: iso(10) });
      await receive(s, w, p, 5, 1000, { batchNo: 'LATE', expiryDate: iso(200) });
      await receive(s, w, p, 4, 1000, { batchNo: 'GONE', expiryDate: iso(-5) });
      await receive(s, w, p, 1, 1000, { batchNo: 'OLD', expiryDate: iso(99) }).then(() => { throw new Error('should reject'); }, () => null);
      await s.post('/inventory/issues', { warehouseId: w, lines: [{ productId: p, qty: 3 }] }); // FEFO → OLD
      const detail = await s.get(`/inventory/products/${p}`);
      const q = (n: string) => detail.batches.find((b: any) => b.batchNo === n)?.qty;
      expect(q('OLD')).toBe(2); expect(q('LATE')).toBe(5); expect(q('GONE')).toBe(4);
      const exp = await s.get('/inventory/reports/expiring?days=30');
      expect(exp.items.map((x: any) => [x.batchNo, x.expired]).sort()).toEqual([['GONE', true], ['OLD', false]]);
      await s.post('/inventory/issues', { warehouseId: w, lines: [{ productId: p, qty: 4 }] }); // OLD 2 + LATE 2
      await s.post('/inventory/issues', { warehouseId: w, lines: [{ productId: p, qty: 4 }] }, 409); // only 3 usable; GONE is skipped
      await s.post('/inventory/issues', { warehouseId: w, lines: [{ productId: p, qty: 1, batchNo: 'GONE' }] }, 400);
      await s.post('/inventory/issues', { warehouseId: w, lines: [{ productId: p, qty: 3, batchNo: 'LATE' }] });
      expect((await s.level(p, w)).qty).toBe(4); // only the expired batch remains
      await http().patch(`/inventory/products/${p}`).set(bearer(s.tok)).send({ tracking: 'NONE' }).expect(409);
    });

    it('batch transfers carry batch identity and expiry', async () => {
      const s = await setup(); const a = await s.wh('A'), b = await s.wh('B'); const p = await s.prod('BT', { tracking: 'BATCH' });
      await receive(s, a, p, 6, 500, { batchNo: 'B1', expiryDate: iso(60) });
      await s.post('/inventory/transfers', { fromWarehouseId: a, toWarehouseId: b, lines: [{ productId: p, qty: 4, batchNo: 'B1' }] });
      const d = await s.get(`/inventory/products/${p}`);
      expect(d.batches.map((x: any) => [x.warehouseId, x.qty]).sort()).toEqual([[a, 2], [b, 4]].sort());
      expect(d.batches.every((x: any) => x.batchNo === 'B1' && x.expiryDate.slice(0, 10) === iso(60))).toBe(true);
    });

    it('tracks serial numbers: uniqueness, exact count, issue once, re-receive after issue', async () => {
      const s = await setup(); const a = await s.wh('A'), b = await s.wh('B'); const p = await s.prod('PHONE', { tracking: 'SERIAL' });
      await s.post('/inventory/receipts', { warehouseId: a, lines: [{ productId: p, qty: 2, serialNos: ['S1'] }] }, 400);
      await s.post('/inventory/receipts', { warehouseId: a, lines: [{ productId: p, qty: 2, serialNos: ['S1', 'S1'] }] }, 400);
      await receive(s, a, p, 3, 9000, { serialNos: ['S1', 'S2', 'S3'] });
      await s.post('/inventory/receipts', { warehouseId: b, lines: [{ productId: p, qty: 1, serialNos: ['S2'] }] }, 409); // already in stock
      await s.post('/inventory/issues', { warehouseId: a, lines: [{ productId: p, qty: 2 }] }, 400); // serials required
      await s.post('/inventory/issues', { warehouseId: a, lines: [{ productId: p, qty: 1, serialNos: ['S1'] }] });
      await s.post('/inventory/issues', { warehouseId: a, lines: [{ productId: p, qty: 1, serialNos: ['S1'] }] }, 409); // already issued
      await s.post('/inventory/issues', { warehouseId: a, lines: [{ productId: p, qty: 1, serialNos: ['NOPE'] }] }, 409);
      expect((await s.level(p, a)).qty).toBe(2); // failed issue rolled back
      await s.post('/inventory/transfers', { fromWarehouseId: a, toWarehouseId: b, lines: [{ productId: p, qty: 1, serialNos: ['S2'] }] });
      expect((await raw.invSerial.findFirst({ where: { productId: p, serialNo: 'S2' } }))!.warehouseId).toBe(b);
      await receive(s, a, p, 1, 9000, { serialNos: ['S1'] }); // customer return of a previously issued unit
      expect((await raw.invSerial.findFirst({ where: { productId: p, serialNo: 'S1' } }))!.status).toBe('IN_STOCK');
    });
  });

  describe('purchase orders', () => {
    it('draft → placed (gapless number) → partial → received → return', async () => {
      const s = await setup(); const w = await s.wh('A'); const p1 = await s.prod('P1'), p2 = await s.prod('P2');
      const sup = (await s.post('/inventory/partners', { kind: 'SUPPLIER', name: 'Acme Supplies' })).id;
      const cust = (await s.post('/inventory/partners', { kind: 'CUSTOMER', name: 'Walk-in' })).id;
      await s.post('/inventory/purchase-orders', { supplierId: cust, warehouseId: w, lines: [{ productId: p1, qty: 1, unitCostPaise: 1 }] }, 400); // wrong partner kind
      const po = await s.post('/inventory/purchase-orders', { supplierId: sup, warehouseId: w, lines: [{ productId: p1, qty: 10, unitCostPaise: 2000 }, { productId: p2, qty: 4, unitCostPaise: 5000 }] });
      expect(po.number).toBeNull(); expect(po.status).toBe('DRAFT');
      await s.post(`/inventory/purchase-orders/${po.id}/receive`, { lines: [{ lineId: po.lines[0].id, qty: 1 }] }, 409); // not placed
      const placed = await s.post(`/inventory/purchase-orders/${po.id}/place`, {});
      expect(placed.number).toBe('PO-00001');
      await s.post(`/inventory/purchase-orders/${po.id}/place`, {}, 409);
      await http().patch(`/inventory/purchase-orders/${po.id}`).set(bearer(s.tok)).send({ supplierId: sup, warehouseId: w, lines: [{ productId: p1, qty: 1, unitCostPaise: 1 }] }).expect(409);
      const [l1, l2] = po.lines;
      await s.post(`/inventory/purchase-orders/${po.id}/receive`, { lines: [{ lineId: l1.id, qty: 11 }] }, 409); // more than ordered
      await s.post(`/inventory/purchase-orders/${po.id}/receive`, { lines: [{ lineId: l1.id, qty: 6 }] });
      expect((await s.get(`/inventory/purchase-orders/${po.id}`)).status).toBe('PARTIAL');
      expect(await s.level(p1, w)).toEqual({ qty: 6, value: 12000 });
      await http().post(`/inventory/purchase-orders/${po.id}/cancel`).set(bearer(s.tok)).expect(409); // has receipts
      await s.post(`/inventory/purchase-orders/${po.id}/receive`, { lines: [{ lineId: l1.id, qty: 4 }, { lineId: l2.id, qty: 4 }] });
      expect((await s.get(`/inventory/purchase-orders/${po.id}`)).status).toBe('RECEIVED');
      await s.post(`/inventory/purchase-orders/${po.id}/receive`, { lines: [{ lineId: l2.id, qty: 1 }] }, 409);
      await s.post(`/inventory/purchase-orders/${po.id}/return`, { lines: [{ lineId: l2.id, qty: 5 }] }, 409); // only 4 received
      await s.post(`/inventory/purchase-orders/${po.id}/return`, { lines: [{ lineId: l2.id, qty: 1 }] });
      expect(await s.level(p2, w)).toEqual({ qty: 3, value: 15000 });
      const second = await s.post('/inventory/purchase-orders', { supplierId: sup, warehouseId: w, lines: [{ productId: p1, qty: 1, unitCostPaise: 1 }] });
      expect((await s.post(`/inventory/purchase-orders/${second.id}/place`, {})).number).toBe('PO-00002');
      const cancelled = await http().post(`/inventory/purchase-orders/${second.id}/cancel`).set(bearer(s.tok)).expect(201);
      expect(cancelled.body.status).toBe('CANCELLED');
      expect((await s.get('/inventory/purchase-orders?status=RECEIVED')).items).toHaveLength(1);
    });

    it('concurrent receipts cannot over-receive a line', async () => {
      const s = await setup(); const w = await s.wh('A'); const p = await s.prod('CONC');
      const sup = (await s.post('/inventory/partners', { kind: 'SUPPLIER', name: 'S' })).id;
      const po = await s.post('/inventory/purchase-orders', { supplierId: sup, warehouseId: w, lines: [{ productId: p, qty: 10, unitCostPaise: 100 }] });
      await s.post(`/inventory/purchase-orders/${po.id}/place`, {});
      const rs = await Promise.all(Array.from({ length: 5 }, () => http().post(`/inventory/purchase-orders/${po.id}/receive`).set(bearer(s.tok)).send({ lines: [{ lineId: po.lines[0].id, qty: 4 }] })));
      expect(rs.filter((r) => r.status === 201).length).toBe(2);
      expect((await s.level(p, w)).qty).toBe(8);
    });
  });

  describe('sales orders', () => {
    it('confirm → ship (stock check, rollback) → return at original cost', async () => {
      const s = await setup(); const w = await s.wh('A'); const p = await s.prod('SO1');
      const cust = (await s.post('/inventory/partners', { kind: 'CUSTOMER', name: 'Buyer' })).id;
      await receive(s, w, p, 10, 3000);
      const so = await s.post('/inventory/sales-orders', { customerId: cust, warehouseId: w, lines: [{ productId: p, qty: 12, unitPricePaise: 5000 }] });
      expect((await s.post(`/inventory/sales-orders/${so.id}/confirm`, {})).number).toBe('SO-00001');
      const line = so.lines[0].id;
      await s.post(`/inventory/sales-orders/${so.id}/fulfil`, { lines: [{ lineId: line, qty: 11 }] }, 409); // > ordered? no: 11 ≤ 12 but stock is 10
      const afterFail = await s.get(`/inventory/sales-orders/${so.id}`);
      expect(afterFail.lines[0].fulfilledQty).toBe(0); expect(afterFail.status).toBe('CONFIRMED'); // rolled back
      await s.post(`/inventory/sales-orders/${so.id}/fulfil`, { lines: [{ lineId: line, qty: 10 }] });
      const part = await s.get(`/inventory/sales-orders/${so.id}`);
      expect(part.status).toBe('PARTIAL'); expect(Number(part.lines[0].issuedCostPaise)).toBe(30000);
      expect(await s.level(p, w)).toEqual({ qty: 0, value: 0 });
      await s.post(`/inventory/sales-orders/${so.id}/return`, { lines: [{ lineId: line, qty: 4 }] });
      expect(await s.level(p, w)).toEqual({ qty: 4, value: 12000 }); // back at ₹30 each
      await s.post(`/inventory/sales-orders/${so.id}/return`, { lines: [{ lineId: line, qty: 7 }] }, 409); // only 6 net shipped
      await http().post(`/inventory/sales-orders/${so.id}/cancel`).set(bearer(s.tok)).expect(409);
    });

    it('only drafts can be edited; unknown line ids and wrong partner kinds are rejected', async () => {
      const s = await setup(); const w = await s.wh('A'); const p = await s.prod('SO2');
      const sup = (await s.post('/inventory/partners', { kind: 'SUPPLIER', name: 'Sup' })).id;
      const cust = (await s.post('/inventory/partners', { kind: 'CUSTOMER', name: 'Cust' })).id;
      await s.post('/inventory/sales-orders', { customerId: sup, warehouseId: w, lines: [{ productId: p, qty: 1, unitPricePaise: 1 }] }, 400);
      const so = await s.post('/inventory/sales-orders', { customerId: cust, warehouseId: w, lines: [{ productId: p, qty: 2, unitPricePaise: 100 }] });
      const edited = (await http().patch(`/inventory/sales-orders/${so.id}`).set(bearer(s.tok)).send({ customerId: cust, warehouseId: w, lines: [{ productId: p, qty: 3, unitPricePaise: 100 }] }).expect(200)).body;
      expect(edited.lines).toHaveLength(1); expect(edited.lines[0].qty).toBe(3);
      await s.post(`/inventory/sales-orders/${so.id}/confirm`, {});
      await http().patch(`/inventory/sales-orders/${so.id}`).set(bearer(s.tok)).send({ customerId: cust, warehouseId: w, lines: [{ productId: p, qty: 9, unitPricePaise: 1 }] }).expect(409);
      await receive(s, w, p, 5, 1);
      await s.post(`/inventory/sales-orders/${so.id}/fulfil`, { lines: [{ lineId: '00000000-0000-4000-8000-000000000000', qty: 1 }] }, 400);
    });
  });

  describe('reports & reorder', () => {
    it('valuation reconciles with levels; low-stock drives reorder purchase orders', async () => {
      const s = await setup(); const a = await s.wh('A'), b = await s.wh('B');
      const cat = (await s.post('/inventory/categories', { name: 'Hardware' })).id;
      const p1 = await s.prod('V1', { categoryId: cat, reorderLevel: 8, reorderQty: 20 }), p2 = await s.prod('V2');
      await receive(s, a, p1, 4, 1000); await receive(s, b, p1, 3, 2000); await receive(s, a, p2, 10, 500);
      const v = await s.get('/inventory/reports/valuation');
      expect(v.totalQty).toBe(17); expect(Number(v.totalValuePaise)).toBe(4000 + 6000 + 5000);
      expect(v.rows.reduce((t: number, r: any) => t + Number(r.valuePaise), 0)).toBe(Number(v.totalValuePaise));
      const onlyA = await s.get(`/inventory/reports/valuation?warehouseId=${a}`); expect(onlyA.totalQty).toBe(14);
      const low = await s.get('/inventory/reports/reorder');
      expect(low.items.map((x: any) => x.sku)).toEqual(['V1']); expect(low.items[0].onHand).toBe(7); expect(low.items[0].suggestedQty).toBe(20);
      const sup = (await s.post('/inventory/partners', { kind: 'SUPPLIER', name: 'Sup' })).id;
      await s.post('/inventory/reorder/purchase-order', { supplierId: sup, warehouseId: a, productIds: [p2] }, 400); // no reorder qty configured
      const po = await s.post('/inventory/reorder/purchase-order', { supplierId: sup, warehouseId: a, productIds: [p1] });
      expect(po.status).toBe('DRAFT'); expect(po.lines[0].qty).toBe(20);
      const d = await s.get('/inventory/dashboard');
      expect(d).toMatchObject({ activeProducts: 2, unitsOnHand: 17, lowStockProducts: 1 }); expect(Number(d.stockValuePaise)).toBe(15000);
      const cats = await s.get('/inventory/categories'); expect(cats[0]._count.products).toBe(1);
      await http().delete(`/inventory/categories/${cat}`).set(bearer(s.tok)).expect(409);
      const prods = await s.get('/inventory/products?q=V1'); expect(prods.items[0].onHand).toBe(7);
      await http().delete(`/inventory/products/${p1}`).set(bearer(s.tok)).expect(409); // has stock
    });
  });

  describe('database integrity & isolation', () => {
    it('the database itself rejects negative stock and edits to the movement ledger', async () => {
      const s = await setup(); const w = await s.wh('A'); const p = await s.prod('DB');
      await receive(s, w, p, 2, 100);
      await expect(raw.$executeRawUnsafe(`UPDATE inv_stock_levels SET qty = -1 WHERE "productId" = '${p}'`)).rejects.toThrow();
      await expect(raw.$executeRawUnsafe(`UPDATE inv_stock_levels SET qty = 0 WHERE "productId" = '${p}'`)).rejects.toThrow(); // value must be 0 when qty is 0
      await expect(raw.$executeRawUnsafe(`UPDATE inv_moves SET "qtyDelta" = 99 WHERE "productId" = '${p}'`)).rejects.toThrow(/immutable/);
      await expect(raw.$executeRawUnsafe(`DELETE FROM inv_moves WHERE "productId" = '${p}'`)).rejects.toThrow(/immutable/);
      // ledger always reconciles to levels
      const sum = await raw.invMove.aggregate({ where: { productId: p }, _sum: { qtyDelta: true } });
      expect(sum._sum.qtyDelta).toBe((await s.level(p, w)).qty);
    });

    it('never leaks or accepts another organization\'s data', async () => {
      const x = await setup(), y = await setup();
      const w = await x.wh('A'); const p = await x.prod('SECRET'); await receive(x, w, p, 5, 100);
      const yw = await y.wh('A');
      await http().get(`/inventory/products/${p}`).set(bearer(y.tok)).expect(404);
      await http().delete(`/inventory/products/${p}`).set(bearer(y.tok)).expect(404);
      expect((await y.get('/inventory/products')).total).toBe(0);
      expect((await y.get('/inventory/movements')).total).toBe(0);
      await y.post('/inventory/receipts', { warehouseId: w, lines: [{ productId: p, qty: 1 }] }, 400);
      await y.post('/inventory/receipts', { warehouseId: yw, lines: [{ productId: p, qty: 1 }] }, 400);
      await http().patch(`/inventory/warehouses/${w}`).set(bearer(y.tok)).send({ name: 'hijack' }).expect(404);
      expect((await y.get('/inventory/dashboard')).unitsOnHand).toBe(0);
      expect((await x.level(p, w)).qty).toBe(5);
    });
  });
});
