import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

const GSTIN_MH = '27AAPFU0939F1ZV';
const today = () => new Date().toISOString().slice(0, 10);
const ago = (n: number) => new Date(Date.now() - n * 86400e3).toISOString().slice(0, 10);

describe('Analytics (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });
  const http = () => ctx.http();

  async function org() {
    const a = await registerOrg(http); const tok = a.accessToken;
    await http().patch('/admin/organization').set(bearer(tok)).send({ gstin: GSTIN_MH }).expect(200);
    const as = (t: string) => ({
      post: async (url: string, body: any = {}, code = 201) => (await http().post(url).set(bearer(t)).send(body).expect((r) => { if (r.status !== code) console.log(url, JSON.stringify(r.body)); }).expect(code)).body,
      get: async (url: string, code = 200) => (await http().get(url).set(bearer(t)).expect((r) => { if (r.status !== code) console.log(url, JSON.stringify(r.body)); }).expect(code)).body,
      raw: (url: string) => http().get(url).set(bearer(t)),
      patch: async (url: string, body: any = {}, code = 200) => (await http().patch(url).set(bearer(t)).send(body).expect((r) => { if (r.status !== code) console.log(url, JSON.stringify(r.body)); }).expect(code)).body,
      del: async (url: string, code = 200) => (await http().delete(url).set(bearer(t)).expect((r) => { if (r.status !== code) console.log(url, JSON.stringify(r.body)); }).expect(code)).body,
    });
    const owner = as(tok); const roles = await owner.get('/admin/roles'); const custom: Record<string, string> = {};
    /** A login with a system role (or a custom role named by permissions) and a chosen set of product grants. */
    const person = async (role: string, products: string[], perms?: string[]) => {
      let roleId = roles.find((r: any) => r.key === role)?.id;
      if (perms) roleId = custom[perms.join()] ??= (await owner.post('/admin/roles', { name: `Role ${uniq('')}`, permissions: perms })).id;
      const email = `${uniq('a')}@test.dev`;
      await http().post('/admin/invitations').set(bearer(tok)).send({ email, roleId, products }).expect(201);
      const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
      await http().post('/auth/invitations/accept').send({ token, fullName: 'Analyst Person', password: PW }).expect(200);
      const t = (await http().post('/auth/login').send({ email, password: PW, organizationId: a.organizationId }).expect(200)).body.accessToken as string;
      return { ...as(t), tok: t, id: (await as(t).get('/auth/me')).user.id as string };
    };
    return { a, tok, owner, person };
  }
  type O = Awaited<ReturnType<typeof org>>;
  const line = (rate: number) => ({ description: 'Service', quantity: 1, ratePaise: rate, gstRate: 18 });

  /** Leads, a won deal, an issued invoice with a payment, tickets and stock — a little of everything. */
  async function seed(o: O) {
    const x = o.owner;
    await x.post('/crm/leads', { firstName: 'Asha', lastName: 'Rao', source: 'Web' }); await x.post('/crm/leads', { firstName: 'Ben', lastName: 'Cole', source: 'Referral' });
    const acc = await x.post('/crm/accounts', { name: 'Zenith' });
    await x.post('/crm/deals', { name: 'Open one', amountPaise: 500000, accountId: acc.id, stage: 'PROPOSAL' });
    const won = await x.post('/crm/deals', { name: 'Won one', amountPaise: 900000, accountId: acc.id, stage: 'PROPOSAL' }); await x.post(`/crm/deals/${won.id}/stage`, { stage: 'WON' }).catch(() => null);
    const c = await x.post('/books/parties', { kind: 'CUSTOMER', name: '=HYPERLINK("http://evil")', stateCode: '27' });
    const inv = await x.post('/books/invoices', { customerId: c.id, issueDate: today(), dueDate: today(), lines: [line(1000000)] }); await x.post(`/books/invoices/${inv.id}/send`);
    await x.post('/books/payments', { kind: 'RECEIVED', documentId: inv.id, amountPaise: 400000, date: today(), accountId: (await x.get('/books/accounts')).find((a: any) => a.systemKey === 'BANK').id });
    const t1 = await x.post('/desk/tickets', { subject: 'Cannot log in', requesterName: 'Rita', requesterEmail: 'r@c.test', priority: 'HIGH' }); await x.post('/desk/tickets', { subject: 'Another one', requesterName: 'Rita', requesterEmail: 'r@c.test' });
    await x.post(`/desk/tickets/${t1.id}/messages`, { kind: 'REPLY', body: 'Fixed', setStatus: 'RESOLVED' });
    const wh = await x.post('/inventory/warehouses', { code: 'W', name: 'Main' }); const pr = await x.post('/inventory/products', { sku: 'A', name: 'Widget', costPaise: 1000 });
    await x.post('/inventory/receipts', { warehouseId: wh.id, lines: [{ productId: pr.id, qty: 10, unitCostPaise: 1000 }] });
    return { inv };
  }

  it('computes metrics across products with exact numbers, zero-filled trends and breakdowns', async () => {
    const o = await org(); await seed(o); const x = o.owner;
    const rev = await x.get(`/analytics/query?metric=books.revenue&from=${ago(6)}&to=${today()}&bucket=day`);
    expect(rev).toMatchObject({ unit: 'paise', total: 1000000, bucket: 'day' }); expect(rev.points).toHaveLength(7);
    expect(rev.points.at(-1)).toEqual({ label: today(), value: 1000000 }); expect(rev.points.slice(0, 6).every((p: any) => p.value === 0)).toBe(true);
    expect((await x.get(`/analytics/query?metric=books.cash_received&from=${ago(29)}&to=${today()}&bucket=month`)).total).toBe(400000);
    expect((await x.get('/analytics/query?metric=books.receivables&groupBy=status')).points).toEqual([{ label: 'PARTIAL', value: 780000 }]); // 11,80,000 − 4,00,000
    const leads = await x.get(`/analytics/query?metric=crm.leads_created&groupBy=source&from=${ago(1)}&to=${today()}`); expect(leads.points.map((p: any) => p.label).sort()).toEqual(['Referral', 'Web']); expect(leads.total).toBe(2);
    const pipe = await x.get('/analytics/query?metric=crm.pipeline_value&groupBy=stage'); expect(pipe.total).toBeGreaterThanOrEqual(500000); expect(pipe.points.find((p: any) => p.label === 'PROPOSAL').value).toBeGreaterThanOrEqual(500000);
    expect((await x.get('/analytics/query?metric=desk.open_tickets&groupBy=priority')).total).toBe(1);
    expect((await x.get(`/analytics/query?metric=desk.tickets_created&from=${ago(1)}&to=${today()}`)).total).toBe(2);
    const res = await x.get(`/analytics/query?metric=desk.tickets_resolved&from=${ago(1)}&to=${today()}&groupBy=priority`); expect(res.points).toEqual([{ label: 'HIGH', value: 1 }]);
    expect((await x.get(`/analytics/query?metric=desk.avg_resolution&from=${ago(1)}&to=${today()}`)).total).toBeGreaterThanOrEqual(0);
    const stock = await x.get('/analytics/query?metric=inventory.stock_value&groupBy=warehouse'); expect(stock.points).toEqual([{ label: 'Main', value: 10000 }]);
    // default bucket: day for short ranges, month for long ones
    expect((await x.get(`/analytics/query?metric=books.revenue&from=${ago(20)}&to=${today()}`)).bucket).toBe('day');
    const long = await x.get(`/analytics/query?metric=books.revenue&from=${ago(400)}&to=${today()}`); expect(long.bucket).toBe('month'); expect(long.total).toBe(1000000);
    expect((await x.get(`/analytics/query?metric=books.revenue&from=${ago(40)}&to=${today()}&bucket=week`)).points.length).toBeGreaterThanOrEqual(6);
  });

  it('rejects invalid queries', async () => {
    const o = await org(); const x = o.owner;
    await x.get('/analytics/query?metric=nope.metric', 400);
    await x.get('/analytics/query?metric=books.revenue&groupBy=zzz', 400);
    await x.get('/analytics/query?metric=books.revenue&groupBy=status&bucket=day', 400);
    await x.get('/analytics/query?metric=books.receivables&bucket=day', 400); // snapshot has no trend
    await x.get(`/analytics/query?metric=books.revenue&from=${today()}&to=${ago(5)}`, 400);
    await x.get('/analytics/query?metric=books.revenue&from=2015-01-01&to=2026-01-01', 400); // > 5 years
    await x.get('/analytics/query?metric=books.revenue&bucket=hour', 400);
    await x.get('/analytics/query?metric=books.revenue&from=not-a-date', 400);
    await x.get('/analytics/query?metric=books.revenue; DROP TABLE books_invoices', 400);
    await x.get('/analytics/query?metric=books.revenue&groupBy=status;select', 400);
    await x.get('/analytics/query', 400);
  });

  it('shows each person only metrics from products they may read and have been granted', async () => {
    const o = await org(); await seed(o);
    const acct = await o.person('ACCOUNTANT', ['analytics', 'books']); // books rw, crm ro (but no CRM grant), analytics ro
    const keys = (await acct.get('/analytics/catalog')).map((m: any) => m.key);
    expect(keys).toContain('books.revenue'); expect(keys.some((k: string) => k.startsWith('crm.'))).toBe(false); // permission yes, product grant no
    expect(keys.some((k: string) => k.startsWith('desk.') || k.startsWith('people.'))).toBe(false);
    await acct.get('/analytics/query?metric=crm.leads_created', 403); await acct.get('/analytics/query?metric=desk.open_tickets', 403); await acct.get('/analytics/query?metric=people.payroll_cost', 403);
    expect((await acct.get('/analytics/query?metric=books.revenue')).total).toBe(1000000);
    const cards = (await acct.get('/analytics/overview')).cards.map((c: any) => c.product); expect([...new Set(cards)]).toEqual(['books']);
    // no analytics.read → no access at all; no Analytics product → no access
    const nobody = await o.person('SUPPORT_AGENT', ['desk']); await nobody.get('/analytics/catalog', 403);
    const noProduct = await o.person('ACCOUNTANT', ['books']); await noProduct.get('/analytics/catalog', 403);
    // payroll cost needs people.admin even for people.write
    const hr = await o.person('HR_MANAGER', ['analytics', 'people']); expect((await hr.get('/analytics/catalog')).map((m: any) => m.key)).toEqual(expect.arrayContaining(['people.headcount', 'people.leave_halfdays'])); await hr.get('/analytics/query?metric=people.payroll_cost', 403);
    expect((await o.owner.get('/analytics/catalog')).map((m: any) => m.key)).toContain('people.payroll_cost');
  });

  it('limits people without projects.write to their own time and isolates tenants', async () => {
    const o = await org(); const x = o.owner;
    const analyst = await o.person('EMPLOYEE', ['analytics', 'projects'], ['analytics.read', 'projects.read']);
    const p = await x.post('/projects', { name: 'Website', clientName: 'Zenith' }); await x.post(`/projects/${p.id}/members`, { userId: analyst.id, role: 'MEMBER' });
    await x.post('/projects/time', { projectId: p.id, date: today(), minutes: 120 }); await analyst.post('/projects/time', { projectId: p.id, date: today(), minutes: 60 });
    const q = `/analytics/query?metric=projects.hours_logged&from=${ago(1)}&to=${today()}`;
    expect((await x.get(q)).total).toBe(180); expect((await analyst.get(q)).total).toBe(60); // org-wide vs only their own
    expect((await analyst.get('/analytics/catalog')).find((m: any) => m.key === 'projects.hours_logged').scope).toBe('own');
    await analyst.get('/analytics/query?metric=projects.billed_amount', 403); // needs projects.write
    const other = await org(); await seed(other);
    expect((await x.get(`/analytics/query?metric=books.revenue&from=${ago(1)}&to=${today()}`)).total).toBe(0); expect((await x.get('/analytics/query?metric=crm.pipeline_value')).total).toBe(0);
  });

  it('saves dashboards, validates widgets, and never leaks data through sharing', async () => {
    const o = await org(); await seed(o); const x = o.owner;
    const w = (extra: any) => ({ title: 'W', metric: 'books.revenue', type: 'bar', rangeDays: 30, groupBy: 'status', ...extra });
    await x.post('/analytics/dashboards', { name: 'Bad', widgets: [w({ metric: 'nope.x' })] }, 400);
    await x.post('/analytics/dashboards', { name: 'Bad', widgets: [w({ metric: 'books.receivables', type: 'line', groupBy: undefined })] }, 400); // line on snapshot
    await x.post('/analytics/dashboards', { name: 'Bad', widgets: [w({ metric: 'books.receivables', type: 'bar', groupBy: undefined })] }, 400); // bar needs groupBy
    await x.post('/analytics/dashboards', { name: 'Bad', widgets: [w({ groupBy: 'status', bucket: 'day' })] }, 400);
    await x.post('/analytics/dashboards', { name: 'Bad', widgets: [w({ rangeDays: 3 })] }, 400);
    await x.post('/analytics/dashboards', { name: 'Bad', widgets: Array.from({ length: 13 }, () => w({})) }, 400);
    await x.post('/analytics/dashboards', { name: 'Bad', widgets: [] }, 400);
    const d = await x.post('/analytics/dashboards', { name: 'Company', shared: true, widgets: [w({ title: 'Revenue by status' }), { title: 'Open tickets', metric: 'desk.open_tickets', type: 'number', rangeDays: 30 }, { title: 'Trend', metric: 'books.revenue', type: 'line', rangeDays: 14, bucket: 'day' }] });
    await x.post('/analytics/dashboards', { name: 'Company', widgets: [w({})] }, 409);
    const full = await x.get(`/analytics/dashboards/${d.id}`); expect(full.widgets).toHaveLength(3); expect(full.widgets[0].result.points[0]).toMatchObject({ label: 'PARTIAL', value: 1000000 }); expect(full.widgets[2].result.points).toHaveLength(14);
    // an accountant (books only) sees the shared dashboard, but the Desk widget is withheld
    const acct = await o.person('ACCOUNTANT', ['analytics', 'books']); const seen = await acct.get(`/analytics/dashboards/${d.id}`);
    expect(seen.widgets.map((x: any) => x.allowed)).toEqual([true, false, true]); expect(seen.widgets[1].result).toBeNull(); expect(JSON.stringify(seen)).not.toContain('"Another one"');
    await acct.patch(`/analytics/dashboards/${d.id}`, { name: 'Hacked' }, 403); await acct.del(`/analytics/dashboards/${d.id}`, 403);
    await acct.post('/analytics/dashboards', { name: 'Mine', shared: true, widgets: [w({})] }, 403); // sharing needs analytics.write
    const mine = await acct.post('/analytics/dashboards', { name: 'Mine', widgets: [w({})] });
    expect((await o.owner.get('/analytics/dashboards')).map((x: any) => x.name)).toEqual(['Company']); await o.owner.get(`/analytics/dashboards/${mine.id}`, 404); // private stays private
    expect((await acct.get('/analytics/dashboards')).map((x: any) => x.name).sort()).toEqual(['Company', 'Mine']);
    await acct.patch(`/analytics/dashboards/${mine.id}`, { widgets: [w({ title: 'Renamed' })] }); expect((await acct.get(`/analytics/dashboards/${mine.id}`)).widgets[0].title).toBe('Renamed');
    const other = await org(); await other.owner.get(`/analytics/dashboards/${d.id}`, 404);
    await x.del(`/analytics/dashboards/${d.id}`); await x.get(`/analytics/dashboards/${d.id}`, 404);
  });

  it('exports CSV with exact amounts and neutralised spreadsheet formulas', async () => {
    const o = await org(); await seed(o);
    const r = await o.owner.raw(`/analytics/export?metric=books.revenue&groupBy=customer&from=${ago(1)}&to=${today()}`).expect(200);
    expect(r.headers['content-type']).toContain('text/csv'); expect(r.headers['content-disposition']).toContain('analytics.csv');
    const lines = r.text.trim().split('\n'); expect(lines[0]).toBe('customer,Revenue invoiced (before GST) (rupees)');
    expect(lines[1]).toContain("'=HYPERLINK"); expect(lines[1].startsWith('=')).toBe(false); expect(lines[1]).toContain('10000.00'); expect(lines.at(-1)).toBe('Total,10000.00');
    await o.owner.raw('/analytics/export?metric=nope').expect(400);
  });

  it('gives headline numbers with period comparison', async () => {
    const o = await org(); await seed(o);
    const ov = await o.owner.get('/analytics/overview'); const card = (k: string) => ov.cards.find((c: any) => c.key === k);
    expect(card('books.revenue')).toMatchObject({ current: 1000000, previous: 0, changePct: null }); expect(card('desk.tickets_created')).toMatchObject({ current: 2 });
    expect(card('books.receivables')).toMatchObject({ current: 780000, previous: null, kind: 'snapshot' }); expect(card('inventory.stock_value').current).toBe(10000);
    expect(ov.cards.map((c: any) => c.product)).toEqual(expect.arrayContaining(['crm', 'books', 'inventory', 'desk', 'people', 'projects']));
  });
});
