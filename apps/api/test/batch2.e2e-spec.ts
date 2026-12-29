import { bearer, createApp, registerOrg, uniq } from './helpers';
import { FlowService } from '../src/automation/flow';
import { OutboxService } from '../src/integration/outbox.service';

describe('Pipelines, quote versions, year-end close, flow approvals (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });

  const client = (token: string) => {
    const call = (method: 'post' | 'get' | 'patch' | 'put', ok: number) => async (url: string, body?: object, code = ok) =>
      (await ctx.http()[method](url).set(bearer(token)).send(body).expect(code)).body;
    return { post: call('post', 201), get: call('get', 200), patch: call('patch', 200), put: call('put', 200) };
  };
  const org = async () => { const a = await registerOrg(() => ctx.http()); return { ...a, ...client(a.accessToken) }; };

  it('runs a deal through its own pipeline', async () => {
    const o = await org();
    const p = await o.post('/crm/pipelines', { name: 'Partners', stages: [{ name: 'Intro call', probability: 15 }, { name: 'Contract', probability: 70 }] });
    const deal = await o.post('/crm/deals', { name: 'Reseller', pipelineId: p.id, amountPaise: 100000 });
    expect(deal).toMatchObject({ stage: 'INTRO_CALL', probability: 15 });
    await o.post('/crm/deals', { name: 'Wrong', pipelineId: p.id, stage: 'PROPOSAL' }, 400);
    await o.post(`/crm/deals/${deal.id}/stage`, { stage: 'PROPOSAL' }, 400);
    expect((await o.post(`/crm/deals/${deal.id}/stage`, { stage: 'CONTRACT' })).probability).toBe(70);
    expect((await o.get(`/crm/pipeline?pipelineId=${p.id}`)).find((s: any) => s.stage === 'CONTRACT').count).toBe(1);
    expect((await o.get('/crm/deals?pipelineId=default')).items).toHaveLength(0);
    await o.patch(`/crm/pipelines/${p.id}`, { name: 'Partners', stages: [{ name: 'Intro call', probability: 15 }] }, 409);
    await ctx.http().delete(`/crm/pipelines/${p.id}`).set(bearer(o.accessToken)).expect(409);
    const other = await org();
    await other.post('/crm/deals', { name: 'Theirs', pipelineId: p.id }, 400);
  });

  it('revises a sent quote and stops the old one being accepted', async () => {
    const o = await org();
    await ctx.prisma.organization.update({ where: { id: o.organizationId }, data: { stateCode: '27' } });
    const deal = await o.post('/crm/deals', { name: 'Chairs' });
    const validUntil = new Date(Date.now() + 10 * 86400e3).toISOString().slice(0, 10);
    const q = await o.post('/crm/quotes', { dealId: deal.id, title: 'Chairs', validUntil, lines: [{ description: 'Chair', quantity: 2, ratePaise: 500000, gstRate: 18 }] });
    await o.post(`/crm/quotes/${q.id}/revise`, {}, 400);
    await o.post(`/crm/quotes/${q.id}/send`);
    const v2 = await o.post(`/crm/quotes/${q.id}/revise`);
    expect(v2).toMatchObject({ number: `${q.number}-v2`, version: 2, status: 'DRAFT', rootId: q.id });
    await o.post(`/crm/quotes/${q.id}/accept`, {}, 400);
    await o.post(`/crm/quotes/${q.id}/revise`, {}, 400);
    await o.post(`/crm/quotes/${v2.id}/send`);
    expect((await o.post(`/crm/quotes/${v2.id}/revise`)).number).toBe(`${q.number}-v3`);
  });

  it('closes a year into retained earnings without changing profit and loss', async () => {
    const o = await org();
    const accounts = await o.get('/books/accounts');
    const list = accounts.items ?? accounts;
    const by = (type: string) => list.find((a: any) => a.type === type).id;
    const cash = list.find((a: any) => a.code === '1000').id;
    await o.post('/books/journal', { date: '2025-06-01', memo: 'Sale', lines: [{ accountId: cash, debitPaise: 90000 }, { accountId: by('INCOME'), creditPaise: 90000 }] });
    await o.post('/books/journal', { date: '2025-07-01', memo: 'Cost', lines: [{ accountId: by('EXPENSE'), debitPaise: 30000 }, { accountId: cash, creditPaise: 30000 }] });
    const closed = await o.post('/books/year-close', { yearEnd: '2026-03-31' });
    expect(closed.profitPaise).toBe(60000);
    await o.post('/books/year-close', { yearEnd: '2026-03-31' }, 409);
    await o.post(`/books/journal/${closed.entryId}/reverse`, {}, 400);
    expect((await o.get('/books/reports/profit-loss?from=2025-04-01&to=2026-03-31')).netProfitPaise).toBe(60000);
    const bs = await o.get('/books/reports/balance-sheet');
    expect(bs.currentEarningsPaise).toBe(0);
    expect(bs.equity.find((e: any) => e.name === 'Retained earnings').amountPaise).toBe(60000);
    expect(bs.balanced).toBe(true);
  });

  it('pauses a flow until the chosen approver decides', async () => {
    const o = await org();
    const flow = await o.post('/automation/flows', { name: 'Check leads', trigger: 'crm.lead.created', conditions: [], actions: [{ type: 'approval', title: 'Follow up this lead?' }, { type: 'notify', title: 'Approved lead' }] });
    const run = async () => {
      await o.post('/crm/leads', { firstName: 'Nia', lastName: uniq('L') });
      while (await ctx.app.get(OutboxService).processAll());
      await ctx.app.get(FlowService).runPending();
    };
    const sent = () => ctx.prisma.notification.count({ where: { organizationId: o.organizationId, title: 'Approved lead' } });
    await run();
    const [first] = await o.get('/automation/approvals');
    expect(first.title).toBe('Follow up this lead?');
    expect(await sent()).toBe(0);
    const stranger = await org();
    await stranger.post(`/automation/approvals/${first.id}/approve`, {}, 404);
    await o.post(`/automation/approvals/${first.id}/approve`);
    await o.post(`/automation/approvals/${first.id}/approve`, {}, 404);
    await ctx.app.get(FlowService).runPending();
    expect(await sent()).toBe(1);
    await run();
    const [second] = await o.get('/automation/approvals');
    await o.post(`/automation/approvals/${second.id}/reject`);
    await ctx.app.get(FlowService).runPending();
    expect(await sent()).toBe(1);
    const runs = await o.get(`/automation/flows/${flow.id}/runs`);
    expect(runs.map((r: any) => r.status).sort()).toEqual(['REJECTED', 'SUCCESS']);
  });
});
