import { NotificationService } from '../common/notification.service';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { dayIn, orgDay, orgZone } from '../common/time';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import * as d from './people.dto';
import { applyComponents } from './pay';

type Tx = Prisma.TransactionClient;
type EmpRow = Prisma.HrEmployeeGetPayload<object>;
const dayOf = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00.000Z`);
const iso = (dt: Date) => dt.toISOString().slice(0, 10);
const clean = (o: any) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const pg = (q: d.ListQ, def = 20) => ({ page: q.page ?? 1, pageSize: q.pageSize ?? def });
const addDays = (dt: Date, n: number) => new Date(dt.getTime() + n * 86400e3);
const isWeekend = (dt: Date) => [0, 6].includes(dt.getUTCDay());
/** Working days (Mon–Fri, not a holiday) in [from, to], as ISO strings. */
export function workingDays(from: Date, to: Date, holidays: Set<string>) {
  const out: string[] = [];
  for (let t = from; t <= to; t = addDays(t, 1)) if (!isWeekend(t) && !holidays.has(iso(t))) out.push(iso(t));
  return out;
}
const monthRange = (m: string) => { const [y, mo] = m.split('-').map(Number); return { from: new Date(Date.UTC(y, mo - 1, 1)), to: new Date(Date.UTC(y, mo, 0)) }; };
const SAFE = ['id', 'code', 'fullName', 'email', 'phone', 'designation', 'workLocation', 'employmentType', 'status', 'joinDate', 'departmentId', 'managerId'] as const;
const pick = (e: any, keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, e[k]]));

/** Half-days earned by now: a twelfth of the yearly figure for each month of the year the person has worked, the current month included. */
function earned(annual: number, joinDate: Date, year: number, now = new Date()) {
  if (year > now.getUTCFullYear()) return 0;
  const last = year < now.getUTCFullYear() ? 11 : now.getUTCMonth();
  const first = joinDate.getUTCFullYear() === year ? joinDate.getUTCMonth() : joinDate.getUTCFullYear() > year ? 12 : 0;
  return Math.floor((annual * Math.max(0, last - first + 1)) / 12);
}

@Injectable()
export class PeopleService {
  constructor(private prisma: PrismaService, private audit: AuditService, private notices: NotificationService) {}
  private log(u: AuthUser, action: string, entityId?: string, metadata?: any) { return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `people.${action}`, entity: 'employee', entityId, metadata }); }
  private isAdmin(u: AuthUser) { return u.permissions.has('people.admin'); }
  private isHr(u: AuthUser) { return this.isAdmin(u) || u.permissions.has('people.write'); }
  private uniq(e: any, msg: string): never { if (e?.code === 'P2002') throw new ConflictException(msg); throw e; }
  private meEmp(u: AuthUser): Promise<EmpRow>;
  private meEmp(u: AuthUser, required: false): Promise<EmpRow | null>;
  private meEmp(u: AuthUser, required: boolean): Promise<EmpRow | null>;
  private async meEmp(u: AuthUser, required = true): Promise<EmpRow | null> {
    const e = await this.prisma.hrEmployee.findFirst({ where: { organizationId: u.organizationId, userId: u.id } });
    if (!e && required) throw new NotFoundException('No employee profile is linked to your account — ask HR to link it');
    return e;
  }
  private async holidayRows(org: string, from: Date, to: Date) {
    return this.prisma.hrHoliday.findMany({ where: { organizationId: org, date: { gte: from, lte: to } } });
  }
  /** Company-wide holidays plus those of one work location. */
  private holidaysAt(rows: { date: Date; location: string }[], location?: string | null) {
    const here = (location ?? '').trim().toLowerCase();
    return new Set(rows.filter((h) => !h.location || h.location === here).map((h) => iso(h.date)));
  }
  private async holidaySet(org: string, from: Date, to: Date, location?: string | null) {
    return this.holidaysAt(await this.holidayRows(org, from, to), location);
  }
  async updateMe(u: AuthUser, b: d.SelfPatchDto) {
    const e = await this.meEmp(u);
    const data = { phone: b.phone, personalPhone: b.personalPhone, address: b.address };
    await this.prisma.hrEmployee.update({ where: { id: e!.id }, data });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'people.employee.self_updated', entity: 'hr_employee', entityId: e!.id, metadata: { fields: Object.entries(data).filter(([, v]) => v !== undefined).map(([k]) => k) } });
    return this.me(u);
  }
  private async nextCode(tx: Tx, org: string) {
    const r = await tx.$queryRaw<{ n: number }[]>`INSERT INTO hr_sequences ("organizationId", key, next) VALUES (${org}::uuid, 'EMP', 2) ON CONFLICT ("organizationId", key) DO UPDATE SET next = hr_sequences.next + 1 RETURNING next - 1 AS n`;
    return `EMP-${String(r[0].n).padStart(4, '0')}`;
  }

  /** Org logins that are not yet linked to an employee record (for the link picker). */
  async unlinkedUsers(u: AuthUser) {
    const linked = (await this.prisma.hrEmployee.findMany({ where: { organizationId: u.organizationId, userId: { not: null } }, select: { userId: true } })).map((e) => e.userId!);
    const rows = await this.prisma.organizationUser.findMany({ where: { organizationId: u.organizationId, status: 'ACTIVE', userId: { notIn: linked } }, include: { user: { select: { id: true, fullName: true, email: true } } } });
    return rows.map((r) => r.user).sort((a, b) => a.fullName.localeCompare(b.fullName));
  }

  // ───────── departments ─────────
  departments(u: AuthUser) { return this.prisma.hrDepartment.findMany({ where: { organizationId: u.organizationId }, orderBy: { name: 'asc' } }); }
  async createDepartment(u: AuthUser, b: d.DepartmentDto) { try { return await this.prisma.hrDepartment.create({ data: { organizationId: u.organizationId, name: b.name } }); } catch (e) { this.uniq(e, 'Department already exists'); } }
  async deleteDepartment(u: AuthUser, id: string) {
    const dep = await this.prisma.hrDepartment.findFirst({ where: { id, organizationId: u.organizationId } }); if (!dep) throw new NotFoundException('Department not found');
    if (await this.prisma.hrEmployee.count({ where: { organizationId: u.organizationId, departmentId: id } })) throw new ConflictException('Department still has employees');
    await this.prisma.hrDepartment.delete({ where: { id } }); return { deleted: true };
  }

  // ───────── employees ─────────
  private async refs(u: AuthUser, b: { departmentId?: string; managerId?: string; userId?: string }, selfId?: string) {
    const o = u.organizationId;
    if (b.departmentId && !(await this.prisma.hrDepartment.findFirst({ where: { id: b.departmentId, organizationId: o } }))) throw new BadRequestException('Department not found');
    if (b.managerId) {
      if (b.managerId === selfId) throw new BadRequestException('An employee cannot report to themselves');
      const m = await this.prisma.hrEmployee.findFirst({ where: { id: b.managerId, organizationId: o, status: 'ACTIVE' } }); if (!m) throw new BadRequestException('Manager not found or not active');
      for (let cur: string | null = m.managerId, i = 0; cur && i < 30; i++) { if (cur === selfId) throw new BadRequestException('That would create a reporting loop'); cur = (await this.prisma.hrEmployee.findUnique({ where: { id: cur }, select: { managerId: true } }))?.managerId ?? null; }
    }
    if (b.userId) {
      if (!(await this.prisma.organizationUser.findFirst({ where: { organizationId: o, userId: b.userId, status: 'ACTIVE' } }))) throw new BadRequestException('User is not an active member of this organization');
      if (await this.prisma.hrEmployee.findFirst({ where: { organizationId: o, userId: b.userId, ...(selfId ? { id: { not: selfId } } : {}) } })) throw new ConflictException('That login is already linked to another employee');
    }
  }
  private async insertEmployee(tx: Tx, u: AuthUser, b: d.EmployeeDto, salary: bigint) {
    const emp = await tx.hrEmployee.create({ data: { organizationId: u.organizationId, code: await this.nextCode(tx, u.organizationId), userId: b.userId, fullName: b.fullName, email: b.email.toLowerCase(), phone: b.phone, departmentId: b.departmentId, designation: b.designation, managerId: b.managerId, employmentType: b.employmentType ?? 'FULL_TIME', workLocation: b.workLocation, joinDate: dayOf(b.joinDate), dob: b.dob ? dayOf(b.dob) : undefined, personalPhone: b.personalPhone, address: b.address, monthlyGrossPaise: salary } });
    await this.allocateTx(tx, u.organizationId, new Date().getUTCFullYear(), u.id, emp.id);
    return emp;
  }
  /** For other modules that create an employee inside their own transaction (Recruit). The salary comes from their approved record. */
  async createEmployeeTx(tx: Tx, u: AuthUser, b: d.EmployeeDto, salary: bigint) {
    await this.refs(u, b);
    if (await tx.hrEmployee.findFirst({ where: { organizationId: u.organizationId, email: b.email.toLowerCase() } })) throw new ConflictException('An employee with that email already exists');
    return this.insertEmployee(tx, u, b, salary);
  }
  async createEmployee(u: AuthUser, b: d.EmployeeDto) {
    if (b.monthlyGrossPaise !== undefined && !this.isAdmin(u)) throw new ForbiddenException('Only People admins can set salary');
    await this.refs(u, b);
    try {
      const e = await this.prisma.$transaction(async (tx) => {
        return this.insertEmployee(tx, u, b, BigInt(b.monthlyGrossPaise ?? 0));
      });
      await this.log(u, 'employee.created', e.id); return this.view(u, e, null);
    } catch (e: any) { this.uniq(e, e?.meta?.target?.includes('userId') ? 'That login is already linked to another employee' : 'An employee with that email already exists'); }
  }
  /** Shapes an employee record for a viewer: sensitive fields only for People admins and the employee themself. */
  private async view(u: AuthUser, e: any, me: { id: string } | null) {
    const full = this.isAdmin(u) || me?.id === e.id;
    const base: any = { ...pick(e, SAFE), joinDate: e.joinDate, exitDate: e.exitDate };
    if (full) Object.assign(base, pick(e, ['dob', 'personalPhone', 'address', 'monthlyGrossPaise', 'userId']));
    return base;
  }
  async listEmployees(u: AuthUser, q: d.ListQ) {
    const { page, pageSize } = pg(q); const where: Prisma.HrEmployeeWhereInput = { organizationId: u.organizationId };
    if (q.status) where.status = q.status; if (q.departmentId) where.departmentId = q.departmentId;
    if (q.q) where.OR = [{ fullName: { contains: q.q, mode: 'insensitive' } }, { email: { contains: q.q, mode: 'insensitive' } }, { code: { contains: q.q, mode: 'insensitive' } }];
    const [total, items] = await Promise.all([this.prisma.hrEmployee.count({ where }), this.prisma.hrEmployee.findMany({ where, orderBy: { code: 'asc' }, skip: (page - 1) * pageSize, take: pageSize })]);
    return { total, page, pageSize, items: await this.decorate(u.organizationId, items.map((e) => pick(e, SAFE))) };
  }
  private async decorate(org: string, items: any[]) {
    const [deps, mgrs] = await Promise.all([this.prisma.hrDepartment.findMany({ where: { organizationId: org } }), this.prisma.hrEmployee.findMany({ where: { id: { in: items.map((i) => i.managerId).filter(Boolean) } }, select: { id: true, fullName: true } })]);
    return items.map((i) => ({ ...i, department: deps.find((x) => x.id === i.departmentId)?.name ?? null, manager: mgrs.find((x) => x.id === i.managerId)?.fullName ?? null }));
  }
  async directory(u: AuthUser, q: d.ListQ) {
    const { page, pageSize } = pg(q, 30); const where: Prisma.HrEmployeeWhereInput = { organizationId: u.organizationId, status: 'ACTIVE' };
    if (q.departmentId) where.departmentId = q.departmentId; if (q.q) where.OR = [{ fullName: { contains: q.q, mode: 'insensitive' } }, { designation: { contains: q.q, mode: 'insensitive' } }];
    const [total, items] = await Promise.all([this.prisma.hrEmployee.count({ where }), this.prisma.hrEmployee.findMany({ where, orderBy: { fullName: 'asc' }, skip: (page - 1) * pageSize, take: pageSize })]);
    return { total, page, pageSize, items: await this.decorate(u.organizationId, items.map((e) => pick(e, ['id', 'code', 'fullName', 'email', 'phone', 'designation', 'workLocation', 'departmentId', 'managerId']))) };
  }
  async getEmployee(u: AuthUser, id: string) {
    const e = await this.prisma.hrEmployee.findFirst({ where: { id, organizationId: u.organizationId } }); if (!e) throw new NotFoundException('Employee not found');
    const me = await this.meEmp(u, false);
    if (!this.isHr(u) && me?.id !== e.id && me?.id !== e.managerId) throw new NotFoundException('Employee not found'); // others use the directory
    const [v] = await this.decorate(u.organizationId, [await this.view(u, e, me)]); return v;
  }
  async me(u: AuthUser) {
    const e = await this.meEmp(u); const [v] = await this.decorate(u.organizationId, [await this.view(u, e, e)]);
    const reports = await this.prisma.hrEmployee.count({ where: { managerId: e.id, status: 'ACTIVE' } });
    return { ...v, directReports: reports };
  }
  async patchEmployee(u: AuthUser, id: string, b: d.EmployeePatchDto) {
    const e = await this.prisma.hrEmployee.findFirst({ where: { id, organizationId: u.organizationId } }); if (!e) throw new NotFoundException('Employee not found');
    if (e.status === 'EXITED') throw new ConflictException('Employee has exited');
    if (b.monthlyGrossPaise !== undefined && !this.isAdmin(u)) throw new ForbiddenException('Only People admins can change salary');
    await this.refs(u, b, id);
    const data: any = clean(b); if (data.email) data.email = data.email.toLowerCase(); if (data.dob) data.dob = dayOf(data.dob); if (data.monthlyGrossPaise !== undefined) data.monthlyGrossPaise = BigInt(data.monthlyGrossPaise);
    try { const r = await this.prisma.hrEmployee.update({ where: { id }, data }); await this.log(u, 'employee.updated', id, { fields: Object.keys(data), salary: b.monthlyGrossPaise !== undefined }); return this.view(u, r, null); }
    catch (x: any) { this.uniq(x, x?.meta?.target?.includes('userId') ? 'That login is already linked to another employee' : 'An employee with that email already exists'); }
  }
  async exitEmployee(u: AuthUser, id: string, b: d.ExitDto) {
    const e = await this.prisma.hrEmployee.findFirst({ where: { id, organizationId: u.organizationId } }); if (!e) throw new NotFoundException('Employee not found');
    if (e.status === 'EXITED') throw new ConflictException('Employee has already exited');
    if (dayOf(b.exitDate) < e.joinDate) throw new BadRequestException('exitDate cannot be before joinDate');
    await this.prisma.$transaction(async (tx) => {
      await tx.hrEmployee.update({ where: { id }, data: { status: 'EXITED', exitDate: dayOf(b.exitDate) } });
      await tx.hrEmployee.updateMany({ where: { managerId: id }, data: { managerId: e.managerId } }); // reports move up one level
      const pending = await tx.hrLeaveRequest.findMany({ where: { employeeId: id, status: 'PENDING' } });
      for (const r of pending) await this.cancelTx(tx, r, u.id, 'Employee exited');
      const future = await tx.hrLeaveRequest.findMany({ where: { employeeId: id, status: 'APPROVED', startDate: { gt: dayOf(b.exitDate) } } });
      for (const r of future) await this.cancelTx(tx, r, u.id, 'Employee exited');
    });
    await this.log(u, 'employee.exited', id); return { exited: true };
  }

  // ───────── leave: types, balances ─────────
  leaveTypes(u: AuthUser) { return this.prisma.hrLeaveType.findMany({ where: { organizationId: u.organizationId }, orderBy: { code: 'asc' } }); }
  async createLeaveType(u: AuthUser, b: d.LeaveTypeDto) { try { return await this.prisma.hrLeaveType.create({ data: { organizationId: u.organizationId, code: b.code, name: b.name, paid: b.paid ?? true, annualHalfDays: (b.paid ?? true) ? b.annualHalfDays ?? 0 : 0, accrual: b.accrual, carryForwardHalfDays: (b.paid ?? true) ? b.carryForwardHalfDays ?? 0 : 0 } }); } catch (e) { this.uniq(e, 'Leave type code already exists'); } }
  async patchLeaveType(u: AuthUser, id: string, b: d.LeaveTypePatchDto) {
    const t = await this.prisma.hrLeaveType.findFirst({ where: { id, organizationId: u.organizationId } }); if (!t) throw new NotFoundException('Leave type not found');
    if (!t.paid && (b.annualHalfDays || b.carryForwardHalfDays)) throw new BadRequestException('Unpaid leave has no entitlement');
    return this.prisma.hrLeaveType.update({ where: { id }, data: clean(b) });
  }
  private async allocateTx(tx: Tx, org: string, year: number, by: string, onlyEmployee?: string) {
    const types = await tx.hrLeaveType.findMany({ where: { organizationId: org, isActive: true, paid: true, annualHalfDays: { gt: 0 } } });
    const emps = await tx.hrEmployee.findMany({ where: { organizationId: org, status: 'ACTIVE', ...(onlyEmployee ? { id: onlyEmployee } : {}) }, select: { id: true, joinDate: true } });
    let created = 0;
    for (const e of emps) for (const t of types) {
      const entitled = t.accrual === 'MONTHLY' ? earned(t.annualHalfDays, e.joinDate, year) : t.annualHalfDays;
      const n = await tx.$executeRaw`INSERT INTO hr_leave_balances (id, "organizationId", "employeeId", "leaveTypeId", year, "allottedHalfDays") VALUES (gen_random_uuid(), ${org}::uuid, ${e.id}::uuid, ${t.id}::uuid, ${year}::int, ${entitled}::int) ON CONFLICT ("employeeId", "leaveTypeId", year) DO NOTHING`;
      if (!n) continue;
      created++;
      await tx.hrLeaveLedger.create({ data: { organizationId: org, employeeId: e.id, leaveTypeId: t.id, year, deltaHalfDays: entitled, reason: 'ALLOCATION', createdById: by } });
      if (!t.carryForwardHalfDays) continue;
      // Unused means neither taken nor still awaiting a decision. Added once, with the year's own allocation.
      const last = await tx.hrLeaveBalance.findFirst({ where: { organizationId: org, employeeId: e.id, leaveTypeId: t.id, year: year - 1 } });
      const carried = last ? Math.min(t.carryForwardHalfDays, Math.max(0, last.allottedHalfDays - last.usedHalfDays - last.pendingHalfDays)) : 0;
      if (!carried) continue;
      await tx.hrLeaveBalance.updateMany({ where: { employeeId: e.id, leaveTypeId: t.id, year }, data: { allottedHalfDays: { increment: carried } } });
      await tx.hrLeaveLedger.create({ data: { organizationId: org, employeeId: e.id, leaveTypeId: t.id, year, deltaHalfDays: carried, reason: 'CARRY_FORWARD', createdById: by } });
    }
    return created;
  }
  /** Tops up monthly-earned leave to what is due by now. Safe to run any number of times. */
  async accrueDue(organizationId?: string, now = new Date()) {
    const types = await this.prisma.hrLeaveType.findMany({ where: { organizationId, accrual: 'MONTHLY', isActive: true, paid: true } });
    let topped = 0;
    for (const t of types) {
      const local = new Date(`${await orgDay(this.prisma, t.organizationId, now)}T00:00:00Z`);
      const year = local.getUTCFullYear();
      const balances = await this.prisma.hrLeaveBalance.findMany({ where: { organizationId: t.organizationId, leaveTypeId: t.id, year } });
      const emps = await this.prisma.hrEmployee.findMany({ where: { id: { in: balances.map((b) => b.employeeId) }, status: 'ACTIVE' }, select: { id: true, joinDate: true } });
      for (const e of emps) {
        topped += await this.prisma.$transaction(async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'accrual' + e.id + t.id}))`;
          const had = await tx.hrLeaveLedger.aggregate({ where: { employeeId: e.id, leaveTypeId: t.id, year, reason: { in: ['ALLOCATION', 'ACCRUAL'] } }, _sum: { deltaHalfDays: true } });
          const due = earned(t.annualHalfDays, e.joinDate, year, local) - (had._sum.deltaHalfDays ?? 0);
          if (due <= 0) return 0;
          await tx.hrLeaveBalance.updateMany({ where: { employeeId: e.id, leaveTypeId: t.id, year }, data: { allottedHalfDays: { increment: due } } });
          await tx.hrLeaveLedger.create({ data: { organizationId: t.organizationId, employeeId: e.id, leaveTypeId: t.id, year, deltaHalfDays: due, reason: 'ACCRUAL' } });
          return 1;
        });
      }
    }
    return topped;
  }
  private accrualTimer?: NodeJS.Timeout;
  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.accrualTimer = setInterval(() => void this.accrueDue().catch(() => undefined), 6 * 3_600_000);
    this.accrualTimer.unref();
  }
  onModuleDestroy() { clearInterval(this.accrualTimer); }
  async allocate(u: AuthUser, b: d.AllocateDto) { const created = await this.prisma.$transaction((tx) => this.allocateTx(tx, u.organizationId, b.year, u.id)); await this.log(u, 'leave.allocated', undefined, { year: b.year, created }); return { created }; }
  async adjust(u: AuthUser, b: d.AdjustDto) {
    const [e, t] = await Promise.all([this.prisma.hrEmployee.findFirst({ where: { id: b.employeeId, organizationId: u.organizationId } }), this.prisma.hrLeaveType.findFirst({ where: { id: b.leaveTypeId, organizationId: u.organizationId, paid: true } })]);
    if (!e || !t) throw new BadRequestException('Employee or (paid) leave type not found'); if (b.deltaHalfDays === 0) throw new BadRequestException('delta cannot be zero');
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`INSERT INTO hr_leave_balances (id, "organizationId", "employeeId", "leaveTypeId", year, "allottedHalfDays") VALUES (gen_random_uuid(), ${u.organizationId}::uuid, ${e.id}::uuid, ${t.id}::uuid, ${b.year}::int, GREATEST(${b.deltaHalfDays}::int, 0)) ON CONFLICT ("employeeId", "leaveTypeId", year) DO UPDATE SET "allottedHalfDays" = hr_leave_balances."allottedHalfDays" + ${b.deltaHalfDays}::int`;
        await tx.hrLeaveLedger.create({ data: { organizationId: u.organizationId, employeeId: e.id, leaveTypeId: t.id, year: b.year, deltaHalfDays: b.deltaHalfDays, reason: 'ADJUSTMENT', createdById: u.id } });
      });
    } catch (x: any) { if (String(x?.message).includes('hr_bal_bounds') || x?.code === 'P2010') throw new ConflictException('Adjustment would drop the balance below leave already taken or pending'); throw x; }
    await this.log(u, 'leave.adjusted', e.id, { delta: b.deltaHalfDays, reason: b.reason }); return { adjusted: true };
  }
  private async canSee(u: AuthUser, employeeId: string) {
    const me = await this.meEmp(u, false);
    if (me?.id === employeeId || this.isHr(u)) return me;
    const e = await this.prisma.hrEmployee.findFirst({ where: { id: employeeId, organizationId: u.organizationId } });
    if (!e || !me || e.managerId !== me.id) throw new NotFoundException('Employee not found');
    return me;
  }
  async balances(u: AuthUser, q: d.ListQ) {
    const me = await this.meEmp(u, !q.employeeId); const employeeId = q.employeeId ?? me!.id; await this.canSee(u, employeeId);
    const year = q.year ?? new Date().getUTCFullYear();
    const [rows, types] = await Promise.all([this.prisma.hrLeaveBalance.findMany({ where: { organizationId: u.organizationId, employeeId, year } }), this.prisma.hrLeaveType.findMany({ where: { organizationId: u.organizationId } })]);
    return { year, items: rows.map((r) => { const t = types.find((x) => x.id === r.leaveTypeId)!; return { leaveTypeId: t.id, code: t.code, name: t.name, allottedHalfDays: r.allottedHalfDays, usedHalfDays: r.usedHalfDays, pendingHalfDays: r.pendingHalfDays, availableHalfDays: r.allottedHalfDays - r.usedHalfDays - r.pendingHalfDays }; }) };
  }

  // ───────── leave requests ─────────
  async requestLeave(u: AuthUser, b: d.LeaveRequestDto) {
    const emp = await this.meEmp(u); if (emp.status !== 'ACTIVE') throw new ConflictException('Employee is not active');
    const t = await this.prisma.hrLeaveType.findFirst({ where: { id: b.leaveTypeId, organizationId: u.organizationId, isActive: true } }); if (!t) throw new BadRequestException('Leave type not found');
    const s = dayOf(b.startDate), e = dayOf(b.endDate);
    if (e < s) throw new BadRequestException('endDate cannot be before startDate');
    if (s < emp.joinDate) throw new BadRequestException('Leave cannot start before the joining date');
    if (s.getUTCFullYear() !== e.getUTCFullYear()) throw new BadRequestException('A request cannot span two calendar years — split it');
    if (e.getTime() - s.getTime() > 120 * 86400e3) throw new BadRequestException('A single request cannot exceed 120 days');
    if (b.halfDay && s.getTime() !== e.getTime()) throw new BadRequestException('A half day is a single date');
    const days = workingDays(s, e, await this.holidaySet(u.organizationId, s, e, emp.workLocation));
    if (!days.length) throw new BadRequestException('The selected dates contain no working days (weekends and holidays are excluded)');
    const halfDays = b.halfDay ? 1 : days.length * 2; const year = s.getUTCFullYear();
    const r = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'leave' + emp.id}))`;
      if (await tx.hrLeaveRequest.findFirst({ where: { employeeId: emp.id, status: { in: ['PENDING', 'APPROVED'] }, startDate: { lte: e }, endDate: { gte: s } } })) throw new ConflictException('You already have leave requested or approved on some of these dates');
      if (t.paid) {
        const n = await tx.$executeRaw`UPDATE hr_leave_balances SET "pendingHalfDays" = "pendingHalfDays" + ${halfDays}::int WHERE "employeeId" = ${emp.id}::uuid AND "leaveTypeId" = ${t.id}::uuid AND year = ${year}::int AND "usedHalfDays" + "pendingHalfDays" + ${halfDays}::int <= "allottedHalfDays"`;
        if (!n) throw new ConflictException(`Insufficient ${t.name} balance for ${year}`);
      }
      const req = await tx.hrLeaveRequest.create({ data: { organizationId: u.organizationId, employeeId: emp.id, leaveTypeId: t.id, startDate: s, endDate: e, halfDay: !!b.halfDay, halfDays, year, reason: b.reason } });
      await tx.outboxEvent.create({ data: { organizationId: u.organizationId, type: 'people.leave.requested', payload: { requestId: req.id } } });
      return req;
    });
    await this.log(u, 'leave.requested', r.id, { halfDays });
    const manager = emp.managerId ? await this.prisma.hrEmployee.findUnique({ where: { id: emp.managerId }, select: { userId: true } }) : null;
    await this.notices.notify(u.organizationId, [manager?.userId], { title: `${emp.fullName} requested leave`, body: `${b.startDate.slice(0, 10)} to ${b.endDate.slice(0, 10)}`, link: '/people/leave' }, u.id);
    return r;
  }
  async listRequests(u: AuthUser, q: d.ListQ) {
    const { page, pageSize } = pg(q); const me = await this.meEmp(u, false); const where: Prisma.HrLeaveRequestWhereInput = { organizationId: u.organizationId };
    const scope = q.scope ?? 'mine';
    if (scope === 'all') { if (!this.isHr(u)) throw new ForbiddenException('HR access required'); }
    else if (scope === 'team') { const reports = await this.prisma.hrEmployee.findMany({ where: { managerId: me?.id ?? '00000000-0000-0000-0000-000000000000' }, select: { id: true } }); where.employeeId = { in: reports.map((r) => r.id) }; }
    else where.employeeId = me?.id ?? '00000000-0000-0000-0000-000000000000';
    if (q.status) where.status = q.status; if (q.employeeId && scope === 'all') where.employeeId = q.employeeId;
    const [total, items] = await Promise.all([this.prisma.hrLeaveRequest.count({ where }), this.prisma.hrLeaveRequest.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize })]);
    const [emps, types] = await Promise.all([this.prisma.hrEmployee.findMany({ where: { id: { in: items.map((i) => i.employeeId) } }, select: { id: true, fullName: true, code: true } }), this.prisma.hrLeaveType.findMany({ where: { organizationId: u.organizationId } })]);
    return { total, page, pageSize, items: items.map((r) => ({ ...r, employee: emps.find((e) => e.id === r.employeeId), leaveType: types.find((t) => t.id === r.leaveTypeId)?.name, leaveCode: types.find((t) => t.id === r.leaveTypeId)?.code })) };
  }
  /** Releases a request's reservation / usage. Caller guarantees the request is PENDING or an APPROVED future request. */
  private async cancelTx(tx: Tx, r: { id: string; status: string; employeeId: string; leaveTypeId: string; halfDays: number; year: number; organizationId: string }, by: string, note: string) {
    const upd = await tx.hrLeaveRequest.updateMany({ where: { id: r.id, status: r.status }, data: { status: 'CANCELLED', decidedById: by, decidedAt: new Date(), decisionNote: note } });
    if (!upd.count) throw new ConflictException('Request changed — please refresh');
    const t = await tx.hrLeaveType.findUnique({ where: { id: r.leaveTypeId } });
    if (t?.paid) {
      if (r.status === 'PENDING') await tx.$executeRaw`UPDATE hr_leave_balances SET "pendingHalfDays" = "pendingHalfDays" - ${r.halfDays}::int WHERE "employeeId" = ${r.employeeId}::uuid AND "leaveTypeId" = ${r.leaveTypeId}::uuid AND year = ${r.year}::int`;
      else { await tx.$executeRaw`UPDATE hr_leave_balances SET "usedHalfDays" = "usedHalfDays" - ${r.halfDays}::int WHERE "employeeId" = ${r.employeeId}::uuid AND "leaveTypeId" = ${r.leaveTypeId}::uuid AND year = ${r.year}::int`; await tx.hrLeaveLedger.create({ data: { organizationId: r.organizationId, employeeId: r.employeeId, leaveTypeId: r.leaveTypeId, year: r.year, deltaHalfDays: r.halfDays, reason: 'LEAVE_CANCELLED', refId: r.id, createdById: by } }); }
    }
  }
  async cancelRequest(u: AuthUser, id: string) {
    const r = await this.prisma.hrLeaveRequest.findFirst({ where: { id, organizationId: u.organizationId } }); if (!r) throw new NotFoundException('Leave request not found');
    const me = await this.meEmp(u, false);
    if (r.employeeId !== me?.id && !this.isHr(u)) throw new NotFoundException('Leave request not found');
    if (r.status === 'APPROVED' && r.startDate <= dayOf(await orgDay(this.prisma, u.organizationId))) throw new ConflictException('Leave that has already started cannot be cancelled — ask HR to adjust the balance');
    if (!['PENDING', 'APPROVED'].includes(r.status)) throw new ConflictException(`A ${r.status.toLowerCase()} request cannot be cancelled`);
    await this.prisma.$transaction((tx) => this.cancelTx(tx, r, u.id, r.employeeId === me?.id ? 'Cancelled by employee' : 'Cancelled by HR'));
    await this.log(u, 'leave.cancelled', id); return { cancelled: true };
  }
  async decide(u: AuthUser, id: string, b: d.DecisionDto) {
    if (b.action === 'reject' && !b.note) throw new BadRequestException('A note is required when rejecting');
    const r = await this.prisma.hrLeaveRequest.findFirst({ where: { id, organizationId: u.organizationId } }); if (!r) throw new NotFoundException('Leave request not found');
    const emp = await this.prisma.hrEmployee.findUniqueOrThrow({ where: { id: r.employeeId } }); const me = await this.meEmp(u, false);
    const isManager = !!me && emp.managerId === me.id;
    if (!isManager && !this.isHr(u)) throw new NotFoundException('Leave request not found');
    if (emp.id === me?.id && !this.isAdmin(u)) throw new ForbiddenException('You cannot decide your own leave');
    await this.prisma.$transaction(async (tx) => {
      const t = await tx.hrLeaveType.findUniqueOrThrow({ where: { id: r.leaveTypeId } });
      const n = await tx.hrLeaveRequest.updateMany({ where: { id, status: 'PENDING' }, data: { status: b.action === 'approve' ? 'APPROVED' : 'REJECTED', decidedById: u.id, decidedAt: new Date(), decisionNote: b.note } });
      if (!n.count) throw new ConflictException('This request is no longer pending');
      if (!t.paid) return;
      if (b.action === 'approve') {
        await tx.$executeRaw`UPDATE hr_leave_balances SET "pendingHalfDays" = "pendingHalfDays" - ${r.halfDays}::int, "usedHalfDays" = "usedHalfDays" + ${r.halfDays}::int WHERE "employeeId" = ${r.employeeId}::uuid AND "leaveTypeId" = ${r.leaveTypeId}::uuid AND year = ${r.year}::int`;
        await tx.hrLeaveLedger.create({ data: { organizationId: u.organizationId, employeeId: r.employeeId, leaveTypeId: r.leaveTypeId, year: r.year, deltaHalfDays: -r.halfDays, reason: 'LEAVE_APPROVED', refId: id, createdById: u.id } });
      } else await tx.$executeRaw`UPDATE hr_leave_balances SET "pendingHalfDays" = "pendingHalfDays" - ${r.halfDays}::int WHERE "employeeId" = ${r.employeeId}::uuid AND "leaveTypeId" = ${r.leaveTypeId}::uuid AND year = ${r.year}::int`;
    });
    await this.log(u, `leave.${b.action}d`, id);
    await this.notices.notify(u.organizationId, [emp.userId], { title: `Your leave request was ${b.action === 'approve' ? 'approved' : 'rejected'}`, body: b.note, link: '/people/leave' }, u.id);
    return this.prisma.hrLeaveRequest.findUnique({ where: { id } });
  }

  // ───────── holidays ─────────
  holidays(u: AuthUser, q: d.ListQ) { const y = q.year ?? new Date().getUTCFullYear(); return this.prisma.hrHoliday.findMany({ where: { organizationId: u.organizationId, date: { gte: new Date(Date.UTC(y, 0, 1)), lte: new Date(Date.UTC(y, 11, 31)) } }, orderBy: { date: 'asc' } }); }
  async createHoliday(u: AuthUser, b: d.HolidayDto) { try { return await this.prisma.hrHoliday.create({ data: { organizationId: u.organizationId, date: dayOf(b.date), name: b.name, location: (b.location ?? '').trim().toLowerCase() } }); } catch (e) { this.uniq(e, 'There is already a holiday on that date'); } }
  async deleteHoliday(u: AuthUser, id: string) { const r = await this.prisma.hrHoliday.deleteMany({ where: { id, organizationId: u.organizationId } }); if (!r.count) throw new NotFoundException('Holiday not found'); return { deleted: true }; }

  // ───────── attendance ─────────
  async checkIn(u: AuthUser, at: { ip?: string; latitude?: number; longitude?: number } = {}) {
    const emp = await this.meEmp(u); if (emp.status !== 'ACTIVE') throw new ConflictException('Employee is not active');
    await this.allowedPlace(u.organizationId, at);
    const date = dayOf(await orgDay(this.prisma, u.organizationId));
    try { return await this.prisma.hrAttendance.create({ data: { organizationId: u.organizationId, employeeId: emp.id, date, checkInAt: new Date(), source: 'SELF', inIp: at.ip, inLatitude: at.latitude, inLongitude: at.longitude } }); }
    catch (e) { this.uniq(e, 'You have already checked in today'); }
  }
  /** When the organization enforces it, check-in needs an office network or to be near the office. */
  private async allowedPlace(org: string, at: { ip?: string; latitude?: number; longitude?: number }) {
    const rule = await this.prisma.hrAttendanceRule.findUnique({ where: { organizationId: org } });
    if (!rule?.enforce) return;
    const ip = (at.ip ?? '').replace(/^::ffff:/, '');
    if (ip && rule.allowedIps.includes(ip)) return;
    if (rule.latitude !== null && rule.longitude !== null && at.latitude !== undefined && at.longitude !== undefined) {
      const rad = Math.PI / 180;
      const a = Math.sin(((at.latitude - rule.latitude) * rad) / 2) ** 2 + Math.cos(at.latitude * rad) * Math.cos(rule.latitude * rad) * Math.sin(((at.longitude - rule.longitude) * rad) / 2) ** 2;
      if (2 * 6371000 * Math.asin(Math.sqrt(a)) <= rule.radiusM) return;
    }
    throw new ConflictException('You can only check in from the office. Ask HR to record your attendance if you are working elsewhere.');
  }
  async checkOut(u: AuthUser) {
    const emp = await this.meEmp(u); const date = dayOf(await orgDay(this.prisma, u.organizationId));
    const r = await this.prisma.hrAttendance.updateMany({ where: { employeeId: emp.id, date, checkInAt: { not: null }, checkOutAt: null }, data: { checkOutAt: new Date() } });
    if (!r.count) throw new ConflictException('Check in first (or you have already checked out today)');
    return this.prisma.hrAttendance.findFirst({ where: { employeeId: emp.id, date } });
  }
  async regularize(u: AuthUser, b: d.RegularizeDto) {
    const emp = await this.prisma.hrEmployee.findFirst({ where: { id: b.employeeId, organizationId: u.organizationId } }); if (!emp) throw new BadRequestException('Employee not found');
    const zone = await orgZone(this.prisma, u.organizationId);
    const date = dayOf(b.date); if (date > dayOf(dayIn(zone))) throw new BadRequestException('Cannot record attendance for a future date');
    if (!b.checkIn) throw new BadRequestException('checkIn is required');
    const ci = new Date(b.checkIn), co = b.checkOut ? new Date(b.checkOut) : null;
    if (co && co < ci) throw new BadRequestException('checkOut cannot be before checkIn');
    if (iso(ci) !== iso(date) && dayIn(zone, ci) !== iso(date)) throw new BadRequestException('checkIn must fall on the given date');
    const r = await this.prisma.hrAttendance.upsert({ where: { employeeId_date: { employeeId: emp.id, date } }, create: { organizationId: u.organizationId, employeeId: emp.id, date, checkInAt: ci, checkOutAt: co, source: 'HR', note: b.note }, update: { checkInAt: ci, checkOutAt: co, source: 'HR', note: b.note } });
    await this.log(u, 'attendance.regularized', emp.id, { date: b.date, note: b.note }); return r;
  }
  private classify(days: Date[], holidays: Set<string>, recs: Map<string, any>, leaves: { startDate: Date; endDate: Date; halfDay: boolean }[], today: string) {
    return days.map((dt) => {
      const k = iso(dt); const rec = recs.get(k); const lv = leaves.find((l) => l.startDate <= dt && l.endDate >= dt);
      const worked = rec?.checkInAt && rec?.checkOutAt ? Math.round((rec.checkOutAt.getTime() - rec.checkInAt.getTime()) / 60000) : 0;
      let status = '';
      if (rec?.checkInAt) status = lv?.halfDay ? 'PRESENT_HALF_LEAVE' : 'PRESENT'; else if (isWeekend(dt)) status = 'WEEKEND'; else if (holidays.has(k)) status = 'HOLIDAY'; else if (lv) status = lv.halfDay ? 'HALF_LEAVE' : 'LEAVE'; else if (k < today) status = 'ABSENT';
      return { date: k, status, checkInAt: rec?.checkInAt ?? null, checkOutAt: rec?.checkOutAt ?? null, workedMinutes: worked, source: rec?.source ?? null, note: rec?.note ?? null };
    });
  }
  async attendance(u: AuthUser, q: d.ListQ) {
    const me = await this.meEmp(u, !q.employeeId); const employeeId = q.employeeId ?? me!.id; if (employeeId !== me?.id && !this.isHr(u)) throw new NotFoundException('Employee not found');
    const emp = await this.prisma.hrEmployee.findFirst({ where: { id: employeeId, organizationId: u.organizationId } }); if (!emp) throw new NotFoundException('Employee not found');
    const today = await orgDay(this.prisma, u.organizationId);
    const month = q.month ?? today.slice(0, 7); const { from, to } = monthRange(month);
    const [recs, leaves, hol] = await Promise.all([this.prisma.hrAttendance.findMany({ where: { employeeId, date: { gte: from, lte: to } } }), this.prisma.hrLeaveRequest.findMany({ where: { employeeId, status: 'APPROVED', startDate: { lte: to }, endDate: { gte: from } } }), this.holidaySet(u.organizationId, from, to, emp.workLocation)]);
    const days: Date[] = []; for (let t = from < emp.joinDate ? emp.joinDate : from; t <= (emp.exitDate && emp.exitDate < to ? emp.exitDate : to); t = addDays(t, 1)) days.push(t);
    const rows = this.classify(days, hol, new Map(recs.map((r) => [iso(r.date), r])), leaves, today);
    const count = (s: string) => rows.filter((r) => r.status === s).length;
    return { month, employeeId, days: rows, totals: { present: count('PRESENT') + count('PRESENT_HALF_LEAVE'), absent: count('ABSENT'), leave: count('LEAVE') + count('HALF_LEAVE') / 2, workedMinutes: rows.reduce((s, r) => s + r.workedMinutes, 0) } };
  }
  async attendanceSummary(u: AuthUser, q: d.ListQ) {
    const today = await orgDay(this.prisma, u.organizationId);
    const month = q.month ?? today.slice(0, 7); const { from, to } = monthRange(month); const org = u.organizationId;
    const [emps, recs, leaves, hol] = await Promise.all([this.prisma.hrEmployee.findMany({ where: { organizationId: org, joinDate: { lte: to }, OR: [{ exitDate: null }, { exitDate: { gte: from } }] }, orderBy: { code: 'asc' } }), this.prisma.hrAttendance.findMany({ where: { organizationId: org, date: { gte: from, lte: to } } }), this.prisma.hrLeaveRequest.findMany({ where: { organizationId: org, status: 'APPROVED', startDate: { lte: to }, endDate: { gte: from } } }), this.holidayRows(org, from, to)]);
    const rows = emps.map((e) => {
      const days: Date[] = []; for (let t = from < e.joinDate ? e.joinDate : from; t <= (e.exitDate && e.exitDate < to ? e.exitDate : to); t = addDays(t, 1)) days.push(t);
      const c = this.classify(days, this.holidaysAt(hol, e.workLocation), new Map(recs.filter((r) => r.employeeId === e.id).map((r) => [iso(r.date), r])), leaves.filter((l) => l.employeeId === e.id), today); const n = (s: string) => c.filter((r) => r.status === s).length;
      return { employeeId: e.id, code: e.code, fullName: e.fullName, present: n('PRESENT') + n('PRESENT_HALF_LEAVE'), absent: n('ABSENT'), leave: n('LEAVE') + n('HALF_LEAVE') / 2, workedMinutes: c.reduce((s, r) => s + r.workedMinutes, 0) };
    });
    return { month, rows };
  }

  // ───────── payroll ─────────
  private async computeSlips(org: string, month: string) {
    const { from, to } = monthRange(month); const allHolidays = await this.holidayRows(org, from, to); const WD = workingDays(from, to, this.holidaysAt(allHolidays)).length;
    if (!WD) throw new BadRequestException('That month has no working days');
    const [emps, leaves] = await Promise.all([this.prisma.hrEmployee.findMany({ where: { organizationId: org, joinDate: { lte: to }, monthlyGrossPaise: { gt: 0 }, OR: [{ exitDate: null }, { exitDate: { gte: from } }] } }), this.prisma.hrLeaveRequest.findMany({ where: { organizationId: org, status: 'APPROVED', startDate: { lte: to }, endDate: { gte: from }, leaveTypeId: { in: (await this.prisma.hrLeaveType.findMany({ where: { organizationId: org, paid: false }, select: { id: true } })).map((t) => t.id) } } })]);
    const components = await this.prisma.hrPayComponent.findMany({ where: { organizationId: org, isActive: true } });
    const extras = await this.prisma.hrPayExtra.findMany({ where: { organizationId: org, runId: null }, orderBy: { createdAt: 'asc' } });
    const slips = emps.map((e) => {
      const s = e.joinDate > from ? e.joinDate : from, en = e.exitDate && e.exitDate < to ? e.exitDate : to;
      // Divisor and days worked use the same location calendar, so a local holiday never changes a full month's pay.
      const hol = this.holidaysAt(allHolidays, e.workLocation); const own = workingDays(from, to, hol).length;
      const payable = workingDays(s, en, hol).length * 2; let lop = 0;
      for (const l of leaves.filter((x) => x.employeeId === e.id)) { const ls = l.startDate > s ? l.startDate : s, le = l.endDate < en ? l.endDate : en; if (ls <= le) lop += l.halfDay ? (workingDays(ls, le, hol).length ? 1 : 0) : workingDays(ls, le, hol).length * 2; }
      lop = Math.min(lop, payable);
      const den = BigInt(own * 2); const net = (e.monthlyGrossPaise * BigInt(payable - lop) + den / 2n) / den;
      const pay = applyComponents(net, components, payable - lop, own * 2);
      // Income tax is whatever the organization's adviser set for this person; it is not computed here.
      const tds = e.monthlyTdsPaise > net - pay.deducted ? net - pay.deducted : e.monthlyTdsPaise;
      if (tds > 0n) { pay.lines.push({ code: 'TDS', name: 'Income tax (TDS)', kind: 'DEDUCTION', amountPaise: Number(tds) }); pay.deducted += tds; }
      let extra = 0n;
      for (const x of extras.filter((x) => x.employeeId === e.id)) { pay.lines.push({ code: x.code, name: x.name, kind: 'EARNING', amountPaise: Number(x.amountPaise), extraId: x.id } as any); extra += x.amountPaise; }
      return { employeeId: e.id, employerPaise: pay.employer, grossPaise: e.monthlyGrossPaise, payableHalfDays: payable, lopHalfDays: lop, componentPaise: pay.deducted, deductionPaise: e.monthlyGrossPaise - net + pay.deducted, extraPaise: extra, netPaise: net - pay.deducted + extra, lines: pay.lines as unknown as Prisma.InputJsonValue };
    });
    return { WD, slips };
  }
  async createPayroll(u: AuthUser, b: d.PayrollDto) {
    if (b.month > (await orgDay(this.prisma, u.organizationId)).slice(0, 7)) throw new BadRequestException('Payroll cannot be run for a future month');
    const { WD, slips } = await this.computeSlips(u.organizationId, b.month);
    if (!slips.length) throw new BadRequestException('No employees with a salary were employed in that month');
    const run = await this.prisma.$transaction(async (tx) => {
      const ex = await tx.hrPayrollRun.findUnique({ where: { organizationId_month: { organizationId: u.organizationId, month: b.month } } });
      if (ex?.status === 'FINALIZED') throw new ConflictException('This month is already finalized');
      if (ex) await tx.hrPayslip.deleteMany({ where: { runId: ex.id } });
      const gross = slips.reduce((s, x) => s + x.grossPaise, 0n), net = slips.reduce((s, x) => s + x.netPaise, 0n), ded = slips.reduce((s, x) => s + x.componentPaise, 0n), emp = slips.reduce((s, x) => s + x.employerPaise, 0n);
      const r = ex ? await tx.hrPayrollRun.update({ where: { id: ex.id }, data: { workingDays: WD, totalGrossPaise: gross, totalNetPaise: net, totalDeductionsPaise: ded, totalEmployerPaise: emp } }) : await tx.hrPayrollRun.create({ data: { organizationId: u.organizationId, month: b.month, workingDays: WD, totalGrossPaise: gross, totalNetPaise: net, totalDeductionsPaise: ded, totalEmployerPaise: emp } });
      await tx.hrPayslip.createMany({ data: slips.map((s) => ({ ...s, runId: r.id, organizationId: u.organizationId })) });
      return r;
    });
    await this.log(u, 'payroll.drafted', run.id, { month: b.month }); return run;
  }
  payrollRuns(u: AuthUser) { return this.prisma.hrPayrollRun.findMany({ where: { organizationId: u.organizationId }, orderBy: { month: 'desc' } }); }
  async payrollRun(u: AuthUser, id: string) {
    const r = await this.prisma.hrPayrollRun.findFirst({ where: { id, organizationId: u.organizationId }, include: { payslips: true } }); if (!r) throw new NotFoundException('Payroll run not found');
    const emps = await this.prisma.hrEmployee.findMany({ where: { id: { in: r.payslips.map((p) => p.employeeId) } }, select: { id: true, fullName: true, code: true } });
    return { ...r, payslips: r.payslips.map((p) => ({ ...p, employee: emps.find((e) => e.id === p.employeeId) })).sort((a, b) => (a.employee?.code ?? '').localeCompare(b.employee?.code ?? '')) };
  }
  async finalizePayroll(u: AuthUser, id: string) {
    const run = await this.prisma.$transaction(async (tx) => {
      const r = await tx.hrPayrollRun.findFirst({ where: { id, organizationId: u.organizationId } }); if (!r) throw new NotFoundException('Payroll run not found');
      const n = await tx.hrPayrollRun.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'FINALIZED', finalizedById: u.id, finalizedAt: new Date() } });
      if (!n.count) throw new ConflictException('This payroll run is already finalized');
      if (!(await tx.hrPayslip.count({ where: { runId: id } }))) throw new BadRequestException('The run has no payslips');
      const slips = await tx.hrPayslip.findMany({ where: { runId: id }, select: { lines: true } });
      const ids = slips.flatMap((s) => ((s.lines as unknown as { extraId?: string }[] | null) ?? []).flatMap((l) => (l.extraId ? [l.extraId] : [])));
      if (ids.length) {
        const paid = await tx.hrPayExtra.updateMany({ where: { organizationId: u.organizationId, id: { in: ids }, runId: null }, data: { runId: id } });
        if (paid.count !== ids.length) throw new ConflictException('A one-off pay item changed since this run was calculated; run it again');
      }
      await tx.outboxEvent.create({ data: { organizationId: u.organizationId, type: 'people.payroll.finalized', payload: { runId: id, month: r.month, totalNetPaise: Number(r.totalNetPaise) } } });
      return r;
    });
    await this.log(u, 'payroll.finalized', id, { month: run.month }); return this.payrollRun(u, id);
  }
  /** Reopens a finalized month that has not been paid: the journal is reversed and the run can be recalculated. */
  async reversePayroll(u: AuthUser, id: string, reason: string) {
    const month = await this.prisma.$transaction(async (tx) => {
      const r = await tx.hrPayrollRun.findFirst({ where: { id, organizationId: u.organizationId } }); if (!r) throw new NotFoundException('Payroll run not found');
      if (await tx.booksSalaryPayment.findUnique({ where: { runId: id } })) throw new ConflictException('Salaries for this run have been paid; it cannot be reversed');
      const n = await tx.hrPayrollRun.updateMany({ where: { id, status: 'FINALIZED' }, data: { status: 'DRAFT', finalizedById: null, finalizedAt: null } });
      if (!n.count) throw new ConflictException('Only a finalized run can be reversed');
      await tx.hrPayExtra.updateMany({ where: { organizationId: u.organizationId, runId: id }, data: { runId: null } });
      await tx.outboxEvent.create({ data: { organizationId: u.organizationId, type: 'people.payroll.reversed', payload: { runId: id, month: r.month } } });
      return r.month;
    });
    await this.log(u, 'payroll.reversed', id, { month, reason }); return this.payrollRun(u, id);
  }
  async myPayslips(u: AuthUser) {
    const me = await this.meEmp(u); const slips = await this.prisma.hrPayslip.findMany({ where: { employeeId: me.id, run: { status: 'FINALIZED' } }, include: { run: { select: { month: true, workingDays: true } } }, orderBy: { run: { month: 'desc' } } });
    return { items: slips };
  }

  // ───────── pay components ─────────
  components(u: AuthUser) { return this.prisma.hrPayComponent.findMany({ where: { organizationId: u.organizationId }, orderBy: [{ kind: 'desc' }, { code: 'asc' }] }); }
  private async checkComponent(u: AuthUser, c: { code: string; kind: string; calc: string; value: number }) {
    if (c.calc === 'SLAB' && (c.kind === 'EARNING' || !(c as { slabs?: unknown[] }).slabs?.length)) throw new BadRequestException('A slab component is a deduction or employer charge with at least one band');
    if (c.calc !== 'SLAB' && c.value < 1) throw new BadRequestException('value must be at least 1');
    if (c.calc !== 'FIXED' && c.value > 10000) throw new BadRequestException('A percentage cannot exceed 100%');
    if (c.code === 'OTHER') throw new BadRequestException('OTHER is reserved for the unallocated part of the salary');
    if (c.code === 'BASIC' && (c.kind !== 'EARNING' || c.calc === 'PERCENT_BASIC')) throw new BadRequestException('BASIC must be an earning based on the salary or a fixed amount');
    if (c.calc === 'PERCENT_BASIC' && !(await this.prisma.hrPayComponent.findFirst({ where: { organizationId: u.organizationId, code: 'BASIC', isActive: true } }))) throw new BadRequestException('Add a BASIC earning first');
  }
  async createComponent(u: AuthUser, b: d.ComponentDto) {
    await this.checkComponent(u, b);
    try {
      const c = await this.prisma.hrPayComponent.create({ data: { ...b, organizationId: u.organizationId, wageCeilingPaise: b.wageCeilingPaise === undefined ? null : BigInt(b.wageCeilingPaise), eligibilityMaxPaise: b.eligibilityMaxPaise === undefined ? null : BigInt(b.eligibilityMaxPaise), slabs: b.slabs ? JSON.parse(JSON.stringify(b.slabs.map((x) => ({ uptoPaise: x.uptoPaise ?? null, amountPaise: x.amountPaise })))) : undefined } });
      await this.log(u, 'payroll.component_created', c.id, { code: c.code }); return c;
    } catch (e) { this.uniq(e, 'A component with that code already exists'); }
  }
  async patchComponent(u: AuthUser, id: string, b: d.ComponentPatchDto) {
    const cur = await this.prisma.hrPayComponent.findFirst({ where: { id, organizationId: u.organizationId } }); if (!cur) throw new NotFoundException('Component not found');
    if (b.value !== undefined && cur.calc !== 'FIXED' && b.value > 10000) throw new BadRequestException('A percentage cannot exceed 100%');
    if (cur.code === 'BASIC' && b.isActive === false && (await this.prisma.hrPayComponent.count({ where: { organizationId: u.organizationId, calc: 'PERCENT_BASIC', isActive: true } }))) throw new ConflictException('Deactivate the components calculated on BASIC first');
    const c = await this.prisma.hrPayComponent.update({ where: { id }, data: { name: b.name, value: b.value, isActive: b.isActive, wageCeilingPaise: b.wageCeilingPaise === undefined ? undefined : BigInt(b.wageCeilingPaise) } });
    await this.log(u, 'payroll.component_updated', id, { code: c.code, value: c.value, isActive: c.isActive }); return c;
  }

  // ───────── dashboard ─────────
  async dashboard(u: AuthUser) {
    const o = u.organizationId; const now = await orgDay(this.prisma, o); const today = dayOf(now); const me = await this.meEmp(u, false);
    const reports = me ? (await this.prisma.hrEmployee.findMany({ where: { managerId: me.id }, select: { id: true } })).map((r) => r.id) : [];
    const [headcount, onLeave, pending, next, att] = await Promise.all([
      this.prisma.hrEmployee.count({ where: { organizationId: o, status: 'ACTIVE' } }),
      this.prisma.hrLeaveRequest.count({ where: { organizationId: o, status: 'APPROVED', startDate: { lte: today }, endDate: { gte: today } } }),
      this.prisma.hrLeaveRequest.count({ where: { organizationId: o, status: 'PENDING', ...(this.isHr(u) ? {} : { employeeId: { in: reports } }), NOT: { employeeId: me?.id ?? '00000000-0000-0000-0000-000000000000' } } }),
      this.prisma.hrHoliday.findFirst({ where: { organizationId: o, date: { gte: today } }, orderBy: { date: 'asc' } }),
      me ? this.prisma.hrAttendance.findFirst({ where: { employeeId: me.id, date: today } }) : null,
    ]);
    return { headcount, onLeaveToday: onLeave, pendingApprovals: pending, nextHoliday: next ? { date: iso(next.date), name: next.name } : null, linked: !!me, checkedIn: !!att?.checkInAt, checkedOut: !!att?.checkOutAt, today: now };
  }
}
