import { bearer, createApp, registerOrg } from './helpers';

describe('Analytics date window on a database that is not in UTC (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });

  it('counts records from the first and last minute of a UTC day, and not from the days around it', async () => {
    const a = await registerOrg(() => ctx.http());
    for (const [i, at] of ['2026-03-09T23:59:00Z', '2026-03-10T00:01:00Z', '2026-03-10T23:59:00Z', '2026-03-11T00:01:00Z'].entries())
      await ctx.prisma.crmLead.create({ data: { organizationId: a.organizationId, firstName: 'L', lastName: String(i), createdAt: new Date(at) } });
    const res = (await ctx.http().get('/analytics/query?metric=crm.leads_created&from=2026-03-10&to=2026-03-10').set(bearer(a.accessToken)).expect(200)).body;
    expect(res.total).toBe(2);
    expect(res.points).toEqual([{ label: '2026-03-10', value: 2 }]);
  });
});
