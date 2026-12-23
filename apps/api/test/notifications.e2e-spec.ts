import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

describe('Notifications (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });
  const http = () => ctx.http();
  const get = (who: any, url: string) => http().get(url).set(bearer(who.accessToken));
  const post = (who: any, url: string, body: any = {}) => http().post(url).set(bearer(who.accessToken)).send(body);

  const agent = async (owner: any) => {
    const roles = await get(owner, '/admin/roles');
    const email = `${uniq('n')}@test.dev`;
    await post(owner, '/admin/invitations', { email, roleId: roles.body.find((r: any) => r.key === 'SUPPORT_AGENT').id, products: ['desk'] }).expect(201);
    const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
    await http().post('/auth/invitations/accept').send({ token, fullName: 'Agent', password: PW }).expect(200);
    const l = await http().post('/auth/login').send({ email, password: PW, organizationId: owner.organizationId }).expect(200);
    const me = await get(l.body, '/auth/me');
    return { accessToken: l.body.accessToken as string, id: me.body.user.id as string };
  };
  const ticket = (who: any, assigneeId?: string) => post(who, '/desk/tickets', { subject: 'Printer offline', description: 'Help', requesterName: 'Customer', requesterEmail: 'c@example.test', assigneeId });

  it('tells the assignee, not the person who assigned, and only the recipient can read it', async () => {
    const owner = await registerOrg(http); const a = await agent(owner); const b = await agent(owner);
    const t = await ticket(owner, a.id).expect(201);

    const mine = await get(a, '/notifications').expect(200);
    expect(mine.body.unread).toBe(1);
    expect(mine.body.items[0]).toMatchObject({ link: `/desk/tickets/${t.body.id}`, body: 'Printer offline', readAt: null });
    expect((await get(owner, '/notifications')).body.total).toBe(0);
    expect((await get(b, '/notifications')).body.total).toBe(0);

    const id = mine.body.items[0].id;
    await post(b, `/notifications/${id}/read`).expect(404);
    await post(owner, `/notifications/${id}/read`).expect(404);
    expect((await post(b, '/notifications/read-all').expect(200)).body.read).toBe(0);
    await post(a, `/notifications/${id}/read`).expect(200);
    expect((await get(a, '/notifications?unread=true')).body.total).toBe(0);
  });

  it('notifies on reassignment, but not on self-assignment or an unchanged assignee', async () => {
    const owner = await registerOrg(http); const a = await agent(owner); const b = await agent(owner);
    const t = await ticket(owner).expect(201);
    await post(a, `/desk/tickets/${t.body.id}/assign`, { assigneeId: a.id }).expect((r) => expect(r.status).toBeLessThan(300));
    expect((await get(a, '/notifications')).body.total).toBe(0);
    await post(owner, `/desk/tickets/${t.body.id}/assign`, { assigneeId: b.id });
    await post(owner, `/desk/tickets/${t.body.id}/assign`, { assigneeId: b.id });
    expect((await get(b, '/notifications')).body.total).toBe(1);
    expect((await post(b, '/notifications/read-all').expect(200)).body.read).toBe(1);
  });

  it('requires sign-in', async () => {
    await http().get('/notifications').expect(401);
  });
});
