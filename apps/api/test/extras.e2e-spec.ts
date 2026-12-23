import { bearer, createApp, registerOrg, uniq } from './helpers';

describe('New Platform & Portal Features (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });

  const http = () => ctx.http();
  const get = (who: any, url: string) => http().get(url).set(bearer(who.accessToken));
  const post = (who: any, url: string, body: any = {}) => http().post(url).set(bearer(who.accessToken)).send(body);

  it('Global Search returns permission-scoped hits and isolates tenants', async () => {
    const orgA = await registerOrg(http);
    const orgB = await registerOrg(http);
    const tag = uniq('SearchTarget');

    await post(orgA, '/crm/leads', { firstName: tag, lastName: 'Person', company: 'SearchCo' }).expect(201);
    await post(orgA, '/desk/tickets', {
      subject: `Issue for ${tag}`,
      description: 'Need help',
      requesterName: 'Alice',
      requesterEmail: 'alice@example.test',
    }).expect(201);

    const resA = await get(orgA, `/search?q=${encodeURIComponent(tag)}`).expect(200);
    expect(resA.body.results.length).toBeGreaterThanOrEqual(2);
    expect(resA.body.results.some((r: any) => r.type === 'Lead')).toBe(true);
    expect(resA.body.results.some((r: any) => r.type === 'Ticket')).toBe(true);

    const resB = await get(orgB, `/search?q=${encodeURIComponent(tag)}`).expect(200);
    expect(resB.body.results).toEqual([]);
  });

  it('Public Help Centre exposes only published articles', async () => {
    const org = await registerOrg(http);
    const me = await get(org, '/auth/me').expect(200);
    const slug = me.body.organizations[0].slug;

    await post(org, '/desk/articles', { title: 'Internal Draft Guide', body: 'Secret', status: 'DRAFT' }).expect(201);
    await post(org, '/desk/articles', { title: 'Public FAQ', body: 'Reset via login page', category: 'Account', status: 'PUBLISHED' }).expect(201);

    const pub = await http().get(`/public/help/${slug}`).expect(200);
    expect(pub.body.articles.some((a: any) => a.title === 'Public FAQ')).toBe(true);
    expect(pub.body.articles.some((a: any) => a.title === 'Internal Draft Guide')).toBe(false);

    await http().get('/public/help/non-existent-org-slug-xyz').expect(404);
  });

  it('Public Careers Portal lists open jobs and accepts applications once', async () => {
    const org = await registerOrg(http);
    const me = await get(org, '/auth/me').expect(200);
    const slug = me.body.organizations[0].slug;

    const job = await post(org, '/recruit/jobs', {
      title: 'Senior Engineer',
      location: 'Remote',
      employmentType: 'FULL_TIME',
      openings: 2,
      description: 'Build great software',
    }).expect(201);

    const list = await http().get(`/public/careers/${slug}`).expect(200);
    expect(list.body.jobs.some((j: any) => j.id === job.body.id)).toBe(true);

    const email = `${uniq('cand')}@example.test`;
    await http().post(`/public/careers/${slug}/apply`).send({
      jobId: job.body.id,
      fullName: 'Jane Candidate',
      email,
      phone: '9999999999',
    }).expect(201);

    await http().post(`/public/careers/${slug}/apply`).send({
      jobId: job.body.id,
      fullName: 'Jane Candidate',
      email,
    }).expect(201); // same answer as the first time, so the form does not reveal who has applied

  });

  it('Sign awaiting-me and Books cash-flow report respond cleanly', async () => {
    const org = await registerOrg(http);
    const awaiting = await get(org, '/sign/awaiting-me').expect(200);
    expect(Array.isArray(awaiting.body)).toBe(true);

    const cf = await get(org, '/books/reports/cash-flow').expect(200);
    expect(typeof cf.body.openingPaise).toBe('number');
    expect(typeof cf.body.closingPaise).toBe('number');
  });

  it('Flow webhook action blocks private/loopback URLs (SSRF) and allows public HTTPS', async () => {
    const org = await registerOrg(http);

    await post(org, '/automation/flows', {
      name: 'SSRF Blocked',
      trigger: 'crm.lead.created',
      conditions: [],
      actions: [{ type: 'webhook', title: 'Local hook', webhookUrl: 'http://127.0.0.1:8080/hook' }],
    }).expect(400);

    await post(org, '/automation/flows', {
      name: 'Valid Webhook',
      trigger: 'crm.lead.created',
      conditions: [],
      actions: [{ type: 'webhook', title: 'External hook', webhookUrl: 'https://example.com/webhook' }],
    }).expect(201);
  });
});
