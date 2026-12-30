import { bearer, createApp, registerOrg } from './helpers';

describe('Gap: stage rules, territories, journeys, pages, analytics PDF, drive text and retention (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });

  async function setup() {
    const a = await registerOrg(() => ctx.http());
    const call = (m: 'get' | 'post' | 'put' | 'patch' | 'delete', ok: number) => async (url: string, body?: object, code = ok) =>
      { const r = await ctx.http()[m](url).set(bearer(a.accessToken)).send(body); if (r.status !== code) throw new Error(`${url} -> ${r.status} ${JSON.stringify(r.body)}`); return r.body; };
    const get = call('get', 200), post = call('post', 201), put = call('put', 200), patch = call('patch', 200), del = call('delete', 200);
    const me = (await get('/auth/me')).user.id as string;
    return { ...a, get, post, put, patch, del, me };
  }

  it('blocks a stage until its fields are filled, and nests territories', async () => {
    const o = await setup();
    await o.put('/crm/stage-rules', { stage: 'PROPOSAL', requiredFields: ['amountPaise', 'expectedClose'] });
    const deal = await o.post('/crm/deals', { name: 'Big one' });
    await o.post(`/crm/deals/${deal.id}/stage`, { stage: 'PROPOSAL' }, 400);
    const south = await o.post('/crm/territories', { name: 'South', stateCodes: ['33'], ownerId: o.me });
    const tn = await o.post('/crm/territories', { name: 'Chennai', stateCodes: ['33'], ownerId: o.me, parentId: south.id });
    await o.patch(`/crm/territories/${south.id}`, { parentId: tn.id }, 400);
    const tree = await o.get('/crm/territory-tree');
    expect(tree).toHaveLength(1);
    expect(tree[0].children[0].name).toBe('Chennai');
  });

  it('runs a drip journey once per step and serves a published landing page', async () => {
    const o = await setup();
    await o.post('/crm/contacts', { firstName: 'Ravi', lastName: 'K', email: 'ravi@c.test' });
    const segment = await o.post('/campaigns/segments', { name: 'All', conditions: [] });
    const j = await o.post('/marketing/journeys', { name: 'Welcome', segmentId: segment.id, steps: [{ delayDays: 0, subject: 'Hi {{firstName}}', body: 'One' }, { delayDays: 2, subject: 'Again', body: 'Two' }] });
    await o.patch(`/marketing/journeys/${j.id}`, { status: 'ACTIVE' });
    const members = (await o.get('/marketing/journeys'))[0].members;
    const first = await o.post('/marketing/journeys/run', {}, 200);
    const second = await o.post('/marketing/journeys/run', {}, 200);
    expect({ members, first, second }).toEqual({ members: { ACTIVE: 1 }, first: { sent: 1 }, second: { sent: 0 } });

    const slug = `offer-${Date.now()}`;
    const page = { slug, title: 'Offer', headline: 'Save', body: 'Details' };
    const p = await o.post('/marketing/pages', page);
    await ctx.http().get(`/public/pages/${slug}`).expect(404);
    await o.patch(`/marketing/pages/${p.id}`, { ...page, published: true });
    const pub = await ctx.http().get(`/public/pages/${slug}`).expect(200);
    expect(pub.body.headline).toBe('Save');
  });

  it('exports a PDF and saves the time zone', async () => {
    const o = await setup();
    await o.put('/analytics/settings', { timeZone: 'Mars/Base' }, 400);
    await o.put('/analytics/settings', { timeZone: 'Asia/Kolkata' });
    await o.post('/crm/leads', { firstName: 'Lee', lastName: 'D' });
    const metric = 'crm.leads_created';
    const r = await o.get(`/analytics/query?metric=${metric}`);
    expect(r.total).toBeGreaterThan(0);
    const pdf = await ctx.http().get(`/analytics/export.pdf?metric=${metric}`).set(bearer(o.accessToken)).expect(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
  });

  it('searches file text, compares versions, applies retention and picks a Drive file for signing', async () => {
    const o = await setup();
    const folder = await o.post('/workdrive/folders', { name: 'Docs' });
    const upload = (name: string, content: Buffer) => ctx.http().post('/workdrive/files/upload').set(bearer(o.accessToken)).field('folderId', folder.id).attach('file', content, name).expect(201);
    const v1 = (await upload('notes.txt', Buffer.from('alpha\nbeta'))).body;
    await upload('notes.txt', Buffer.from('alpha\ngamma'));
    const detail = await o.get(`/workdrive/files/${v1.id}`);
    const [newer, older] = detail.versions;
    const diff = await o.get(`/workdrive/files/${v1.id}/compare?from=${older.id}&to=${newer.id}`);
    expect({ added: diff.added, removed: diff.removed }).toEqual({ added: 1, removed: 1 });

    await o.put('/workdrive/retention', { keepVersions: 1, keepDays: 30 });
    await upload('notes.txt', Buffer.from('alpha\ndelta'));
    expect((await o.get(`/workdrive/files/${v1.id}`)).versions).toHaveLength(1);
    await o.del(`/workdrive/files/${v1.id}`, undefined, 409);

    const pdf = (await upload('contract.pdf', Buffer.from('%PDF-1.4\nstream\n(zebracorn clause) Tj\nendstream\n%%EOF'))).body;
    const drive = await o.get('/workdrive/search?q=zebracorn');
    expect(drive.files.map((f: any) => f.name)).toEqual(['contract.pdf']);
    const doc = await o.post('/sign/documents', { title: 'Contract', workdriveFileId: pdf.id });
    expect(doc.status).toBe('DRAFT');
    await o.get(`/sign/documents/${doc.id}/certificate`, undefined, 409);
  });
});
