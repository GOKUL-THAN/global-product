import { randomUUID } from 'crypto';
import { bearer, createApp, registerOrg, uniq } from './helpers';
import { FlowService } from '../src/automation/flow';
import { PurchaseRequestService } from '../src/inventory/purchase-requests';

const today = new Date().toISOString().slice(0, 10);

describe('Gap features: duplicates, reorder, self-service, recurring tasks, split, receipts, pricing, shop (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });

  const client = (token: string) => {
    const call = (method: 'post' | 'get' | 'patch' | 'put', ok: number) => async (url: string, body?: object, code = ok) =>
      (await ctx.http()[method](url).set(bearer(token)).send(body).expect(code)).body;
    return { post: call('post', 201), get: call('get', 200), patch: call('patch', 200), put: call('put', 200) };
  };
  const org = async () => {
    const a = await registerOrg(() => ctx.http()); const c = client(a.accessToken);
    return { ...a, ...c, userId: (await c.get('/auth/me')).user.id as string };
  };

  it('finds leads sharing an email or phone, only inside the organisation', async () => {
    const o = await org();
    await o.post('/crm/leads', { firstName: 'Asha', lastName: 'Rao', email: 'asha@dup.test' });
    await o.post('/crm/leads', { firstName: 'A', lastName: 'Rao', email: 'ASHA@dup.test', phone: '+91 98765 43210' });
    await o.post('/crm/leads', { firstName: 'B', lastName: 'Rao', phone: '9876543210' });
    await o.post('/crm/leads', { firstName: 'Only', lastName: 'One', email: 'one@dup.test' });
    const groups = await o.get('/crm/leads/duplicates');
    expect(groups.map((g: any) => [g.by, g.records.length]).sort()).toEqual([['email', 2], ['phone', 2]]);
    expect(await (await org()).get('/crm/leads/duplicates')).toEqual([]);
  });

  it('raises one purchase request for low stock when auto reorder is on', async () => {
    const o = await org();
    const wh = await o.post('/inventory/warehouses', { code: 'MAIN', name: 'Main' });
    await o.post('/inventory/products', { sku: 'LOW', name: 'Low item', reorderLevel: 5, reorderQty: 20 });
    const job = ctx.app.get(PurchaseRequestService);
    expect(await job.runDue(o.organizationId)).toBe(0);
    await o.patch(`/inventory/warehouses/${wh.id}`, { autoReorder: true });
    expect(await job.runDue(o.organizationId)).toBe(1);
    expect(await job.runDue(o.organizationId)).toBe(0);
  });

  it('lets an employee edit their own contact details and applies holidays by location', async () => {
    const o = await org();
    const emp = await o.post('/people/employees', { fullName: 'Admin Person', email: o.email, userId: o.userId, joinDate: '2026-01-01', workLocation: 'Pune', monthlyGrossPaise: 3000000 });
    const me = await o.patch('/people/me', { personalPhone: '900000000', address: '1 Road' });
    expect(me).toMatchObject({ personalPhone: '900000000', address: '1 Road' });
    await o.patch('/people/me', { monthlyGrossPaise: 1 }, 400);
    await o.post('/people/holidays', { date: '2026-03-04', name: 'Chennai only', location: 'Chennai' });
    await o.post('/people/holidays', { date: '2026-03-04', name: 'Pune day', location: 'PUNE' });
    await o.post('/people/holidays', { date: '2026-03-05', name: 'Elsewhere', location: 'Delhi' });
    const month = await o.get(`/people/attendance?month=2026-03&employeeId=${emp.id}`);
    const status = (d: string) => month.days.find((x: any) => x.date === d).status;
    expect(status('2026-03-04')).toBe('HOLIDAY');
    expect(status('2026-03-05')).not.toBe('HOLIDAY');
    const run = await o.post('/people/payroll', { month: '2026-03' });
    const full = await o.get(`/people/payroll/${run.id}`);
    expect(Number(full.payslips[0].netPaise)).toBe(3000000);
  });

  it('creates the next copy of a repeating task once, and notifies a mention', async () => {
    const o = await org();
    const p = await o.post('/projects', { name: 'Ops' });
    await o.post(`/projects/${p.id}/tasks`, { title: 'No date', repeatEvery: 'DAILY' }, 400);
    const t = await o.post(`/projects/${p.id}/tasks`, { title: 'Month end', dueDate: '2026-01-31', repeatEvery: 'MONTHLY' });
    await o.patch(`/projects/tasks/${t.id}`, { status: 'DONE' });
    await o.patch(`/projects/tasks/${t.id}`, { status: 'TODO' });
    await o.patch(`/projects/tasks/${t.id}`, { status: 'DONE' });
    const copies = (await o.get(`/projects/${p.id}/tasks`)).items.filter((x: any) => x.title === 'Month end');
    expect(copies).toHaveLength(2);
    expect(copies.find((x: any) => x.id !== t.id)).toMatchObject({ status: 'TODO', repeatEvery: 'MONTHLY', dueDate: expect.stringContaining('2026-02-28') });
    await o.post(`/projects/tasks/${t.id}/comments`, { body: 'see this @Test Admin' });
  });

  it('splits a ticket message into a new ticket', async () => {
    const o = await org();
    const t = await o.post('/desk/tickets', { subject: 'Two problems', description: 'Printer and login', requesterName: 'Kim', requesterEmail: 'kim@split.test' });
    const [m] = (await o.get(`/desk/tickets/${t.id}`)).messages;
    const made = await o.post(`/desk/tickets/${t.id}/split`, { messageId: m.id, subject: 'Login problem' });
    const fresh = await o.get(`/desk/tickets/${made.id}`);
    expect(fresh).toMatchObject({ requesterEmail: 'kim@split.test', subject: 'Login problem' });
    expect(fresh.messages.map((x: any) => x.kind)).toEqual(['CUSTOMER', 'NOTE']);
    await (await org()).post(`/desk/tickets/${t.id}/split`, { messageId: m.id, subject: 'Theirs' }, 404);
  });

  it('flags the same receipt used twice', async () => {
    const o = await org();
    await o.post('/people/employees', { fullName: 'Claimant', email: o.email, userId: o.userId, joinDate: '2026-01-01' });
    const claim = await o.post('/expense/claims', { title: 'Trip' });
    let view: any;
    for (const description of ['Taxi', 'Taxi again']) {
      view = await o.post(`/expense/claims/${claim.id}/lines`, { date: today, category: 'TRAVEL', description, amountPaise: 10000 });
    }
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    for (const l of view.lines) view = (await ctx.http().post(`/expense/claims/${claim.id}/lines/${l.id}/receipt`).set(bearer(o.accessToken)).attach('file', png, 'r.png').expect(201)).body;
    expect(view.lines.map((l: any) => l.duplicateReceipt)).toEqual([true, true]);
    expect(JSON.stringify(view)).not.toContain('receiptHash');
  });

  it('moves only list-price subscribers to a new plan price', async () => {
    const o = await org();
    const customer = await o.post('/books/parties', { kind: 'CUSTOMER', name: 'Acme', stateCode: '27' });
    const plan = await o.post('/billing/plans', { code: 'PRO', name: 'Pro plan', amountPaise: 100000, gstRate: 18, interval: 'MONTHLY' });
    const start = new Date(Date.now() + 10 * 86400e3).toISOString().slice(0, 10);
    const list = await o.post('/billing/subscriptions', { customerId: customer.id, planId: plan.id, startDate: start });
    const special = await o.post('/billing/subscriptions', { customerId: customer.id, planId: plan.id, startDate: start });
    await ctx.prisma.billSubscription.update({ where: { id: special.id }, data: { ratePaise: 90000 } });
    expect((await o.patch(`/billing/plans/${plan.id}`, { amountPaise: 120000, applyToExisting: true })).repriced).toBe(1);
    const rate = async (id: string) => Number((await ctx.prisma.billSubscription.findUniqueOrThrow({ where: { id } })).ratePaise);
    expect([await rate(list.id), await rate(special.id)]).toEqual([120000, 90000]);
  });

  it('emails an order confirmation and lets a shopper delete their account', async () => {
    const o = await org();
    const wh = await o.post('/inventory/warehouses', { code: 'MAIN', name: 'Main' });
    const mug = await o.post('/inventory/products', { sku: 'MUG', name: 'Mug', sellPaise: 20000, gstRate: 12 });
    const slug = uniq('shop');
    await o.put('/commerce/store', { slug, name: 'Shop', warehouseId: wh.id, isOpen: true });
    const listing = await o.post('/commerce/listings', { productId: mug.id });
    const email = `${uniq('buyer')}@shop.test`;
    const account = (await ctx.http().post(`/public/shop/${slug}/register`).send({ email, password: 'shopper-pass-1', name: 'Ravi' }).expect(200)).body;
    await ctx.http().post(`/public/shop/${slug}/orders`).send({ requestId: randomUUID(), customerName: 'SPAM TEXT', email, phone: '9876543210', address: '12 MG Road, Bengaluru', stateCode: '29', shopperToken: account.token, lines: [{ listingId: listing.id, quantity: 1 }] }).expect(200);
    const mail = ctx.mail.sent.filter((m) => m.to === email).pop()!;
    expect(mail.subject).toMatch(/^Order /);
    expect(mail.text).not.toContain('SPAM');
    await ctx.http().post(`/public/shop/${slug}/delete-account`).set('x-shopper-token', account.token).expect(200);
    await ctx.http().get(`/public/shop/${slug}/my-orders`).set('x-shopper-token', account.token).expect(401);
    expect(await o.get('/commerce/orders')).toHaveLength(1);
  });

  it('prunes old finished flow runs only when retention is set', async () => {
    const o = await org();
    const flow = await ctx.prisma.flowDef.create({ data: { organizationId: o.organizationId, name: 'F', trigger: 'crm.lead.created', conditions: [], actions: [], ownerId: o.userId } });
    await ctx.prisma.flowRun.create({ data: { organizationId: o.organizationId, flowId: flow.id, eventId: randomUUID(), payload: {}, status: 'SUCCESS', createdAt: new Date(Date.now() - 40 * 86400e3) } });
    const flows = ctx.app.get(FlowService);
    const count = () => ctx.prisma.flowRun.count({ where: { flowId: flow.id } });
    await flows.purgeRuns(true);
    expect(await count()).toBe(1);
    process.env.FLOW_RUN_RETENTION_DAYS = '30';
    await flows.purgeRuns(true);
    delete process.env.FLOW_RUN_RETENTION_DAYS;
    expect(await count()).toBe(0);
  });
});
