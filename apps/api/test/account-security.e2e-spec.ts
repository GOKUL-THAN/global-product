import { bearer, createApp, PW, registerOrg } from './helpers';

describe('Account security (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });
  const http = () => ctx.http();
  const NEXT = 'An0therPassw0rd!';
  const signIn = (email: string, password: string) => http().post('/auth/login').send({ email, password });

  it('changes the password, ends other sessions and keeps the current one', async () => {
    const a = await registerOrg(http);
    const other = (await signIn(a.email, PW).expect(200)).body;
    const r = await http().post('/auth/change-password').set(bearer(a.accessToken)).send({ currentPassword: PW, newPassword: NEXT }).expect(200);
    expect(r.body).toEqual({ changed: true, otherSessionsEnded: 1 });
    await http().get('/auth/me').set(bearer(a.accessToken)).expect(200);
    await http().get('/auth/me').set(bearer(other.accessToken)).expect(401);
    await signIn(a.email, PW).expect(401);
    await signIn(a.email, NEXT).expect(200);
  });

  it('rejects a wrong current password, a weak or unchanged new one, and anonymous calls', async () => {
    const a = await registerOrg(http);
    const send = (body: object) => http().post('/auth/change-password').set(bearer(a.accessToken)).send(body);
    await send({ currentPassword: 'Wrong-pass-1', newPassword: NEXT }).expect(400);
    await send({ currentPassword: PW, newPassword: 'short' }).expect(400);
    await send({ currentPassword: PW, newPassword: PW }).expect(400);
    await http().post('/auth/change-password').send({ currentPassword: PW, newPassword: NEXT }).expect(401);
    await signIn(a.email, PW).expect(200);
  });

  it('locks the account after five wrong current passwords', async () => {
    const a = await registerOrg(http);
    const send = (currentPassword: string) => http().post('/auth/change-password').set(bearer(a.accessToken)).send({ currentPassword, newPassword: NEXT });
    for (let i = 0; i < 5; i++) await send('Wrong-pass-1').expect(400);
    await send(PW).expect(403);
    await signIn(a.email, PW).expect(403);
  });

  it('shows people their own security activity only', async () => {
    const a = await registerOrg(http); const b = await registerOrg(http);
    await signIn(a.email, 'Wrong-pass-1').expect(401);
    const mine = (await http().get('/auth/activity').set(bearer(a.accessToken)).expect(200)).body as { action: string }[];
    expect(mine.map((x) => x.action)).toContain('auth.login_failed');
    const theirs = (await http().get('/auth/activity').set(bearer(b.accessToken)).expect(200)).body as { action: string }[];
    expect(theirs.map((x) => x.action)).not.toContain('auth.login_failed');
  });
});
