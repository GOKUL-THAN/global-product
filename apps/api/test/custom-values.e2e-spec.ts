import { bearer, createApp, registerOrg } from './helpers';

describe('Custom fields on invoices, products, tickets and employees (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });

  const org = async () => {
    const a = await registerOrg(() => ctx.http());
    const call = (method: 'post' | 'get' | 'put' | 'delete', ok: number) => async (url: string, body?: object, code = ok) => (await ctx.http()[method](url).set(bearer(a.accessToken)).send(body).expect(code)).body;
    return { ...a, post: call('post', 201), get: call('get', 200), put: call('put', 200), del: call('delete', 200) };
  };
  const field = { key: 'warranty', label: 'Warranty months', type: 'NUMBER', required: true };

  it('validates and saves values, keeping organizations apart', async () => {
    const a = await org(), b = await org();
    const p = await a.post('/inventory/products', { sku: 'P1', name: 'Pump' });
    const url = `/custom-fields/product/records/${p.id}`;
    const f = await a.post('/custom-fields/product', field);
    await a.post('/custom-fields/product', field, 409);
    await a.put(url, { values: {} }, 400);
    await a.put(url, { values: { warranty: 'twelve' } }, 400);
    await a.put(url, { values: { warranty: 12, other: 1 } }, 400);
    await a.put(url, { values: { warranty: 12 } });
    expect((await a.get(url)).values).toEqual({ warranty: 12 });

    await b.get(url, undefined, 404);
    await b.put(url, { values: {} }, 404);
    expect(await b.get('/custom-fields/product')).toEqual([]);
    await b.del(`/custom-fields/product/${f.id}`, undefined, 404);
    // A product field is not a CRM field.
    expect(await a.get('/crm/custom-fields')).toEqual([]);
    await a.del(`/crm/custom-fields/${f.id}`, undefined, 404);

    await a.del(`/custom-fields/product/${f.id}`);
    expect((await a.get(url)).values).toEqual({});
  });

  it('applies defaults the first time and works for tickets and employees', async () => {
    const a = await org();
    const ticket = await a.post('/desk/tickets', { subject: 'Broken pump', requesterName: 'Kim', requesterEmail: 'kim@cf.test' });
    await a.post('/custom-fields/ticket', { key: 'site', label: 'Site', type: 'SELECT', options: ['North', 'South'], defaultValue: 'North' });
    expect((await a.put(`/custom-fields/ticket/records/${ticket.id}`, { values: {} })).values).toEqual({ site: 'North' });
    const emp = await a.post('/people/employees', { fullName: 'Asha Rao', email: 'asha@cf.test', joinDate: '2025-01-01' });
    await a.post('/custom-fields/employee', { key: 'badge', label: 'Badge', type: 'TEXT' });
    expect((await a.put(`/custom-fields/employee/records/${emp.id}`, { values: { badge: 'B-7' } })).values).toEqual({ badge: 'B-7' });
    // A record id of another kind is not accepted.
    await a.put(`/custom-fields/employee/records/${ticket.id}`, { values: {} }, 404);
  });

  it('refuses people without the permission or a session', async () => {
    const a = await org();
    const p = await a.post('/inventory/products', { sku: 'P2', name: 'Valve' });
    await ctx.http().get(`/custom-fields/product/records/${p.id}`).expect(401);
    await ctx.prisma.rolePermission.deleteMany({ where: { role: { organizationId: a.organizationId }, permission: { key: 'inventory.admin' } } });
    await a.post('/custom-fields/product', field, 403);
  });

  it("gives list columns and CSV exports, for this organization only", async () => {
    const a = await org(), b = await org();
    const p = await a.post("/inventory/products", { sku: "P9", name: "Fan" });
    await a.post("/custom-fields/product", { key: "colour", label: "Colour", type: "MULTISELECT", options: ["Red", "Blue"] });
    await a.put(`/custom-fields/product/records/${p.id}`, { values: { colour: ["Red", "Blue"] } });
    expect((await a.get(`/custom-fields/product/columns?ids=${p.id}`)).values[p.id]).toEqual({ colour: ["Red", "Blue"] });
    expect((await b.get(`/custom-fields/product/columns?ids=${p.id}`)).values).toEqual({});
    await a.get("/custom-fields/product/columns?ids=nope", undefined, 400);

    const csv = async (who: { accessToken: string }, url: string) => (await ctx.http().get(url).set(bearer(who.accessToken)).expect(200)).text;
    const products = await csv(a, "/inventory/products/export");
    expect(products.split("\n")[0]).toContain("reorderQty,Colour");
    expect(products).toContain("Red; Blue");

    const t = await a.post("/desk/tickets", { subject: "=HYPERLINK(1)", requesterName: "Kim", requesterEmail: "kim@cf.test" });
    await a.post("/custom-fields/ticket", { key: "site", label: "Site", type: "TEXT" });
    await a.put(`/custom-fields/ticket/records/${t.id}`, { values: { site: "North" } });
    const tickets = await csv(a, "/custom-fields/ticket/export");
    expect(tickets.split("\n")[0]).toMatch(/,created,Site$/);
    expect(tickets).toContain(",North");
    // A subject that looks like a formula is neutralised.
    expect(tickets).toContain("'=HYPERLINK(1)");
    expect(await csv(b, "/custom-fields/ticket/export")).not.toContain("North");

    await a.post("/people/employees", { fullName: "Asha Rao", email: "asha2@cf.test", joinDate: "2025-01-01", monthlyGrossPaise: 1234500 });
    const staff = await csv(a, "/custom-fields/employee/export");
    expect(staff).toContain("Asha Rao");
    expect(staff).not.toContain("12345");
    expect((await csv(a, "/custom-fields/invoice/export")).split("\n")[0]).toBe("number,customer,issued,due,status,currency,total");
  });
});
