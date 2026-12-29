import { OutboxService } from '../src/integration/outbox.service';
import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

const today = new Date().toISOString().slice(0, 10);

describe('Operations features (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>; let outbox: OutboxService;
  beforeAll(async () => { ctx = await createApp(); outbox = ctx.app.get(OutboxService); });
  afterAll(async () => { await ctx.app.close(); });
  const http = () => ctx.http();

  const client = (token: string, orgId: string, id: string) => ({
    token, orgId, id,
    post: async (url: string, body: any = {}, code = 201) => (await http().post(url).set(bearer(token)).send(body).expect(code)).body,
    put: async (url: string, body: any, code = 200) => (await http().put(url).set(bearer(token)).send(body).expect(code)).body,
    patch: async (url: string, body: any, code = 200) => (await http().patch(url).set(bearer(token)).send(body).expect(code)).body,
    get: async (url: string, code = 200) => (await http().get(url).set(bearer(token)).expect(code)).body,
  });
  type C = ReturnType<typeof client>;
  async function org() {
    const a = await registerOrg(http);
    const me = (await http().get('/auth/me').set(bearer(a.accessToken))).body;
    const o = client(a.accessToken, a.organizationId, me.user.id);
    await o.patch('/admin/organization', { gstin: '27AAPFU0939F1ZV' });
    return o;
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
  const balance = async (o: C, code: string) => {
    const tb = await o.get('/books/reports/trial-balance');
    expect(tb.balanced).toBe(true);
    const r = tb.rows.find((x: any) => x.code === code);
    return r ? r.debitPaise - r.creditPaise : 0;
  };
  const bank = async (o: C) => (await o.get('/books/accounts')).find((a: any) => a.code === '1010').id as string;

  it('costs FIFO stock from the oldest layer, assembles kits and orders in packs', async () => {
    const o = await org();
    const wh = (await o.post('/inventory/warehouses', { code: 'MAIN', name: 'Main' })).id;
    const prod = async (sku: string) => (await o.post('/inventory/products', { sku, name: sku, costPaise: 10000, sellPaise: 30000 })).id as string;
    const fifo = await prod('FIFO');
    await o.put(`/inventory/products/${fifo}/costing`, { method: 'FIFO' });
    await o.post('/inventory/receipts', { warehouseId: wh, lines: [{ productId: fifo, qty: 10, unitCostPaise: 10000 }] });
    await o.post('/inventory/receipts', { warehouseId: wh, lines: [{ productId: fifo, qty: 10, unitCostPaise: 20000 }] });
    expect((await o.post('/inventory/issues', { warehouseId: wh, lines: [{ productId: fifo, qty: 15 }] })).costPaise).toBe(200000);
    await o.put(`/inventory/products/${fifo}/costing`, { method: 'LIFO' }, 409);

    const part = await prod('PART'), kit = await prod('KIT');
    await o.put(`/inventory/products/${kit}/kit`, { components: [{ productId: part, qty: 2 }] });
    await o.post('/inventory/receipts', { warehouseId: wh, lines: [{ productId: part, qty: 10, unitCostPaise: 500 }] });
    expect((await o.post(`/inventory/products/${kit}/assemble`, { warehouseId: wh, qty: 3 }, 200)).totalCostPaise).toBe(3000);
    await o.post(`/inventory/products/${kit}/assemble`, { warehouseId: wh, qty: 3 }, 409);

    await o.post(`/inventory/products/${part}/units`, { name: 'BOX', factor: 12 });
    const list = await o.put('/inventory/price-lists', { name: 'Dealer', items: [{ productId: part, pricePaise: 700 }] });
    const customer = await o.post('/inventory/partners', { kind: 'CUSTOMER', name: 'Dealer One' });
    await o.put(`/inventory/partners/${customer.id}/price-list`, { priceListId: list.id });
    const so = await o.post('/inventory/sales-orders', { customerId: customer.id, warehouseId: wh, lines: [{ productId: part, qty: 2, uom: 'BOX' }] });
    const line = (await o.get(`/inventory/sales-orders/${so.id}`)).lines[0];
    expect([line.qty, line.unitPricePaise]).toEqual([24, 700]);

    expect((await o.post(`/inventory/products/${part}/variants`, { labels: ['Red', 'Blue', 'Red'] })).created).toBe(2);
    const bin = await o.post('/inventory/bins', { warehouseId: wh, code: 'A-01' });
    await o.put(`/inventory/products/${part}/bin`, { warehouseId: wh, binId: bin.id });
    expect((await o.get('/inventory/lookup?code=PART')).stock[0]).toMatchObject({ qty: 4, bin: 'A-01' });
    expect((await o.get('/inventory/availability')).find((r: any) => r.productId === part).onHand).toBe(4);
  });

  it('runs payroll with employer contributions, slabs and TDS, and balances the journal', async () => {
    const o = await org();
    const emp = await o.post('/people/employees', { fullName: 'Asha Iyer', email: `${uniq('a')}@test.dev`, joinDate: '2020-01-01', monthlyGrossPaise: 2_000_000 });
    expect((await o.post('/people/payroll-template/india', {}, 200)).added).toContain('PF_ER');
    await o.patch(`/people/employees/${emp.id}/pay-details`, { monthlyTdsPaise: 50000 });
    const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1);
    const run = await o.post('/people/payroll', { month: d.toISOString().slice(0, 7) });
    const full = await o.get(`/people/payroll/${run.id}`);
    const slip = full.payslips[0];
    // basic 10,000; PF 1,200 each side; ESI 0.75% / 3.25% of 20,000; no professional tax; TDS 500
    expect(slip.employerPaise).toBe(120000 + 65000);
    expect(slip.netPaise).toBe(2_000_000 - 120000 - 15000 - 50000);
    await o.post(`/people/payroll/${run.id}/finalize`);
    await outbox.processAll();
    expect((await o.get(`/people/payslips/${slip.id}`)).netPaise).toBe(slip.netPaise);
    await http().get(`/people/payroll-payout/${run.id}`).set(bearer(o.token)).expect(400);
    await o.patch(`/people/employees/${emp.id}/pay-details`, { bankAccount: '12345678901', bankIfsc: 'HDFC0001234' });
    const csv = await http().get(`/people/payroll-payout/${run.id}`).set(bearer(o.token)).expect(200);
    expect(csv.text).toContain((slip.netPaise / 100).toFixed(2));
    await o.get('/books/reports/trial-balance').then((tb: any) => expect(tb.balanced).toBe(true));
  });

  it('handles shifts, reviews, checklists and documents with privacy', async () => {
    const o = await org();
    const staff = await member(o, 'EMPLOYEE', ['people']);
    const other = await member(o, 'EMPLOYEE', ['people']);
    const emp = await o.post('/people/employees', { fullName: 'Ravi K', email: `${uniq('r')}@test.dev`, joinDate: '2020-01-01', userId: staff.id });
    await o.post('/people/shifts', { name: 'General', startTime: '09:30', endTime: '18:30', graceMinutes: 10 });
    await o.get(`/people/late-arrivals?month=${today.slice(0, 7)}`);
    const review = await o.post('/people/reviews', { cycle: 'FY26', employeeId: emp.id, goals: 'Ship the thing' });
    await o.post(`/people/reviews/${review.id}/assess`, { rating: 4, comment: 'early' }, 403);
    await staff.post(`/people/reviews/${review.id}/self`, { rating: 3, comment: 'Done' }, 200);
    await o.post(`/people/reviews/${review.id}/assess`, { rating: 4, comment: 'Good' }, 200);
    expect((await other.get('/people/reviews'))).toHaveLength(0);
    expect((await o.post('/people/checklist', { employeeId: emp.id, kind: 'ONBOARDING' })).added).toBe(6);
    const tasks = await staff.get(`/people/employees/${emp.id}/checklist`);
    expect((await staff.post(`/people/checklist/${tasks[0].id}/toggle`, {}, 200)).doneAt).toBeTruthy();
    const doc = (await http().post(`/people/employees/${emp.id}/documents`).set(bearer(staff.token)).field('title', 'PAN').attach('file', Buffer.from('%PDF-1.4 x'), 'pan.pdf').expect(201)).body;
    await other.get(`/people/employees/${emp.id}/documents`, 403);
    await http().get(`/people/documents/${doc.id}/download`).set(bearer(other.token)).expect(403);
  });

  it('invoices a milestone once and shares a progress-only client page', async () => {
    const o = await org();
    const project = await o.post('/projects', { name: 'Website', clientName: 'Acme', billable: true });
    const m = await o.post(`/projects/${project.id}/milestones`, { name: 'Design' });
    await o.put(`/projects/milestones/${m.id}/price`, { amountPaise: 2_500_000 });
    await o.post(`/projects/milestones/${m.id}/invoice`, {}, 409);
    await o.patch(`/projects/milestones/${m.id}`, { status: 'COMPLETED' });
    await o.post(`/projects/milestones/${m.id}/invoice`);
    await o.post(`/projects/milestones/${m.id}/invoice`, {}, 409);
    await outbox.processAll();
    const invoices = await o.get('/books/invoices');
    expect(invoices.items.map((i: any) => i.subtotalPaise)).toEqual([2_500_000]);
    const { token } = await o.post(`/projects/${project.id}/portal-link`, {}, 200);
    const page = (await http().get(`/public/projects/${token}`).expect(200)).body;
    expect(page.milestones[0]).toMatchObject({ name: 'Design', status: 'COMPLETED' });
    expect(JSON.stringify(page)).not.toContain('2500000');
    await http().get('/public/projects/wrong').expect(404);
  });

  it('applies expense limits, mileage and foreign currency, and nets advances at reimbursement', async () => {
    const o = await org();
    const staff = await member(o, 'EMPLOYEE', ['expense']);
    await o.put('/expense/policies', { category: 'MEALS', maxPaise: 50000 });
    await o.put('/expense/policies', { category: 'MILEAGE', ratePaisePerKm: 1200 });
    const account = await bank(o);
    await o.post('/expense/advances', { userId: staff.id, amountPaise: 100000, date: today, paidFromId: account });
    await staff.post('/expense/advances', { userId: staff.id, amountPaise: 1, date: today, paidFromId: account }, 403);
    expect(await balance(o, '1450')).toBe(100000);
    const claim = await staff.post('/expense/claims', { title: 'Trip' });
    const add = (body: any, code = 201) => staff.post(`/expense/claims/${claim.id}/lines`, { date: today, description: 'x', ...body }, code);
    await add({ category: 'MEALS', amountPaise: 60000 }, 400);
    await add({ category: 'MILEAGE', distanceKm: 100 });
    const full = await add({ category: 'TRAVEL', currency: 'USD', foreignAmount: 1000, fxRate: 85 });
    expect(full.totalPaise).toBe(120000 + 85000);
    await staff.post(`/expense/claims/${claim.id}/submit`, {}, 200);
    await o.post(`/expense/claims/${claim.id}/decision`, { action: 'approve' }, 200);
    await outbox.processAll();
    const before = await balance(o, '1010');
    await o.post(`/expense/claims/${claim.id}/reimburse`, { date: today, paidFromId: account }, 200);
    expect(before - (await balance(o, '1010'))).toBe(105000);
    expect(await balance(o, '1450')).toBe(0);
    expect((await staff.get('/expense/advances'))[0].outstandingPaise).toBe(0);
  });
});
