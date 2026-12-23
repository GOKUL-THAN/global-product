import { PrismaClient } from '@prisma/client';
import { OutboxService } from '../src/integration/outbox.service';
import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

const today = new Date().toISOString().slice(0, 10);

describe('Creator (e2e)', () => {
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
  const put = (c: C, url: string, body: object, code = 200) => http().put(url).set(bearer(c.token)).send(body).expect(code).then((r) => r.body);
  const del = (c: C, url: string, code = 200) => http().delete(url).set(bearer(c.token)).expect(code);
  async function setup() {
    const o = await org();
    const app = await o.post("/creator/apps", { name: "Assets" });
    const rooms = await o.post(`/creator/apps/${app.id}/tables`, { name: "Rooms", fields: [{ key: "name", label: "Room", type: "text", required: true }] });
    const fields = [
      { key: "name", label: "Item", type: "text", required: true }, { key: "qty", label: "Qty", type: "number" }, { key: "price", label: "Price", type: "number" },
      { key: "total", label: "Total", type: "formula", formula: "qty * price" }, { key: "state", label: "State", type: "select", options: ["New", "Used"] },
      { key: "room", label: "Room", type: "link", tableId: rooms.id }, { key: "bought", label: "Bought", type: "date" },
    ];
    const items = await o.post(`/creator/apps/${app.id}/tables`, { name: "Items", fields });
    return { o, app, rooms, items, fields };
  }

  it("validates values, computes formulas on the server and never trusts computed input", async () => {
    const { o, app, rooms, items, fields } = await setup();
    const room = await o.post(`/creator/tables/${rooms.id}/records`, { data: { name: "Store room" } });
    const add = (data: object, code = 201) => o.post(`/creator/tables/${items.id}/records`, { data }, code);
    const rec = await add({ name: "=Chair", qty: 3, price: 1.5, room: room.id, state: "New", bought: "2026-01-31" });
    expect(rec.data.total).toBe(4.5);
    expect((await add({ name: "Desk", qty: 2 })).data.total).toBeNull();
    for (const bad of [{}, { name: "x", total: 9 }, { name: "x", nope: 1 }, { name: "x", qty: "3" }, { name: "x", state: "Broken" }, { name: "x", bought: "31-01-2026" }, { name: "x", room: rec.id }, { name: "x", room: "------------------------------------" }]) await add(bad, 400);

    expect((await o.get(`/creator/tables/${items.id}/records?page=1&q=`)).total).toBe(2);
    const list = await o.get(`/creator/tables/${items.id}/records?q=chair`);
    expect(list.total).toBe(1);
    expect(list.links.room).toEqual([{ id: room.id, title: "Store room" }]);
    expect((await o.get(`/creator/tables/${items.id}/records?q=%25`)).total).toBe(0);
    const csv = (await http().get(`/creator/tables/${items.id}/export`).set(bearer(o.token)).expect(200)).text;
    expect(csv).toContain("\x27=Chair,3,1.5,4.5,New,Store room,2026-01-31");

    // optimistic locking
    await o.patch(`/creator/records/${rec.id}`, { data: { name: "Chair", qty: 4, price: 2 }, version: 1 });
    await o.patch(`/creator/records/${rec.id}`, { data: { name: "Stale" }, version: 1 }, 409);
    await del(o, `/creator/tables/${rooms.id}`, 409);

    // schema rules
    const bad = (formula: string) => o.post(`/creator/apps/${app.id}/tables`, { name: "Bad", fields: [{ key: "a", label: "A", type: "number" }, { key: "b", label: "B", type: "formula", formula }] }, 400);
    for (const f of ["process.exit()", "a +", "a ** a", "z * 2", "b + 1", "(".repeat(100) + "a"]) await bad(f);
    await o.patch(`/creator/tables/${items.id}`, { name: "Items", fields: [{ ...fields[1], type: "text" }] }, 400);

    // removing a field hides its values without losing them
    await o.patch(`/creator/tables/${items.id}`, { name: "Items", fields: [fields[0]] });
    expect((await o.get(`/creator/tables/${items.id}/records?q=New`)).total).toBe(0);
    await o.patch(`/creator/records/${rec.id}`, { data: { name: "Chair 2" }, version: 2 });
    await o.patch(`/creator/tables/${items.id}`, { name: "Items", fields });
    expect((await o.get(`/creator/tables/${items.id}/records?q=Chair`)).items[0].data).toMatchObject({ name: "Chair 2", qty: 4, total: 8 });
  });

  it("shares per app and hides apps from everyone else, including other organizations", async () => {
    const { o, app, items } = await setup();
    const emp = await member(o, "EMPLOYEE", ["creator"]);
    const url = `/creator/tables/${items.id}/records`;
    const rec = await o.post(url, { data: { name: "Lamp" } });
    expect(await emp.get("/creator/apps")).toEqual([]);
    await http().get(url).set(bearer(emp.token)).expect(404);
    await emp.post(url, { data: { name: "x" } }, 404);
    await emp.post("/creator/apps", { name: "Mine" }, 403);

    await put(o, `/creator/apps/${app.id}/sharing`, { orgAccess: "VIEW", members: [] });
    expect((await emp.get("/creator/apps"))[0]).toMatchObject({ name: "Assets", level: "VIEW" });
    expect((await emp.get(`/creator/apps/${app.id}`)).users).toEqual([]);
    await emp.post(url, { data: { name: "x" } }, 403);
    await del(emp, `/creator/records/${rec.id}`, 403);

    await put(o, `/creator/apps/${app.id}/sharing`, { orgAccess: "NONE", members: [{ userId: emp.id, level: "EDIT" }] });
    await emp.post(url, { data: { name: "Added by employee" } });
    await del(emp, `/creator/apps/${app.id}`, 403);

    const other = await org();
    await http().get(url).set(bearer(other.token)).expect(404);
    await other.patch(`/creator/records/${rec.id}`, { data: { name: "x" }, version: 1 }, 404);
    await put(o, `/creator/apps/${app.id}/sharing`, { orgAccess: "NONE", members: [{ userId: other.orgId, level: "EDIT" }] }, 400);

    await del(o, `/creator/apps/${app.id}`);
    expect(await raw.creatorRecord.count({ where: { organizationId: o.orgId } })).toBe(0);
  });
});
