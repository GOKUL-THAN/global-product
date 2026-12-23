import { PrismaClient } from '@prisma/client';
import { OutboxService } from '../src/integration/outbox.service';
import { bearer, createApp, PW, registerOrg, uniq } from './helpers';
import { randomUUID } from 'crypto';

const today = new Date().toISOString().slice(0, 10);

describe('Commerce (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>; let outbox: OutboxService;
  const raw = new PrismaClient();
  beforeAll(async () => { ctx = await createApp(); outbox = ctx.app.get(OutboxService); });
  afterAll(async () => { await ctx.app.close(); await raw.$disconnect(); });
  const http = () => ctx.http();

  const client = (token: string, orgId: string, id?: string) => ({
    token, orgId, id: id!,
    post: async (url: string, body: any = {}, code = 201) => (await http().post(url).set(bearer(token)).send(body).expect(code)).body,
    patch: async (url: string, body: any, code = 200) => (await http().patch(url).set(bearer(token)).send(body).expect(code)).body,
    get: async (url: string, code = 200) => (await http().get(url).set(bearer(token)).expect(code)).body,
  });
  type C = ReturnType<typeof client>;
  async function org() {
    const a = await registerOrg(http);
    const me = (await http().get('/auth/me').set(bearer(a.accessToken))).body;
    return client(a.accessToken, a.organizationId, me.user.id);
  }
  async function member(owner: C, role: string, products: string[]) {
    const roles = await owner.get('/admin/roles');
    const email = `${uniq('p')}@test.dev`;
    await owner.post('/admin/invitations', { email, roleId: roles.find((r: any) => r.key === role).id, products });
    const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
    await http().post('/auth/invitations/accept').send({ token, fullName: `${role} user`, password: PW }).expect(200);
    const l = await http().post('/auth/login').send({ email, password: PW, organizationId: owner.orgId }).expect(200);
    const me = (await http().get('/auth/me').set(bearer(l.body.accessToken))).body;
    return client(l.body.accessToken, owner.orgId, me.user.id);
  }
  async function setup() {
    const o = await org();
    await o.patch("/admin/organization", { gstin: "27AAPFU0939F1ZV" });
    const wh = await o.post("/inventory/warehouses", { code: "MAIN", name: "Main" });
    const mug = await o.post("/inventory/products", { sku: "MUG", name: "Mug", sellPaise: 20000, gstRate: 12 });
    const pen = await o.post("/inventory/products", { sku: "PEN", name: "Pen", sellPaise: 1000, gstRate: 18 });
    await o.post("/inventory/receipts", { warehouseId: wh.id, lines: [{ productId: mug.id, qty: 10, unitCostPaise: 8000 }] });
    const slug = uniq("shop").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 30);
    const put = (body: object, code = 200) => http().put("/commerce/store").set(bearer(o.token)).send(body).expect(code);
    await put({ slug, name: "Mug Shop", warehouseId: wh.id, isOpen: true });
    const listing = await o.post("/commerce/listings", { productId: mug.id });
    const penListing = await o.post("/commerce/listings", { productId: pen.id });
    const place = (body: object = {}, code = 200) => http().post(`/public/shop/${slug}/orders`).send({ requestId: randomUUID(), customerName: "Ravi Kumar", email: "ravi@shop.test", phone: "9876543210", address: "12 MG Road, Bengaluru", stateCode: "29", lines: [{ listingId: listing.id, quantity: 2 }], ...body }).expect(code);
    return { o, wh, mug, listing, penListing, slug, put, place };
  }
  const accept = (o: C, id: string, code = 200) => o.post(`/commerce/orders/${id}/decision`, { action: "accept" }, code);
  const stockOf = async (o: C, productId: string) => (await raw.invStockLevel.findFirst({ where: { organizationId: o.orgId, productId } }))?.qty ?? 0;

  it("shows availability without quantities and prices orders from the listings only", async () => {
    const { slug, o, listing, place } = await setup();
    const shop = (await http().get(`/public/shop/${slug}`).expect(200)).body;
    expect(shop.items.map((i: any) => [i.title, i.priceWithTaxPaise, i.inStock])).toEqual([["Mug", 22400, true], ["Pen", 1180, false]]);
    expect(JSON.stringify(shop)).not.toMatch(/qty|warehouse|cost|MUG/);
    await place({ totalPaise: 1 }, 400);
    await place({ lines: [{ listingId: listing.id, quantity: 2, ratePaise: 1 }] }, 400);
    await place({ lines: [{ listingId: listing.id, quantity: 0 }] }, 400);
    await place({ stateCode: "99" }, 400);
    const requestId = randomUUID();
    const first = (await place({ requestId })).body;
    expect((await place({ requestId })).body).toEqual(first);
    expect(first.totalPaise).toBe(44800);
    expect(await o.get("/commerce/orders")).toHaveLength(1);
    const tracked = (await http().get(`/public/orders/${first.token}`).expect(200)).body;
    expect(tracked).toMatchObject({ code: "WEB-00001", progress: "RECEIVED", lines: [{ title: "Mug", quantity: 2 }] });
    expect(JSON.stringify(tracked)).not.toMatch(/ravi@|MG Road|9876543210/);
  });

  it("reserves nothing until accepted, then ships through Inventory into Books with inter-state GST", async () => {
    const { o, mug, place } = await setup();
    const flow = await o.post("/automation/flows", { name: "web", trigger: "commerce.order.placed", conditions: [], actions: [{ type: "notify", title: "{{code}} {{total}}" }] });
    const token = (await place()).body.token;
    const [order] = await o.get("/commerce/orders");
    expect(await raw.invSalesOrder.count({ where: { organizationId: o.orgId } })).toBe(0);
    expect(await stockOf(o, mug.id)).toBe(10);

    const results = await Promise.all([1, 2].map(() => http().post(`/commerce/orders/${order.id}/decision`).set(bearer(o.token)).send({ action: "accept" })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const so = await raw.invSalesOrder.findMany({ where: { organizationId: o.orgId }, include: { lines: true } });
    expect(so).toHaveLength(1);
    expect(so[0]).toMatchObject({ status: "CONFIRMED", number: "SO-00001" });
    await o.post(`/inventory/sales-orders/${so[0].id}/fulfil`, { lines: [{ lineId: so[0].lines[0].id, qty: 2 }] });
    await outbox.processAll();
    expect(await stockOf(o, mug.id)).toBe(8);
    const [inv] = (await o.get("/books/invoices")).items;
    expect(inv).toMatchObject({ status: "DRAFT", placeOfSupply: "29", subtotalPaise: 40000, igstPaise: 4800, cgstPaise: 0, totalPaise: 44800 });
    expect((await http().get(`/public/orders/${token}`).expect(200)).body.progress).toBe("SHIPPED");
    expect((await o.get(`/automation/flows/${flow.id}/runs`))[0].status).toBe("SUCCESS");
    // a repeat shopper reuses the same customer
    await place();
    const next = (await o.get("/commerce/orders")).find((x: any) => x.status === "NEW");
    await accept(o, next.id);
    expect(await raw.invPartner.count({ where: { organizationId: o.orgId } })).toBe(1);
  });

  it("limits open orders, closes the shop, and enforces permissions and isolation", async () => {
    const { o, wh, slug, listing, put, place } = await setup();
    for (let i = 0; i < 5; i++) await place();
    await place({}, 409);
    const [order] = await o.get("/commerce/orders");
    await o.post(`/commerce/orders/${order.id}/decision`, { action: "reject" }, 400);
    const manager = await member(o, "MANAGER", ["commerce"]); // no Inventory access
    await accept(manager, order.id, 403);
    await http().put("/commerce/store").set(bearer(manager.token)).send({ slug, name: "x y", warehouseId: wh.id, isOpen: true }).expect(403);
    await manager.post(`/commerce/orders/${order.id}/decision`, { action: "reject", reason: "Out of area" }, 200);

    const other = await org();
    await accept(other, order.id, 404);
    await other.patch(`/commerce/listings/${listing.id}`, { pricePaise: 1 }, 404);
    const otherWh = await other.post("/inventory/warehouses", { code: "W", name: "W" });
    await http().put("/commerce/store").set(bearer(other.token)).send({ slug, name: "copy", warehouseId: otherWh.id, isOpen: true }).expect(409);
    await http().put("/commerce/store").set(bearer(other.token)).send({ slug: slug + "-b", name: "copy", warehouseId: wh.id, isOpen: true }).expect(400);

    await put({ slug, name: "Mug Shop", warehouseId: wh.id, isOpen: false });
    await http().get(`/public/shop/${slug}`).expect(404);
    await place({}, 404);
  });
});
