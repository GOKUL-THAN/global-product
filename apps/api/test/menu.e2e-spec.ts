import { bearer, createApp, registerOrg } from './helpers';

describe('Organization app name and menu (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });
  const body = { appName: 'Acme OS', hidden: ['/crm/quotes'], labels: { 'group:crm': 'Sales', '/crm/leads': 'Enquiries' }, order: ['books', 'crm'] };
  const put = (token: string, b: object, code = 200) => ctx.http().put('/workspace/menu').set(bearer(token)).send(b).expect(code);
  const get = async (token: string) => (await ctx.http().get('/workspace/branding').set(bearer(token)).expect(200)).body;

  it('saves for one organization only, and records it', async () => {
    const a = await registerOrg(() => ctx.http()), b = await registerOrg(() => ctx.http());
    await put(a.accessToken, body);
    expect(await get(a.accessToken)).toMatchObject({ appName: 'Acme OS', menu: { hidden: body.hidden, labels: body.labels, order: body.order } });
    expect(await get(b.accessToken)).toMatchObject({ appName: null, menu: null });
    expect(await ctx.prisma.auditLog.count({ where: { organizationId: a.organizationId, action: 'organization.menu' } })).toBe(1);
  });

  it('refuses bad input and hiding the pages needed to change it back', async () => {
    const a = await registerOrg(() => ctx.http());
    await put(a.accessToken, { ...body, hidden: ['/admin/workspace'] }, 400);
    await put(a.accessToken, { ...body, hidden: ['https://evil.test'] }, 400);
    await put(a.accessToken, { ...body, labels: { '/crm/leads': 'x'.repeat(41) } }, 400);
    await put(a.accessToken, { ...body, labels: { nonsense: 'x' } }, 400);
    await put(a.accessToken, { ...body, extra: true }, 400);
    await ctx.http().put('/workspace/menu').send(body).expect(401);
  });
});
