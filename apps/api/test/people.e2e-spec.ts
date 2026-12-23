import { PrismaClient } from '@prisma/client';
import { OutboxService } from '../src/integration/outbox.service';
import { bearer, createApp, PW, registerOrg, uniq } from './helpers';

const GSTIN_MH = '27AAPFU0939F1ZV';
const YEAR = new Date().getUTCFullYear() + 1; // leave is booked next year so the tests never depend on today's date
const isoD = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
const prevMonth = () => { const n = new Date(); const d = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - 1, 1)); return d.toISOString().slice(0, 7); };
const weekdays = (month: string) => { const [y, m] = month.split('-').map(Number); let n = 0; for (let d = 1; d <= new Date(Date.UTC(y, m, 0)).getUTCDate(); d++) if (![0, 6].includes(new Date(Date.UTC(y, m - 1, d)).getUTCDay())) n++; return n; };
/** The Monday of the nth full week of YEAR (n ≥ 2 keeps clear of New Year). */
const monday = (n: number) => { const d = new Date(Date.UTC(YEAR, 0, 1)); d.setUTCDate(d.getUTCDate() + ((8 - d.getUTCDay()) % 7) + 7 * n); return d; };
const dAdd = (d: Date, n: number) => new Date(d.getTime() + n * 86400e3).toISOString().slice(0, 10);

describe('People (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>; let outbox: OutboxService;
  const raw = new PrismaClient();
  beforeAll(async () => { ctx = await createApp(); outbox = ctx.app.get(OutboxService); });
  afterAll(async () => { await ctx.app.close(); await raw.$disconnect(); });
  const http = () => ctx.http();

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
    const owner = as(tok);
    /** A login with a system role, linked to a new employee record unless link=false. */
    const person = async (role: string, o: { link?: boolean; salary?: number; managerId?: string; join?: string } = {}) => {
      const email = `${uniq('h')}@test.dev`;
      await http().post('/admin/invitations').set(bearer(tok)).send({ email, roleId: roles.find((r: any) => r.key === role).id, products: ['people', 'books'] }).expect(201);
      const token = ctx.mail.sent.filter((m) => m.to === email).pop()!.text.split(': ')[1];
      await http().post('/auth/invitations/accept').send({ token, fullName: `${role} Person`, password: PW }).expect(200);
      const t = (await http().post('/auth/login').send({ email, password: PW, organizationId: a.organizationId }).expect(200)).body.accessToken as string;
      const userId = (await as(t).get('/auth/me')).user.id as string;
      const emp = o.link === false ? null : await owner.post('/people/employees', { fullName: `${role} Person`, email, userId, joinDate: o.join ?? '2020-01-01', monthlyGrossPaise: o.salary ?? 0, managerId: o.managerId });
      return { ...as(t), tok: t, userId, email, emp };
    };
    return { a, tok, owner, person, orgId: a.organizationId };
  }
  async function leaveSetup() {
    const o = await org();
    const cl = await o.owner.post('/people/leave/types', { code: 'CL', name: 'Casual Leave', annualHalfDays: 24 });
    const lop = await o.owner.post('/people/leave/types', { code: 'LOP', name: 'Unpaid Leave', paid: false });
    const boss = await o.person('DEPARTMENT_HEAD');
    const emp = await o.person('EMPLOYEE', { managerId: boss.emp.id });
    const other = await o.person('EMPLOYEE');
    await o.owner.post('/people/leave/allocate', { year: YEAR });
    return { ...o, cl, lop, boss, emp, other };
  }

  describe('records & privacy', () => {
    it('numbers employees, hides sensitive fields from colleagues and non-admin HR, and validates references', async () => {
      const o = await org();
      const hr = await o.person('HR_MANAGER', { link: false });
      const emp = await o.person('EMPLOYEE', { salary: 5000000 });
      const col = await o.person('EMPLOYEE');
      expect(emp.emp.code).toMatch(/^EMP-\d{4}$/);
      // own record shows salary; colleague cannot open it, but sees the directory (no salary/dob)
      expect((await emp.get('/people/me')).monthlyGrossPaise).toBe(5000000);
      await col.get(`/people/employees/${emp.emp.id}`, 404);
      const dir = await col.get('/people/directory');
      expect(dir.items.length).toBeGreaterThanOrEqual(2); expect(JSON.stringify(dir)).not.toMatch(/monthlyGrossPaise|dob|address/);
      await col.get('/people/employees', 403);
      // HR (write) sees the list without salaries and cannot set or change salary
      const list = await hr.get('/people/employees');
      expect(JSON.stringify(list)).not.toMatch(/monthlyGrossPaise/);
      await hr.post('/people/employees', { fullName: 'Nikhil Rao', email: `${uniq('n')}@test.dev`, joinDate: '2024-01-01', monthlyGrossPaise: 1 }, 403);
      const nik = await hr.post('/people/employees', { fullName: 'Nikhil Rao', email: `${uniq('n')}@test.dev`, joinDate: '2024-01-01' });
      await hr.patch(`/people/employees/${nik.id}`, { monthlyGrossPaise: 99 }, 403);
      expect((await o.owner.patch(`/people/employees/${nik.id}`, { monthlyGrossPaise: 123456 })).monthlyGrossPaise).toBe(123456);
      // validation & uniqueness
      await o.owner.post('/people/employees', { fullName: 'X', email: 'bad', joinDate: 'nope' }, 400);
      await o.owner.post('/people/employees', { fullName: 'Dup Person', email: emp.email.toUpperCase(), joinDate: '2024-01-01' }, 409);
      await o.owner.post('/people/employees', { fullName: 'Same Login', email: `${uniq('z')}@test.dev`, joinDate: '2024-01-01', userId: emp.userId }, 409);
      await o.owner.post('/people/employees', { fullName: 'Bad Dept', email: `${uniq('z')}@test.dev`, joinDate: '2024-01-01', departmentId: '00000000-0000-4000-8000-000000000000' }, 400);
      // reporting lines: no self-reports, no loops
      await o.owner.patch(`/people/employees/${nik.id}`, { managerId: nik.id }, 400);
      const b = await o.owner.post('/people/employees', { fullName: 'Boss Two', email: `${uniq('b')}@test.dev`, joinDate: '2024-01-01', managerId: nik.id });
      await o.owner.patch(`/people/employees/${nik.id}`, { managerId: b.id }, 400);
    });

    it('is isolated between organizations', async () => {
      const a = await org(); const b = await org();
      const e = await a.person('EMPLOYEE');
      await b.owner.get(`/people/employees/${e.emp.id}`, 404);
      expect((await b.owner.get('/people/employees')).items.map((x: any) => x.id)).not.toContain(e.emp.id);
      await b.owner.patch(`/people/employees/${e.emp.id}`, { designation: 'Spy' }, 404);
    });

    it('moves reports up and cancels leave when someone exits', async () => {
      const o = await leaveSetup();
      const req = await o.emp.post('/people/leave/requests', { leaveTypeId: o.cl.id, startDate: dAdd(monday(3), 0), endDate: dAdd(monday(3), 0), reason: 'Trip' });
      await o.owner.post(`/people/employees/${o.emp.emp.id}/exit`, { exitDate: '2019-01-01' }, 400); // before joining
      await o.owner.post(`/people/employees/${o.boss.emp.id}/exit`, { exitDate: '2026-01-01' });
      expect((await o.owner.get(`/people/employees/${o.emp.emp.id}`)).managerId).toBeNull();
      await o.owner.post(`/people/employees/${o.boss.emp.id}/exit`, { exitDate: '2026-01-01' }, 409);
      await o.owner.post(`/people/employees/${o.emp.emp.id}/exit`, { exitDate: '2026-01-01' });
      expect((await o.owner.get('/people/leave/requests?scope=all')).items.find((r: any) => r.id === req.id).status).toBe('CANCELLED');
      const bal = (await o.owner.get(`/people/leave/balances?employeeId=${o.emp.emp.id}&year=${YEAR}`)).items[0];
      expect(bal.pendingHalfDays).toBe(0);
    });
  });

  describe('leave', () => {
    it('counts only working days, reserves balance, and approval moves it to used', async () => {
      const o = await leaveSetup(); const m = monday(3);
      const wed = dAdd(m, 2);
      await o.owner.post('/people/holidays', { date: wed, name: 'Founders Day' });
      await o.owner.post('/people/holidays', { date: wed, name: 'Again' }, 409);
      // Mon–Sun with a Wednesday holiday = Mon, Tue, Thu, Fri = 4 days = 8 half-days
      const r = await o.emp.post('/people/leave/requests', { leaveTypeId: o.cl.id, startDate: dAdd(m, 0), endDate: dAdd(m, 6), reason: 'Family' });
      expect(r.halfDays).toBe(8);
      let bal = (await o.emp.get(`/people/leave/balances?year=${YEAR}`)).items[0];
      expect(bal).toMatchObject({ allottedHalfDays: 24, pendingHalfDays: 8, usedHalfDays: 0, availableHalfDays: 16 });
      // overlap, weekend-only, wrong order, cross-year, past joining
      await o.emp.post('/people/leave/requests', { leaveTypeId: o.cl.id, startDate: dAdd(m, 1), endDate: dAdd(m, 1) }, 409);
      await o.emp.post('/people/leave/requests', { leaveTypeId: o.cl.id, startDate: dAdd(m, 5), endDate: dAdd(m, 6) }, 400);
      await o.emp.post('/people/leave/requests', { leaveTypeId: o.cl.id, startDate: dAdd(m, 8), endDate: dAdd(m, 7) }, 400);
      await o.emp.post('/people/leave/requests', { leaveTypeId: o.cl.id, startDate: `${YEAR}-12-30`, endDate: `${YEAR + 1}-01-02` }, 400);
      await o.emp.post('/people/leave/requests', { leaveTypeId: o.cl.id, startDate: dAdd(m, 14), endDate: dAdd(m, 15), halfDay: true }, 400);
      // who may decide
      await o.other.post(`/people/leave/requests/${r.id}/decision`, { action: 'approve' }, 404); // not the manager
      await o.emp.post(`/people/leave/requests/${r.id}/decision`, { action: 'approve' }, 404);
      await o.boss.post(`/people/leave/requests/${r.id}/decision`, { action: 'reject' }, 400); // reject needs a note
      await o.boss.post(`/people/leave/requests/${r.id}/decision`, { action: 'approve', note: 'Enjoy' });
      await o.boss.post(`/people/leave/requests/${r.id}/decision`, { action: 'approve' }, 409); // already decided
      bal = (await o.emp.get(`/people/leave/balances?year=${YEAR}`)).items[0];
      expect(bal).toMatchObject({ pendingHalfDays: 0, usedHalfDays: 8, availableHalfDays: 16 });
      // the ledger always reconciles with the balance
      const led = await raw.hrLeaveLedger.findMany({ where: { employeeId: o.emp.emp.id, year: YEAR } });
      expect(led.reduce((s, l) => s + l.deltaHalfDays, 0)).toBe(bal.allottedHalfDays - bal.usedHalfDays);
      // approved future leave can be cancelled and is returned
      await o.emp.post(`/people/leave/requests/${r.id}/cancel`);
      bal = (await o.emp.get(`/people/leave/balances?year=${YEAR}`)).items[0];
      expect(bal).toMatchObject({ usedHalfDays: 0, availableHalfDays: 24 });
      await o.emp.post(`/people/leave/requests/${r.id}/cancel`, {}, 409);
    });

    it('rejection releases the reservation; nobody decides their own leave except an admin', async () => {
      const o = await leaveSetup(); const m = monday(4);
      const r = await o.emp.post('/people/leave/requests', { leaveTypeId: o.cl.id, startDate: dAdd(m, 0), endDate: dAdd(m, 1) });
      await o.boss.post(`/people/leave/requests/${r.id}/decision`, { action: 'reject', note: 'Release freeze' });
      expect((await o.emp.get(`/people/leave/balances?year=${YEAR}`)).items[0]).toMatchObject({ pendingHalfDays: 0, usedHalfDays: 0 });
      const mine = await o.boss.post('/people/leave/requests', { leaveTypeId: o.cl.id, startDate: dAdd(m, 0), endDate: dAdd(m, 0) });
      await o.boss.post(`/people/leave/requests/${mine.id}/decision`, { action: 'approve' }, 403); // HR/managers cannot approve their own leave
      const adminSelf = await o.owner.post('/people/leave/requests', { leaveTypeId: o.cl.id, startDate: dAdd(m, 0), endDate: dAdd(m, 0) }, 404); // owner has no employee profile
      expect(adminSelf).toBeDefined();
    });

    it('never overbooks the balance under concurrent requests', async () => {
      const o = await leaveSetup();
      await o.owner.post('/people/leave/adjust', { employeeId: o.other.emp.id, leaveTypeId: o.cl.id, year: YEAR, deltaHalfDays: -20, reason: 'Reduce to 2 days' });
      const days = [5, 6, 7, 8].map((n) => dAdd(monday(n), 0));
      const res = await Promise.all(days.map((d) => http().post('/people/leave/requests').set(bearer(o.other.tok)).send({ leaveTypeId: o.cl.id, startDate: d, endDate: d })));
      expect(res.filter((r) => r.status === 201)).toHaveLength(2);
      expect(res.filter((r) => r.status === 409)).toHaveLength(2);
      const bal = (await o.other.get(`/people/leave/balances?year=${YEAR}`)).items[0];
      expect(bal).toMatchObject({ allottedHalfDays: 4, pendingHalfDays: 4, availableHalfDays: 0 });
    });

    it('adjustments are ledgered, reasoned and cannot drop below what is taken', async () => {
      const o = await leaveSetup();
      await o.owner.post('/people/leave/adjust', { employeeId: o.emp.emp.id, leaveTypeId: o.cl.id, year: YEAR, deltaHalfDays: 4, reason: 'Comp-off' });
      await o.emp.post('/people/leave/requests', { leaveTypeId: o.cl.id, startDate: dAdd(monday(9), 0), endDate: dAdd(monday(9), 4) }); // 10 half-days pending
      await o.owner.post('/people/leave/adjust', { employeeId: o.emp.emp.id, leaveTypeId: o.cl.id, year: YEAR, deltaHalfDays: -20, reason: 'Too much' }, 409);
      await o.owner.post('/people/leave/adjust', { employeeId: o.emp.emp.id, leaveTypeId: o.cl.id, year: YEAR, deltaHalfDays: 0, reason: 'Nothing' }, 400);
      await o.emp.post('/people/leave/adjust', { employeeId: o.emp.emp.id, leaveTypeId: o.cl.id, year: YEAR, deltaHalfDays: 50, reason: 'Self serve' }, 403);
      const bal = (await o.emp.get(`/people/leave/balances?year=${YEAR}`)).items[0];
      expect(bal.allottedHalfDays).toBe(28);
      // allocation is idempotent
      expect((await o.owner.post('/people/leave/allocate', { year: YEAR })).created).toBe(0);
      // the ledger is append-only at the database level
      await expect(raw.$executeRawUnsafe(`UPDATE hr_leave_ledger SET "deltaHalfDays" = 99 WHERE "employeeId" = '${o.emp.emp.id}'`)).rejects.toThrow(/immutable/);
      await expect(raw.$executeRawUnsafe(`DELETE FROM hr_leave_ledger WHERE "employeeId" = '${o.emp.emp.id}'`)).rejects.toThrow(/immutable/);
      await expect(raw.$executeRawUnsafe(`UPDATE hr_leave_balances SET "usedHalfDays" = 100 WHERE "employeeId" = '${o.emp.emp.id}'`)).rejects.toThrow();
    });
  });

  describe('attendance', () => {
    it('checks in/out once a day, rejects odd sequences, and only HR can regularize', async () => {
      const o = await org(); const e = await o.person('EMPLOYEE'); const hr = await o.person('HR_MANAGER', { link: false });
      await e.post('/people/attendance/check-out', {}, 409); // not checked in
      await e.post('/people/attendance/check-in');
      await e.post('/people/attendance/check-in', {}, 409);
      expect((await e.get('/people/dashboard'))).toMatchObject({ checkedIn: true, checkedOut: false });
      await e.post('/people/attendance/check-out');
      await e.post('/people/attendance/check-out', {}, 409);
      const month = (await e.get('/people/attendance'));
      expect(month.totals.present).toBeGreaterThanOrEqual(1);
      await e.post('/people/attendance/regularize', { employeeId: e.emp.id, date: '2024-03-04', checkIn: '2024-03-04T09:00:00Z', note: 'Forgot' }, 403);
      await hr.post('/people/attendance/regularize', { employeeId: e.emp.id, date: '2024-03-04', checkIn: '2024-03-04T09:00:00Z', checkOut: '2024-03-04T08:00:00Z', note: 'Bad' }, 400);
      await hr.post('/people/attendance/regularize', { employeeId: e.emp.id, date: `${YEAR + 1}-03-04`, checkIn: `${YEAR + 1}-03-04T09:00:00Z`, note: 'Future' }, 400);
      await hr.post('/people/attendance/regularize', { employeeId: e.emp.id, date: '2024-03-04', checkIn: '2024-03-04T09:00:00Z', checkOut: '2024-03-04T17:30:00Z', note: 'Forgot to punch' });
      const m = await hr.get(`/people/attendance?employeeId=${e.emp.id}&month=2024-03`);
      expect(m.days.find((d: any) => d.date === '2024-03-04')).toMatchObject({ status: 'PRESENT', workedMinutes: 510, source: 'HR' });
      expect(m.days.find((d: any) => d.date === '2024-03-05').status).toBe('ABSENT');
      expect(m.days.find((d: any) => d.date === '2024-03-09').status).toBe('WEEKEND');
      const peer = await o.person('EMPLOYEE');
      await e.get(`/people/attendance?employeeId=${peer.emp.id}&month=2024-03`, 404);
      const sum = await hr.get('/people/attendance/summary?month=2024-03');
      expect(sum.rows.find((r: any) => r.employeeId === e.emp.id).present).toBe(1);
    });
  });

  describe('payroll', () => {
    it('prorates unpaid leave, freezes finalized runs, and journals the cost into Books once', async () => {
      const o = await org(); const month = prevMonth(); const WD = weekdays(month);
      await o.owner.post('/people/leave/types', { code: 'LOP', name: 'Unpaid Leave', paid: false });
      const lop = (await o.owner.get('/people/leave/types')).find((t: any) => t.code === 'LOP');
      const boss = await o.person('DEPARTMENT_HEAD');
      const e1 = await o.person('EMPLOYEE', { salary: 3000000, managerId: boss.emp.id });
      const e2 = await o.person('EMPLOYEE', { salary: 1000000 });
      await o.person('EMPLOYEE'); // no salary → no payslip
      // e1 takes one unpaid weekday in the month (first weekday)
      const first = [1, 2, 3, 4, 5].map((d) => `${month}-0${d}`).find((d) => ![0, 6].includes(new Date(d).getUTCDay()))!;
      const req = await e1.post('/people/leave/requests', { leaveTypeId: lop.id, startDate: first, endDate: first });
      await boss.post(`/people/leave/requests/${req.id}/decision`, { action: 'approve' });
      await e1.get('/people/payroll', 403);
      await o.owner.post('/people/payroll', { month: `${YEAR + 1}-01` }, 400); // future
      await o.owner.post('/people/payroll', { month: '2024-13' }, 400);
      const run = await o.owner.post('/people/payroll', { month });
      expect(run.workingDays).toBe(WD);
      const full = await o.owner.get(`/people/payroll/${run.id}`);
      expect(full.payslips).toHaveLength(2);
      const s1 = full.payslips.find((p: any) => p.employeeId === e1.emp.id), s2 = full.payslips.find((p: any) => p.employeeId === e2.emp.id);
      const exp1 = Math.round((3000000 * (WD - 1)) / WD);
      expect(s1).toMatchObject({ lopHalfDays: 2, netPaise: exp1, deductionPaise: 3000000 - exp1 });
      expect(s2).toMatchObject({ lopHalfDays: 0, netPaise: 1000000, deductionPaise: 0 });
      expect(Number(full.totalNetPaise)).toBe(exp1 + 1000000);
      // redraft is allowed while DRAFT (replaces slips, no duplicates)
      const again = await o.owner.post('/people/payroll', { month });
      expect(again.id).toBe(run.id); expect((await o.owner.get(`/people/payroll/${run.id}`)).payslips).toHaveLength(2);
      // employees see payslips only after finalization, and only their own
      expect((await e1.get('/people/payroll/mine')).items).toHaveLength(0);
      await o.owner.post(`/people/payroll/${run.id}/finalize`);
      await o.owner.post(`/people/payroll/${run.id}/finalize`, {}, 409);
      await o.owner.post('/people/payroll', { month }, 409);
      const mine = (await e1.get('/people/payroll/mine')).items;
      expect(mine).toHaveLength(1); expect(Number(mine[0].netPaise)).toBe(exp1);
      // frozen in the database
      await expect(raw.$executeRawUnsafe(`UPDATE hr_payslips SET "grossPaise" = 1, "netPaise" = 1 WHERE "runId" = '${run.id}'`)).rejects.toThrow(/immutable/);
      await expect(raw.$executeRawUnsafe(`DELETE FROM hr_payroll_runs WHERE id = '${run.id}'`)).rejects.toThrow(/immutable/);
      // Books journal: Dr Payroll Expense / Cr Salaries Payable for the net amount, exactly once
      await outbox.processAll(); await outbox.processAll();
      const je = await raw.$queryRawUnsafe<any[]>(`SELECT j.id, SUM(l."debitPaise") d, SUM(l."creditPaise") c FROM books_journal_entries j JOIN books_journal_lines l ON l."entryId" = j.id WHERE j."organizationId" = '${o.orgId}' AND j.source = 'PAYROLL' GROUP BY j.id`);
      expect(je).toHaveLength(1); expect(Number(je[0].d)).toBe(exp1 + 1000000); expect(Number(je[0].c)).toBe(exp1 + 1000000);
    });
  });
});
