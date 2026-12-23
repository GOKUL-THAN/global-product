import { bearer, createApp, registerOrg } from './helpers';

describe('Public quote and file links, public careers and help pages (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });
  const http = () => ctx.http();

  it('a customer can accept a shared quote once, and the deal is won', async () => {
    const a = await registerOrg(http); const t = bearer(a.accessToken);
    const post = async (url: string, body: any = {}, code = 201) => (await http().post(url).set(t).send(body).expect(code)).body;
    await http().patch('/admin/organization').set(t).send({ gstin: '27AAPFU0939F1ZV' }).expect(200);
    const deal = await post('/crm/deals', { name: 'Big one', amountPaise: 1000 });
    const q = await post('/crm/quotes', { dealId: deal.id, title: 'Offer', validUntil: '2030-01-01', lines: [{ description: 'Work', quantity: 1, ratePaise: 100000, gstRate: 18 }] });
    await post(`/crm/quotes/${q.id}/share`, {}, 400); // still a draft
    await post(`/crm/quotes/${q.id}/send`);
    const token = (await post(`/crm/quotes/${q.id}/share`)).url.split('/quote/')[1];
    const view = (await http().get(`/public/quotes/${token}`).expect(200)).body;
    expect([view.number, view.totalPaise, view.dealId, view.dealName]).toEqual([q.number, 118000, undefined, undefined]);
    await http().post(`/public/quotes/${token}/accept`).send({}).expect(400);
    await http().post(`/public/quotes/${token}/accept`).send({ name: 'Customer' }).expect(200);
    await http().post(`/public/quotes/${token}/accept`).send({ name: 'Customer' }).expect(400);
    expect((await http().get(`/crm/deals/${deal.id}`).set(t).expect(200)).body.stage).toBe('WON');
    await http().get('/public/quotes/wrong').expect(404);
    await http().get(`/public/files/${token}`).expect(404); // a quote token opens nothing else
  });

  it('a file link downloads until it is removed or expires', async () => {
    const a = await registerOrg(http); const t = bearer(a.accessToken);
    const folder = (await http().post('/workdrive/folders').set(t).send({ name: 'Docs' }).expect(201)).body;
    const file = (await http().post('/workdrive/files/upload').set(t).field('folderId', folder.id).attach('file', Buffer.from('%PDF-1.4 shared'), 'brochure.pdf').expect(201)).body;
    const fileId = file.fileId ?? file.id;
    const link = (await http().post(`/workdrive/files/${fileId}/links`).set(t).send({ days: 2 }).expect(201)).body;
    const token = link.url.split('/file/')[1];
    expect((await http().get(`/public/files/${token}`).expect(200)).body.name).toBe('brochure.pdf');
    await http().get(`/public/files/${token}/download`).expect(200).expect('content-type', /pdf/);
    const b = await registerOrg(http);
    await http().delete(`/workdrive/links/${link.id}`).set(bearer(b.accessToken)).expect(404);
    await http().delete(`/workdrive/links/${link.id}`).set(t).expect(200);
    await http().get(`/public/files/${token}/download`).expect(404);
    const second = (await http().post(`/workdrive/files/${fileId}/links`).set(t).send({}).expect(201)).body;
    await ctx.prisma.shareLink.update({ where: { id: second.id }, data: { expiresAt: new Date(0) } });
    await http().get(`/public/files/${second.url.split('/file/')[1]}`).expect(404);
  });

  it('careers and help pages show only open jobs and published articles, without leaking repeat applicants', async () => {
    const a = await registerOrg(http); const t = bearer(a.accessToken);
    const slug = (await ctx.prisma.organization.findUniqueOrThrow({ where: { id: a.organizationId } })).slug;
    const job = (await http().post('/recruit/jobs').set(t).send({ title: 'Engineer' }).expect(201)).body;
    await http().post('/desk/articles').set(t).send({ title: 'Secret draft', body: 'not yet', status: 'DRAFT' }).expect(201);
    await http().post('/desk/articles').set(t).send({ title: 'How to reset', body: 'Press reset', status: 'PUBLISHED' }).expect(201);
    expect((await http().get(`/public/help/${slug}`).expect(200)).body.articles.map((x: any) => x.title)).toEqual(['How to reset']);
    expect((await http().get(`/public/careers/${slug}`).expect(200)).body.jobs).toHaveLength(1);
    const apply = { jobId: job.id, fullName: 'Asha Rao', email: 'asha@cand.test' };
    const first = (await http().post(`/public/careers/${slug}/apply`).send(apply).expect(201)).body;
    const again = (await http().post(`/public/careers/${slug}/apply`).send(apply).expect(201)).body;
    expect(again.message).toBe(first.message);
    expect(await ctx.prisma.recApplication.count({ where: { jobId: job.id } })).toBe(1);
    await http().get('/public/help/no-such-org').expect(404);
  });
});
