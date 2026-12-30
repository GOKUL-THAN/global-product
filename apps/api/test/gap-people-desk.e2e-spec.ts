import { DeskWatch } from '../src/desk/desk-watch';
import { OutboxService } from '../src/integration/outbox.service';
import { bearer, createApp, registerOrg } from './helpers';

describe('Gap: encashment, payroll reversal, attendance, training, teams, escalation, files (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>;
  beforeAll(async () => { ctx = await createApp(); });
  afterAll(async () => { await ctx.app.close(); });

  async function setup() {
    const a = await registerOrg(() => ctx.http());
    const call = (m: 'get' | 'post' | 'put', ok: number) => async (url: string, body?: object, code = ok) =>
      { const r = await ctx.http()[m](url).set(bearer(a.accessToken)).send(body); if (r.status !== code) throw new Error(`${url} -> ${r.status} ${JSON.stringify(r.body)}`); return r.body; };
    const get = call('get', 200), post = call('post', 201), put = call('put', 200);
    const me = (await get('/auth/me')).user.id as string;
    return { ...a, get, post, put, me };
  }

  it('encashes leave into payroll, then reverses and reruns the month', async () => {
    const o = await setup();
    const month = new Date().toISOString().slice(0, 7);
    const year = Number(month.slice(0, 4));
    const emp = await o.post('/people/employees', { fullName: 'Asha Rao', email: 'asha@p.test', joinDate: `${year - 1}-01-01`, monthlyGrossPaise: 3000000 });
    const type = await o.post('/people/leave/types', { code: 'EL', name: 'Earned', annualHalfDays: 20 });
    await o.post('/people/leave/allocate', { year });
    await o.post('/people/leave/encash', { employeeId: emp.id, leaveTypeId: type.id, year, halfDays: 30 }, 409);
    const extra = await o.post('/people/leave/encash', { employeeId: emp.id, leaveTypeId: type.id, year, halfDays: 4 });
    expect(extra.amountPaise).toBe(200000);
    const run = await o.post('/people/payroll', { month });
    const slip = (await o.get(`/people/payroll/${run.id}`)).payslips[0];
    expect(slip.lines).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'ENCASH', amountPaise: 200000 })]));
    await o.post(`/people/payroll/${run.id}/finalize`);
    await ctx.app.get(OutboxService).processAll();
    await ctx.http().delete(`/people/pay-extras/${extra.id}`).set(bearer(o.accessToken)).expect(409);
    await o.post(`/people/payroll/${run.id}/reverse`, { reason: 'wrong salary' });
    await ctx.app.get(OutboxService).processAll();
    const net = async () => (await o.get('/books/reports/trial-balance')).rows.find((r: any) => r.code === '2300');
    expect((await net())?.creditPaise ?? 0).toBe(0);
    await o.post(`/people/payroll/${run.id}/finalize`);
    await ctx.app.get(OutboxService).processAll();
    expect((await net()).creditPaise).toBeGreaterThan(200000);
  });

  it('limits check-in to the office, and runs a course with limited seats', async () => {
    const o = await setup();
    const year = new Date().getUTCFullYear();
    await o.post('/people/employees', { fullName: 'Self', email: 'self@p.test', joinDate: `${year - 1}-01-01`, userId: o.me });
    await o.put('/people/attendance-rule', { enforce: true, allowedIps: [] }, 400);
    await o.put('/people/attendance-rule', { enforce: true, allowedIps: [], latitude: 12.9716, longitude: 77.5946, radiusM: 200 });
    await o.post('/people/attendance/check-in', { latitude: 13.1, longitude: 77.5946 }, 409);
    await o.post('/people/attendance/check-in', { latitude: 12.9717, longitude: 77.5946 });
    const course = await o.post('/people/courses', { title: 'Safety', seats: 1 });
    await o.post(`/people/courses/${course.id}/enrol`, {});
    await o.post(`/people/courses/${course.id}/enrol`, {}, 409);
    expect((await o.get('/people/courses')).items[0]).toMatchObject({ taken: 1 });
  });

  it('routes by category, escalates once, and checks custom ticket forms', async () => {
    const o = await setup();
    const team = await o.post('/desk/teams', { name: 'Billing', memberIds: [o.me], categories: ['Billing'] });
    await o.post('/desk/escalation-rules', { name: 'Late reply', trigger: 'FIRST_RESPONSE_OVERDUE', setPriority: 'URGENT', notifyUserId: o.me });
    const t = await o.post('/desk/tickets', { subject: 'Refund', category: 'billing', requesterName: 'Ravi', requesterEmail: 'r@x.test' });
    expect(t.teamId).toBe(team.id);
    const later = new Date(Date.now() + 40 * 86400e3);
    expect(await ctx.app.get(DeskWatch).escalate(later)).toBeGreaterThanOrEqual(1);
    await ctx.app.get(DeskWatch).escalate(later);
    const after = await o.get(`/desk/tickets/${t.id}`);
    expect(after.priority).toBe('URGENT');
    expect(after.escalatedRuleIds).toHaveLength(1);
    const form = await o.post('/desk/forms', { name: 'Refund', fields: [{ key: 'order', label: 'Order number', type: 'text', required: true }, { key: 'reason', label: 'Reason', type: 'select', options: ['Late', 'Damaged'] }] });
    await o.put(`/desk/tickets/${t.id}/form`, { formId: form.id, values: {} }, 400);
    await o.put(`/desk/tickets/${t.id}/form`, { formId: form.id, values: { order: 'A1', reason: 'Other' } }, 400);
    expect((await o.put(`/desk/tickets/${t.id}/form`, { formId: form.id, values: { order: 'A1', reason: 'Late' } })).answers).toHaveLength(2);
  });

  it('attaches files to a task and finds the critical path', async () => {
    const o = await setup();
    const p = await o.post('/projects', { name: 'Build' });
    const a = await o.post(`/projects/${p.id}/tasks`, { title: 'Design', startDate: '2026-01-01', dueDate: '2026-01-03' });
    const b = await o.post(`/projects/${p.id}/tasks`, { title: 'Make', startDate: '2026-01-04', dueDate: '2026-01-05' });
    await o.post(`/projects/tasks/${b.id}/dependencies`, { dependsOnId: a.id });
    expect(await o.get(`/projects/${p.id}/critical-path`)).toMatchObject({ durationDays: 5 });
    await ctx.http().post(`/projects/tasks/${a.id}/files`).set(bearer(o.accessToken)).attach('file', Buffer.from('hello'), 'notes.txt').expect(201);
    const file = (await o.get(`/projects/tasks/${a.id}/files`)).items[0];
    await ctx.http().delete(`/projects/files/${file.id}`).set(bearer(o.accessToken)).expect(200);
    await ctx.http().get(`/projects/files/${file.id}/download`).set(bearer(o.accessToken)).expect(404);
  });
});
