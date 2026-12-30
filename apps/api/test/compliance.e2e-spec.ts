import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

describe('Compliance (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });
  const http = () => ctx.http();
  const as = (token: string) => ({
    get: (url: string) => http().get(url).set(bearer(token)),
    post: (url: string, body: object = {}) => http().post(url).set(bearer(token)).send(body),
    patch: (url: string, body: object) => http().patch(url).set(bearer(token)).send(body),
    del: (url: string) => http().delete(url).set(bearer(token)),
  });
  const policy = { title: 'Acceptable use', category: 'Security', body: 'Use company systems for company work only.' };

  /** A second member of the organization holding a non-admin system role. */
  async function member(owner: { accessToken: string; organizationId: string }) {
    const role = await ctx.prisma.role.findFirstOrThrow({ where: { organizationId: owner.organizationId, key: 'EMPLOYEE' } });
    const email = `${uniq('m')}@test.dev`;
    await as(owner.accessToken).post('/admin/invitations', { email, roleId: role.id, products: [] }).expect(201);
    const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.match(/token[=:]\s*([A-Za-z0-9_-]{20,})/)![1];
    await http().post('/auth/invitations/accept').send({ token, fullName: 'Plain Member', password: PW }).expect(200);
    return as((await http().post('/auth/login').send({ email, password: PW }).expect(200)).body.accessToken);
  }

  it('publishes versioned policies and records who acknowledged which version', async () => {
    const owner = await registerOrg(http); const admin = as(owner.accessToken); const emp = await member(owner);
    const p = (await admin.post('/compliance/policies', policy).expect(201)).body;
    expect((await emp.get('/compliance/policies').expect(200)).body).toEqual([]); // drafts are not shown
    await admin.post(`/compliance/policies/${p.id}/publish`).expect(200);
    await emp.post(`/compliance/policies/${p.id}/acknowledge`, { version: 1 }).expect(200);
    let row = (await admin.get('/compliance/policies').expect(200)).body[0];
    expect(row).toMatchObject({ version: 1, acknowledgedCount: 1, memberCount: 2, acknowledged: false });

    await admin.patch(`/compliance/policies/${p.id}`, { body: 'New wording for the second version.' }).expect(200);
    await admin.post(`/compliance/policies/${p.id}/publish`).expect(200);
    await emp.post(`/compliance/policies/${p.id}/acknowledge`, { version: 1 }).expect(409); // stale page
    row = (await admin.get('/compliance/policies').expect(200)).body[0];
    expect(row).toMatchObject({ version: 2, acknowledgedCount: 0 });
    const history = (await admin.get(`/compliance/policies/${p.id}/history`).expect(200)).body;
    expect(history.versions.map((v: any) => v.body)).toEqual(['New wording for the second version.', policy.body]);
    expect(history.acknowledgements).toMatchObject([{ version: 1, name: 'Plain Member' }]);
  });

  it('keeps management to compliance managers, and other tenants out', async () => {
    const owner = await registerOrg(http); const admin = as(owner.accessToken); const emp = await member(owner);
    const other = as((await registerOrg(http)).accessToken);
    const p = (await admin.post('/compliance/policies', policy).expect(201)).body;
    const risk = (await admin.post('/compliance/risks', { title: 'Lost laptop', category: 'Security', likelihood: 4, impact: 4 }).expect(201)).body;

    for (const url of ['/compliance/dashboard', '/compliance/risks', '/compliance/privacy-requests', '/compliance/risks.csv']) await emp.get(url).expect(403);
    await emp.post('/compliance/policies', { ...policy, title: 'Mine' }).expect(403);
    await emp.post(`/compliance/policies/${p.id}/publish`).expect(403);

    await other.patch(`/compliance/policies/${p.id}`, { title: 'Taken' }).expect(404);
    await other.patch(`/compliance/risks/${risk.id}`, { status: 'CLOSED' }).expect(404);
    expect((await other.get('/compliance/risks').expect(200)).body).toEqual([]);
    await http().get('/compliance/policies').expect(401);
  });

  it('scores risks, checks the scale and owner, and exports them safely', async () => {
    const admin = as((await registerOrg(http)).accessToken); const stranger = await registerOrg(http);
    const strangerId = (await as(stranger.accessToken).get('/auth/me').expect(200)).body.user.id;
    await admin.post('/compliance/risks', { title: 'Bad scale', category: 'x1', likelihood: 6, impact: 1 }).expect(400);
    await admin.post('/compliance/risks', { title: 'Bad owner', category: 'x1', likelihood: 1, impact: 1, ownerId: strangerId }).expect(400);
    await admin.post('/compliance/risks', { title: '=cmd()', category: 'Ops', likelihood: 5, impact: 3 }).expect(201);
    expect((await admin.get('/compliance/risks').expect(200)).body[0].score).toBe(15);
    expect((await admin.get('/compliance/dashboard').expect(200)).body).toMatchObject({ openRisks: 1, highRisks: 1, acknowledgementPct: null });
    const csv = await admin.get('/compliance/risks.csv').expect(200);
    expect(csv.text).toContain(`"'=cmd()"`);
  });

  it('lets any member report an incident, and keeps an update trail', async () => {
    const owner = await registerOrg(http); const admin = as(owner.accessToken); const emp = await member(owner);
    const report = { title: 'Mail sent to wrong person', description: 'A salary sheet went to the wrong address.', category: 'PRIVACY', severity: 'HIGH', personalData: true };
    const i = (await emp.post('/compliance/incidents', report).expect(201)).body;
    await admin.post('/compliance/incidents', { ...report, title: 'Admin only one' }).expect(201);
    expect((await emp.get('/compliance/incidents').expect(200)).body).toHaveLength(1); // own reports only
    await emp.patch(`/compliance/incidents/${i.id}`, { status: 'RESOLVED' }).expect(403);
    await admin.patch(`/compliance/incidents/${i.id}`, { status: 'RESOLVED' }).expect(400); // needs a note
    await admin.patch(`/compliance/incidents/${i.id}`, { status: 'RESOLVED', note: 'Recipient confirmed deletion.' }).expect(200);
    const done = (await admin.get('/compliance/incidents').expect(200)).body.find((x: any) => x.id === i.id);
    expect(done.resolvedAt).toBeTruthy();
    expect(done.updates[0].note).toContain('Status OPEN → RESOLVED');
    expect((await admin.get('/notifications').expect(200)).body).toBeTruthy();
  });

  it('tracks privacy requests with a due date and requires an outcome to close', async () => {
    const admin = as((await registerOrg(http)).accessToken);
    const r = (await admin.post('/compliance/privacy-requests', { type: 'ERASURE', requesterName: 'Ravi K', requesterEmail: 'Ravi@Example.com', receivedOn: '2026-01-01' }).expect(201)).body;
    expect(r.dueDate.slice(0, 10)).toBe('2026-01-31');
    expect(r.requesterEmail).toBe('ravi@example.com');
    expect((await admin.get('/compliance/dashboard').expect(200)).body).toMatchObject({ openPrivacyRequests: 1, overduePrivacyRequests: 1 });
    await admin.patch(`/compliance/privacy-requests/${r.id}`, { status: 'COMPLETED' }).expect(400);
    await admin.patch(`/compliance/privacy-requests/${r.id}`, { status: 'COMPLETED', resolution: 'Records removed from CRM.' }).expect(200);
    await admin.patch(`/compliance/privacy-requests/${r.id}`, { status: 'OPEN' }).expect(400);
  });
});
