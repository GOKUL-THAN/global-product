import { PrismaClient } from '@prisma/client';
import { randomBytes } from 'crypto';
import { CampaignsService } from '../src/campaigns/campaigns.service';
import { clickUrl, openUrl } from '../src/campaigns/tracking';
import { solves } from '../src/forms/forms';
import { FlowService } from '../src/automation/flow';
import { OutboxService } from '../src/integration/outbox.service';
import { bearer, createApp, registerOrg } from './helpers';

const later = (days: number) => new Date(Date.now() + days * 86400e3).toISOString().slice(0, 10);
const path = (url: string) => { const u = new URL(url); return u.pathname + u.search; };

describe('Engagement features (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>; let outbox: OutboxService;
  const raw = new PrismaClient();
  beforeAll(async () => { ctx = await createApp(); outbox = ctx.app.get(OutboxService); });
  afterAll(async () => { await ctx.app.close(); await raw.$disconnect(); });
  const http = () => ctx.http();
  async function org() {
    const a = await registerOrg(http); const token = a.accessToken;
    const me = (await http().get('/auth/me').set(bearer(token))).body;
    const call = (m: 'post' | 'put' | 'patch', d: number) => async (url: string, body: any = {}, code = d) => (await http()[m](url).set(bearer(token)).send(body).expect(code)).body;
    return { token, orgId: a.organizationId, id: me.user.id as string, post: call('post', 201), put: call('put', 200), patch: call('patch', 200), get: async (url: string, code = 200) => (await http().get(url).set(bearer(token)).expect(code)).body };
  }

  it('runs a scheduled flow again on its next turn', async () => {
    const o = await org(); const flows = ctx.app.get(FlowService);
    const f = await o.post('/automation/flows', { name: 'Daily', trigger: 'schedule.interval', cron: '1', conditions: [], actions: [{ type: 'notify', title: 'Check in' }] });
    for (let turn = 0; turn < 2; turn++) {
      await raw.flowDef.update({ where: { id: f.id }, data: { nextRunAt: new Date(Date.now() - 1000) } });
      await flows.enqueueScheduled();
      await flows.runPending();
    }
    expect(await raw.flowRun.count({ where: { flowId: f.id, status: 'SUCCESS' } })).toBe(2);
  });

  it('splits an A/B test, counts signed opens and clicks once, sends the follow-up and skips bounced addresses', async () => {
    const o = await org(); const svc = ctx.app.get(CampaignsService);
    const contacts = [];
    for (const n of ['one', 'two', 'three']) contacts.push(await o.post('/crm/contacts', { firstName: n, lastName: 'X', email: `${n}@ab.test` }));
    const t = await o.post('/campaigns/templates', { name: 't', subject: 's', htmlBody: '<p>Hi {{firstName}} <a href="https://example.com/offer">see</a></p>' });
    const c = await o.post('/campaigns', { name: 'AB', subject: 'Subject A', subjectB: 'Subject B', fromName: 'Acme', fromEmail: 'n@ab.test', templateId: t.id });
    const follow = await o.post('/campaigns', { name: 'Nudge', subject: 'Did you see it?', fromName: 'Acme', fromEmail: 'n@ab.test', followUpOfId: c.id, followUpDays: 2, followUpAudience: 'UNOPENED' });
    await o.post(`/campaigns/${c.id}/send`, { contactIds: contacts.map((x: any) => x.id) });
    const mails = ctx.mail.sent.filter((m) => m.to.endsWith('@ab.test'));
    expect(mails.map((m) => m.subject).sort()).toEqual(['Subject A', 'Subject A', 'Subject B']);
    expect(mails[0].html).toContain('/public/t/o/');
    expect(mails[0].html).not.toContain('href="https://example.com');

    const send = await raw.campaignSend.findFirstOrThrow({ where: { campaignId: c.id, email: 'one@ab.test' } });
    await http().get(path(openUrl(send.id))).expect(200);
    const click = await http().get(path(clickUrl(send.id, 'https://example.com/offer'))).expect(302);
    expect(click.headers.location).toBe('https://example.com/offer');
    await http().get(path(clickUrl(send.id, 'https://example.com/offer')).replace('example.com', 'evil.com')).expect(404);
    const got = await o.get(`/campaigns/${c.id}`);
    expect([got.openCount, got.clickCount, got.variants.length]).toEqual([1, 1, 2]);

    expect((await o.post('/campaigns/bounces', { emails: ['TWO@ab.test'] })).marked).toBe(1);
    expect((await svc.runDue()).started).toBe(0); // not due yet
    await svc.runDue(new Date(Date.now() + 3 * 86400e3));
    expect(ctx.mail.sent.filter((m) => m.subject === 'Did you see it?').map((m) => m.to)).toEqual(['three@ab.test']);
    expect((await o.get(`/campaigns/${follow.id}`)).status).toBe('COMPLETED');
  });

  it('turns inbound mail and chat into tickets without exposing notes', async () => {
    const o = await org();
    const { key } = await o.post('/desk/channels/inbound-key');
    const mail = (body: any, code = 200) => http().post(`/public/desk/inbound/${key}`).send(body).expect(code);
    const first = (await mail({ from: 'Cust@x.test', subject: 'Printer', text: 'Broken', messageId: 'm1' })).body;
    expect((await mail({ from: 'cust@x.test', subject: 'Printer', text: 'Broken', messageId: 'm1' })).body.duplicate).toBe(true);
    expect((await mail({ from: 'cust@x.test', subject: `Re: [${first.ticket}] Printer`, text: 'Still', messageId: 'm2' })).body).toMatchObject({ ticket: first.ticket, appended: true });
    expect((await mail({ from: 'other@x.test', subject: `[${first.ticket}] hijack`, text: 'x', messageId: 'm3' })).body.appended).toBe(false);
    await http().post('/public/desk/inbound/wrong').send({ from: 'a@b.co', subject: 's', text: 't', messageId: 'z' }).expect(404);
    expect((await o.get('/desk/settings')).inboundKeyHash).toBeUndefined();

    const ch = await o.put('/desk/channels/widget', { enabled: true });
    const start = (await http().post(`/public/desk/widget/${ch.widgetKey}`).send({ name: 'Visitor', email: 'v@x.test', message: 'Hello there' }).expect(201)).body;
    const tickets = await o.get('/desk/tickets?q=Hello');
    await o.post(`/desk/tickets/${tickets.items[0].id}/messages`, { kind: 'NOTE', body: 'secret note' });
    await o.post(`/desk/tickets/${tickets.items[0].id}/messages`, { kind: 'REPLY', body: 'Hi visitor' });
    const view = (await http().get(`/public/desk/chat/${start.token}`).expect(200)).body;
    expect(view.messages.map((m: any) => m.body)).toEqual(['Hello there', 'Hi visitor']);
    await http().post(`/public/desk/chat/${start.token}`).send({ message: 'Thanks' }).expect(200);
    await o.put('/desk/channels/widget', { enabled: false });
    await http().get(`/public/desk/widget/${ch.widgetKey}`).expect(404);
  });

  it('edits published forms with conditions, files and a spam puzzle', async () => {
    const o = await org(); const other = await org();
    const fields = [{ key: 'name', label: 'Name', type: 'text', required: true }, { key: 'kind', label: 'Kind', type: 'select', options: ['a', 'b'] },
      { key: 'why', label: 'Why', type: 'text', required: true, showIf: { key: 'kind', equals: 'b' }, page: 2 }, { key: 'cv', label: 'CV', type: 'file', page: 2 }];
    const f = await o.post('/forms', { name: 'Apply', fields });
    await o.patch(`/forms/${f.id}/status`, { status: 'PUBLISHED' });
    await o.patch(`/forms/${f.id}`, { name: 'Apply now', fields, captcha: true });
    await o.patch(`/forms/${f.id}`, { name: 'Bad', fields: [fields[2]] }, 400);
    const view = (await http().get(`/public/forms/${f.publicToken}`).expect(200)).body;
    expect(view.name).toBe('Apply now');
    const up = (await http().post(`/public/forms/${f.publicToken}/files`).attach('file', Buffer.from('%PDF-1.4 cv'), 'cv.pdf').expect(201)).body;
    let n = 0; while (!solves(view.challenge, String(n))) n++;
    const submit = (body: any, code: number) => http().post(`/public/forms/${f.publicToken}`).send(body).expect(code);
    await submit({ data: { name: 'A', kind: 'a' } }, 400); // no puzzle answer
    await submit({ data: { name: 'A', kind: 'b' }, challenge: view.challenge, solution: String(n) }, 400); // "why" now required
    await submit({ data: { name: 'A', cv: 'file.abc.def' }, challenge: view.challenge, solution: String(n) }, 400);
    await submit({ data: { name: 'A', kind: 'a', why: 'ignored', cv: up.ref }, challenge: view.challenge, solution: String(n) }, 200);
    await submit({ data: { name: 'A' }, challenge: view.challenge, solution: String(n) }, 400); // used
    const got = await o.get(`/forms/${f.id}`);
    expect(got.submissions[0].data.why).toBeUndefined();
    await http().get(`/forms/${f.id}/submissions/${got.submissions[0].id}/files/cv`).set(bearer(o.token)).expect(200);
    await http().get(`/forms/${f.id}/submissions/${got.submissions[0].id}/files/cv`).set(bearer(other.token)).expect(404);
  });

  it('waits, branches and emails the contact from a flow', async () => {
    const o = await org();
    const subject = `Welcome ${randomBytes(4).toString('hex')}`;
    const flow = await o.post('/automation/flows', { name: 'Nurture', trigger: 'crm.lead.created', conditions: [], actions: [
      { type: 'email', title: subject, message: 'Hi {{name}}', when: [{ field: 'source', op: 'equals', value: 'web' }] },
      { type: 'notify', title: 'Not web', when: [{ field: 'source', op: 'not_equals', value: 'web' }] },
      { type: 'delay', title: 'Wait', minutes: 60 },
      { type: 'notify', title: 'Follow up {{name}}' }] });
    await o.post('/crm/leads', { firstName: 'Web', lastName: 'Lead', email: 'lead@flow.test', source: 'web' });
    await outbox.processAll();
    expect(ctx.mail.sent.filter((m) => m.subject === subject).map((m) => m.to)).toEqual(['lead@flow.test']);
    let runs = await o.get(`/automation/flows/${flow.id}/runs`);
    expect(runs[0].status).toBe('PENDING');
    await raw.flowRun.updateMany({ where: { flowId: flow.id }, data: { nextAttemptAt: new Date(Date.now() - 1000) } });
    await outbox.processAll();
    runs = await o.get(`/automation/flows/${flow.id}/runs`);
    expect(runs[0].status).toBe('SUCCESS');
    expect(ctx.mail.sent.filter((m) => m.subject === subject)).toHaveLength(1);
    const titles = (await o.get('/notifications')).items.map((n: any) => n.title);
    expect(titles).toContain('Follow up Web Lead');
    expect(titles).not.toContain('Not web');
  });

  it('emails candidates and takes one answer to an offer', async () => {
    const o = await org();
    const job = await o.post('/recruit/jobs', { title: 'Engineer' });
    await o.patch(`/recruit/jobs/${job.id}`, { location: 'Pune', employmentType: 'CONTRACT' });
    const cand = await o.post('/recruit/candidates', { fullName: 'Meera N', email: 'meera@c.test' });
    expect((await o.post(`/recruit/candidates/${cand.id}/email`, { subject: 'Hello', body: 'Can we talk?' }, 200)).sent).toBe(true);
    const app = await o.post('/recruit/applications', { jobId: job.id, candidateId: cand.id });
    const offer = { designation: 'Engineer', monthlyPaise: 9_000_000, joinDate: later(30), expiresOn: later(7) };
    await o.post(`/recruit/applications/${app.id}/offer`, offer, 409);
    for (const stage of ['INTERVIEW', 'OFFER']) await o.post(`/recruit/applications/${app.id}/stage`, { stage }, 200);
    await o.post(`/recruit/applications/${app.id}/offer`, offer);
    const token = ctx.mail.sent.filter((m) => m.to === 'meera@c.test').pop()!.text.split('/offer/')[1].trim();
    expect((await http().get(`/public/offers/${token}`).expect(200)).body).toMatchObject({ monthlyPaise: 9_000_000, status: 'SENT', expired: false });
    await http().post(`/public/offers/${token}`).send({ response: 'ACCEPTED' }).expect(200);
    await http().post(`/public/offers/${token}`).send({ response: 'DECLINED' }).expect(409);
    expect((await o.get(`/recruit/applications/${app.id}/offer`)).offer.status).toBe('ACCEPTED');
  });
});
