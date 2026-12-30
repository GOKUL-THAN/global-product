import { PrismaClient } from '@prisma/client';
import { OutboxService } from '../src/integration/outbox.service';
import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

const PDF = Buffer.from('%PDF-1.4 receipt');
const today = new Date().toISOString().slice(0, 10);
const binary = (res: any, cb: any) => { const c: Buffer[] = []; res.on('data', (x: Buffer) => c.push(x)); res.on('end', () => cb(null, Buffer.concat(c))); };

describe('Expense, Recruit, Payroll, Forms and cross-product workflows (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>; let outbox: OutboxService;
  const raw = new PrismaClient();
  beforeAll(async () => { ctx = await createApp(); outbox = ctx.app.get(OutboxService); });
  afterAll(async () => { await ctx.app.close(); await raw.$disconnect(); });
  const http = () => ctx.http();

  const client = (token: string, orgId: string, id?: string) => ({
    token, orgId, id: id!,
    post: async (url: string, body: any = {}, code = 201) => (await http().post(url).set(bearer(token)).send(body).expect(code)).body,
    patch: async (url: string, body: any, code = 200) => (await http().patch(url).set(bearer(token)).send(body).expect(code)).body,
    get: async (url: string, code = 200) => (await http().get(url).set(bearer(token)).expect(code)).body,
    file: (url: string, content = PDF, name = 'r.pdf') => http().post(url).set(bearer(token)).attach('file', content, name),
  });
  type C = ReturnType<typeof client>;
  async function org() {
    const a = await registerOrg(http);
    const me = (await http().get('/auth/me').set(bearer(a.accessToken))).body;
    return client(a.accessToken, a.organizationId, me.user.id);
  }
  async function member(owner: C, role: string, products: string[]) {
    const roles = await owner.get('/admin/roles');
    const email = `${uniq('p')}@test.dev`;
    await owner.post('/admin/invitations', { email, roleId: roles.find((r: any) => r.key === role).id, products });
    const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
    await http().post('/auth/invitations/accept').send({ token, fullName: `${role} user`, password: PW }).expect(200);
    const l = await http().post('/auth/login').send({ email, password: PW, organizationId: owner.orgId }).expect(200);
    const me = (await http().get('/auth/me').set(bearer(l.body.accessToken))).body;
    return client(l.body.accessToken, owner.orgId, me.user.id);
  }
  const balance = async (o: C, code: string) => {
    const tb = await o.get('/books/reports/trial-balance');
    expect(tb.balanced).toBe(true);
    const r = tb.rows.find((x: any) => x.code === code);
    return r ? r.debitPaise - r.creditPaise : 0;
  };
  const bankAccount = async (o: C) => (await o.get('/books/accounts')).find((a: any) => a.code === '1010').id;

  describe('Expense → Projects → Books', () => {
    it('claim is submitted, approved by the project manager, posted to Books once and reimbursed once', async () => {
      const owner = await org();
      const manager = await member(owner, 'MANAGER', ['expense', 'projects']);
      const staff = await member(owner, 'EMPLOYEE', ['expense', 'projects']);
      const outsider = await member(owner, 'EMPLOYEE', ['expense']);
      const project = await owner.post('/projects', { name: 'Rollout' });
      await owner.post(`/projects/${project.id}/members`, { userId: manager.id, role: 'MANAGER' });
      await owner.post(`/projects/${project.id}/members`, { userId: staff.id });

      await outsider.post('/expense/claims', { title: 'Not my project', projectId: project.id }, 400);
      const claim = await staff.post('/expense/claims', { title: 'Site visit', projectId: project.id });
      await staff.post(`/expense/claims/${claim.id}/submit`, {}, 400); // nothing on it yet
      await staff.post(`/expense/claims/${claim.id}/lines`, { date: today, category: 'TRAVEL', description: 'Cab', amountPaise: 45050 });
      const full = await staff.post(`/expense/claims/${claim.id}/lines`, { date: today, category: 'MEALS', description: 'Lunch', amountPaise: 30000 });
      expect(full.totalPaise).toBe(75050);
      const line = full.lines[0].id;
      await staff.file(`/expense/claims/${claim.id}/lines/${line}/receipt`).expect(201);

      // privacy
      await outsider.get(`/expense/claims/${claim.id}`, 404);
      await outsider.get(`/expense/claims/${claim.id}/lines/${line}/receipt`, 404);
      await outsider.get('/expense/claims?scope=all', 403);

      await staff.post(`/expense/claims/${claim.id}/submit`, {}, 200);
      expect((await manager.get('/notifications')).items[0].link).toBe(`/expense/claims/${claim.id}`);
      expect((await manager.get('/expense/claims?scope=approvals')).total).toBe(1);
      expect((await outsider.get('/expense/claims?scope=approvals')).total).toBe(0);
      await staff.post(`/expense/claims/${claim.id}/lines`, { date: today, category: 'OTHER', description: 'late', amountPaise: 1 }, 409);
      await expect(raw.expLine.updateMany({ where: { claimId: claim.id }, data: { amountPaise: 1n } })).rejects.toThrow(/submitted expense claim/);
      await staff.post(`/expense/claims/${claim.id}/decision`, { action: 'approve' }, 403);
      const dl = await http().get(`/expense/claims/${claim.id}/lines/${line}/receipt`).set(bearer(manager.token)).buffer(true).parse(binary).expect(200);
      expect(dl.body.equals(PDF)).toBe(true);

      await manager.post(`/expense/claims/${claim.id}/decision`, { action: 'approve' }, 200);
      await manager.post(`/expense/claims/${claim.id}/decision`, { action: 'approve' }, 409);
      const bank = await bankAccount(owner);
      await owner.post(`/expense/claims/${claim.id}/reimburse`, { paidFromId: bank, date: today }, 409); // not yet in Books
      await outbox.processAll(); await outbox.processAll();
      expect(await balance(owner, '5500')).toBe(75050);
      expect(await balance(owner, '2310')).toBe(-75050);

      await manager.post(`/expense/claims/${claim.id}/reimburse`, { paidFromId: bank, date: today }, 403);
      await owner.post(`/expense/claims/${claim.id}/reimburse`, { paidFromId: bank, date: today, reference: 'UTR1' }, 200);
      await owner.post(`/expense/claims/${claim.id}/reimburse`, { paidFromId: bank, date: today }, 409);
      expect(await balance(owner, '2310')).toBe(0);
      expect(await balance(owner, '1010')).toBe(-75050);
      expect((await owner.get(`/projects/${project.id}/summary`)).expensesPaise).toBe(75050);

      const other = await org();
      await other.get(`/expense/claims/${claim.id}`, 404);
    });

    it('a rejected claim can be corrected and resubmitted; nobody approves their own', async () => {
      const owner = await org();
      const mgr = await member(owner, 'MANAGER', ['expense', 'projects']);
      const project = await owner.post('/projects', { name: 'Audit' });
      await owner.post(`/projects/${project.id}/members`, { userId: mgr.id, role: 'MANAGER' });
      const c = await mgr.post('/expense/claims', { title: 'Mine', projectId: project.id });
      await mgr.post(`/expense/claims/${c.id}/lines`, { date: today, category: 'OTHER', description: 'x', amountPaise: 100 });
      await mgr.post(`/expense/claims/${c.id}/submit`, {}, 200);
      await mgr.post(`/expense/claims/${c.id}/decision`, { action: 'approve' }, 403);
      await owner.post(`/expense/claims/${c.id}/decision`, { action: 'reject' }, 400);
      await owner.post(`/expense/claims/${c.id}/decision`, { action: 'reject', note: 'no receipt' }, 200);
      await mgr.post(`/expense/claims/${c.id}/lines`, { date: today, category: 'OTHER', description: 'y', amountPaise: 100 });
      expect((await mgr.post(`/expense/claims/${c.id}/submit`, {}, 200)).status).toBe('SUBMITTED');
    });
  });

  describe('Recruit → People', () => {
    it('moves a candidate through the pipeline and creates exactly one employee on hire', async () => {
      const owner = await org();
      const recruiter = await member(owner, 'MANAGER', ['recruit']); // no People access
      const job = await owner.post('/recruit/jobs', { title: 'Accountant', openings: 1 });
      expect(job.code).toBe('JOB-00001');
      const email = `${uniq('cand')}@test.dev`;
      const cand = await owner.post('/recruit/candidates', { fullName: 'Meera Nair', email });
      await owner.post('/recruit/candidates', { fullName: 'Dup', email: email.toUpperCase() }, 409);
      await owner.file(`/recruit/candidates/${cand.id}/resume`).expect(201);
      const app = await owner.post('/recruit/applications', { jobId: job.id, candidateId: cand.id });
      await owner.post('/recruit/applications', { jobId: job.id, candidateId: cand.id }, 409);
      await owner.post(`/recruit/applications/${app.id}/hire`, { joinDate: today }, 409); // not at offer stage
      await owner.post(`/recruit/applications/${app.id}/stage`, { stage: 'OFFER' }, 409); // cannot skip the interview
      await owner.post(`/recruit/applications/${app.id}/stage`, { stage: 'INTERVIEW' }, 200);
      const withInterview = await owner.post(`/recruit/applications/${app.id}/interviews`, { at: new Date().toISOString(), interviewerId: recruiter.id });
      expect((await recruiter.get('/notifications')).items[0].title).toMatch(/interview/);
      await recruiter.post(`/recruit/interviews/${withInterview.interviews[0].id}/feedback`, { status: 'DONE', rating: 5, recommendation: 'HIRE' }, 200);
      await recruiter.post(`/recruit/applications/${app.id}/stage`, { stage: 'OFFER', offeredMonthlyPaise: 5000000 }, 403);
      await owner.post(`/recruit/applications/${app.id}/stage`, { stage: 'OFFER', offeredMonthlyPaise: 5000000 }, 200);
      expect((await recruiter.get(`/recruit/applications/${app.id}`)).offeredMonthlyPaise).toBeNull();
      await recruiter.post(`/recruit/applications/${app.id}/hire`, { joinDate: today }, 403);

      const hired = await owner.post(`/recruit/applications/${app.id}/hire`, { joinDate: today }, 200);
      expect(hired.stage).toBe('HIRED');
      const emp = await owner.get(`/people/employees/${hired.employeeId}`);
      expect(emp).toMatchObject({ fullName: 'Meera Nair', email, designation: 'Accountant', monthlyGrossPaise: 5000000 });
      await owner.post(`/recruit/applications/${app.id}/hire`, { joinDate: today }, 409);
      expect((await owner.get('/people/employees')).total).toBe(1);
      expect((await owner.get('/recruit/jobs'))[0]).toMatchObject({ status: 'CLOSED', hired: 1 });
      expect((await owner.get('/recruit/report'))).toMatchObject({ hires: 1, openJobs: 0 });
      const other = await org();
      await other.get(`/recruit/applications/${app.id}`, 404);
      await other.get(`/recruit/candidates/${cand.id}/resume`, 404);
    });
  });

  describe('Payroll components → Books', () => {
    it('applies configured earnings and deductions, keeps the journal balanced and owes deductions separately', async () => {
      const o = await org();
      await o.post('/people/payroll/components', { code: 'PF', name: 'Provident fund', kind: 'DEDUCTION', calc: 'PERCENT_BASIC', value: 1200 }, 400); // needs BASIC
      await o.post('/people/payroll/components', { code: 'BASIC', name: 'Basic', kind: 'EARNING', calc: 'PERCENT_GROSS', value: 5000 });
      await o.post('/people/payroll/components', { code: 'PF', name: 'Provident fund', kind: 'DEDUCTION', calc: 'PERCENT_BASIC', value: 1200, wageCeilingPaise: 1500000 });
      await o.post('/people/payroll/components', { code: 'PT', name: 'Professional tax', kind: 'DEDUCTION', calc: 'FIXED', value: 20000 });
      await o.post('/people/payroll/components', { code: 'BIG', name: 'Too much', kind: 'DEDUCTION', calc: 'PERCENT_GROSS', value: 10001 }, 400);
      await o.post('/people/employees', { fullName: 'Ravi', email: `${uniq('e')}@test.dev`, joinDate: '2020-01-01', monthlyGrossPaise: 4000000 });
      const d = new Date(); const month = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
      const run = await o.post('/people/payroll', { month });
      // basic 20,000.00 capped at 15,000.00 for PF at 12% = 1,800.00, plus 200.00
      expect(run).toMatchObject({ totalGrossPaise: 4000000, totalDeductionsPaise: 200000, totalNetPaise: 3800000 });
      const slip = (await o.get(`/people/payroll/${run.id}`)).payslips[0];
      expect(slip.lines.map((l: any) => [l.code, l.amountPaise])).toEqual([['BASIC', 2000000], ['OTHER', 2000000], ['PF', 180000], ['PT', 20000]]);
      await o.post(`/people/payroll/${run.id}/finalize`);
      await outbox.processAll();
      expect(await balance(o, '5250')).toBe(4000000);
      expect(await balance(o, '2300')).toBe(-3800000);
      expect(await balance(o, '2320')).toBe(-200000);
    });
  });

  describe('Forms → CRM', () => {
    const fields = [
      { key: 'name', label: 'Name', type: 'text', required: true, leadField: 'fullName' },
      { key: 'email', label: 'Email', type: 'email', required: true, leadField: 'email' },
      { key: 'plan', label: 'Plan', type: 'select', options: ['Basic', 'Pro'] },
    ];
    it('a public submission becomes one scored lead; drafts, closed forms and bad input are refused', async () => {
      const o = await org();
      const form = await o.post('/forms', { name: 'Contact us', fields, createLead: true });
      const url = `/public/forms/${form.publicToken}`;
      await http().get(url).expect(404); // draft
      await o.patch(`/forms/${form.id}/status`, { status: 'PUBLISHED' });
      const view = (await http().get(url).expect(200)).body;
      expect(JSON.stringify(view)).not.toContain('leadField');
      const send = (data: any) => http().post(url).send({ data });
      await send({ name: 'A' }).expect(400);
      await send({ name: 'A', email: 'nope' }).expect(400);
      await send({ name: 'A', email: 'a@b.co', plan: 'Gold' }).expect(400);
      await send({ name: 'A', email: 'a@b.co', admin: true }).expect(400);
      await send({ name: 'Kiran Kumar Rao', email: 'Kiran@Example.test', plan: 'Pro' }).expect(200);
      await outbox.processAll(); await outbox.processAll();
      const leads = await o.get('/crm/leads');
      expect(leads.total).toBe(1);
      expect(leads.items[0]).toMatchObject({ firstName: 'Kiran Kumar', lastName: 'Rao', email: 'kiran@example.test', source: 'Form: Contact us', ownerId: o.id });
      expect((await o.get(`/forms/${form.id}`)).submissions[0].leadId).toBe(leads.items[0].id);
      await o.patch(`/forms/${form.id}/status`, { status: 'CLOSED' });
      await send({ name: 'B', email: 'b@b.co' }).expect(404);
      const other = await org();
      await other.get(`/forms/${form.id}`, 404);
    });
    it('only people with CRM write access can make a lead-capture form', async () => {
      const o = await org();
      const writer = await member(o, 'HR_MANAGER', ['forms']);
      await writer.post('/forms', { name: 'x form', fields }, 403);
    });
  });

  describe('CRM ↔ Desk and Campaigns consent', () => {
    it('shows a contact their tickets to people with both products, and never mails people who opted out', async () => {
      const o = await org();
      const acc = await o.post('/crm/accounts', { name: 'Acme' });
      const yes = await o.post('/crm/contacts', { firstName: 'In', lastName: 'Touch', email: 'in@acme.test', accountId: acc.id });
      const no = await o.post('/crm/contacts', { firstName: 'Out', lastName: 'Opted', email: 'out@acme.test', accountId: acc.id, marketingOptOut: true });
      await o.post('/desk/tickets', { subject: 'Login broken', requesterName: 'In Touch', requesterEmail: 'IN@acme.test' });
      expect((await o.get(`/desk/customer-history?contactId=${yes.id}`)).items.map((t: any) => t.subject)).toEqual(['Login broken']);
      expect((await o.get(`/desk/customer-history?accountId=${acc.id}`)).open).toBe(1);
      const sales = await member(o, 'SALES_EXECUTIVE', ['crm']);
      await sales.get(`/desk/customer-history?contactId=${yes.id}`, 403);
      const other = await org();
      expect((await other.get(`/desk/customer-history?contactId=${yes.id}`)).items).toHaveLength(0);

      const t = await o.post('/campaigns/templates', { name: 't', subject: 's', htmlBody: '<p>hi</p>' });
      const c = await o.post('/campaigns', { name: 'News', subject: 'Hello', fromName: 'Acme', fromEmail: 'news@acme.test', templateId: t.id });
      const sent = await o.post(`/campaigns/${c.id}/send`, { campaignId: c.id, contactIds: [yes.id, no.id] });
      expect(sent.recipients).toBe(1);
      const mailed = ctx.mail.sent.filter((m) => m.subject === 'Hello' && m.to.endsWith('@acme.test'));
      expect(mailed.map((m) => m.to)).toEqual(['in@acme.test']);
      expect(mailed[0].text).toMatch(/^hi\n\n--\nUnsubscribe: http\S+\/unsubscribe\/\S+$/);
      const track = (type: string, contactId: string) => http().post('/campaigns/events/track').set(bearer(o.token)).send({ campaignId: c.id, type, contactId }).expect(201);
      await track('OPENED', yes.id); await track('OPENED', yes.id); await track('OPENED', no.id); // repeat and non-recipient do not count
      expect(await o.get(`/campaigns/${c.id}`)).toMatchObject({ openCount: 1, clickCount: 0 });
      await track('UNSUBSCRIBED', yes.id);
      expect((await o.get(`/crm/contacts/${yes.id}`)).marketingOptOut).toBe(true);
    });
  });

  describe('Sign → WorkDrive', () => {
    it('files the completed document in the sender’s private folder, byte for byte, once', async () => {
      const o = await org();
      const colleague = await member(o, 'MANAGER', ['workdrive']);
      const doc = (await http().post('/sign/documents').set(bearer(o.token)).field('title', 'Lease').attach('file', PDF, 'lease.pdf').expect(201)).body;
      const signer = `${uniq('s')}@test.dev`;
      await o.post('/sign/requests', { documentId: doc.id, title: 'Sign lease', signers: [{ email: signer }] });
      const token = [...ctx.mail.sent].reverse().find((m) => m.to === signer)!.text.split('token=')[1];
      await http().post(`/sign/public/${token}/sign`).send({ name: 'S', signatureType: 'TYPED', signatureData: 'S', consent: true }).expect(200);
      while (await outbox.processAll()); // the test database is shared: drain whatever other suites left
      const folders = (await o.get('/workdrive/folders')).items;
      expect(folders.map((f: any) => f.name)).toEqual(['Signed documents']);
      const files = (await o.get(`/workdrive/files?folderId=${folders[0].id}`)).items;
      expect(files.map((f: any) => f.name)).toEqual(['Lease.pdf']);
      const dl = await http().get(`/workdrive/files/${files[0].id}/download`).set(bearer(o.token)).buffer(true).parse(binary).expect(200);
      expect(dl.body.equals(PDF)).toBe(true);
      await colleague.get(`/workdrive/files/${files[0].id}`, 404);
    });
  });
});
