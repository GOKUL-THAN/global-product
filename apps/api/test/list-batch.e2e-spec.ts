import { bearer, createApp, registerOrg } from './helpers';
import { DeskWatch } from '../src/desk/desk-watch';

describe('SLA pause, leave carry-forward, bulk signing, interview scorecards (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });

  const org = async () => {
    const a = await registerOrg(() => ctx.http());
    const call = (method: 'post' | 'get' | 'patch' | 'put') => async (url: string, body?: object, code?: number) =>
      (await ctx.http()[method](url).set(bearer(a.accessToken)).send(body).expect(code ?? (method === 'post' ? 201 : 200))).body;
    return { ...a, post: call('post'), get: call('get'), patch: call('patch') };
  };

  it('stops the service clock while waiting on the customer', async () => {
    const o = await org();
    const t = await o.post('/desk/tickets', { subject: 'Printer', requesterName: 'Asha', requesterEmail: 'asha@example.com', priority: 'HIGH' });
    await o.post(`/desk/tickets/${t.id}/status`, { status: 'PENDING' }, 201);
    // As if the wait began two hours ago with the resolution deadline one hour away at that moment.
    const pausedAt = new Date(Date.now() - 2 * 3600_000);
    const due = new Date(pausedAt.getTime() + 3600_000);
    await ctx.prisma.deskTicket.update({ where: { id: t.id }, data: { pausedAt, resolutionDueAt: due, firstResponseDueAt: null } });
    expect((await o.get(`/desk/tickets/${t.id}`)).sla.resolution.state).toBe('PAUSED');
    expect((await o.get('/desk/tickets?view=breached')).items).toHaveLength(0);
    await ctx.app.get(DeskWatch).runDue();
    expect((await ctx.prisma.deskTicket.findUniqueOrThrow({ where: { id: t.id } })).slaNotifiedAt).toBeNull();
    await o.post(`/desk/tickets/${t.id}/status`, { status: 'OPEN' }, 201);
    const after = await ctx.prisma.deskTicket.findUniqueOrThrow({ where: { id: t.id } });
    expect(after.pausedAt).toBeNull();
    expect(after.resolutionDueAt!.getTime() - due.getTime()).toBeGreaterThanOrEqual(2 * 3600_000);
    expect(after.pausedSeconds).toBeGreaterThanOrEqual(7200);
  });

  it('carries unused leave forward once, up to the limit', async () => {
    const o = await org();
    const emp = await o.post('/people/employees', { fullName: 'Ravi', email: 'ravi@example.com', joinDate: '2024-01-01' });
    const type = await o.post('/people/leave/types', { code: 'CF', name: 'Carried', annualHalfDays: 20, carryForwardHalfDays: 6 });
    await o.post('/people/leave/allocate', { year: 2030 });
    await o.post('/people/leave/allocate', { year: 2031 });
    await o.post('/people/leave/allocate', { year: 2031 });
    const b = await ctx.prisma.hrLeaveBalance.findUniqueOrThrow({ where: { employeeId_leaveTypeId_year: { employeeId: emp.id, leaveTypeId: type.id, year: 2031 } } });
    expect(b.allottedHalfDays).toBe(26);
  });

  it('sends one template to several people, each with a separate request', async () => {
    const o = await org();
    const tpl = (await ctx.http().post('/sign/templates').set(bearer(o.accessToken)).field('name', 'NDA').attach('file', Buffer.from('%PDF-1.4 test\n%%EOF'), { filename: 'nda.pdf', contentType: 'application/pdf' }).expect(201)).body;
    const r = await o.post(`/sign/templates/${tpl.id}/bulk-send`, { title: 'NDA 2030', recipients: [{ email: 'a@example.com', name: 'A' }, { email: 'b@example.com' }] });
    expect(r.failed).toEqual([]);
    expect(new Set(r.sent.map((s: any) => s.requestId)).size).toBe(2);
    await o.post(`/sign/templates/${tpl.id}/bulk-send`, { title: 'x', recipients: [{ email: 'a@example.com' }, { email: 'A@example.com' }] }, 400);
    const other = await org();
    await other.post(`/sign/templates/${tpl.id}/bulk-send`, { title: 'x', recipients: [{ email: 'c@example.com' }] }, 404);
  });

  it('records scores only against the job scorecard', async () => {
    const o = await org();
    const job = await o.post('/recruit/jobs', { title: 'Engineer', scorecard: ['Design', 'Coding'] });
    const cand = await o.post('/recruit/candidates', { fullName: 'Meera', email: 'meera@example.com' });
    const app = await o.post('/recruit/applications', { jobId: job.id, candidateId: cand.id });
    await o.post(`/recruit/applications/${app.id}/interviews`, { at: new Date().toISOString(), interviewerId: (await o.get('/recruit/interviewers'))[0].id });
    const interview = await ctx.prisma.recInterview.findFirstOrThrow({ where: { applicationId: app.id } });
    await o.post(`/recruit/interviews/${interview.id}/feedback`, { status: 'DONE', scores: [{ criterion: 'Charm', score: 5 }] }, 400);
    const res = await o.post(`/recruit/interviews/${interview.id}/feedback`, { status: 'DONE', scores: [{ criterion: 'Design', score: 4 }] }, 200);
    expect(res.interviews[0].scores).toEqual([{ criterion: 'Design', score: 4 }]);
  });
});
