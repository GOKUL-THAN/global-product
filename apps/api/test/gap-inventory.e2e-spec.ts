import { bearer, createApp, registerOrg } from './helpers';

describe('Gap: reservations, transit, drop ship, landed cost (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });

  async function setup() {
    const a = await registerOrg(() => ctx.http());
    const call = (m: 'get' | 'post' | 'patch', ok: number) => async (url: string, body?: object, code = ok) =>
      (await ctx.http()[m](url).set(bearer(a.accessToken)).send(body).expect(code)).body;
    const get = call('get', 200), post = call('post', 201), patch = call('patch', 200);
    await patch('/admin/organization', { gstin: '27AAPFU0939F1ZV' });
    const wh = async (code: string) => (await post('/inventory/warehouses', { code, name: code })).id as string;
    const main = await wh('MAIN'), shop = await wh('SHOP');
    const product = (await post('/inventory/products', { sku: 'MUG', name: 'Mug', sellPaise: 20000, costPaise: 10000 })).id as string;
    const customer = (await post('/inventory/partners', { kind: 'CUSTOMER', name: 'Buyer' })).id as string;
    const supplier = (await post('/inventory/partners', { kind: 'SUPPLIER', name: 'Maker' })).id as string;
    const order = async (qty: number) => { const so = await post('/inventory/sales-orders', { customerId: customer, warehouseId: main, lines: [{ productId: product, qty }] }); await post(`/inventory/sales-orders/${so.id}/confirm`); return so; };
    const onHand = async (w: string) => (await ctx.prisma.invStockLevel.findFirst({ where: { productId: product, warehouseId: w } })) ?? { qty: 0, valuePaise: 0n };
    return { ...a, get, post, main, shop, product, supplier, order, onHand };
  }

  it('holds reserved stock back from everything else, and lists what is short', async () => {
    const s = await setup();
    await s.post('/inventory/receipts', { warehouseId: s.main, lines: [{ productId: s.product, qty: 10, unitCostPaise: 100 }] });
    const first = await s.order(8), second = await s.order(5);
    expect((await s.post(`/inventory/sales-orders/${first.id}/reserve`, {}, 200)).lines[0]).toMatchObject({ reserved: 8, short: 0 });
    expect((await s.post(`/inventory/sales-orders/${second.id}/reserve`, {}, 200)).lines[0]).toMatchObject({ reserved: 2, short: 3 });
    await s.post('/inventory/issues', { warehouseId: s.main, lines: [{ productId: s.product, qty: 1 }] }, 409);
    expect((await s.get('/inventory/reports/backorders')).items).toEqual([expect.objectContaining({ orderId: second.id, short: 3 })]);
    await s.post(`/inventory/sales-orders/${first.id}/fulfil`, { lines: [{ lineId: first.lines[0].id, qty: 8 }] });
    await s.post(`/inventory/sales-orders/${second.id}/release`, {}, 200);
    await s.post('/inventory/issues', { warehouseId: s.main, lines: [{ productId: s.product, qty: 1 }] });
  });

  it('keeps goods in transit until the destination receives them', async () => {
    const s = await setup();
    await s.post('/inventory/receipts', { warehouseId: s.main, lines: [{ productId: s.product, qty: 10, unitCostPaise: 100 }] });
    const t = await s.post('/inventory/transit', { fromWarehouseId: s.main, toWarehouseId: s.shop, lines: [{ productId: s.product, qty: 4 }] });
    expect((await s.onHand(s.main)).qty).toBe(6);
    expect((await s.onHand(s.shop)).qty).toBe(0);
    await s.post(`/inventory/transit/${t.id}/receive`, {}, 200);
    expect(await s.onHand(s.shop)).toMatchObject({ qty: 4, valuePaise: 400n });
    await s.post(`/inventory/transit/${t.id}/cancel`, {}, 409);
    const back = await s.post('/inventory/transit', { fromWarehouseId: s.main, toWarehouseId: s.shop, lines: [{ productId: s.product, qty: 6 }] });
    await s.post(`/inventory/transit/${back.id}/cancel`, {}, 200);
    expect(await s.onHand(s.main)).toMatchObject({ qty: 6, valuePaise: 600n });
  });

  it('drop ships without touching stock, and spreads landed cost', async () => {
    const s = await setup();
    const so = await s.order(3);
    const lines = [{ lineId: so.lines[0].id, qty: 3, unitCostPaise: 9000 }];
    const po = await s.post(`/inventory/sales-orders/${so.id}/drop-ship`, { supplierId: s.supplier, lines });
    await s.post(`/inventory/sales-orders/${so.id}/drop-ship`, { supplierId: s.supplier, lines }, 409);
    await s.post(`/inventory/purchase-orders/${po.purchaseOrderId}/delivered`, {}, 200);
    expect((await s.get(`/inventory/sales-orders/${so.id}`)).status).toBe('FULFILLED');
    expect((await s.onHand(s.main)).qty).toBe(0);
    await s.post(`/inventory/purchase-orders/${po.purchaseOrderId}/delivered`, {}, 409);

    const buy = await s.post('/inventory/purchase-orders', { supplierId: s.supplier, warehouseId: s.main, lines: [{ productId: s.product, qty: 10, unitCostPaise: 1000 }] });
    await s.post(`/inventory/purchase-orders/${buy.id}/landed-costs`, { amountPaise: 500, basis: 'VALUE' }, 409);
    await s.post(`/inventory/purchase-orders/${buy.id}/place`);
    await s.post(`/inventory/purchase-orders/${buy.id}/receive`, { lines: [{ lineId: buy.lines[0].id, qty: 10 }] });
    await s.post('/inventory/issues', { warehouseId: s.main, lines: [{ productId: s.product, qty: 5 }] });
    const landed = await s.post(`/inventory/purchase-orders/${buy.id}/landed-costs`, { amountPaise: 500, basis: 'QUANTITY' });
    expect(landed.allocations).toEqual([expect.objectContaining({ sharePaise: 500, inStockPaise: 250 })]);
    expect(await s.onHand(s.main)).toMatchObject({ qty: 5, valuePaise: 5250n });
  });
});
