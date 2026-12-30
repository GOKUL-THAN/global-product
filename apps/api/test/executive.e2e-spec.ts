import { bearer, createApp, registerOrg } from './helpers';
import { periodRange } from '../src/analytics/executive';

const day = (s: string) => new Date(`${s}T00:00:00Z`);
const show = (r: ReturnType<typeof periodRange>) => [r.from, r.to, r.prevFrom, r.prevTo].map((d) => d.toISOString().slice(0, 10));

describe('periodRange', () => {
  it('compares month to date, clamping to the end of a shorter month', () => {
    expect(show(periodRange('month', day('2026-03-31')))).toEqual(['2026-03-01', '2026-03-31', '2026-02-01', '2026-02-28']);
    expect(show(periodRange('month', day('2026-01-10')))).toEqual(['2026-01-01', '2026-01-10', '2025-12-01', '2025-12-10']);
  });
  it('compares quarters', () => {
    expect(show(periodRange('quarter', day('2026-12-23')))).toEqual(['2026-10-01', '2026-12-23', '2026-07-01', '2026-09-23']);
  });
  it('starts the year on 1 April', () => {
    expect(show(periodRange('year', day('2026-02-15')))).toEqual(['2025-04-01', '2026-02-15', '2024-04-01', '2025-02-15']);
    expect(show(periodRange('year', day('2026-04-01')))).toEqual(['2026-04-01', '2026-04-01', '2025-04-01', '2025-04-01']);
  });
});

describe('Executive summary (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });
  const http = () => ctx.http();
  const get = (token: string, query = '') => http().get(`/executive/summary${query}`).set(bearer(token));

  it('is zero for a new organization, rejects an unknown period and anonymous callers', async () => {
    const a = await registerOrg(http);
    const r = (await get(a.accessToken).expect(200)).body;
    expect(r.money.revenuePaise).toEqual({ current: 0, previous: 0, changePct: null });
    expect(r.money.trend).toHaveLength(12);
    expect(r.sales.leadConversionPct).toBeNull();
    expect(r.attention).toEqual([]);
    await get(a.accessToken, '?period=decade').expect(400);
    await http().get('/executive/summary').expect(401);
  });

  it('reports ledger, sales and stock figures for the organization only', async () => {
    const a = await registerOrg(http); const b = await registerOrg(http);
    const today = new Date().toISOString().slice(0, 10);
    const post = (url: string, body: object) => http().post(url).set(bearer(a.accessToken)).send(body);
    const accounts = (await http().get('/books/accounts').set(bearer(a.accessToken)).expect(200)).body as { id: string; systemKey: string | null; type: string }[];
    const id = (k: string) => accounts.find((x) => x.systemKey === k)!.id;
    await post('/books/journal', { date: today, memo: 'Cash sale', lines: [{ accountId: id('BANK'), debitPaise: 500000 }, { accountId: id('SALES'), creditPaise: 500000 }] }).expect(201);
    const expense = accounts.find((x) => x.type === 'EXPENSE')!.id;
    await post('/books/journal', { date: today, memo: 'Running cost', lines: [{ accountId: expense, debitPaise: 120000 }, { accountId: id('BANK'), creditPaise: 120000 }] }).expect(201);
    await post('/crm/leads', { firstName: 'Asha', lastName: 'Rao', company: 'Rao Traders' }).expect(201);

    const r = (await get(a.accessToken, '?period=year').expect(200)).body;
    expect(r.money.revenuePaise.current).toBe(500000);
    expect(r.money.expensesPaise.current).toBe(120000);
    expect(r.money.netProfitPaise.current).toBe(380000);
    expect(r.money.cashPaise).toBe(380000);
    expect(r.money.trend.at(-1)).toMatchObject({ revenuePaise: 500000, expensesPaise: 120000 });
    expect(r.sales.newLeads.current).toBe(1);
    expect(r.sales.leadConversionPct).toBe(0);

    const other = (await get(b.accessToken, '?period=year').expect(200)).body;
    expect(other.money.revenuePaise.current).toBe(0);
    expect(other.sales.newLeads.current).toBe(0);
  });

  it('leaves out sections the viewer has no access to', async () => {
    const a = await registerOrg(http);
    const me = (await http().get('/auth/me').set(bearer(a.accessToken)).expect(200)).body;
    const books = await ctx.prisma.product.findUniqueOrThrow({ where: { key: 'books' } });
    await ctx.prisma.productAccess.deleteMany({ where: { userId: me.user.id, productId: books.id } });
    const r = (await get(a.accessToken).expect(200)).body;
    expect(r.money).toBeNull();
    expect(r.sales).not.toBeNull();
  });
});
