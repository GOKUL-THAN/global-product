import { PrismaClient } from '@prisma/client';
import { authenticator } from 'otplib';
import { bearer, createApp, registerOrg } from './helpers';

describe('Organization-wide two-factor requirement (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });

  const enrol = async (token: string) => {
    const { secret } = (await ctx.http().post('/auth/mfa/setup').set(bearer(token)).expect(200)).body;
    await ctx.http().post('/auth/mfa/enable').set(bearer(token)).send({ code: authenticator.generate(secret) }).expect(200);
    return secret as string;
  };
  const require = (token: string, requireMfa: boolean, code = 200) => ctx.http().patch('/admin/organization').set(bearer(token)).send({ requireMfa }).expect(code);

  it('cannot be turned on by someone who has not enrolled', async () => {
    const { accessToken } = await registerOrg(() => ctx.http());
    await require(accessToken, true, 400);
  });

  it('holds back a member until they enrol, and then keeps them enrolled', async () => {
    const a = await registerOrg(() => ctx.http());
    await enrol(a.accessToken);
    await require(a.accessToken, true);

    // A second organization shows the rule is per organization, not global.
    const other = await registerOrg(() => ctx.http());
    await ctx.http().get('/admin/organization').set(bearer(other.accessToken)).expect(200);

    await require(other.accessToken, true, 400);
    const secret = await enrol(other.accessToken);
    await require(other.accessToken, true);
    await ctx.http().post('/auth/mfa/disable').set(bearer(other.accessToken)).send({ code: authenticator.generate(secret) }).expect(403);
    await require(other.accessToken, false);
    await ctx.http().post('/auth/mfa/disable').set(bearer(other.accessToken)).send({ code: authenticator.generate(secret) }).expect(200);
  });

  it('refuses everything but enrolment to an unenrolled member', async () => {
    const owner = await registerOrg(() => ctx.http());
    const db = new PrismaClient();
    // Stands in for "a colleague switched it on": the signed-in user has not enrolled.
    await db.organization.update({ where: { id: owner.organizationId }, data: { requireMfa: true } });
    await db.$disconnect();

    const blocked = (await ctx.http().get('/admin/organization').set(bearer(owner.accessToken)).expect(403)).body;
    expect(blocked.mfaEnrollmentRequired).toBe(true);
    await ctx.http().get('/crm/leads').set(bearer(owner.accessToken)).expect(403);
    expect((await ctx.http().get('/auth/me').set(bearer(owner.accessToken)).expect(200)).body.mfaRequired).toBe(true);
    await enrol(owner.accessToken);
    await ctx.http().get('/crm/leads').set(bearer(owner.accessToken)).expect(200);
  });
});
