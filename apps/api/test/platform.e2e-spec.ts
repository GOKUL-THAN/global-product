import { MailService } from '../src/common/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { DeskWatch } from '../src/desk/desk-watch';
import { unsubscribeUrl } from '../src/campaigns/unsubscribe';
import { PrismaClient } from '@prisma/client';
import { OutboxService } from '../src/integration/outbox.service';
import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

const today = new Date().toISOString().slice(0, 10);

describe('Platform: search, unsubscribe, housekeeping (e2e)', () => {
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
  it("searches only what the signed-in person may see, inside their organization", async () => {
    const o = await org(); const other = await org();
    await o.post("/crm/leads", { firstName: "Zephyr", lastName: "Lead" });
    await other.post("/crm/leads", { firstName: "Zephyr", lastName: "Foreign" });
    await o.post("/projects", { name: "Zephyr build" });
    const find = async (c: C) => (await c.get("/search?q=zephyr")).results.map((r: any) => r.product + ":" + r.title);
    expect((await find(o)).sort()).toEqual(["CRM:Zephyr Lead", expect.stringMatching(/^Projects:.*Zephyr build$/)]);
    const emp = await member(o, "EMPLOYEE", ["projects", "workdrive", "mail"]);
    expect(await find(emp)).toEqual([]); // not a project member and has no CRM
    expect((await emp.get("/search?q=z")).results).toEqual([]);
  });

  it("finds records from the other products, keeping personal ones private", async () => {
    const o = await org();
    await o.post("/forms", { name: "Quokka form", fields: [{ key: "name", label: "Name", type: "text", required: true }] });
    await o.post("/expense/claims", { title: "Quokka travel" });
    const hits = async (c: C) => (await c.get("/search?q=quokka")).results.map((r: any) => r.product);
    expect((await hits(o)).sort()).toEqual(["Expense", "Forms"]);
    const emp = await member(o, "EMPLOYEE", ["expense"]);
    expect(await hits(emp)).toEqual([]);
  });

  it("opts a contact out only with their own signed link, and only on confirmation", async () => {
    const o = await org();
    const a = await o.post("/crm/contacts", { firstName: "Una", lastName: "Sub", email: "una@x.test" });
    const b = await o.post("/crm/contacts", { firstName: "Other", lastName: "One", email: "other@x.test" });
    const token = unsubscribeUrl(a.id).split("/").pop()!;
    const out = async (id: string) => (await raw.crmContact.findUniqueOrThrow({ where: { id } })).marketingOptOut;
    await http().get(`/public/unsubscribe/${token}`).expect(200);
    expect(await out(a.id)).toBe(false);
    await http().post(`/public/unsubscribe/${b.id}.${token.split(".")[1]}`).expect(404);
    await http().post("/public/unsubscribe/garbage").expect(404);
    await http().post(`/public/unsubscribe/${token}`).expect(200);
    expect([await out(a.id), await out(b.id)]).toEqual([true, false]);
  });

  it("runs lead flows for CSV imports", async () => {
    const o = await org();
    const flow = await o.post("/automation/flows", { name: "csv", trigger: "crm.lead.created", conditions: [], actions: [{ type: "notify", title: "New {{name}}" }] });
    await o.post("/crm/leads/import", { csv: "firstName,lastName\nAda,One\nBob,Two" });
    await outbox.processAll();
    expect(await o.get(`/automation/flows/${flow.id}/runs`)).toHaveLength(2);
  });

  it("alerts once for an overdue ticket and closes old resolved ones only when configured", async () => {
    const o = await org();
    const t1 = await o.post("/desk/tickets", { subject: "Printer broken", requesterName: "Pat", requesterEmail: "pat@x.test" });
    const t2 = await o.post("/desk/tickets", { subject: "Old question", requesterName: "Pat", requesterEmail: "pat@x.test" });
    await raw.deskTicket.update({ where: { id: t1.id }, data: { resolutionDueAt: new Date(Date.now() - 1000) } });
    await raw.deskTicket.update({ where: { id: t2.id }, data: { status: "RESOLVED", resolvedAt: new Date(Date.now() - 10 * 86_400_000) } });
    const watch = ctx.app.get(DeskWatch);
    const mine = () => raw.notification.count({ where: { organizationId: o.orgId, title: { contains: "past its resolution" } } });
    await watch.runDue(); const first = await mine();
    await watch.runDue();
    expect(first).toBeGreaterThan(0); expect(await mine()).toBe(first);
    const status = async () => (await raw.deskTicket.findUniqueOrThrow({ where: { id: t2.id } })).status;
    expect(await status()).toBe("RESOLVED");
    process.env.DESK_AUTOCLOSE_DAYS = "7";
    try { await watch.runDue(); } finally { delete process.env.DESK_AUTOCLOSE_DAYS; }
    expect(await status()).toBe("CLOSED");
  });

  it("can require a verified email, and keeps a customer GSTIN consistent when edited", async () => {
    const o = await org();
    const c = await o.post("/books/parties", { kind: "CUSTOMER", name: "Acme", gstin: "27AAPFU0939F1ZV", phone: "9876543210" });
    await o.patch(`/books/parties/${c.id}`, { stateCode: "29" }, 400);
    expect(await o.patch(`/books/parties/${c.id}`, { phone: null, gstin: null, stateCode: null })).toMatchObject({ phone: null, gstin: null });
    process.env.REQUIRE_EMAIL_VERIFICATION = "true";
    try {
      await http().get("/crm/leads").set(bearer(o.token)).expect(403);
      await http().get("/auth/me").set(bearer(o.token)).expect(200);
    } finally { delete process.env.REQUIRE_EMAIL_VERIFICATION; }
    await o.get("/crm/leads");
  });
});

describe('Mail queue (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { jest.restoreAllMocks(); await ctx.app.close(); });
  const http = () => ctx.http();

  it('retries a failed message with backoff, gives up after five attempts, and lets only its organization see and resend it', async () => {
    const mail = ctx.app.get(MailService), prisma = ctx.app.get(PrismaService);
    const a = await registerOrg(http), b = await registerOrg(http);
    const me = await http().get('/auth/me').set(bearer(a.accessToken)).expect(200);
    const organizationId = me.body.organization?.id ?? a.organizationId;
    jest.spyOn(mail, 'delivers', 'get').mockReturnValue(true);
    const deliver = jest.spyOn(mail, 'deliver').mockRejectedValue(new Error('server down'));
    const to = `q${Date.now()}@x.test`;
    expect(await mail.send({ organizationId, to, subject: 'Hello', text: 'secret-link' })).toBe(false);
    const row = () => prisma.systemEmail.findFirstOrThrow({ where: { to } });
    expect(await row()).toMatchObject({ status: 'QUEUED', attempts: 1, lastError: 'server down' });
    expect((await row()).payload).not.toContain('secret-link');
    await mail.retryDue(); // not due yet
    expect((await row()).attempts).toBe(1);
    let later = Date.now();
    for (let i = 0; i < 4; i++) await mail.retryDue(new Date((later += 3 * 3600_000)));
    expect(await row()).toMatchObject({ status: 'FAILED', attempts: 5 });

    const id = (await row()).id;
    const log = await http().get('/admin/mail-log').set(bearer(a.accessToken)).expect(200);
    expect(log.body.items.map((x: any) => x.to)).toContain(to);
    expect(JSON.stringify(log.body)).not.toContain('secret-link');
    expect((await http().get('/admin/mail-log').set(bearer(b.accessToken)).expect(200)).body.items).toEqual([]);
    await http().post(`/admin/mail-log/${id}/retry`).set(bearer(b.accessToken)).expect(404);
    await http().post(`/admin/mail-log/${id}/retry`).set(bearer(a.accessToken)).expect(201);
    deliver.mockResolvedValue(undefined as never);
    await mail.retryDue(new Date(Date.now() + 1000));
    expect(await row()).toMatchObject({ status: 'SENT', payload: null });
  });
});
