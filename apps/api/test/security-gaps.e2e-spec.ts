import { Logger } from '@nestjs/common';
import { authenticator } from 'otplib';
import { bearer, createApp, PW, registerOrg } from './helpers';

describe('Security: mail bodies stay out of the log, wrong two-factor codes lock the account', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });
  const http = () => ctx.http();

  async function withMfa() {
    const a = await registerOrg(http);
    const { secret } = (await http().post('/auth/mfa/setup').set(bearer(a.accessToken)).expect(200)).body;
    await http().post('/auth/mfa/enable').set(bearer(a.accessToken)).send({ code: authenticator.generate(secret) }).expect(200);
    const login = (mfaCode?: string) => http().post('/auth/login').send({ email: a.email, password: PW, mfaCode });
    // A code that is certainly not the current one or a neighbour of it.
    const wrong = () => String((Number(authenticator.generate(secret)) + 500_000) % 1_000_000).padStart(6, '0');
    return { ...a, secret, login, wrong };
  }

  describe('server log when no mail server is configured', () => {
    const env = { ...process.env };
    afterEach(() => { process.env.NODE_ENV = env.NODE_ENV; delete process.env.MAIL_LOG_BODY; jest.restoreAllMocks(); });
    const logged = async (nodeEnv: string, body?: string) => {
      const spy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
      process.env.NODE_ENV = nodeEnv;
      if (body) process.env.MAIL_LOG_BODY = body;
      await ctx.mail.send({ to: 'person@example.test', subject: 'Reset your password', text: 'Open https://x.test/reset-password?token=SECRET-TOKEN' });
      return spy.mock.calls.flat().join('\n');
    };

    it('records the subject but never the body, the link or the recipient', async () => {
      for (const nodeEnv of ['production', 'development']) {
        const out = await logged(nodeEnv);
        expect(out).toContain('Reset your password');
        expect(out).not.toContain('SECRET-TOKEN');
        expect(out).not.toContain('person@example.test');
      }
    });

    it('shows the whole message only when asked to on a development machine, never in production', async () => {
      expect(await logged('development', 'true')).toContain('SECRET-TOKEN');
      jest.restoreAllMocks();
      expect(await logged('production', 'true')).not.toContain('SECRET-TOKEN');
    });
  });

  it('locks the account after five wrong codes, even with the right password and then the right code', async () => {
    const u = await withMfa();
    for (let i = 0; i < 5; i++) await u.login(u.wrong()).expect(401);
    await u.login(authenticator.generate(u.secret)).expect(403);
    const row = await ctx.prisma.user.findUniqueOrThrow({ where: { email: u.email } });
    expect(row.lockedUntil!.getTime()).toBeGreaterThan(Date.now());
  });

  it('counts guesses sent at the same moment', async () => {
    const u = await withMfa();
    await Promise.all(Array.from({ length: 5 }, () => u.login(u.wrong())));
    await u.login(authenticator.generate(u.secret)).expect(403);
  });

  it('counts wrong codes used to turn two-factor off', async () => {
    const u = await withMfa();
    const disable = (code: string) => http().post('/auth/mfa/disable').set(bearer(u.accessToken)).send({ code });
    for (let i = 0; i < 5; i++) await disable(u.wrong()).expect(400);
    await disable(authenticator.generate(u.secret)).expect(403);
    expect((await ctx.prisma.user.findUniqueOrThrow({ where: { email: u.email } })).mfaEnabled).toBe(true);
  });

  it('asking for the code, and a correct sign-in, do not add up to a lock', async () => {
    const u = await withMfa();
    for (let i = 0; i < 6; i++) await u.login().expect(401);
    for (let i = 0; i < 4; i++) await u.login(u.wrong()).expect(401);
    await u.login(authenticator.generate(u.secret)).expect(200);
    for (let i = 0; i < 4; i++) await u.login(u.wrong()).expect(401);
    await u.login(authenticator.generate(u.secret)).expect(200);
  });
});
