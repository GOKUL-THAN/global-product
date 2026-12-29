import { OutboxService } from '../src/integration/outbox.service';
import { bearer, createApp, registerOrg } from './helpers';

describe('Gap: parallel paths, creator triggers/rules/files/public forms/pages, mail rules and groups (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });

  async function setup() {
    const a = await registerOrg(() => ctx.http());
    const call = (m: 'get' | 'post' | 'put' | 'delete', ok: number) => async (url: string, body?: object, code = ok) =>
      { const r = await ctx.http()[m](url).set(bearer(a.accessToken)).send(body); if (r.status !== code) throw new Error(`${url} -> ${r.status} ${JSON.stringify(r.body)}`); return r.body; };
    const get = call('get', 200), post = call('post', 201), put = call('put', 200), del = call('delete', 200);
    const me = (await get('/auth/me')).user as { id: string; email: string };
    return { ...a, get, post, put, del, me };
  }

  it('runs creator rules, a public form, a page, and a two-path flow on new records', async () => {
    const o = await setup();
    const app = await o.post('/creator/apps', { name: 'Assets' });
    const table = await o.post(`/creator/apps/${app.id}/tables`, { name: 'Items', fields: [
      { key: 'name', label: 'Name', type: 'text', required: true }, { key: 'cost', label: 'Cost', type: 'number' },
      { key: 'price', label: 'Price', type: 'number' }, { key: 'bill', label: 'Bill', type: 'file' } ] });
    await o.post(`/creator/tables/${table.id}/rules`, { rules: [{ left: 'price', op: '>=', right: 'cost', message: 'Price cannot be below cost' }] }, 200);
    const flow = await o.post('/automation/flows', { name: 'On item', trigger: 'creator.record.created', conditions: [], actions: [
      { type: 'delay', title: 'Wait', minutes: 60, lane: 'A' }, { type: 'notify', title: 'Later {{title}}', lane: 'A' }, { type: 'notify', title: 'Now {{title}}', lane: 'B' } ] });

    await o.post(`/creator/tables/${table.id}/records`, { data: { name: 'Bad', cost: 10, price: 5 } }, 400);
    const file = await ctx.http().post(`/creator/tables/${table.id}/files/bill`).set(bearer(o.accessToken)).attach('file', Buffer.from('%PDF-1.4\n'), 'bill.pdf').expect(201);
    await o.post(`/creator/tables/${table.id}/records`, { data: { name: 'Laptop', cost: 5, price: 10, bill: file.body.id } });
    await ctx.app.get(OutboxService).processAll();
    const runs = await o.get(`/automation/flows/${flow.id}/runs`);
    expect(runs.map((r: any) => r.status).sort()).toEqual(['PENDING', 'SUCCESS']);
    await ctx.http().get(`/creator/files/${file.body.id}`).set(bearer(o.accessToken)).expect(200);

    const { token } = await o.post(`/creator/tables/${table.id}/public-link`, { enabled: true }, 200);
    const view = await ctx.http().get(`/public/creator/${token}`).expect(200);
    expect(view.body.fields.map((f: any) => f.key)).toEqual(['name', 'cost', 'price']);
    await ctx.http().post(`/public/creator/${token}`).send({ data: { name: 'From outside' } }).expect(200);
    await ctx.http().post(`/public/creator/${token}`).send({ data: { name: 'x', bill: file.body.id } }).expect(400);

    const page = await o.post(`/creator/apps/${app.id}/pages`, { name: 'Home', blocks: [{ type: 'text', text: 'Hi' }, { type: 'list', tableId: table.id }] });
    expect((await o.get(`/creator/pages/${page.id}`)).blocks[1].data.total).toBe(2);
  });

  it('delivers to a shared address and applies the recipient rule; saves assistant instruction versions', async () => {
    const o = await setup();
    await o.post('/mail/rules', { field: 'subject', contains: 'invoice', action: 'STAR' });
    await o.post('/mail/groups', { address: 'sales@team.test', name: 'Sales', memberIds: [o.me.id] });
    await o.post('/mail/send', { to: ['sales@team.test'], subject: 'Invoice 7', body: 'hello' });
    const inbox = await o.get('/mail/messages?folder=INBOX');
    expect(inbox.items[0]).toMatchObject({ isStarred: true, labels: ['Sales'] });
    await o.post('/ai/instructions', { text: 'Be brief' });
    await o.post('/ai/instructions', { text: 'Be very brief' });
    expect((await o.get('/ai/instructions')).map((v: any) => v.version)).toEqual([2, 1]);
  });
});
