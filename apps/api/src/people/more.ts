import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsInt, IsIP, IsLatitude, IsLongitude, IsNumber, IsOptional, IsString, IsUUID, Length, Max, Min } from 'class-validator';
import { AuditService } from '../common/audit.service';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { CurrentUser } from '../common/guards';
import { PrismaService } from '../prisma/prisma.service';

export class EncashDto {
  @IsUUID() employeeId: string; @IsUUID() leaveTypeId: string;
  @IsInt() @Min(2000) @Max(2100) year: number;
  @IsInt() @Min(1) @Max(730) halfDays: number;
  /** Left out: monthly salary / 30 for each day. */
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000_000_00) amountPaise?: number;
}
export class CompOffDto { @IsDateString() date: string; @IsInt() @Min(1) @Max(2) halfDays: number; @IsString() @Length(3, 300) reason: string }
export class AttendanceRuleDto {
  @IsBoolean() enforce: boolean;
  @IsArray() @ArrayMaxSize(50) @IsIP(undefined, { each: true }) allowedIps: string[];
  @IsOptional() @IsLatitude() latitude?: number;
  @IsOptional() @IsLongitude() longitude?: number;
  @IsOptional() @IsInt() @Min(20) @Max(100000) radiusM?: number;
}
export class CourseDto {
  @IsString() @Length(2, 160) title: string;
  @IsOptional() @IsString() @Length(1, 2000) description?: string;
  @IsOptional() @IsDateString() startsOn?: string;
  @IsOptional() @IsInt() @Min(1) @Max(10000) seats?: number;
}
export class EnrolDto { @IsOptional() @IsUUID() employeeId?: string }
export class CompleteDto { @IsOptional() @IsNumber() @Min(0) @Max(100) score?: number }

const day = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00.000Z`);

/** Leave encashment, compensatory off, where people may check in from, and training. */
@Injectable()
export class PeopleMoreService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}
  private log(u: AuthUser, action: string, entityId?: string, metadata?: any) { return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `people.${action}`, entity: 'employee', entityId, metadata }); }
  private async employee(org: string, id: string) {
    const e = await this.prisma.hrEmployee.findFirst({ where: { id, organizationId: org } });
    if (!e) throw new NotFoundException('Employee not found');
    return e;
  }
  private async me(u: AuthUser) {
    const e = await this.prisma.hrEmployee.findFirst({ where: { organizationId: u.organizationId, userId: u.id } });
    if (!e) throw new NotFoundException('No employee profile is linked to your account');
    return e;
  }
  private isHr(u: AuthUser) { return u.permissions.has('people.write') || u.permissions.has('people.admin'); }
  private async named(org: string, rows: { employeeId: string }[]) {
    const e = await this.prisma.hrEmployee.findMany({ where: { organizationId: org, id: { in: rows.map((r) => r.employeeId) } }, select: { id: true, fullName: true } });
    return new Map(e.map((x) => [x.id, x.fullName]));
  }

  // ───────── one-off pay items (encashment, referral reward) ─────────
  async extras(u: AuthUser) {
    const rows = await this.prisma.hrPayExtra.findMany({ where: { organizationId: u.organizationId }, orderBy: { createdAt: 'desc' }, take: 200 });
    const names = await this.named(u.organizationId, rows);
    return { items: rows.map((r) => ({ ...r, employee: names.get(r.employeeId) })) };
  }
  async encash(u: AuthUser, b: EncashDto) {
    const org = u.organizationId;
    const emp = await this.employee(org, b.employeeId);
    const type = await this.prisma.hrLeaveType.findFirst({ where: { id: b.leaveTypeId, organizationId: org, paid: true } });
    if (!type) throw new BadRequestException('Only paid leave can be encashed');
    const amount = b.amountPaise !== undefined ? BigInt(b.amountPaise) : (emp.monthlyGrossPaise * BigInt(b.halfDays) + 30n) / 60n;
    if (amount <= 0n) throw new BadRequestException('This person has no salary to work from; give amountPaise');
    const made = await this.prisma.$transaction(async (tx) => {
      const n = await tx.$executeRaw`UPDATE hr_leave_balances SET "usedHalfDays" = "usedHalfDays" + ${b.halfDays}::int WHERE "organizationId" = ${org}::uuid AND "employeeId" = ${emp.id}::uuid AND "leaveTypeId" = ${type.id}::uuid AND year = ${b.year}::int
        AND "allottedHalfDays" - "usedHalfDays" - "pendingHalfDays" >= ${b.halfDays}::int`;
      if (!n) throw new ConflictException('Not enough unused leave');
      await tx.hrLeaveLedger.create({ data: { organizationId: org, employeeId: emp.id, leaveTypeId: type.id, year: b.year, deltaHalfDays: -b.halfDays, reason: 'ENCASHED', createdById: u.id } });
      return tx.hrPayExtra.create({ data: { organizationId: org, employeeId: emp.id, code: 'ENCASH', name: `Leave encashment (${b.halfDays / 2} day ${type.code})`, amountPaise: amount, source: 'ENCASHMENT', detail: { leaveTypeId: type.id, year: b.year, halfDays: b.halfDays } } });
    });
    await this.log(u, 'leave.encashed', emp.id, { halfDays: b.halfDays, amountPaise: Number(amount) });
    return made;
  }
  async cancelExtra(u: AuthUser, id: string) {
    const org = u.organizationId;
    await this.prisma.$transaction(async (tx) => {
      const x = await tx.hrPayExtra.findFirst({ where: { id, organizationId: org } });
      if (!x) throw new NotFoundException('Pay item not found');
      const gone = await tx.hrPayExtra.deleteMany({ where: { id, runId: null } });
      if (!gone.count) throw new ConflictException('This has already been paid through payroll');
      if (x.source === 'ENCASHMENT') {
        const d = x.detail as { leaveTypeId: string; year: number; halfDays: number };
        await tx.hrLeaveBalance.updateMany({ where: { employeeId: x.employeeId, leaveTypeId: d.leaveTypeId, year: d.year }, data: { usedHalfDays: { decrement: d.halfDays } } });
        await tx.hrLeaveLedger.create({ data: { organizationId: org, employeeId: x.employeeId, leaveTypeId: d.leaveTypeId, year: d.year, deltaHalfDays: d.halfDays, reason: 'ENCASH_CANCELLED', createdById: u.id } });
      }
      if (x.source === 'REFERRAL') await tx.recReferral.updateMany({ where: { extraId: id }, data: { status: 'CANCELLED', extraId: null } });
    });
    return { cancelled: true };
  }

  // ───────── compensatory off ─────────
  async compOffs(u: AuthUser) {
    const mine = await this.prisma.hrEmployee.findFirst({ where: { organizationId: u.organizationId, userId: u.id } });
    const reports = mine ? (await this.prisma.hrEmployee.findMany({ where: { organizationId: u.organizationId, managerId: mine.id }, select: { id: true } })).map((r) => r.id) : [];
    const rows = await this.prisma.hrCompOff.findMany({ where: { organizationId: u.organizationId, ...(this.isHr(u) ? {} : { employeeId: { in: [...reports, ...(mine ? [mine.id] : [])] } }) }, orderBy: { date: 'desc' }, take: 200 });
    const names = await this.named(u.organizationId, rows);
    return { items: rows.map((r) => ({ ...r, employee: names.get(r.employeeId), mine: r.employeeId === mine?.id })) };
  }
  /** Earned only for a weekend or holiday that attendance shows was worked. */
  async requestCompOff(u: AuthUser, b: CompOffDto) {
    const emp = await this.me(u), date = day(b.date);
    const weekend = [0, 6].includes(date.getUTCDay());
    const holiday = await this.prisma.hrHoliday.findFirst({ where: { organizationId: u.organizationId, date, location: { in: ['', (emp.workLocation ?? '').trim().toLowerCase()] } } });
    if (!weekend && !holiday) throw new BadRequestException('Compensatory off is earned on a weekend or holiday only');
    if (!(await this.prisma.hrAttendance.findFirst({ where: { employeeId: emp.id, date, checkInAt: { not: null } } }))) throw new BadRequestException('There is no attendance for that day; ask HR to record it first');
    try {
      return await this.prisma.hrCompOff.create({ data: { organizationId: u.organizationId, employeeId: emp.id, date, halfDays: b.halfDays, reason: b.reason } });
    } catch (e: any) { if (e?.code === 'P2002') throw new ConflictException('Already requested for that day'); throw e; }
  }
  async decideCompOff(u: AuthUser, id: string, approve: boolean) {
    const org = u.organizationId;
    const r = await this.prisma.hrCompOff.findFirst({ where: { id, organizationId: org } });
    if (!r) throw new NotFoundException('Request not found');
    const emp = await this.employee(org, r.employeeId);
    const mine = await this.prisma.hrEmployee.findFirst({ where: { organizationId: org, userId: u.id } });
    if (emp.userId === u.id) throw new ConflictException('Someone else has to decide your own request');
    if (!this.isHr(u) && (!mine || emp.managerId !== mine.id)) throw new NotFoundException('Request not found');
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.hrCompOff.updateMany({ where: { id, status: 'PENDING' }, data: { status: approve ? 'APPROVED' : 'REJECTED', decidedById: u.id } });
      if (!n.count) throw new ConflictException('Already decided');
      if (!approve) return;
      const type = await tx.hrLeaveType.upsert({ where: { organizationId_code: { organizationId: org, code: 'COMP' } }, create: { organizationId: org, code: 'COMP', name: 'Compensatory off' }, update: { isActive: true } });
      const year = r.date.getUTCFullYear();
      await tx.hrLeaveBalance.upsert({ where: { employeeId_leaveTypeId_year: { employeeId: emp.id, leaveTypeId: type.id, year } }, create: { organizationId: org, employeeId: emp.id, leaveTypeId: type.id, year, allottedHalfDays: r.halfDays }, update: { allottedHalfDays: { increment: r.halfDays } } });
      await tx.hrLeaveLedger.create({ data: { organizationId: org, employeeId: emp.id, leaveTypeId: type.id, year, deltaHalfDays: r.halfDays, reason: 'COMP_OFF', refId: r.id, createdById: u.id } });
    });
    await this.log(u, approve ? 'compoff.approved' : 'compoff.rejected', emp.id);
    return { status: approve ? 'APPROVED' : 'REJECTED' };
  }

  // ───────── where check-in is allowed ─────────
  async rule(org: string) {
    return (await this.prisma.hrAttendanceRule.findUnique({ where: { organizationId: org } })) ?? { enforce: false, allowedIps: [], latitude: null, longitude: null, radiusM: 200 };
  }
  async saveRule(u: AuthUser, b: AttendanceRuleDto) {
    const hasPlace = b.latitude !== undefined && b.longitude !== undefined;
    if (b.enforce && !b.allowedIps.length && !hasPlace) throw new BadRequestException('Give an office IP address or a location before enforcing');
    const data = { enforce: b.enforce, allowedIps: b.allowedIps, latitude: hasPlace ? b.latitude! : null, longitude: hasPlace ? b.longitude! : null, radiusM: b.radiusM ?? 200 };
    await this.prisma.hrAttendanceRule.upsert({ where: { organizationId: u.organizationId }, create: { organizationId: u.organizationId, ...data }, update: data });
    await this.log(u, 'attendance.rule_saved');
    return this.rule(u.organizationId);
  }

  // ───────── training ─────────
  async courses(u: AuthUser) {
    const rows = await this.prisma.hrCourse.findMany({ where: { organizationId: u.organizationId }, orderBy: { createdAt: 'desc' }, take: 200, include: { enrolments: true } });
    const mine = await this.prisma.hrEmployee.findFirst({ where: { organizationId: u.organizationId, userId: u.id } });
    const names = await this.named(u.organizationId, rows.flatMap((c) => c.enrolments));
    return { items: rows.map(({ enrolments, ...c }) => ({ ...c, taken: enrolments.length, mine: enrolments.find((e) => e.employeeId === mine?.id) ?? null,
      enrolments: this.isHr(u) ? enrolments.map((e) => ({ ...e, employee: names.get(e.employeeId) })) : [] })) };
  }
  async addCourse(u: AuthUser, b: CourseDto) {
    return this.prisma.hrCourse.create({ data: { organizationId: u.organizationId, title: b.title, description: b.description, startsOn: b.startsOn ? day(b.startsOn) : null, seats: b.seats } });
  }
  async enrol(u: AuthUser, courseId: string, b: EnrolDto) {
    const org = u.organizationId;
    const emp = b.employeeId ? await this.employee(org, b.employeeId) : await this.me(u);
    if (emp.userId !== u.id && !this.isHr(u)) throw new NotFoundException('Employee not found');
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'course' + courseId}))`;
        const c = await tx.hrCourse.findFirst({ where: { id: courseId, organizationId: org }, include: { _count: { select: { enrolments: true } } } });
        if (!c) throw new NotFoundException('Course not found');
        if (c.seats !== null && c._count.enrolments >= c.seats) throw new ConflictException('The course is full');
        return tx.hrEnrolment.create({ data: { organizationId: org, courseId, employeeId: emp.id } });
      });
    } catch (e: any) { if (e?.code === 'P2002') throw new ConflictException('Already enrolled'); throw e; }
  }
  async complete(u: AuthUser, id: string, b: CompleteDto) {
    const n = await this.prisma.hrEnrolment.updateMany({ where: { id, organizationId: u.organizationId }, data: { completedAt: new Date(), score: b.score ?? null } });
    if (!n.count) throw new NotFoundException('Enrolment not found');
    return { completed: true };
  }
  async withdraw(u: AuthUser, id: string) {
    const e = await this.prisma.hrEnrolment.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!e) throw new NotFoundException('Enrolment not found');
    if (!this.isHr(u) && (await this.me(u)).id !== e.employeeId) throw new NotFoundException('Enrolment not found');
    if (e.completedAt) throw new ConflictException('A completed course stays on record');
    await this.prisma.hrEnrolment.delete({ where: { id } });
    return { removed: true };
  }
}

const R = RequirePermissions('people.read'), W = RequirePermissions('people.write'), A = RequirePermissions('people.admin');
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('people') @ApiBearerAuth() @RequireProduct('people')
@Controller('people')
export class PeopleMoreController {
  constructor(private s: PeopleMoreService) {}
  @Get('pay-extras') @A extras(@CurrentUser() u: AuthUser) { return this.s.extras(u); }
  @Post('leave/encash') @A encash(@CurrentUser() u: AuthUser, @Body() b: EncashDto) { return this.s.encash(u, b); }
  @Delete('pay-extras/:id') @A cancel(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.cancelExtra(u, id); }
  @Get('comp-offs') @R compOffs(@CurrentUser() u: AuthUser) { return this.s.compOffs(u); }
  @Post('comp-offs') @R requestCompOff(@CurrentUser() u: AuthUser, @Body() b: CompOffDto) { return this.s.requestCompOff(u, b); }
  @Post('comp-offs/:id/approve') @HttpCode(200) @R approve(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.decideCompOff(u, id, true); }
  @Post('comp-offs/:id/reject') @HttpCode(200) @R reject(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.decideCompOff(u, id, false); }
  @Get('attendance-rule') @W rule(@CurrentUser() u: AuthUser) { return this.s.rule(u.organizationId); }
  @Put('attendance-rule') @A saveRule(@CurrentUser() u: AuthUser, @Body() b: AttendanceRuleDto) { return this.s.saveRule(u, b); }
  @Get('courses') @R courses(@CurrentUser() u: AuthUser) { return this.s.courses(u); }
  @Post('courses') @W addCourse(@CurrentUser() u: AuthUser, @Body() b: CourseDto) { return this.s.addCourse(u, b); }
  @Post('courses/:id/enrol') @R enrol(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: EnrolDto) { return this.s.enrol(u, id, b); }
  @Post('enrolments/:id/complete') @HttpCode(200) @W complete(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: CompleteDto) { return this.s.complete(u, id, b); }
  @Delete('enrolments/:id') @R withdraw(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.withdraw(u, id); }
}
