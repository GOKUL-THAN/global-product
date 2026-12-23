import { bearer, createApp, registerOrg } from './helpers';

describe('Desk extras: routing, business hours, attachments, merge, ratings (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });
  const http = () => ctx.http();
  const base = { autoAssign: false, csatEnabled: false, businessHoursOnly: false, businessDays: [1, 2, 3, 4, 5], startMinute: 540, endMinute: 1020 };

  async function setup() {
    const a = await registerOrg(http); const t = bearer(a.accessToken);
    const post = async (url: string, body: any = {}, code = 201) => (await http().post(url).set(t).send(body).expect(code)).body;
    const get = async (url: string, code = 200) => (await http().get(url).set(t).expect(code)).body;
    const save = (body: any, code = 200) => http().put('/desk/settings').set(t).send(body).expect(code);
    const ticket = (extra: any = {}) => post('/desk/tickets', { subject: 'Printer broken', requesterName: 'Ravi', requesterEmail: 'ravi@cust.test', priority: 'MEDIUM', ...extra });
    return { t, post, get, save, ticket, org: a.organizationId };
  }

  it('assigns automatically and pushes SLA targets into opening hours', async () => {
    const x = await setup();
    await x.save({ ...base, startMinute: 600, endMinute: 500 }, 400);
    await x.save({ ...base, autoAssign: true, businessHoursOnly: true });
    const k = await x.ticket();
    expect(k.assigneeId).toBeTruthy();
    // 1440 working minutes at 8 a day is at least three working days, so well over 24 calendar hours.
    expect(new Date(k.sla.resolution.dueAt).getTime() - new Date(k.createdAt).getTime()).toBeGreaterThan(48 * 3600e3);
  });

  it('stores attachments, merges duplicates and collects one rating', async () => {
    const x = await setup(); await x.save({ ...base, csatEnabled: true });
    const main = await x.ticket(), dup = await x.ticket({ subject: 'Printer still broken' }), stranger = await x.ticket({ requesterEmail: 'other@cust.test' });
    const up = (await http().post(`/desk/tickets/${main.id}/attachments`).set(x.t).attach('file', Buffer.from('%PDF-1.4 hi'), 'error.pdf').expect(201)).body;
    expect(up.mimeType).toBe('application/pdf');
    await http().post(`/desk/tickets/${main.id}/attachments`).set(x.t).attach('file', Buffer.from('MZ....'), 'virus.exe').expect(400);
    await http().get(`/desk/attachments/${up.id}`).set(x.t).expect(200);

    await x.post(`/desk/tickets/${dup.id}/merge`, { intoId: stranger.id }, 400); // different requester
    await x.post(`/desk/tickets/${dup.id}/merge`, { intoId: main.id }, 200);
    const closed = await x.get(`/desk/tickets/${dup.id}`);
    expect([closed.status, closed.mergedIntoId]).toEqual(['CLOSED', main.id]);
    await x.post(`/desk/tickets/${dup.id}/merge`, { intoId: main.id }, 409);

    ctx.mail.sent.length = 0;
    await x.post(`/desk/tickets/${main.id}/messages`, { kind: 'REPLY', body: 'Fixed now', setStatus: 'RESOLVED' });
    const link = ctx.mail.sent.map((m) => /\/rate\/([A-Za-z0-9_-]+)/.exec(m.text)?.[1]).find(Boolean)!;
    expect(link).toBeTruthy();
    expect((await http().get(`/public/csat/${link}`).expect(200)).body.code).toBe(main.code);
    await http().post(`/public/csat/${link}`).send({ rating: 9 }).expect(400);
    await http().post(`/public/csat/${link}`).send({ rating: 5, comment: 'Great' }).expect(200);
    await http().post(`/public/csat/${link}`).send({ rating: 1 }).expect(409);
    await http().get('/public/csat/nope').expect(404);
    const rep = await x.get('/desk/reports/csat');
    expect([rep.sent, rep.answered, rep.average, rep.satisfiedPct]).toEqual([1, 1, 5, 100]);

    const other = await setup();
    await other.get(`/desk/tickets/${main.id}/attachments`, 404);
    await other.get(`/desk/attachments/${up.id}`, 404);
  });
});
