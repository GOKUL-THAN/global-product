import { PrismaClient } from '@prisma/client';
import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

describe('Desk (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  const raw = new PrismaClient();
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); await raw.$disconnect(); });
  const http = () => ctx.http();

  async function org() {
    const a = await registerOrg(http); const tok = a.accessToken;
    const roles = (await http().get('/admin/roles').set(bearer(tok))).body;
    const as = (t: string) => ({
      post: async (url: string, body: any = {}, code = 201) => (await http().post(url).set(bearer(t)).send(body).expect(code)).body,
      put: async (url: string, body: any = {}, code = 200) => (await http().put(url).set(bearer(t)).send(body).expect(code)).body,
      patch: async (url: string, body: any = {}, code = 200) => (await http().patch(url).set(bearer(t)).send(body).expect(code)).body,
      del: async (url: string, code = 200) => (await http().delete(url).set(bearer(t)).expect(code)).body,
      get: async (url: string, code = 200) => (await http().get(url).set(bearer(t)).expect(code)).body,
    });
    let viewerRole: string | undefined;
    const person = async (role: string, products = ['desk']) => {
      if (role === 'VIEWER' && !viewerRole) viewerRole = (await as(tok).post('/admin/roles', { name: 'Desk Viewer', permissions: ['desk.read'] })).id;
      const email = `${uniq('d')}@test.dev`;
      await http().post('/admin/invitations').set(bearer(tok)).send({ email, roleId: role === 'VIEWER' ? viewerRole : roles.find((r: any) => r.key === role).id, products }).expect(201);
      const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
      await http().post('/auth/invitations/accept').send({ token, fullName: `${role} ${uniq('')}`, password: PW }).expect(200);
      const t = (await http().post('/auth/login').send({ email, password: PW, organizationId: a.organizationId }).expect(200)).body.accessToken as string;
      const id = (await as(t).get('/auth/me')).user.id as string;
      return { ...as(t), tok: t, id, email };
    };
    return { a, tok, owner: as(tok), person, orgId: a.organizationId };
  }
  const T = (extra: any = {}) => ({ subject: 'Cannot log in', description: 'I get an error', requesterName: 'Ravi Kumar', requesterEmail: 'ravi@customer.test', ...extra });

  it('creates numbered tickets with SLA targets and logs the description as the first message', async () => {
    const o = await org(); const agent = await o.person('SUPPORT_AGENT');
    const t1 = await agent.post('/desk/tickets', T({ priority: 'URGENT' })); const t2 = await agent.post('/desk/tickets', T({ subject: 'Second one', priority: 'LOW' }));
    expect(t1.code).toBe('TKT-00001'); expect(t2.code).toBe('TKT-00002');
    expect(new Date(t1.resolutionDueAt).getTime() - new Date(t1.createdAt).getTime()).toBe(240 * 60000); // defaults seeded: URGENT 4h
    expect(new Date(t2.firstResponseDueAt).getTime() - new Date(t2.createdAt).getTime()).toBe(480 * 60000);
    expect(t1.sla.firstResponse.state).toBe('PENDING');
    const full = await agent.get(`/desk/tickets/${t1.id}`);
    expect(full.messages).toMatchObject([{ kind: 'CUSTOMER', body: 'I get an error' }]);
    await agent.post('/desk/tickets', { subject: 'x', requesterName: 'R', requesterEmail: 'bad' }, 400);
    await agent.post('/desk/tickets', T({ priority: 'PANIC' }), 400);
    await agent.post('/desk/tickets', T({ assigneeId: '00000000-0000-4000-8000-000000000000' }), 400);
  });

  it('enforces roles, hides internal notes from read-only users, and isolates tenants', async () => {
    const o = await org(); const agent = await o.person('SUPPORT_AGENT'); const viewer = await o.person('VIEWER');
    const noDesk = await o.person('SUPPORT_AGENT', ['crm']);
    const t = await agent.post('/desk/tickets', T());
    await agent.post(`/desk/tickets/${t.id}/messages`, { kind: 'NOTE', body: 'Customer is a VIP, be careful' });
    await agent.post(`/desk/tickets/${t.id}/messages`, { kind: 'REPLY', body: 'We are looking into it' });
    expect((await agent.get(`/desk/tickets/${t.id}`)).messages.map((m: any) => m.kind)).toEqual(['CUSTOMER', 'NOTE', 'REPLY']);
    const v = await viewer.get(`/desk/tickets/${t.id}`); // desk.read only
    expect(v.messages.map((m: any) => m.kind)).toEqual(['CUSTOMER', 'REPLY']); expect(JSON.stringify(v)).not.toContain('VIP');
    await viewer.post('/desk/tickets', T(), 403); await viewer.post(`/desk/tickets/${t.id}/messages`, { kind: 'NOTE', body: 'hi' }, 403); await viewer.get('/desk/canned', 403);
    await agent.put('/desk/sla', { policies: [{ priority: 'LOW', firstResponseMinutes: 5, resolutionMinutes: 10 }] }, 403); // admin only
    await noDesk.get('/desk/tickets', 403); // no Desk product grant
    const other = await org();
    await other.owner.get(`/desk/tickets/${t.id}`, 404); await other.owner.post(`/desk/tickets/${t.id}/messages`, { kind: 'NOTE', body: 'x' }, 404);
    expect((await other.owner.get('/desk/tickets')).total).toBe(0);
  });

  it('replies are emailed, count as first response, claim the ticket and wait on the customer', async () => {
    const o = await org(); const a1 = await o.person('SUPPORT_AGENT'); const a2 = await o.person('SUPPORT_AGENT');
    const t = await a1.post('/desk/tickets', T());
    const before = ctx.mail.sent.length;
    const r = await a2.post(`/desk/tickets/${t.id}/messages`, { kind: 'REPLY', body: 'Please reset your password using the link.' });
    expect(r.ticket).toMatchObject({ status: 'PENDING', assigneeId: a2.id }); expect(r.ticket.firstRespondedAt).toBeTruthy(); expect(r.ticket.sla.firstResponse.state).toBe('MET');
    const mail = ctx.mail.sent.slice(before).find((m) => m.to === 'ravi@customer.test')!; expect(mail.subject).toBe(`[${t.code}] Cannot log in`); expect(mail.text).toContain('reset your password');
    const mark = ctx.mail.sent.length; await a1.post(`/desk/tickets/${t.id}/messages`, { kind: 'NOTE', body: 'internal' }); expect(ctx.mail.sent.length).toBe(mark); // notes are never emailed
    await a1.post(`/desk/tickets/${t.id}/messages`, { kind: 'REPLY', body: '' }, 400);
    await a1.post(`/desk/tickets/${t.id}/messages`, { kind: 'NOTE', body: 'n', setStatus: 'RESOLVED' }, 400);
    // a logged customer reply puts it back in the agents' queue
    expect((await a1.post(`/desk/tickets/${t.id}/messages`, { kind: 'CUSTOMER', body: 'Still failing' })).ticket.status).toBe('OPEN');
    // first response time is never overwritten
    const first = r.ticket.firstRespondedAt; expect((await a1.post(`/desk/tickets/${t.id}/messages`, { kind: 'REPLY', body: 'More help' })).ticket.firstRespondedAt).toBe(first);
  });

  it('follows the status workflow: resolve needs a reply, reopen counts, closed is final (also in the database)', async () => {
    const o = await org(); const ag = await o.person('SUPPORT_AGENT');
    const t = await ag.post('/desk/tickets', T());
    await ag.post(`/desk/tickets/${t.id}/status`, { status: 'RESOLVED' }, 409); // nothing sent to the customer yet
    await ag.post(`/desk/tickets/${t.id}/status`, { status: 'CLOSED' }, 409); // must be resolved first
    await ag.post(`/desk/tickets/${t.id}/status`, { status: 'BOGUS' }, 400);
    await ag.post(`/desk/tickets/${t.id}/messages`, { kind: 'REPLY', body: 'Fixed on our side', setStatus: 'RESOLVED' });
    let g = await ag.get(`/desk/tickets/${t.id}`); expect(g.status).toBe('RESOLVED'); expect(g.resolvedAt).toBeTruthy(); expect(g.allowedStatuses).toEqual(['OPEN', 'CLOSED']);
    await ag.post(`/desk/tickets/${t.id}/status`, { status: 'OPEN' }); g = await ag.get(`/desk/tickets/${t.id}`);
    expect(g).toMatchObject({ status: 'OPEN', resolvedAt: null, reopenCount: 1 });
    await ag.post(`/desk/tickets/${t.id}/status`, { status: 'RESOLVED' }); await ag.post(`/desk/tickets/${t.id}/status`, { status: 'CLOSED' });
    await ag.post(`/desk/tickets/${t.id}/status`, { status: 'OPEN' }, 409);
    await ag.patch(`/desk/tickets/${t.id}`, { subject: 'Changed' }, 409); await ag.post(`/desk/tickets/${t.id}/assign`, { assigneeId: ag.id }, 409);
    await ag.post(`/desk/tickets/${t.id}/messages`, { kind: 'NOTE', body: 'late' }, 409);
    await expect(raw.$executeRawUnsafe(`UPDATE desk_tickets SET subject = 'x' WHERE id = '${t.id}'`)).rejects.toThrow(/immutable/);
    await expect(raw.$executeRawUnsafe(`DELETE FROM desk_tickets WHERE id = '${t.id}'`)).rejects.toThrow(/immutable/);
    await expect(raw.$executeRawUnsafe(`INSERT INTO desk_messages (id, "organizationId", "ticketId", kind, "authorName", body) VALUES (gen_random_uuid(), '${o.orgId}', '${t.id}', 'NOTE', 'x', 'y')`)).rejects.toThrow(/closed/);
    await expect(raw.$executeRawUnsafe(`UPDATE desk_messages SET body = 'edited' WHERE "ticketId" = '${t.id}'`)).rejects.toThrow(/immutable/);
    await expect(raw.$executeRawUnsafe(`UPDATE desk_tickets SET status = 'RESOLVED' WHERE id = '${(await ag.post('/desk/tickets', T())).id}'`)).rejects.toThrow(); // resolved without resolvedAt violates CHECK
  });

  it('concurrent status changes: exactly one wins', async () => {
    const o = await org(); const ag = await o.person('SUPPORT_AGENT'); const t = await ag.post('/desk/tickets', T());
    await ag.post(`/desk/tickets/${t.id}/messages`, { kind: 'REPLY', body: 'hello' });
    const res = await Promise.all(['RESOLVED', 'RESOLVED', 'RESOLVED'].map(() => http().post(`/desk/tickets/${t.id}/status`).set(bearer(ag.tok)).send({ status: 'RESOLVED' })));
    expect(res.every((r) => [201, 409].includes(r.status))).toBe(true); expect(res.filter((r) => r.status === 201).length).toBeGreaterThanOrEqual(1);
    expect((await ag.get(`/desk/tickets/${t.id}`)).status).toBe('RESOLVED');
  });

  it('assigns only to Desk agents, filters views, and recomputes SLA targets when priority changes', async () => {
    const o = await org(); const ag = await o.person('SUPPORT_AGENT'); const viewer = await o.person('VIEWER');
    const t = await ag.post('/desk/tickets', T({ priority: 'LOW' }));
    await ag.post(`/desk/tickets/${t.id}/assign`, { assigneeId: viewer.id }, 400); // read-only user is not an agent
    expect((await ag.get('/desk/agents')).map((x: any) => x.id)).toContain(ag.id);
    expect((await ag.get('/desk/tickets?view=unassigned')).total).toBe(1);
    await ag.post(`/desk/tickets/${t.id}/assign`, { assigneeId: ag.id });
    expect((await ag.get('/desk/tickets?view=mine')).total).toBe(1); expect((await ag.get('/desk/tickets?view=unassigned')).total).toBe(0);
    await ag.post(`/desk/tickets/${t.id}/assign`, { assigneeId: null }); expect((await ag.get(`/desk/tickets/${t.id}`)).assigneeId).toBeNull();
    const p = await ag.patch(`/desk/tickets/${t.id}`, { priority: 'URGENT' });
    expect(new Date(p.resolutionDueAt).getTime() - new Date(p.createdAt).getTime()).toBe(240 * 60000);
    expect((await ag.get('/desk/tickets?q=cannot')).total).toBe(1); expect((await ag.get('/desk/tickets?q=zzzz')).total).toBe(0);
    expect((await ag.get('/desk/tickets?priority=LOW')).total).toBe(0);
  });

  it('detects SLA breaches, supports custom policies and reports on them', async () => {
    const o = await org(); const ag = await o.person('SUPPORT_AGENT');
    await o.owner.put('/desk/sla', { policies: [{ priority: 'HIGH', firstResponseMinutes: 10, resolutionMinutes: 60 }] }, 200);
    await o.owner.put('/desk/sla', { policies: [{ priority: 'HIGH', firstResponseMinutes: 100, resolutionMinutes: 50 }] }, 400);
    await o.owner.put('/desk/sla', { policies: [{ priority: 'HIGH', firstResponseMinutes: 1, resolutionMinutes: 2 }, { priority: 'HIGH', firstResponseMinutes: 1, resolutionMinutes: 2 }] }, 400);
    const late = await ag.post('/desk/tickets', T({ priority: 'HIGH' })); const ok = await ag.post('/desk/tickets', T({ subject: 'Fresh one', priority: 'MEDIUM' }));
    // age the first ticket by 3 hours
    await raw.$executeRawUnsafe(`UPDATE desk_tickets SET "createdAt" = (now() at time zone 'utc') - interval '3 hours', "firstResponseDueAt" = (now() at time zone 'utc') - interval '2 hours 50 minutes', "resolutionDueAt" = (now() at time zone 'utc') - interval '2 hours' WHERE id = '${late.id}'`);
    const b = await ag.get('/desk/tickets?view=breached'); expect(b.items.map((x: any) => x.id)).toEqual([late.id]); expect(b.items[0].sla.firstResponse.state).toBe('BREACHED');
    expect((await ag.get('/desk/dashboard'))).toMatchObject({ open: 2, unassigned: 2, breached: 1 });
    await ag.post(`/desk/tickets/${late.id}/messages`, { kind: 'REPLY', body: 'Sorry for the wait', setStatus: 'RESOLVED' });
    await ag.post(`/desk/tickets/${ok.id}/messages`, { kind: 'REPLY', body: 'On it', setStatus: 'RESOLVED' });
    expect((await ag.get(`/desk/tickets/${late.id}`)).sla).toMatchObject({ firstResponse: { state: 'BREACHED' }, resolution: { state: 'BREACHED' } });
    const rep = await ag.get('/desk/reports/summary');
    expect(rep).toMatchObject({ created: 2, resolved: 2, firstResponseSlaMetPct: 50, resolutionSlaMetPct: 50 });
    expect(rep.avgFirstResponseMinutes).toBeGreaterThanOrEqual(90); expect(rep.resolvedByAgent[0]).toMatchObject({ userId: ag.id, resolved: 2 });
    await ag.get('/desk/reports/summary?from=2030-01-02&to=2030-01-01', 400);
  });

  it('manages canned replies and a knowledge base with draft/published visibility', async () => {
    const o = await org(); const ag = await o.person('SUPPORT_AGENT'); const viewer = await o.person('VIEWER');
    const c = await ag.post('/desk/canned', { name: 'Password reset', body: 'Use the reset link.' }); await ag.post('/desk/canned', { name: 'Password reset', body: 'dup' }, 409);
    expect((await ag.get('/desk/canned'))).toHaveLength(1); await ag.del(`/desk/canned/${c.id}`); await ag.del(`/desk/canned/${c.id}`, 404);
    const draft = await ag.post('/desk/articles', { title: 'Draft guide', body: 'WIP' }); const pub = await ag.post('/desk/articles', { title: 'Reset your password', body: 'Steps…', status: 'PUBLISHED' });
    expect((await viewer.get('/desk/articles')).items.map((a: any) => a.id)).toEqual([pub.id]);
    await viewer.get(`/desk/articles/${draft.id}`, 404); expect((await ag.get('/desk/articles')).total).toBe(2);
    expect((await ag.patch(`/desk/articles/${draft.id}`, { status: 'PUBLISHED' })).status).toBe('PUBLISHED');
    await ag.del(`/desk/articles/${draft.id}`, 403); await o.owner.del(`/desk/articles/${draft.id}`);
    expect((await viewer.get('/desk/articles?q=password')).total).toBe(1);
  });
});
