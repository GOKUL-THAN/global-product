import { randomUUID } from 'crypto';
import { createServer } from 'net';
import { AnalyticsService } from '../src/analytics/analytics.service';
import { AccessService } from '../src/common/access.service';
import { SearchService } from '../src/search/search';
import { CustomAnalyticsService } from '../src/analytics/custom';
import { richHtml } from '../src/mailbox/rich';
import { bearer, createApp, registerOrg } from './helpers';

describe('Productivity features (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });
  const http = () => ctx.http();
  async function org() {
    const a = await registerOrg(http); const token = a.accessToken;
    const me = (await http().get('/auth/me').set(bearer(token))).body;
    const call = (m: 'post' | 'put' | 'patch', d: number) => async (url: string, body: any = {}, code = d) => (await http()[m](url).set(bearer(token)).send(body).expect(code)).body;
    const upload = async (url: string, name: string, content: string, fields: Record<string, string> = {}, code = 201) => {
      let req = http().post(url).set(bearer(token));
      for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
      return (await req.attach('file', Buffer.from(content), name).expect(code)).body;
    };
    return { token, email: me.user.email as string, id: me.user.id as string, upload, post: call('post', 201), put: call('put', 200), get: async (url: string, code = 200) => (await http().get(url).set(bearer(token)).expect(code)).body };
  }

  it('mail: escapes formatting, keeps a signature, attaches files and labels messages', async () => {
    expect(richHtml('<img src=x> **bold** https://a.test/x.')).toBe('&lt;img src=x&gt; <b>bold</b> <a href="https://a.test/x">https://a.test/x</a>.');
    const o = await org();
    await o.put('/mail/signature', { text: 'Regards, A' });
    const draft = await o.post('/mail/drafts', { to: [o.email], subject: 'Report', body: 'See file' });
    const file = await o.upload(`/mail/drafts/${draft.id}/attachments`, 'notes.txt', 'hello');
    await http().post(`/mail/drafts/${draft.id}/send`).set(bearer(o.token)).send({ to: [o.email], subject: 'Report', body: 'See file' }).expect(200);
    const inbox = await o.get('/mail/messages?folder=INBOX');
    const id = inbox.items[0].id;
    const got = await o.get(`/mail/messages/${id}`);
    expect(got.attachments.map((a: any) => a.name)).toEqual(['notes.txt']);
    const dl = await http().get(`/mail/messages/${id}/attachments/${file.id}`).set(bearer(o.token)).expect(200);
    expect(dl.headers['content-disposition']).toContain('notes.txt');
    await http().get(`/mail/messages/${id}/attachments/${file.id}`).set(bearer((await org()).token)).expect(404);
    await o.put(`/mail/messages/${id}/labels`, { labels: ['Work', 'Work'] });
    expect((await o.get('/mail/messages?label=Work')).total).toBe(1);
    const status = await o.get('/mail/status');
    expect([status.signature, status.labels]).toEqual(['Regards, A', ['Work']]);
  });

  it('workdrive: searches inside text files and shares with a role; refuses infected uploads', async () => {
    const o = await org();
    const folder = await o.post('/workdrive/folders', { name: 'Docs' });
    await o.upload('/workdrive/files/upload', 'plan.txt', 'the secret word is pineapple', { folderId: folder.id });
    expect((await o.get('/workdrive/search?q=pineapple')).files).toHaveLength(1);
    await o.upload('/workdrive/files/upload', 'plan.txt', 'nothing here now', { folderId: folder.id });
    expect((await o.get('/workdrive/search?q=pineapple')).files).toHaveLength(0);
    const { roles } = await o.get('/workdrive/groups');
    await o.post('/workdrive/shares', { folderId: folder.id, roleId: roles[0].id });
    await o.post('/workdrive/shares', { folderId: folder.id, roleId: roles[0].id }, 409);
    await o.post('/workdrive/shares', { folderId: folder.id }, 400);

    // A stand-in ClamAV daemon that reports every file as infected.
    const clam = createServer((s) => s.once('data', () => s.end('stream: Eicar FOUND\0')));
    await new Promise<void>((r) => clam.listen(0, '127.0.0.1', r));
    process.env.CLAMAV_HOST = '127.0.0.1'; process.env.CLAMAV_PORT = String((clam.address() as { port: number }).port);
    try { await o.upload('/workdrive/files/upload', 'bad.txt', 'x', { folderId: folder.id }, 400); }
    finally { delete process.env.CLAMAV_HOST; delete process.env.CLAMAV_PORT; clam.close(); }
  });

  it('sign: parallel signers all get links, the inbox opens one, and it completes when all have signed', async () => {
    const o = await org();
    const doc = await o.upload('/sign/documents', 'a.pdf', '%PDF-1.4 test', { title: 'NDA' });
    const before = ctx.mail.sent.length;
    const req = await o.post('/sign/requests', { documentId: doc.id, title: 'Sign NDA', parallel: true, signers: [{ email: o.email }, { email: 'other@sign.test' }] });
    const mails = ctx.mail.sent.slice(before);
    expect(mails.map((m) => m.to).sort()).toEqual([o.email, 'other@sign.test'].sort());
    const other = mails.find((m) => m.to === 'other@sign.test')!.text.split('#token=')[1];
    const sig = { name: 'N', signatureType: 'TYPED', signatureData: 'N', consent: true };
    const first = await http().post(`/sign/public/${other}/sign`).send(sig).expect(200);
    expect(first.body.completed).toBe(false);
    expect(await o.get('/sign/awaiting-me')).toHaveLength(1);
    const mine = (await http().post(`/sign/awaiting-me/${req.id}/open`).set(bearer(o.token)).expect(200)).body.token;
    const last = await http().post(`/sign/public/${mine}/sign`).send(sig).expect(200);
    expect(last.body.completed).toBe(true);
  });

  it('analytics: joins two metrics into one and emails a scheduled dashboard', async () => {
    const o = await org();
    await o.post('/crm/leads', { firstName: 'L', lastName: 'One' });
    const m = await o.post('/analytics/metrics', { name: 'Leads x2', expression: 'a + b', inputs: { a: 'crm.leads_created', b: 'crm.leads_created' }, unit: 'count' });
    expect((await o.get(`/analytics/metrics/${m.id}/query`)).total).toBe(2);
    await o.post('/analytics/metrics', { name: 'Bad', expression: 'zz', inputs: { a: 'crm.leads_created' }, unit: 'count' }, 400);
    const d = await o.post('/analytics/dashboards', { name: 'Daily', widgets: [{ title: 'Leads', metric: 'crm.leads_created', type: 'number', rangeDays: 30 }] });
    await o.post('/analytics/schedules', { dashboardId: d.id, frequency: 'DAILY' });
    const before = ctx.mail.sent.length;
    await ctx.app.get(CustomAnalyticsService).runDue(new Date(Date.now() + 2 * 86400e3));
    expect(ctx.mail.sent.slice(before).find((x) => x.to === o.email)?.text).toContain('Leads: 1');
  });

  it('creator: imports all rows or none, hides manager-only fields and totals a report', async () => {
    const o = await org();
    const app = await o.post('/creator/apps', { name: 'Assets' });
    const t = await o.post(`/creator/apps/${app.id}/tables`, { name: 'Items', fields: [{ key: 'kind', label: 'Kind', type: 'text', required: true }, { key: 'cost', label: 'Cost', type: 'number', managersOnly: true }] });
    await o.upload(`/creator/tables/${t.id}/import`, 'x.csv', 'Kind,Cost\nchair,10\n,5', {}, 400);
    expect((await o.get(`/creator/tables/${t.id}/records`)).total).toBe(0);
    await o.upload(`/creator/tables/${t.id}/import`, 'x.csv', 'Kind,Cost\nchair,10\nchair,15\ndesk,40');
    const report = await o.get(`/creator/tables/${t.id}/report?groupBy=kind&sum=cost`);
    expect(report.rows[0]).toEqual({ label: 'chair', count: 2, total: 25 });
  });

  it('ai: an administrator can turn the assistant off', async () => {
    const o = await org();
    await o.put('/ai/settings', { enabled: false });
    expect((await o.get('/ai/status')).enabled).toBe(false);
    await o.post('/ai/conversations', { text: 'hi' }, 403);
    expect((await o.get('/ai/usage')).requests).toBe(0);
  });
});

describe('CRM private records (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });

  it('are also private in global search and analytics', async () => {
    const a = await registerOrg(() => ctx.http()); const auth = bearer(a.accessToken);
    await ctx.http().post('/crm/leads').set(auth).send({ firstName: 'Zebra', lastName: 'Owned' }).expect(201);
    const me = (await ctx.http().get('/auth/me').set(auth).expect(200)).body;
    // Someone with the same permissions minus crm.admin, who does not own the lead.
    const access = ctx.app.get(AccessService);
    const permissions = await access.permissionsFor(me.user.id, a.organizationId);
    permissions.delete('crm.admin');
    const u = { id: randomUUID(), permissions, organizationId: a.organizationId } as any;
    const products = jest.spyOn(access, 'productsFor').mockResolvedValue([{ key: 'crm', name: 'CRM', description: null }] as any);
    const search = ctx.app.get(SearchService), analytics = ctx.app.get(AnalyticsService);
    expect((await search.search(u, 'Zebra')).results).toHaveLength(1);
    await ctx.http().put('/crm/settings').set(auth).send({ privateRecords: true }).expect(200);
    expect((await search.search(u, 'Zebra')).results).toHaveLength(0);
    expect((await analytics.query(u, { metric: 'crm.leads_created' })).total).toBe(0);
    products.mockRestore();
  });
});
