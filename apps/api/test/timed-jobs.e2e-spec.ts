import { readdirSync, readFileSync } from 'fs';
import * as path from 'path';
import { ModulesContainer } from '@nestjs/core';
import { bearer, createApp, registerOrg } from './helpers';

/** On serverless hosting nothing runs unless /cron/tick calls it, so every in-process timer needs a matching call there. */
describe('Timed jobs (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { process.env.CRON_SECRET = 'jobs-secret'; ctx = await createApp(); });
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => { delete process.env.CRON_SECRET; await ctx.app.close(); });
  const tick = (code = 200) => ctx.http().get('/cron/tick').set('authorization', 'Bearer jobs-secret').expect(code);

  /** Every provider that starts a timer, with the methods that timer calls. */
  function timedJobs() {
    const jobs = new Map<any, string[]>();
    for (const mod of ctx.app.get(ModulesContainer).values()) for (const { instance } of mod.providers.values()) {
      const init = (instance as any)?.onModuleInit;
      if (typeof init !== 'function' || !/setInterval\(/.test(init.toString())) continue;
      jobs.set(instance, [...new Set([...init.toString().matchAll(/this\.(\w+)\(/g)].map((m) => m[1] as string))]);
    }
    return jobs;
  }

  it('finds every timer in the code', () => {
    const src = path.join(__dirname, '../src');
    const timers = readdirSync(src, { recursive: true }).map(String).filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts'))
      .reduce((n, f) => n + (readFileSync(path.join(src, f), 'utf8').match(/\bsetInterval\(/g)?.length ?? 0), 0);
    const jobs = timedJobs();
    expect(timers).toBeGreaterThan(0);
    expect(jobs.size).toBe(timers); // a timer started anywhere but onModuleInit would escape the next test
    for (const [job, methods] of jobs) expect([job.constructor.name, methods.length > 0]).toEqual([job.constructor.name, true]);
  });

  it('runs every timed job from /cron/tick', async () => {
    const spies = [...timedJobs()].flatMap(([job, methods]) => methods.map((m) => ({ name: `${job.constructor.name}.${m}`, spy: jest.spyOn(job, m as never).mockResolvedValue(0 as never) })));
    await tick();
    expect(spies.filter((s) => !s.spy.mock.calls.length).map((s) => s.name)).toEqual([]);
  });

  it('runs the remaining jobs when one fails, and reports the failure', async () => {
    const jobs = [...timedJobs()];
    const billing = jobs.find(([j]) => j.constructor.name === 'BillingService')![0], journeys = jobs.find(([j]) => j.constructor.name === 'JourneyService')![0];
    jest.spyOn(billing, 'runDue').mockRejectedValue(new Error('secret detail'));
    const later = jest.spyOn(journeys, 'runDue');
    const res = await tick(500);
    expect(later).toHaveBeenCalled();
    expect(res.body.failed).toEqual(['billing']);
    expect(JSON.stringify(res.body)).not.toContain('secret detail');
  });

  it('sends a due journey step from /cron/tick, even behind many paused members', async () => {
    const a = await registerOrg(() => ctx.http());
    const post = async (url: string, body: object) => (await ctx.http().post(url).set(bearer(a.accessToken)).send(body).expect(201)).body;
    const email = `tick${Date.now()}@c.test`;
    const contact = await post('/crm/contacts', { firstName: 'Ravi', lastName: 'K', email });
    const segment = await post('/campaigns/segments', { name: 'All', conditions: [] });
    const make = (name: string) => post('/marketing/journeys', { name, segmentId: segment.id, steps: [{ delayDays: 0, subject: `Hi ${name}`, body: 'One' }] });
    const paused = await make('Paused'), live = await make('Live');
    await ctx.prisma.campaignJourneyMember.createMany({ data: Array.from({ length: 250 }, () => ({ organizationId: a.organizationId, journeyId: paused.id, contactId: crypto.randomUUID(), nextAt: new Date('2020-01-01') })) });
    await ctx.http().patch(`/marketing/journeys/${live.id}`).set(bearer(a.accessToken)).send({ status: 'ACTIVE' }).expect(200);
    await tick(); await tick();
    expect(ctx.mail.sent.filter((m) => m.to === email).map((m) => m.subject)).toEqual(['Hi Live']);
    expect((await ctx.prisma.campaignJourneyMember.findFirstOrThrow({ where: { journeyId: live.id, contactId: contact.id } })).status).toBe('DONE');
  });

  it('keeps a dashboard schedule when sending fails for a passing reason', async () => {
    const a = await registerOrg(() => ctx.http());
    const post = async (url: string, body: object) => (await ctx.http().post(url).set(bearer(a.accessToken)).send(body).expect(201)).body;
    const d = await post('/analytics/dashboards', { name: 'Daily', widgets: [{ title: 'Leads', metric: 'crm.leads_created', type: 'number', rangeDays: 7 }] });
    const u = await ctx.prisma.user.findFirstOrThrow({ where: { email: a.email } });
    const s = await ctx.prisma.analyticsSchedule.create({ data: { organizationId: a.organizationId, dashboardId: d.id, ownerId: u.id, frequency: 'DAILY', nextRunAt: new Date('2020-01-01') } });
    const service = [...timedJobs()].find(([j]) => j.constructor.name === 'CustomAnalyticsService')![0];
    const fail = jest.spyOn(service.analytics, 'dashboard').mockRejectedValue(new Error('database is restarting'));
    await service.runDue();
    expect(fail).toHaveBeenCalled();
    const kept = await ctx.prisma.analyticsSchedule.findUnique({ where: { id: s.id } });
    expect(kept && kept.nextRunAt > new Date()).toBe(true);
    fail.mockRestore();
    await ctx.http().delete(`/analytics/dashboards/${d.id}`).set(bearer(a.accessToken)).expect((r) => { if (r.status >= 300) throw new Error(String(r.status)); });
    await ctx.prisma.analyticsSchedule.updateMany({ where: { id: s.id }, data: { nextRunAt: new Date('2020-01-01') } });
    await service.runDue();
    expect(await ctx.prisma.analyticsSchedule.findUnique({ where: { id: s.id } })).toBeNull();
  });
});
