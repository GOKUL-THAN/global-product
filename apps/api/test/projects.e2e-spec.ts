import { PrismaClient } from '@prisma/client';
import { OutboxService } from '../src/integration/outbox.service';
import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

const GSTIN_MH = '27AAPFU0939F1ZV';
const iso = (offsetDays = 0) => new Date(Date.now() + offsetDays * 86400e3).toISOString().slice(0, 10);

describe('Projects (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>; let outbox: OutboxService;
  const raw = new PrismaClient();
  beforeAll(async () => { ctx = await createApp(); outbox = ctx.app.get(OutboxService); });
  afterAll(async () => { await ctx.app.close(); await raw.$disconnect(); });
  const http = () => ctx.http();

  /** An organization with its owner (projects.admin) plus helpers to invite staff with a given system role. */
  async function org() {
    const a = await registerOrg(http); const tok = a.accessToken;
    await http().patch('/admin/organization').set(bearer(tok)).send({ gstin: GSTIN_MH }).expect(200);
    const roles = (await http().get('/admin/roles').set(bearer(tok))).body;
    const as = (t: string) => ({
      post: async (url: string, body: any = {}, code = 201) => (await http().post(url).set(bearer(t)).send(body).expect(code)).body,
      patch: async (url: string, body: any = {}, code = 200) => (await http().patch(url).set(bearer(t)).send(body).expect(code)).body,
      del: async (url: string, code = 200) => (await http().delete(url).set(bearer(t)).expect(code)).body,
      get: async (url: string, code = 200) => (await http().get(url).set(bearer(t)).expect(code)).body,
    });
    const staff = async (role: string, products = ['projects']) => {
      const email = `${uniq('p')}@test.dev`;
      await http().post('/admin/invitations').set(bearer(tok)).send({ email, roleId: roles.find((r: any) => r.key === role).id, products }).expect(201);
      const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
      await http().post('/auth/invitations/accept').send({ token, fullName: `${role} Person`, password: PW }).expect(200);
      const t = (await http().post('/auth/login').send({ email, password: PW, organizationId: a.organizationId }).expect(200)).body.accessToken as string;
      const id = (await as(tok).get('/projects/people')).find((p: any) => p.email === email).id as string;
      return { ...as(t), id, tok: t };
    };
    return { a, tok, owner: as(tok), staff, orgId: a.organizationId, ownerId: undefined as unknown as string };
  }
  type O = Awaited<ReturnType<typeof org>>;
  async function setup(o?: O) {
    const x = o ?? (await org());
    const emp = await x.staff('EMPLOYEE'), mgr = await x.staff('DEPARTMENT_HEAD');
    const prj = await x.owner.post('/projects', { name: 'Website Revamp', clientName: 'Zenith Industries', clientEmail: 'ap@zenith.test', defaultRatePaise: 100000 });
    await x.owner.post(`/projects/${prj.id}/members`, { userId: emp.id, ratePaise: 200000 });
    await x.owner.post(`/projects/${prj.id}/members`, { userId: mgr.id, role: 'MANAGER' });
    return { x, emp, mgr, prj };
  }
  const log = (who: any, projectId: string, minutes: number, extra: any = {}, code = 201) => who.post('/projects/time', { projectId, date: iso(-1), minutes, ...extra }, code);

  describe('access & project setup', () => {
    it('enforces permissions; non-members cannot even see a project', async () => {
      const { x, emp, prj } = await setup();
      await emp.post('/projects', { name: 'Nope' }, 403); // read-only role cannot create projects
      const outsider = await x.staff('EMPLOYEE');
      await outsider.get(`/projects/${prj.id}`, 404); await outsider.get(`/projects/${prj.id}/tasks`, 404);
      expect((await outsider.get('/projects')).total).toBe(0);
      expect((await emp.get('/projects')).items.map((p: any) => p.name)).toEqual(['Website Revamp']);
      expect((await x.owner.get('/projects')).total).toBe(1);
      const support = await x.staff('SUPPORT_AGENT', ['desk']); await support.get('/projects', 403);
      await http().get('/projects').expect(401);
      await emp.patch(`/projects/${prj.id}`, { name: 'Hacked' }, 403); // member but not manager
      await emp.post(`/projects/${prj.id}/members`, { userId: outsider.id }, 403);
      await emp.get('/projects/reports/utilization', 403);
    });

    it('validates input, numbers projects, protects the last manager', async () => {
      const { x, emp, prj, mgr } = await setup();
      expect(prj.code).toBe('PRJ-00001');
      await x.owner.post('/projects', { name: 'X' }, 400);
      await x.owner.post('/projects', { name: 'Bad dates', startDate: iso(5), endDate: iso(1) }, 400);
      await x.owner.post('/projects', { name: 'Bad rate', defaultRatePaise: -1 }, 400);
      expect((await x.owner.post('/projects', { name: 'Second' })).code).toBe('PRJ-00002');
      await x.owner.post(`/projects/${prj.id}/members`, { userId: emp.id }, 409); // duplicate
      await x.owner.post(`/projects/${prj.id}/members`, { userId: '00000000-0000-4000-8000-000000000000' }, 400); // not in org
      const other = await org(); const stranger = await other.staff('EMPLOYEE');
      await x.owner.post(`/projects/${prj.id}/members`, { userId: stranger.id }, 400); // belongs to another organization
      const ownerRow = (await x.owner.get(`/projects/${prj.id}`)).members.find((m: any) => m.role === 'MANAGER' && m.userId !== mgr.id);
      await x.owner.del(`/projects/${prj.id}/members/${ownerRow.userId}`); // a second manager exists, so this is fine
      await x.owner.del(`/projects/${prj.id}/members/${mgr.id}`, 409); // now the last manager
      await x.owner.patch(`/projects/${prj.id}/members/${mgr.id}`, { role: 'MEMBER' }, 409);
    });

    it('never leaks across organizations', async () => {
      const a = await setup(), b = await setup();
      await b.x.owner.get(`/projects/${a.prj.id}`, 404);
      await b.x.owner.post(`/projects/${a.prj.id}/tasks`, { title: 'x' }, 404);
      await b.x.owner.post('/projects/time', { projectId: a.prj.id, date: iso(-1), minutes: 5 }, 404);
      expect((await b.x.owner.get('/projects')).items.map((p: any) => p.id)).toEqual([b.prj.id]);
    });
  });

  describe('tasks', () => {
    it('numbers tasks, restricts edits, lets assignees move their own tasks, supports comments', async () => {
      const { x, emp, mgr, prj } = await setup();
      const t1 = await mgr.post(`/projects/${prj.id}/tasks`, { title: 'Design homepage', assigneeId: emp.id, priority: 'HIGH', dueDate: iso(-2), estimateMinutes: 240 });
      expect(t1.number).toBe(1);
      await mgr.post(`/projects/${prj.id}/tasks`, { title: 'x'.repeat(201) }, 400);
      await mgr.post(`/projects/${prj.id}/tasks`, { title: 'Bad assignee', assigneeId: (await x.staff('EMPLOYEE')).id }, 400); // not a member
      await emp.post(`/projects/${prj.id}/tasks`, { title: 'Employee cannot create' }, 403);
      await emp.patch(`/projects/tasks/${t1.id}`, { status: 'IN_PROGRESS' });
      await emp.patch(`/projects/tasks/${t1.id}`, { title: 'renamed' }, 403); // assignee may only change status
      const done = await emp.patch(`/projects/tasks/${t1.id}`, { status: 'DONE' }); expect(done.completedAt).toBeTruthy();
      expect((await emp.patch(`/projects/tasks/${t1.id}`, { status: 'TODO' })).completedAt).toBeNull();
      const other = await mgr.post(`/projects/${prj.id}/tasks`, { title: 'Someone else', assigneeId: mgr.id });
      await emp.patch(`/projects/tasks/${other.id}`, { status: 'DONE' }, 403);
      await emp.post(`/projects/tasks/${t1.id}/comments`, { body: 'Draft is ready' }); await emp.post(`/projects/tasks/${t1.id}/comments`, { body: '' }, 400);
      const detail = await mgr.get(`/projects/tasks/${t1.id}`); expect(detail.comments).toHaveLength(1); expect(detail.comments[0].author).toMatch(/Person/);
      expect((await emp.get('/projects/tasks/mine')).items.map((t: any) => t.title)).toEqual(['Design homepage']);
      expect((await mgr.get(`/projects/${prj.id}/tasks?assigneeId=${emp.id}`)).items).toHaveLength(1);
      expect((await x.owner.get('/projects/dashboard')).activeProjects).toBe(1);
      expect((await emp.get('/projects/dashboard'))).toMatchObject({ myOpenTasks: 1, overdueTasks: 1 });
    });

    it('task numbers stay unique under concurrent creation', async () => {
      const { mgr, prj } = await setup();
      const rs = await Promise.all(Array.from({ length: 8 }, (_, i) => http().post(`/projects/${prj.id}/tasks`).set(bearer(mgr.tok)).send({ title: `T${i}` })));
      expect(rs.map((r) => r.status)).toEqual(Array(8).fill(201));
      expect(rs.map((r) => r.body.number).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    });
  });

  describe('time tracking', () => {
    it('validates entries: membership, dates, task ownership, 24h/day (even in parallel)', async () => {
      const { x, emp, prj } = await setup();
      const outsider = await x.staff('EMPLOYEE'); await log(outsider, prj.id, 30, {}, 404); // cannot see the project at all
      const admin2 = await x.staff('BUSINESS_OWNER'); await log(admin2, prj.id, 30, {}, 403); // can see it, but is not a member
      await log(emp, prj.id, 0, {}, 400); await log(emp, prj.id, 1441, {}, 400);
      await emp.post('/projects/time', { projectId: prj.id, date: iso(5), minutes: 30 }, 400); // future
      await emp.post('/projects/time', { projectId: prj.id, date: 'not-a-date', minutes: 30 }, 400);
      const other = await x.owner.post('/projects', { name: 'Other' }); const t = await x.owner.post(`/projects/${other.id}/tasks`, { title: 'foreign' });
      await log(emp, prj.id, 30, { taskId: t.id }, 400); // task from another project
      const rs = await Promise.all(Array.from({ length: 5 }, () => http().post('/projects/time').set(bearer(emp.tok)).send({ projectId: prj.id, date: iso(-3), minutes: 360 })));
      expect(rs.filter((r) => r.status === 201)).toHaveLength(4); expect(rs.filter((r) => r.status === 409)).toHaveLength(1); // 4 × 6h = 24h
      await x.owner.patch(`/projects/${prj.id}`, { status: 'ON_HOLD' });
      await log(emp, prj.id, 30, {}, 409); // only active projects accept time
    });

    it('open → submitted → approved/rejected with rate snapshots and segregation of duties', async () => {
      const { x, emp, mgr, prj } = await setup();
      const e1 = await log(emp, prj.id, 90, { note: 'Homepage' }); const e2 = await log(emp, prj.id, 60, { billable: false }); const e3 = await log(mgr, prj.id, 60);
      expect(e1).toMatchObject({ status: 'OPEN', billable: true });
      await emp.patch(`/projects/time/${e1.id}`, { minutes: 120 });
      await emp.post('/projects/time/review', { ids: [e1.id], action: 'approve' }, 409); // not submitted yet
      await emp.post('/projects/time/submit', { ids: [e1.id, e2.id] });
      await emp.patch(`/projects/time/${e1.id}`, { minutes: 5 }, 409); await emp.del(`/projects/time/${e1.id}`, 409); // locked while under review
      await emp.post('/projects/time/submit', { ids: [e1.id] }, 409);
      await emp.post('/projects/time/review', { ids: [e1.id], action: 'approve' }, 403); // employees cannot review
      await mgr.post('/projects/time/submit', { ids: [e3.id] });
      await mgr.post('/projects/time/review', { ids: [e3.id], action: 'approve' }, 403); // nobody approves their own time...
      await x.owner.post('/projects/time/review', { ids: [e3.id], action: 'approve' }); // ...except a projects admin
      await mgr.post('/projects/time/review', { ids: [e1.id, e3.id], action: 'approve' }, 409); // all-or-nothing: e3 is already approved
      expect((await emp.get(`/projects/time?projectId=${prj.id}&status=SUBMITTED`)).total).toBe(2);
      await mgr.post('/projects/time/review', { ids: [e1.id], action: 'reject' }, 400); // reason required
      await mgr.post('/projects/time/review', { ids: [e1.id], action: 'reject', reason: 'Please split by task' });
      const rej = (await emp.get('/projects/time?status=REJECTED')).items[0]; expect(rej.rejectReason).toBe('Please split by task');
      await emp.patch(`/projects/time/${e1.id}`, { note: 'Homepage design' }); await emp.post('/projects/time/submit', { ids: [e1.id] });
      await mgr.post('/projects/time/review', { ids: [e1.id, e2.id], action: 'approve' });
      const rows = (await mgr.get(`/projects/time?scope=all&projectId=${prj.id}`)).items;
      const rate = (id: string) => rows.find((r: any) => r.id === id).ratePaise;
      expect(rate(e1.id)).toBe(200000); // the member's own rate beats the project default
      expect(rate(e2.id)).toBe(0); // non-billable → no rate
      expect(rate(e3.id)).toBe(100000);
      expect((await emp.get('/projects/time?scope=all')).total).toBe(0);
    });
  });

  describe('billing into Books', () => {
    async function approved() {
      const s = await setup(); const { x, emp, mgr, prj } = s;
      const a = await log(emp, prj.id, 90), b = await log(emp, prj.id, 45), c = await log(mgr, prj.id, 60), n = await log(emp, prj.id, 30, { billable: false });
      await emp.post('/projects/time/submit', { ids: [a.id, b.id, n.id] }); await mgr.post('/projects/time/submit', { ids: [c.id] });
      await x.owner.post('/projects/time/review', { ids: [a.id, b.id, c.id, n.id], action: 'approve' });
      return { ...s, a, b, c, n };
    }

    it('bills approved billable time exactly once; invoiced time is frozen; Books gets a matching draft invoice', async () => {
      const { x, emp, prj, a, n } = await approved();
      const pre = await x.owner.get(`/projects/${prj.id}/billing`);
      expect(pre).toMatchObject({ readyMinutes: 195, readyEntries: 3 });
      // emp: 135 min @ ₹2000/h = ₹4500 ; mgr: 60 min @ ₹1000/h = ₹1000
      expect(Number(pre.readyAmountPaise)).toBe(450000 + 100000);
      await emp.post(`/projects/${prj.id}/bill`, {}, 403); // only managers/admins bill
      const batch = await x.owner.post(`/projects/${prj.id}/bill`);
      expect(batch).toMatchObject({ number: 'PB-00001', totalMinutes: 195, amountPaise: 550000 });
      await x.owner.post(`/projects/${prj.id}/bill`, {}, 409); // nothing left to bill
      await emp.patch(`/projects/time/${a.id}`, { minutes: 1 }, 409); await emp.del(`/projects/time/${a.id}`, 409);
      await expect(raw.$executeRawUnsafe(`UPDATE proj_time_entries SET minutes = 1 WHERE id = '${a.id}'`)).rejects.toThrow(/immutable/); // the database refuses too
      await expect(raw.$executeRawUnsafe(`DELETE FROM proj_time_entries WHERE id = '${a.id}'`)).rejects.toThrow(/immutable/);
      expect((await x.owner.get(`/projects/time?scope=all&projectId=${prj.id}&status=APPROVED`)).items.map((r: any) => r.id)).toEqual([n.id]); // non-billable stays approved, never invoiced

      expect((await x.owner.get('/books/invoices')).total).toBe(0); // asynchronous
      await outbox.processAll();
      const invs = (await x.owner.get('/books/invoices')).items; expect(invs).toHaveLength(1);
      expect(invs[0]).toMatchObject({ status: 'DRAFT', subtotalPaise: 550000, totalPaise: 550000 + 99000 }); // + 18% GST
      const detail = await x.owner.get(`/books/invoices/${invs[0].id}`);
      expect(detail.lines).toHaveLength(2); expect(detail.lines.map((l: any) => Number(l.quantity)).sort()).toEqual([1, 2.25]);
      expect(detail.notes).toMatch(/PRJ-00001 \(PB-00001\)/);
      expect((await x.owner.get('/books/parties?kind=CUSTOMER')).items.map((p: any) => p.name)).toEqual(['Zenith Industries']);
      await outbox.processAll(); expect((await x.owner.get('/books/invoices')).total).toBe(1); // idempotent
      const post = await x.owner.get(`/projects/${prj.id}/billing`);
      expect(post.batches[0].invoice).toMatchObject({ status: 'DRAFT' }); expect(post.readyMinutes).toBe(0);

      // more time later → a second batch / invoice re-using the same Books customer
      const late = await log(emp, prj.id, 30, { date: iso(-2) }); await emp.post('/projects/time/submit', { ids: [late.id] });
      await x.owner.post('/projects/time/review', { ids: [late.id], action: 'approve' }); await x.owner.post(`/projects/${prj.id}/bill`); await outbox.processAll();
      expect((await x.owner.get('/books/invoices')).total).toBe(2); expect((await x.owner.get('/books/parties?kind=CUSTOMER')).total).toBe(1);
    });

    it('concurrent bill requests produce exactly one batch', async () => {
      const { x, prj } = await approved();
      const rs = await Promise.all(Array.from({ length: 4 }, () => http().post(`/projects/${prj.id}/bill`).set(bearer(x.tok)).send({})));
      expect(rs.filter((r) => r.status === 201)).toHaveLength(1); expect(rs.filter((r) => r.status === 409)).toHaveLength(3);
      expect(await raw.projBillingBatch.count({ where: { projectId: prj.id } })).toBe(1);
      expect(await raw.projTimeEntry.count({ where: { projectId: prj.id, status: 'INVOICED' } })).toBe(3);
    });

    it('requires a client and a billable project; failed invoicing is retryable without double-billing', async () => {
      const x = await org(); const emp = await x.staff('EMPLOYEE');
      const noClient = await x.owner.post('/projects', { name: 'Internal', defaultRatePaise: 1000 });
      await x.owner.post(`/projects/${noClient.id}/members`, { userId: emp.id });
      const e = await log(emp, noClient.id, 60); await emp.post('/projects/time/submit', { ids: [e.id] }); await x.owner.post('/projects/time/review', { ids: [e.id], action: 'approve' });
      await x.owner.post(`/projects/${noClient.id}/bill`, {}, 400);
      const nb = await x.owner.post('/projects', { name: 'Non billable', clientName: 'C', billable: false }); await x.owner.post(`/projects/${nb.id}/bill`, {}, 409);
      expect((await x.owner.post(`/projects/${nb.id}/members`, { userId: emp.id })).role).toBe('MEMBER');
      expect((await log(emp, nb.id, 30)).billable).toBe(false); // billable flag is forced off on non-billable projects

      // Books cannot draft the invoice without a GSTIN → the event retries; billing state is not duplicated
      const y = await org(); await raw.organization.update({ where: { id: y.orgId }, data: { gstin: null, stateCode: null } });
      const emp2 = await y.staff('EMPLOYEE'); const p = await y.owner.post('/projects', { name: 'Proj', clientName: 'Client', defaultRatePaise: 60000 }); await y.owner.post(`/projects/${p.id}/members`, { userId: emp2.id });
      const t = await log(emp2, p.id, 60); await emp2.post('/projects/time/submit', { ids: [t.id] }); await y.owner.post('/projects/time/review', { ids: [t.id], action: 'approve' });
      await y.owner.post(`/projects/${p.id}/bill`); await outbox.processAll();
      const ev = (await raw.outboxEvent.findMany({ where: { organizationId: y.orgId, type: 'projects.time.billed' } }))[0];
      expect(ev.publishedAt).toBeNull(); expect(ev.lastError).toMatch(/GSTIN/);
      await y.owner.patch('/admin/organization', { gstin: GSTIN_MH });
      await y.owner.post(`/admin/integration-events/${ev.id}/retry`); await outbox.processAll();
      expect((await y.owner.get('/books/invoices')).total).toBe(1);
      expect(await raw.projBillingBatch.count({ where: { projectId: p.id } })).toBe(1);
    });
  });

  describe('reports & rules', () => {
    it('summarises budget, billing, tasks and people; utilization is admin-only', async () => {
      const { x, emp, mgr, prj } = await setup();
      await x.owner.patch(`/projects/${prj.id}`, { budgetMinutes: 120 });
      const a = await log(emp, prj.id, 90), b = await log(mgr, prj.id, 60);
      await mgr.post(`/projects/${prj.id}/tasks`, { title: 'T' });
      await emp.post('/projects/time/submit', { ids: [a.id] }); await mgr.post('/projects/time/review', { ids: [a.id], action: 'approve' });
      const s = await emp.get(`/projects/${prj.id}/summary`);
      expect(s).toMatchObject({ loggedMinutes: 150, billableMinutes: 150, budgetUsedPct: 125, overBudget: true, pendingReviewMinutes: 0, tasks: { TODO: 1, IN_PROGRESS: 0, REVIEW: 0, DONE: 0 } });
      expect(Number(s.unbilledAmountPaise)).toBe(300000); // 1.5 h × ₹2000
      expect(s.people.map((p: any) => p.minutes)).toEqual([90, 60]);
      const u = await x.owner.get(`/projects/reports/utilization?from=${iso(-7)}&to=${iso(0)}`);
      expect(u.rows).toHaveLength(2); expect(u.rows[0]).toMatchObject({ billableMinutes: 90, nonBillableMinutes: 0 });
      expect(b.id).toBeTruthy();
      expect((await mgr.get('/projects/dashboard')).pendingApprovals).toBe(0);
    });

    it('cannot complete a project with open work; closed projects are read-only; the database enforces its own rules', async () => {
      const { x, emp, prj } = await setup();
      const t = await x.owner.post(`/projects/${prj.id}/tasks`, { title: 'Open' });
      await x.owner.patch(`/projects/${prj.id}`, { status: 'COMPLETED' }, 409); // open task
      await x.owner.patch(`/projects/tasks/${t.id}`, { status: 'DONE' });
      const e = await log(emp, prj.id, 30);
      await x.owner.patch(`/projects/${prj.id}`, { status: 'COMPLETED' }, 409); // unsubmitted time
      await emp.post('/projects/time/submit', { ids: [e.id] }); await x.owner.post('/projects/time/review', { ids: [e.id], action: 'approve' });
      await x.owner.patch(`/projects/${prj.id}`, { status: 'COMPLETED' });
      await x.owner.post(`/projects/${prj.id}/tasks`, { title: 'late' }, 409); await log(emp, prj.id, 10, {}, 409);
      await x.owner.patch(`/projects/${prj.id}`, { status: 'NOPE' }, 400);
      await expect(raw.$executeRawUnsafe(`UPDATE proj_time_entries SET minutes = 0 WHERE id = '${e.id}'`)).rejects.toThrow();
      await expect(raw.$executeRawUnsafe(`UPDATE proj_time_entries SET status = 'INVOICED' WHERE id = '${e.id}'`)).rejects.toThrow(); // INVOICED requires a batch
      await expect(raw.$executeRawUnsafe(`UPDATE proj_time_entries SET status = 'APPROVED', "ratePaise" = NULL WHERE id = '${e.id}'`)).rejects.toThrow();
    });
  });
});
