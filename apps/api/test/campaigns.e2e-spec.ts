import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

describe('Campaigns (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });
  const http = () => ctx.http();

  const mkCampaign = (a: any, body: any = {}) => http().post('/campaigns').set(bearer(a.accessToken)).send({
    name: 'Spring Launch', subject: 'New arrivals', fromName: 'GM', fromEmail: 'noreply@test.dev', ...body
  });
  const mkTemplate = (a: any, body: any = {}) => http().post('/campaigns/templates').set(bearer(a.accessToken)).send({
    name: 'Welcome', subject: 'Welcome {{name}}', htmlBody: '<p>Hello {{name}}</p>', ...body
  });
  const mkSegment = (a: any, body: any = {}) => http().post('/campaigns/segments').set(bearer(a.accessToken)).send({
    name: 'Engaged', conditions: [{ field: 'firstName', operator: 'equals', value: 'Web' }], ...body
  });

  async function invite(admin: any, role: string, products: string[]) {
    const roles = await http().get('/admin/roles').set(bearer(admin.accessToken));
    const email = `${uniq('c')}@test.dev`;
    await http().post('/admin/invitations').set(bearer(admin.accessToken)).send({ email, roleId: roles.body.find((r: any) => r.key === role).id, products }).expect(201);
    const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
    await http().post('/auth/invitations/accept').send({ token, fullName: 'Member', password: PW }).expect(200);
    const l = await http().post('/auth/login').send({ email, password: PW, organizationId: admin.organizationId }).expect(200);
    const me = await http().get('/auth/me').set(bearer(l.body.accessToken));
    return { email, id: me.body.user.id as string, ...l.body };
  }

  describe('access control', () => {
    it('requires campaigns product access and permissions', async () => {
      const admin = await registerOrg(http);
      const employee = await invite(admin, 'EMPLOYEE', ['projects']); // no campaigns access
      await http().get('/campaigns').set(bearer(employee.accessToken)).expect(403);
      await mkCampaign(employee).expect(403);
      await http().get('/campaigns').expect(401);

      const sales = await invite(admin, 'SALES_EXECUTIVE', ['campaigns']); // campaigns.read + write
      await mkCampaign(sales).expect(201);
    });

    it('deactivated campaigns subscription blocks access', async () => {
      const admin = await registerOrg(http);
      await http().post('/admin/products/campaigns/deactivate').set(bearer(admin.accessToken)).expect(201);
      await http().get('/campaigns').set(bearer(admin.accessToken)).expect(403);
    });
  });

  describe('campaigns', () => {
    it('creates, lists, gets, updates, soft-deletes a campaign', async () => {
      const a = await registerOrg(http);
      const t = await mkTemplate(a).expect(201);
      const seg = await mkSegment(a).expect(201);
      const r = await mkCampaign(a, { templateId: t.body.id, segmentId: seg.body.id }).expect(201);
      expect(r.body.name).toBe('Spring Launch'); expect(r.body.status).toBe('DRAFT');

      const list = await http().get('/campaigns').set(bearer(a.accessToken));
      expect(list.body.total).toBe(1);

      const got = await http().get(`/campaigns/${r.body.id}`).set(bearer(a.accessToken));
      expect(got.body.template.name).toBe('Welcome');

      const upd = await http().patch(`/campaigns/${r.body.id}`).set(bearer(a.accessToken)).send({ name: 'Spring Launch v2', status: 'SCHEDULED' }).expect(200);
      expect(upd.body.name).toBe('Spring Launch v2'); expect(upd.body.status).toBe('SCHEDULED');

      // completed/cancelled cannot be edited
      await http().patch(`/campaigns/${r.body.id}`).set(bearer(a.accessToken)).send({ status: 'COMPLETED' }).expect(200);
      await http().patch(`/campaigns/${r.body.id}`).set(bearer(a.accessToken)).send({ name: 'x' }).expect(409);

      await http().delete(`/campaigns/${r.body.id}`).set(bearer(a.accessToken)).expect(200);
      await http().get(`/campaigns/${r.body.id}`).set(bearer(a.accessToken)).expect(404);
      const list2 = await http().get('/campaigns').set(bearer(a.accessToken));
      expect(list2.body.total).toBe(0);
    });

    it('validates input and rejects unknown template/segment', async () => {
      const a = await registerOrg(http);
      await mkCampaign(a, { templateId: '00000000-0000-0000-0000-000000000000' }).expect(400);
      await mkCampaign(a, { segmentId: '00000000-0000-0000-0000-000000000000' }).expect(400);
      await http().post('/campaigns').set(bearer(a.accessToken)).send({ subject: 'x', fromName: 'n', fromEmail: 'bad' }).expect(400);
    });

    it('search, status filter and pagination', async () => {
      const a = await registerOrg(http);
      await mkCampaign(a, { name: 'Alpha Campaign', status: 'DRAFT' }).expect(201);
      await mkCampaign(a, { name: 'Beta Campaign', status: 'COMPLETED' }).expect(201);
      await mkCampaign(a, { name: 'Gamma Draft', status: 'DRAFT' }).expect(201);
      expect((await http().get('/campaigns?q=beta').set(bearer(a.accessToken))).body.total).toBe(1);
      expect((await http().get('/campaigns?status=DRAFT').set(bearer(a.accessToken))).body.total).toBe(2);
      const p = await http().get('/campaigns?pageSize=2&page=2').set(bearer(a.accessToken));
      expect(p.body.items).toHaveLength(1); expect(p.body.total).toBe(3);
    });
  });

  describe('templates', () => {
    it('CRUD with single default template', async () => {
      const a = await registerOrg(http);
      await mkTemplate(a, { isDefault: true }).expect(201);
      await mkTemplate(a, { name: 'Second', isDefault: true }).expect(201);
      const list = await http().get('/campaigns/templates').set(bearer(a.accessToken));
      expect(list.body.total).toBe(2);
      const defaults = list.body.items.filter((t: any) => t.isDefault);
      expect(defaults).toHaveLength(1); // only one default at a time
      const t1Id = list.body.items.find((t: any) => !t.isDefault).id;

      // template used by campaign cannot be deleted
      await mkCampaign(a, { templateId: t1Id }).expect(201);
      await http().delete(`/campaigns/templates/${t1Id}`).set(bearer(a.accessToken)).expect(409);
      // unused template can be deleted
      await http().delete(`/campaigns/templates/${list.body.items.find((t: any) => t.isDefault).id}`).set(bearer(a.accessToken)).expect(200);
    });
  });

  describe('segments', () => {
    it('creates and refreshes members from CRM contacts', async () => {
      const a = await registerOrg(http);
      // create CRM contacts
      await http().post('/crm/contacts').set(bearer(a.accessToken)).send({ firstName: 'Web', lastName: 'One', email: 'w1@x.in' }).expect(201);
      await http().post('/crm/contacts').set(bearer(a.accessToken)).send({ firstName: 'Event', lastName: 'Two', email: 'e2@x.in' }).expect(201);
      await http().post('/crm/contacts').set(bearer(a.accessToken)).send({ firstName: 'Web', lastName: 'Three', email: 'w3@x.in' }).expect(201);

      const seg = await mkSegment(a).expect(201);
      expect(seg.body.members).toBe(2);

      // refresh after adding another matching contact
      await http().post('/crm/contacts').set(bearer(a.accessToken)).send({ firstName: 'Web', lastName: 'Four', email: 'w4@x.in' }).expect(201);
      const ref = await http().post(`/campaigns/segments/${seg.body.id}/refresh`).set(bearer(a.accessToken)).expect(201);
      expect(ref.body.count).toBe(3);
    });
  });

  describe('send & tracking', () => {
    it('sends a campaign to segment members and records events', async () => {
      const a = await registerOrg(http);
      const c1 = await http().post('/crm/contacts').set(bearer(a.accessToken)).send({ firstName: 'Web', lastName: 'One', email: 'r1@x.in' }).expect(201);
      const c2 = await http().post('/crm/contacts').set(bearer(a.accessToken)).send({ firstName: 'Web', lastName: 'Two', email: 'r2@x.in' }).expect(201);
      // contact without email should be skipped
      await http().post('/crm/contacts').set(bearer(a.accessToken)).send({ firstName: 'Web', lastName: 'NoMail' }).expect(201);

      const seg = await mkSegment(a).expect(201);
      expect(seg.body.members).toBe(3);
      const camp = await mkCampaign(a, { segmentId: seg.body.id }).expect(201);

      const sent = await http().post(`/campaigns/${camp.body.id}/send`).set(bearer(a.accessToken)).send({}).expect(201);
      expect(sent.body.recipients).toBe(2);

      const got = await http().get(`/campaigns/${camp.body.id}`).set(bearer(a.accessToken));
      expect(got.body.status).toBe('COMPLETED');
      expect(got.body.sentCount).toBe(2);
      const sentEvent = got.body.events.find((e: any) => e.type === 'SENT');
      expect(sentEvent._count.id).toBe(2);

      // tracking beacon
      await http().post('/campaigns/events/track').set(bearer(a.accessToken)).send({ campaignId: camp.body.id, type: 'OPENED' }).expect(201);
    });

    it('sends to explicit contactIds', async () => {
      const a = await registerOrg(http);
      const c1 = await http().post('/crm/contacts').set(bearer(a.accessToken)).send({ firstName: 'X', lastName: 'Y', email: 'xy@x.in' }).expect(201);
      const camp = await mkCampaign(a).expect(201);
      const sent = await http().post(`/campaigns/${camp.body.id}/send`).set(bearer(a.accessToken)).send({ contactIds: [c1.body.id] }).expect(201);
      expect(sent.body.recipients).toBe(1);
    });

    it('rejects send for completed campaign and segment without members', async () => {
      const a = await registerOrg(http);
      const c1 = await http().post('/crm/contacts').set(bearer(a.accessToken)).send({ firstName: 'X', lastName: 'Y', email: 'xy@x.in' }).expect(201);
      const camp = await mkCampaign(a).expect(201);
      await http().post(`/campaigns/${camp.body.id}/send`).set(bearer(a.accessToken)).send({}).expect(400); // no segment/contacts
      // complete it, then resend should be rejected
      await http().patch(`/campaigns/${camp.body.id}`).set(bearer(a.accessToken)).send({ status: 'COMPLETED' }).expect(200);
      await http().post(`/campaigns/${camp.body.id}/send`).set(bearer(a.accessToken)).send({ contactIds: [c1.body.id] }).expect(409);
    });
  });

  describe('analytics', () => {
    it('returns aggregate campaign metrics', async () => {
      const a = await registerOrg(http);
      const c1 = await mkCampaign(a, { name: 'Sent One', status: 'COMPLETED' }).expect(201);
      const c2 = await mkCampaign(a, { name: 'Sent Two', status: 'COMPLETED' }).expect(201);
      await ctx.prisma.campaignCampaign.update({ where: { id: c1.body.id }, data: { sentCount: 100, openCount: 20, clickCount: 5 } });
      await ctx.prisma.campaignCampaign.update({ where: { id: c2.body.id }, data: { sentCount: 50, openCount: 10, clickCount: 2 } });
      const an = await http().get('/campaigns/analytics').set(bearer(a.accessToken));
      expect(an.body.campaigns).toBe(2);
      expect(an.body.totalSent).toBe(150);
      expect(an.body.openRate).toBe(20); // 30/150
      expect(an.body.clickRate).toBeCloseTo(4.67, 1);
    });
  });

  describe('tenant isolation', () => {
    it('cannot see or touch another org campaigns', async () => {
      const a = await registerOrg(http);
      const b = await registerOrg(http);
      const camp = await mkCampaign(a).expect(201);
      await http().get(`/campaigns/${camp.body.id}`).set(bearer(b.accessToken)).expect(404);
      await http().delete(`/campaigns/${camp.body.id}`).set(bearer(b.accessToken)).expect(404);
      const list = await http().get('/campaigns').set(bearer(b.accessToken));
      expect(list.body.total).toBe(0);
    });
  });
});
