import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

describe('CRM (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });
  const http = () => ctx.http();

  async function invite(admin: any, role: string, products = ['crm']) {
    const roles = await http().get('/admin/roles').set(bearer(admin.accessToken));
    const email = `${uniq('c')}@test.dev`;
    await http().post('/admin/invitations').set(bearer(admin.accessToken)).send({ email, roleId: roles.body.find((r: any) => r.key === role).id, products }).expect(201);
    const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
    await http().post('/auth/invitations/accept').send({ token, fullName: 'Member', password: PW }).expect(200);
    const l = await http().post('/auth/login').send({ email, password: PW, organizationId: admin.organizationId }).expect(200);
    const me = await http().get('/auth/me').set(bearer(l.body.accessToken));
    return { email, id: me.body.user.id as string, ...l.body };
  }
  const lead = (a: any, body: any = {}) => http().post('/crm/leads').set(bearer(a.accessToken)).send({ firstName: 'Anil', lastName: 'Sharma', ...body });

  describe('access control', () => {
    it('requires product access and permissions', async () => {
      const admin = await registerOrg(http);
      const noCrm = await invite(admin, 'EMPLOYEE', ['projects']);
      await http().get('/crm/leads').set(bearer(noCrm.accessToken)).expect(403);
      const support = await invite(admin, 'SUPPORT_AGENT', ['crm', 'desk']); // crm.read only
      await http().get('/crm/leads').set(bearer(support.accessToken)).expect(200);
      await lead(support).expect(403);
      await http().get('/crm/leads').expect(401);
      const sales = await invite(admin, 'SALES_EXECUTIVE');
      await lead(sales).expect(201);
      await http().post('/crm/custom-fields').set(bearer(sales.accessToken)).send({ entity: 'lead', key: 'x', label: 'X', type: 'TEXT' }).expect(403); // needs crm.admin
    });
    it('deactivated CRM subscription blocks everyone', async () => {
      const admin = await registerOrg(http);
      await http().post('/admin/products/crm/deactivate').set(bearer(admin.accessToken)).expect(201);
      await http().get('/crm/dashboard').set(bearer(admin.accessToken)).expect(403);
    });
  });

  describe('leads', () => {
    it('creates with score, validates input, soft-deletes', async () => {
      const a = await registerOrg(http);
      const r = await lead(a, { email: 'anil@x.in', phone: '9876543210', company: 'X Ltd', source: 'referral' }).expect(201);
      expect(r.body.score).toBe(70); expect(r.body.status).toBe('NEW');
      await lead(a, { email: 'not-an-email' }).expect(400);
      await lead(a, { status: 'CONVERTED' }).expect(400);
      await lead(a, { organizationId: 'x' }).expect(400);
      await http().delete(`/crm/leads/${r.body.id}`).set(bearer(a.accessToken)).expect(200);
      await http().get(`/crm/leads/${r.body.id}`).set(bearer(a.accessToken)).expect(404);
      const list = await http().get('/crm/leads').set(bearer(a.accessToken));
      expect(list.body.total).toBe(0);
    });
    it('rescoring on update; search, filter, sort, paginate', async () => {
      const a = await registerOrg(http);
      for (let i = 0; i < 5; i++) await lead(a, { firstName: `Name${i}`, lastName: 'Zed', source: i % 2 ? 'website' : 'event' }).expect(201);
      const q = await lead(a, { firstName: 'Unique', lastName: 'Person', company: 'Findme Corp' }).expect(201);
      expect((await http().get('/crm/leads?q=findme').set(bearer(a.accessToken))).body.total).toBe(1);
      expect((await http().get('/crm/leads?source=website').set(bearer(a.accessToken))).body.total).toBe(2);
      const p = await http().get('/crm/leads?pageSize=2&page=2&sort=lastName&dir=asc').set(bearer(a.accessToken));
      expect(p.body.items).toHaveLength(2); expect(p.body.total).toBe(6);
      const up = await http().patch(`/crm/leads/${q.body.id}`).set(bearer(a.accessToken)).send({ status: 'QUALIFIED', email: 'u@p.in' }).expect(200);
      expect(up.body.score).toBe(60); // company 10 + email 20 + qualified 30
      expect((await http().get('/crm/leads?status=QUALIFIED').set(bearer(a.accessToken))).body.total).toBe(1);
    });
    it('converts a lead into account + contact + deal exactly once', async () => {
      const a = await registerOrg(http);
      const l = await lead(a, { company: 'Convert Co', email: 'c@c.in' }).expect(201);
      const c = await http().post(`/crm/leads/${l.body.id}/convert`).set(bearer(a.accessToken)).send({ amountPaise: 500000 }).expect(201);
      expect(c.body.accountId && c.body.contactId && c.body.dealId).toBeTruthy();
      const deal = await http().get(`/crm/deals/${c.body.dealId}`).set(bearer(a.accessToken));
      expect(deal.body).toMatchObject({ stage: 'QUALIFICATION', amountPaise: 500000, probability: 25 });
      await http().post(`/crm/leads/${l.body.id}/convert`).set(bearer(a.accessToken)).send({}).expect(409);
      await http().patch(`/crm/leads/${l.body.id}`).set(bearer(a.accessToken)).send({ firstName: 'Z' }).expect(409);
      const ct = await http().get(`/crm/contacts?accountId=${c.body.accountId}`).set(bearer(a.accessToken));
      expect(ct.body.total).toBe(1);
    });
    it('assigns directly and round-robin; rejects non-members', async () => {
      const a = await registerOrg(http); const s1 = await invite(a, 'SALES_EXECUTIVE'); const s2 = await invite(a, 'SALES_EXECUTIVE');
      const ids: string[] = [];
      for (let i = 0; i < 4; i++) ids.push((await lead(a).expect(201)).body.id);
      await http().post('/crm/leads/assign').set(bearer(a.accessToken)).send({ leadIds: ids, ownerIds: [s1.id, s2.id] }).expect(201);
      const mine = await http().get(`/crm/leads?ownerId=${s1.id}`).set(bearer(a.accessToken));
      expect(mine.body.total).toBe(2);
      const other = await registerOrg(http);
      const otherMe = await http().get('/auth/me').set(bearer(other.accessToken));
      await http().post('/crm/leads/assign').set(bearer(a.accessToken)).send({ leadIds: ids, ownerIds: [otherMe.body.user.id] }).expect(400);
    });
  });

  describe('deals, pipeline, forecast', () => {
    it('stage workflow, outbox event on WON, closed deals locked', async () => {
      const a = await registerOrg(http);
      const acc = await http().post('/crm/accounts').set(bearer(a.accessToken)).send({ name: 'Acme' }).expect(201);
      const deal = await http().post('/crm/deals').set(bearer(a.accessToken)).send({ name: 'Big', amountPaise: 1000000, accountId: acc.body.id, stage: 'PROPOSAL' }).expect(201);
      expect(deal.body.probability).toBe(50);
      await http().post(`/crm/deals/${deal.body.id}/stage`).set(bearer(a.accessToken)).send({ stage: 'LOST' }).expect(400);
      await http().post(`/crm/deals/${deal.body.id}/stage`).set(bearer(a.accessToken)).send({ stage: 'BOGUS' }).expect(400);
      const won = await http().post(`/crm/deals/${deal.body.id}/stage`).set(bearer(a.accessToken)).send({ stage: 'WON' }).expect(201);
      expect(won.body).toMatchObject({ stage: 'WON', probability: 100 }); expect(won.body.closedAt).toBeTruthy();
      const ev = await ctx.prisma.outboxEvent.findMany({ where: { organizationId: a.organizationId, type: 'crm.deal.won' } });
      expect(ev).toHaveLength(1); expect((ev[0].payload as any).amountPaise).toBe(1000000);
      await http().post(`/crm/deals/${deal.body.id}/stage`).set(bearer(a.accessToken)).send({ stage: 'WON' }).expect(201);
      expect(await ctx.prisma.outboxEvent.count({ where: { organizationId: a.organizationId, type: 'crm.deal.won' } })).toBe(1); // not duplicated
      await http().patch(`/crm/deals/${deal.body.id}`).set(bearer(a.accessToken)).send({ name: 'x' }).expect(409);
    });
    it('pipeline totals and weighted forecast', async () => {
      const a = await registerOrg(http);
      const mk = (b: any) => http().post('/crm/deals').set(bearer(a.accessToken)).send(b).expect(201);
      await mk({ name: 'D1', amountPaise: 100000, stage: 'PROPOSAL', expectedClose: '2027-03-15' });      // 50%
      await mk({ name: 'D2', amountPaise: 200000, stage: 'NEGOTIATION', expectedClose: '2027-03-20' });   // 75%
      await mk({ name: 'D3', amountPaise: 400000 });                                                       // 10%, unscheduled
      const lost = await mk({ name: 'D4', amountPaise: 900000 });
      await http().post(`/crm/deals/${lost.body.id}/stage`).set(bearer(a.accessToken)).send({ stage: 'LOST', lostReason: 'Budget' }).expect(201);
      const p = (await http().get('/crm/pipeline').set(bearer(a.accessToken))).body;
      expect(p.find((x: any) => x.stage === 'PROPOSAL')).toMatchObject({ count: 1, amountPaise: 100000 });
      expect(p.find((x: any) => x.stage === 'LOST')).toMatchObject({ count: 1, amountPaise: 900000 });
      const f = (await http().get('/crm/forecast').set(bearer(a.accessToken))).body;
      expect(f.months.find((m: any) => m.month === '2027-03')).toMatchObject({ deals: 2, totalPaise: 300000, weightedPaise: 200000 });
      expect(f.weightedPaise).toBe(240000); expect(f.totalPaise).toBe(700000);
    });
    it('rejects references to other orgs’ records', async () => {
      const A = await registerOrg(http); const B = await registerOrg(http);
      const accA = await http().post('/crm/accounts').set(bearer(A.accessToken)).send({ name: 'A-only' }).expect(201);
      await http().post('/crm/deals').set(bearer(B.accessToken)).send({ name: 'x', accountId: accA.body.id }).expect(400);
      await http().post('/crm/contacts').set(bearer(B.accessToken)).send({ firstName: 'a', lastName: 'b', accountId: accA.body.id }).expect(400);
    });
  });

  describe('activities', () => {
    it('creates linked tasks, completes, filters overdue', async () => {
      const a = await registerOrg(http);
      const l = await lead(a).expect(201);
      const t = await http().post('/crm/activities').set(bearer(a.accessToken)).send({ type: 'TASK', subject: 'Call back', dueAt: '2020-01-01T10:00:00Z', entity: 'lead', entityId: l.body.id }).expect(201);
      await http().post('/crm/activities').set(bearer(a.accessToken)).send({ type: 'NOTE', subject: 'n', entity: 'lead' }).expect(400);
      expect((await http().get('/crm/activities?state=overdue&mine=true').set(bearer(a.accessToken))).body).toHaveLength(1);
      expect((await http().get(`/crm/leads/${l.body.id}`).set(bearer(a.accessToken))).body.activities).toHaveLength(1);
      await http().post(`/crm/activities/${t.body.id}/complete`).set(bearer(a.accessToken)).expect(201);
      await http().post(`/crm/activities/${t.body.id}/complete`).set(bearer(a.accessToken)).expect(404);
      expect((await http().get('/crm/activities?state=overdue').set(bearer(a.accessToken))).body).toHaveLength(0);
    });
  });

  describe('custom fields', () => {
    it('defines fields and enforces required/type/unknown keys', async () => {
      const a = await registerOrg(http);
      const f = await http().post('/crm/custom-fields').set(bearer(a.accessToken)).send({ entity: 'lead', key: 'budget', label: 'Budget', type: 'NUMBER', required: true }).expect(201);
      await http().post('/crm/custom-fields').set(bearer(a.accessToken)).send({ entity: 'lead', key: 'budget', label: 'B', type: 'TEXT' }).expect(409);
      await http().post('/crm/custom-fields').set(bearer(a.accessToken)).send({ entity: 'lead', key: 'Bad Key', label: 'B', type: 'TEXT' }).expect(400);
      await lead(a).expect(400);
      await lead(a, { custom: { budget: 'lots' } }).expect(400);
      await lead(a, { custom: { budget: 5, nope: 1 } }).expect(400);
      const ok = await lead(a, { custom: { budget: 50000 } }).expect(201);
      expect(ok.body.custom.budget).toBe(50000);
      await http().post('/crm/contacts').set(bearer(a.accessToken)).send({ firstName: 'a', lastName: 'b' }).expect(201); // other entity unaffected
      await http().delete(`/crm/custom-fields/${f.body.id}`).set(bearer(a.accessToken)).expect(200);
    });
  });

  describe('import / export', () => {
    it('imports valid rows, reports invalid ones, exports safely', async () => {
      const a = await registerOrg(http);
      const csv = 'firstName,lastName,email,company,source\nRiya,Das,riya@x.in,"Das, & Sons",website\n,Missing,,,\nBad,Mail,nope,,\n=cmd,Inject,i@x.in,,referral\n';
      const r = await http().post('/crm/leads/import').set(bearer(a.accessToken)).send({ csv }).expect(201);
      expect(r.body).toMatchObject({ imported: 2, rejected: 2 });
      expect(r.body.errors.map((e: any) => e.row)).toEqual([3, 4]);
      await http().post('/crm/leads/import').set(bearer(a.accessToken)).send({ csv: 'a,b\n1,2' }).expect(400);
      const out = await http().get('/crm/leads/export').set(bearer(a.accessToken)).expect(200);
      expect(out.headers['content-type']).toContain('text/csv');
      expect(out.text).toContain('"Das, & Sons"'); expect(out.text).toContain("'=cmd");
    });
  });

  describe('dashboard', () => {
    it('reports real aggregates', async () => {
      const a = await registerOrg(http);
      const l1 = await lead(a, { source: 'website' }).expect(201); await lead(a, { source: 'website' }).expect(201);
      await http().post(`/crm/leads/${l1.body.id}/convert`).set(bearer(a.accessToken)).send({ amountPaise: 100 }).expect(201);
      const d = (await http().get('/crm/dashboard').set(bearer(a.accessToken)).expect(200)).body;
      expect(d).toMatchObject({ leads: 2, contacts: 1, openDeals: 1, openPipelinePaise: 100, conversionRatePct: 50 });
      expect(d.leadsBySource).toEqual([{ source: 'website', count: 2 }]);
    });
  });

  describe('tenant isolation', () => {
    it('org B can not read, change or delete org A records in any entity', async () => {
      const A = await registerOrg(http); const B = await registerOrg(http);
      const l = (await lead(A).expect(201)).body;
      const c = (await http().post('/crm/contacts').set(bearer(A.accessToken)).send({ firstName: 'a', lastName: 'b' })).body;
      const ac = (await http().post('/crm/accounts').set(bearer(A.accessToken)).send({ name: 'n' })).body;
      const dl = (await http().post('/crm/deals').set(bearer(A.accessToken)).send({ name: 'n' })).body;
      for (const [path, rec] of [['leads', l], ['contacts', c], ['accounts', ac], ['deals', dl]] as const) {
        await http().get(`/crm/${path}/${rec.id}`).set(bearer(B.accessToken)).expect(404);
        await http().patch(`/crm/${path}/${rec.id}`).set(bearer(B.accessToken)).send({}).expect(404);
        await http().delete(`/crm/${path}/${rec.id}`).set(bearer(B.accessToken)).expect(404);
        expect((await http().get(`/crm/${path}`).set(bearer(B.accessToken))).body.total).toBe(0);
        expect((await http().get(`/crm/${path}`).set(bearer(A.accessToken))).body.total).toBe(1);
      }
      await http().post(`/crm/leads/${l.id}/convert`).set(bearer(B.accessToken)).send({}).expect(404);
      await http().post(`/crm/deals/${dl.id}/stage`).set(bearer(B.accessToken)).send({ stage: 'WON' }).expect(404);
      await http().post('/crm/activities').set(bearer(B.accessToken)).send({ type: 'NOTE', subject: 's', entity: 'lead', entityId: l.id }).expect(400);
      expect((await http().get('/crm/dashboard').set(bearer(B.accessToken))).body.leads).toBe(0);
      expect((await http().get('/crm/leads/export').set(bearer(B.accessToken))).text).not.toContain('Anil');
    });
  });
});
