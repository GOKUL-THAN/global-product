import { bearer, createApp, PW, registerOrg, uniq } from './helpers';
import { dayIn, zonedInstant } from '../src/common/time';

describe('Time zones and business dates (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });

  const me = async (t: string) => (await ctx.http().get('/auth/me').set(bearer(t)).expect(200)).body;

  it('keeps a personal zone per person, and refuses unknown zones and anonymous callers', async () => {
    const a = await registerOrg(() => ctx.http()), b = await registerOrg(() => ctx.http());
    expect((await me(a.accessToken)).user.timeZone).toBeNull();
    await ctx.http().put('/auth/me/preferences').send({ timeZone: 'Europe/London' }).expect(401);
    for (const body of [{ timeZone: 'Mars/Base' }, {}, { timeZone: 7 }, { timeZone: 'UTC', userId: 'x' }])
      await ctx.http().put('/auth/me/preferences').set(bearer(a.accessToken)).send(body).expect(400);
    await ctx.http().put('/auth/me/preferences').set(bearer(a.accessToken)).send({ timeZone: 'Europe/London' }).expect(200);
    expect((await me(a.accessToken)).user.timeZone).toBe('Europe/London');
    expect((await me(b.accessToken)).user.timeZone).toBeNull();
    await ctx.http().put('/auth/me/preferences').set(bearer(a.accessToken)).send({ timeZone: null }).expect(200);
    expect((await me(a.accessToken)).user.timeZone).toBeNull();
  });

  it('lets only an organization administrator set the organization zone, for that organization only', async () => {
    const a = await registerOrg(() => ctx.http()), b = await registerOrg(() => ctx.http());
    expect((await me(a.accessToken)).businessTimeZone).toBe(process.env.ORG_TIMEZONE || 'Asia/Kolkata');
    await ctx.http().put('/workspace/time-zone').set(bearer(a.accessToken)).send({ timeZone: 'Nowhere' }).expect(400);
    await ctx.http().put('/workspace/time-zone').set(bearer(a.accessToken)).send({ timeZone: 'Pacific/Auckland' }).expect(200);
    const mine = await me(a.accessToken);
    expect(mine.businessTimeZone).toBe('Pacific/Auckland');
    expect(mine.organizations[0].timeZone).toBe('Pacific/Auckland');
    expect((await me(b.accessToken)).organizations[0].timeZone).toBeNull();
    expect((await ctx.http().get('/analytics/settings').set(bearer(a.accessToken)).expect(200)).body).toEqual({ timeZone: 'Pacific/Auckland' });
    expect((await ctx.http().get('/analytics/settings').set(bearer(b.accessToken)).expect(200)).body).toEqual({ timeZone: 'UTC' });
    expect(await ctx.prisma.auditLog.count({ where: { organizationId: a.organizationId, action: 'organization.timezone' } })).toBe(1);

    const email = `${uniq('m')}@test.dev`;
    const roles = (await ctx.http().get('/admin/roles').set(bearer(a.accessToken)).expect(200)).body;
    await ctx.http().post('/admin/invitations').set(bearer(a.accessToken)).send({ email, roleId: roles.find((r: any) => r.key === 'EMPLOYEE').id, products: ['crm'] }).expect(201);
    const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
    await ctx.http().post('/auth/invitations/accept').send({ token, fullName: 'Emp Loyee', password: PW }).expect(200);
    const emp = (await ctx.http().post('/auth/login').send({ email, password: PW, organizationId: a.organizationId }).expect(200)).body.accessToken;
    await ctx.http().put('/workspace/time-zone').set(bearer(emp)).send({ timeZone: 'UTC' }).expect(403);
  });

  it('holds booking opening hours in a named zone, so summer time moves the instant', async () => {
    const a = await registerOrg(() => ctx.http()), b = await registerOrg(() => ctx.http());
    const staff = (await me(a.accessToken)).user.id;
    const body = { name: 'Consultation', durationMinutes: 60, staffIds: [staff], weekdays: [0, 1, 2, 3, 4, 5, 6], startMinute: 540, endMinute: 600 };
    await ctx.http().post('/bookings/services').set(bearer(a.accessToken)).send({ ...body, timeZone: 'Mars/Base' }).expect(400);
    const s = (await ctx.http().post('/bookings/services').set(bearer(a.accessToken)).send({ ...body, timeZone: 'Europe/London' }).expect(201)).body;
    expect(s.timeZone).toBe('Europe/London');
    const view = (await ctx.http().get(`/public/bookings/${s.publicToken}`).expect(200)).body;
    expect(view.today).toBe(dayIn('Europe/London'));
    // Two dates within the 120 day window, one each side of a clock change where possible.
    for (const days of [20, 110]) {
      const date = dayIn('Europe/London', new Date(Date.now() + days * 86400e3));
      const slots = (await ctx.http().get(`/public/bookings/${s.publicToken}/slots?date=${date}`).expect(200)).body.slots;
      expect(slots).toEqual([zonedInstant(date, 540, 'Europe/London')!.toISOString()]);
      await ctx.http().post(`/public/bookings/${s.publicToken}`).send({ startAt: slots[0], name: 'Visitor', email: 'v@example.com' }).expect(200);
      expect(ctx.mail.sent.filter((m) => m.to === 'v@example.com').pop()!.text).toContain(`on ${date} 09:00 (Europe/London).`);
    }
    // No zone given: the organization's is used.
    const d = (await ctx.http().post('/bookings/services').set(bearer(a.accessToken)).send(body).expect(201)).body;
    expect(d.timeZone).toBe(process.env.ORG_TIMEZONE || 'Asia/Kolkata');
    await ctx.http().patch(`/bookings/services/${s.id}`).set(bearer(b.accessToken)).send({ ...body, staffIds: [(await me(b.accessToken)).user.id], timeZone: 'UTC' }).expect(404);
  });
});
