import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

describe('Purchase requests: low stock → approval → order → receipt (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });

  const client = (token: string) => ({
    post: async (url: string, body: object = {}, code = 201) => (await ctx.http().post(url).set(bearer(token)).send(body).expect(code)).body,
    get: async (url: string, code = 200) => (await ctx.http().get(url).set(bearer(token)).expect(code)).body,
  });

  async function setup() {
    const a = await registerOrg(() => ctx.http());
    const owner = client(a.accessToken);
    const member = async (permissions: string[]) => {
      const role = await owner.post('/admin/roles', { name: `Role ${uniq('')}`, permissions });
      const email = `${uniq('m')}@test.dev`;
      await owner.post('/admin/invitations', { email, roleId: role.id, products: ['inventory'] });
      const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
      await ctx.http().post('/auth/invitations/accept').send({ token, fullName: 'Buyer', password: PW }).expect(200);
      return client((await ctx.http().post('/auth/login').send({ email, password: PW, organizationId: a.organizationId }).expect(200)).body.accessToken);
    };
    const warehouse = await owner.post('/inventory/warehouses', { code: 'W1', name: 'Main' });
    const product = await owner.post('/inventory/products', { sku: 'MUG', name: 'Mug', costPaise: 5000, reorderLevel: 5, reorderQty: 20 });
    const supplier = await owner.post('/inventory/partners', { kind: 'SUPPLIER', name: 'Potter' });
    return { owner, member, warehouse, product, supplier };
  }

  it('requests low stock once, needs an approval, and orders exactly once', async () => {
    const { owner, member, warehouse, product, supplier } = await setup();
    const buyer = await member(['inventory.read', 'inventory.write']);

    const pr = await buyer.post('/inventory/purchase-requests/from-low-stock', { warehouseId: warehouse.id });
    expect(pr).toMatchObject({ number: 'PR-00001', status: 'SUBMITTED' });
    expect(pr.lines).toMatchObject([{ productId: product.id, qty: 20, unitCostPaise: 5000 }]);
    await buyer.post('/inventory/purchase-requests/from-low-stock', { warehouseId: warehouse.id }, 400);
    expect((await owner.get('/notifications')).items.some((n: any) => n.title.includes('PR-00001'))).toBe(true);

    await buyer.post(`/inventory/purchase-requests/${pr.id}/order`, { supplierId: supplier.id }, 409); // not yet approved
    await buyer.post(`/inventory/purchase-requests/${pr.id}/approve`, {}, 403);
    await owner.post(`/inventory/purchase-requests/${pr.id}/approve`, { note: 'ok' });
    await owner.post(`/inventory/purchase-requests/${pr.id}/reject`, { note: 'late' }, 409);

    const { purchaseOrderId } = await buyer.post(`/inventory/purchase-requests/${pr.id}/order`, { supplierId: supplier.id });
    await buyer.post(`/inventory/purchase-requests/${pr.id}/order`, { supplierId: supplier.id }, 409);
    await buyer.post(`/inventory/purchase-orders/${purchaseOrderId}/place`);
    const po = await buyer.get(`/inventory/purchase-orders/${purchaseOrderId}`);
    await buyer.post(`/inventory/purchase-orders/${purchaseOrderId}/receive`, { lines: [{ lineId: po.lines[0].id, qty: 20 }] });
    expect((await owner.get('/inventory/reports/reorder')).items).toHaveLength(0);
  });

  it('keeps approval with a second person, and requires a reason to reject', async () => {
    const { owner, member, warehouse, product } = await setup();
    const mine = () => owner.post('/inventory/purchase-requests', { warehouseId: warehouse.id, lines: [{ productId: product.id, qty: 2 }] });

    const alone = await mine(); // nobody else can approve, so the owner may
    await owner.post(`/inventory/purchase-requests/${alone.id}/approve`);
    await member(['inventory.read', 'inventory.admin']);
    const second = await mine();
    await owner.post(`/inventory/purchase-requests/${second.id}/approve`, {}, 403);
    await owner.post(`/inventory/purchase-requests/${second.id}/reject`, {}, 400);
    expect(await owner.post(`/inventory/purchase-requests/${second.id}/reject`, { note: 'duplicate' })).toMatchObject({ status: 'REJECTED' });
  });

  it('is invisible to another organization', async () => {
    const { owner, warehouse, product } = await setup();
    const pr = await owner.post('/inventory/purchase-requests', { warehouseId: warehouse.id, lines: [{ productId: product.id, qty: 1 }] });
    const other = client((await registerOrg(() => ctx.http())).accessToken);
    expect((await other.get('/inventory/purchase-requests')).items).toEqual([]);
    await other.post(`/inventory/purchase-requests/${pr.id}/approve`, {}, 404);
    await other.post('/inventory/purchase-requests', { warehouseId: warehouse.id, lines: [{ productId: product.id, qty: 1 }] }, 400);
  });
});
