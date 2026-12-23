import { PrismaClient } from '@prisma/client';
import { OutboxService } from '../src/integration/outbox.service';
import { bearer, createApp, PW, registerOrg, uniq } from './helpers';
import { BillingService } from '../src/billing/billing';
import { addMonths, periodStart } from '../src/billing/periods';

const today = new Date().toISOString().slice(0, 10);

describe('Billing (e2e)', () => {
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
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const day = (s: string) => new Date(`${s}T00:00:00.000Z`);

  it("keeps month-end billing dates from drifting", () => {
    const start = day("2025-01-31");
    expect([1, 2, 3].map((n) => iso(periodStart(start, "MONTHLY", n)))).toEqual(["2025-02-28", "2025-03-31", "2025-04-30"]);
    expect(iso(periodStart(day("2024-02-29"), "YEARLY", 1))).toBe("2025-02-28");
    expect(iso(periodStart(day("2025-11-30"), "QUARTERLY", 1))).toBe("2026-02-28");
  });

  async function setup(extra: object = {}) {
    const o = await org();
    await o.patch("/admin/organization", { gstin: "27AAPFU0939F1ZV" });
    const customer = await o.post("/books/parties", { kind: "CUSTOMER", name: "Acme", stateCode: "27" });
    const plan = await o.post("/billing/plans", { code: "PRO", name: "Pro plan", amountPaise: 100000, gstRate: 18, interval: "MONTHLY", ...extra });
    const sub = (body: object = {}, code = 201) => o.post("/billing/subscriptions", { customerId: customer.id, planId: plan.id, startDate: today, ...body }, code);
    return { o, customer, plan, sub };
  }
  const invoices = async (o: C) => (await o.get("/books/invoices?pageSize=50")).items;
  const run = (o: C) => o.post("/billing/run", {}, 200);
  const monthsAgo = (n: number) => iso(addMonths(day(today), -n));

  it("bills each due period exactly once, even when runs overlap, with correct GST", async () => {
    const { o, sub } = await setup();
    const s = await sub({ quantity: 3, startDate: monthsAgo(2) });
    await Promise.all([run(o), run(o), run(o)]);
    await run(o);
    const list = await invoices(o);
    expect(list).toHaveLength(3);
    for (const i of list) expect(i).toMatchObject({ status: "DRAFT", subtotalPaise: 300000, cgstPaise: 27000, sgstPaise: 27000, igstPaise: 0, totalPaise: 354000 });
    const detail = await o.get(`/billing/subscriptions/${s.id}`);
    expect(detail.charges).toHaveLength(3);
    expect(detail.nextBillingDate.slice(0, 10)).toBe(iso(addMonths(day(monthsAgo(2)), 3)));
    await expect(raw.billCharge.create({ data: { organizationId: o.orgId, subscriptionId: s.id, periodStart: new Date(detail.charges[0].periodStart), periodEnd: new Date(), amountPaise: 1n } })).rejects.toThrow(/Unique constraint/);
  });

  it("issues automatically into the ledger, and keeps the signed-up price when the plan changes", async () => {
    const { o, plan, sub } = await setup();
    await sub({ autoIssue: true });
    await o.patch(`/billing/plans/${plan.id}`, { amountPaise: 999900 });
    expect((await run(o))).toEqual({ invoices: 1, failed: 0 });
    const [inv] = await invoices(o);
    expect(inv).toMatchObject({ status: "SENT", number: "INV-00001", totalPaise: 118000 });
    const tb = await o.get("/books/reports/trial-balance");
    expect(tb.balanced).toBe(true);
    expect(tb.rows.find((r: any) => r.code === "1100")?.debitPaise).toBe(118000);
    expect((await o.get("/billing/report"))).toMatchObject({ active: 1, mrrPaise: 100000 });
  });

  it("honours trials, pause without back-billing, and cancellation", async () => {
    const { o, sub } = await setup({ trialDays: 14 });
    const trial = await sub();
    expect((await run(o)).invoices).toBe(0);
    expect((await o.get("/billing/report"))).toMatchObject({ inTrial: 1, mrrPaise: 0 });
    const old = await sub({ startDate: monthsAgo(4) });
    await o.patch(`/billing/subscriptions/${old.id}`, { status: "PAUSED" });
    expect((await run(o)).invoices).toBe(0);
    const resumed = await o.patch(`/billing/subscriptions/${old.id}`, { status: "ACTIVE" });
    expect(resumed.nextBillingDate.slice(0, 10) >= today).toBe(true);
    expect((await run(o)).invoices).toBeLessThanOrEqual(1); // never the four paused months
    await o.patch(`/billing/subscriptions/${trial.id}`, { status: "CANCELLED" });
    await o.patch(`/billing/subscriptions/${trial.id}`, { status: "ACTIVE" }, 409);
  });

  it("reports a failed run without half-billing, and succeeds once fixed", async () => {
    const { o, sub } = await setup();
    const s = await sub({ autoIssue: true });
    await raw.organization.update({ where: { id: o.orgId }, data: { stateCode: null } });
    expect(await run(o)).toEqual({ invoices: 0, failed: 1 });
    await run(o);
    expect((await o.get(`/billing/subscriptions/${s.id}`)).lastError).toMatch(/GSTIN/);
    expect(await invoices(o)).toHaveLength(0);
    expect((await o.get("/notifications")).items.filter((n: any) => n.title.startsWith("Billing failed"))).toHaveLength(1);
    await o.patch("/admin/organization", { gstin: "27AAPFU0939F1ZV" });
    expect((await run(o)).invoices).toBe(1);
  });

  it("enforces permissions and tenant isolation, and can start a flow", async () => {
    const { o, customer, plan, sub } = await setup();
    const flow = await o.post("/automation/flows", { name: "bill", trigger: "billing.invoice.created", conditions: [], actions: [{ type: "notify", title: "Billed {{customer}} {{amount}}" }] });
    const manager = await member(o, "MANAGER", ["billing"]); // no Books access
    await manager.post("/billing/plans", { code: "X2", name: "xx", amountPaise: 1, gstRate: 0, interval: "MONTHLY" }, 403);
    await manager.post("/billing/run", {}, 403);
    await manager.post("/billing/subscriptions", { customerId: customer.id, planId: plan.id, startDate: today, autoIssue: true }, 403);
    await manager.post("/billing/subscriptions", { customerId: customer.id, planId: plan.id, startDate: "2001-01-01" }, 400);
    const s = await sub();
    await run(o);
    await outbox.processAll();
    expect((await o.get("/notifications")).items.map((n: any) => n.title)).toContain("Billed Acme 1180");
    expect((await o.get(`/automation/flows/${flow.id}/runs`))[0].status).toBe("SUCCESS");

    const other = await org();
    await other.get(`/billing/subscriptions/${s.id}`, 404);
    await other.post("/billing/subscriptions", { customerId: customer.id, planId: plan.id, startDate: today }, 400);
    expect(await run(other)).toEqual({ invoices: 0, failed: 0 });
    expect(ctx.app.get(BillingService)).toBeDefined();
  });
});
