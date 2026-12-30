import { bearer, createApp, PW, registerOrg, uniq } from './helpers';
import { PeopleService } from '../src/people/people.service';

describe('Gap features: competitor, margin, accrual, talent pool, shop reset, opening balances (e2e)', () => {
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

  it('records a competitor on a deal', async () => {
    const o = await org();
    const d = await o.post('/crm/deals', { name: 'Big', competitor: 'Rival Ltd' });
    expect(d.competitor).toBe('Rival Ltd');
    expect((await o.patch(`/crm/deals/${d.id}`, { competitor: 'Other' })).competitor).toBe('Other');
  });

  it('shows cost and margin to managers and hides cost from members', async () => {
    const o = await org();
    const p = await o.post('/projects', { name: 'Margin', clientName: 'C', defaultRatePaise: 200000 });
    await o.patch(`/projects/${p.id}/members/${o.userId}`, { costPaise: 100000 });
    const t = await o.post(`/projects/${p.id}/tasks`, { title: 'Work' });
    await o.post('/projects/time', { projectId: p.id, taskId: t.id, date: new Date().toISOString().slice(0, 10), minutes: 120 });
    expect(await o.get(`/projects/${p.id}/summary`)).toMatchObject({ costPaise: 200000, peopleWithoutCost: 0 });

    const roles = await o.get('/admin/roles');
    const email = `${uniq('m')}@test.dev`;
    await o.post('/admin/invitations', { email, roleId: roles.find((r: any) => r.key === 'EMPLOYEE').id, products: ['projects'] });
    const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
    await ctx.http().post('/auth/invitations/accept').send({ token, fullName: 'Member Person', password: PW }).expect(200);
    const login = (await ctx.http().post('/auth/login').send({ email, password: PW, organizationId: o.organizationId }).expect(200)).body;
    const member = client(login.accessToken);
    await o.post(`/projects/${p.id}/members`, { userId: (await member.get('/auth/me')).user.id });
    expect(JSON.stringify(await member.get(`/projects/${p.id}`))).not.toContain('costPaise');
    expect(JSON.stringify(await member.get(`/projects/${p.id}/summary`))).not.toMatch(/costPaise|marginPaise/);
  });

  it('earns monthly leave month by month, once', async () => {
    const o = await org();
    const year = new Date().getUTCFullYear(), month = new Date().getUTCMonth() + 1;
    const emp = await o.post('/people/employees', { fullName: 'Earner', email: `${uniq('e')}@test.dev`, joinDate: '2020-01-01' });
    const type = await o.post('/people/leave/types', { code: 'EL', name: 'Earned', annualHalfDays: 24, accrual: 'MONTHLY' });
    await o.post('/people/leave/allocate', { year });
    const allotted = async () => (await ctx.prisma.hrLeaveBalance.findFirstOrThrow({ where: { employeeId: emp.id, leaveTypeId: type.id, year } })).allottedHalfDays;
    expect(await allotted()).toBe(month * 2);
    const people = ctx.app.get(PeopleService);
    expect(await people.accrueDue(o.organizationId)).toBe(0);
  });

  it('tags candidates and filters the pool', async () => {
    const o = await org();
    const c = await o.post('/recruit/candidates', { fullName: 'Pool Person', email: 'pool@test.dev', referredBy: 'Meera' });
    await o.post('/recruit/candidates', { fullName: 'Other Person', email: 'other@test.dev' });
    expect((await o.patch(`/recruit/candidates/${c.id}`, { tags: ['Java', 'java ', 'talent-pool'] })).tags).toEqual(['java', 'talent-pool']);
    expect((await o.get('/recruit/candidates?tag=JAVA')).map((x: any) => x.fullName)).toEqual(['Pool Person']);
    await (await org()).patch(`/recruit/candidates/${c.id}`, { tags: [] }, 404);
  });

  it('resets a shopper password with a single-use link', async () => {
    const o = await org();
    const wh = await o.post('/inventory/warehouses', { code: 'MAIN', name: 'Main' });
    const slug = uniq('shop');
    await o.put('/commerce/store', { slug, name: 'Shop', warehouseId: wh.id, isOpen: true });
    const email = `${uniq('buyer')}@shop.test`;
    const pub = (path: string, body: object, code = 200) => ctx.http().post(`/public/shop/${slug}/${path}`).send(body).expect(code);
    const old = (await pub('register', { email, password: 'first-password' })).body.token;
    expect((await pub('forgot', { email: 'nobody@shop.test' })).body).toEqual({ sent: true });
    await pub('forgot', { email });
    const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.match(/reset=([\w-]+)/)![1];
    await pub('reset', { token, password: 'second-password' });
    await pub('reset', { token, password: 'third-password1' }, 400);
    await pub('login', { email, password: 'first-password' }, 401);
    await pub('login', { email, password: 'second-password' });
    await ctx.http().get(`/public/shop/${slug}/my-orders`).set('x-shopper-token', old).expect(401);
  });

  it('brings in opening balances once, only when they balance', async () => {
    const o = await org();
    const accounts = await o.get('/books/accounts');
    const list = accounts.items ?? accounts;
    const asset = list.find((a: any) => a.type === 'ASSET').code, equity = list.find((a: any) => a.type === 'EQUITY').code;
    const url = '/books/journal/opening-balances';
    await o.post(url, { date: '2026-04-01', csv: `code,debit,credit\n${asset},100.50,\n${equity},,100` }, 400);
    await o.post(url, { date: '2026-04-01', csv: `code,debit,credit\n999999,1,` }, 400);
    const good = `code,debit,credit\n${asset},"1,000.50",\n${equity},,1000.50`;
    const je = await o.post(url, { date: '2026-04-01', csv: good });
    await o.post(url, { date: '2026-04-01', csv: good }, 409);
    await o.post(`/books/journal/${je.id}/reverse`);
    await o.post(url, { date: '2026-04-01', csv: good });
  });
});
