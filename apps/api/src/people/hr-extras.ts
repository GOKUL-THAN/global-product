import { releaseObjects } from '../common/storage-refs';
import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min } from 'class-validator';
import type { Response } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { orgZone } from '../common/time';
import { AuditService } from '../common/audit.service';
import { NotificationService } from '../common/notification.service';
import { attachment, MAX_UPLOAD_BYTES, StorageService, type UploadedBlob } from '../common/storage.service';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { toCsv } from '../crm/csv';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export class ShiftDto {
  @IsString() @Length(2, 60) name: string;
  @Matches(TIME, { message: 'startTime must be HH:MM' }) startTime: string;
  @Matches(TIME, { message: 'endTime must be HH:MM' }) endTime: string;
  @IsOptional() @IsInt() @Min(0) @Max(180) graceMinutes?: number;
}
export class EmployeePayDto {
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000_000_00) monthlyTdsPaise?: number;
  @IsOptional() @Matches(/^\d{6,20}$/, { message: 'bankAccount must be 6-20 digits' }) bankAccount?: string;
  @IsOptional() @Matches(/^[A-Z]{4}0[A-Z0-9]{6}$/, { message: 'bankIfsc is not a valid IFSC' }) bankIfsc?: string;
  @IsOptional() @IsUUID() shiftId?: string;
}
export class ReviewDto {
  @IsString() @Length(2, 40) cycle: string;
  @IsUUID() employeeId: string;
  @IsString() @Length(3, 2000) goals: string;
}
export class AssessDto {
  @IsInt() @Min(1) @Max(5) rating: number;
  @IsString() @Length(1, 2000) comment: string;
}
export class ChecklistDto {
  @IsUUID() employeeId: string;
  @IsIn(['ONBOARDING', 'OFFBOARDING']) kind: string;
  @IsOptional() @IsString() @Length(2, 200) title?: string;
  @IsOptional() @IsDateString() dueDate?: string;
}
export class DocumentDto { @IsString() @Length(2, 150) title: string; }

const DEFAULT_TASKS: Record<string, string[]> = {
  ONBOARDING: ['Collect identity and address proof', 'Collect bank details', 'Create work accounts', 'Issue laptop and access card', 'Walk through policies', 'Meet the team'],
  OFFBOARDING: ['Accept resignation and confirm last day', 'Hand over work', 'Recover laptop and access card', 'Disable accounts', 'Settle final pay', 'Issue experience letter'],
};
const day = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00.000Z`);

@Injectable()
export class HrExtrasService {
  constructor(private prisma: PrismaService, private audit: AuditService, private notices: NotificationService, private storage: StorageService) {}

  private record(u: AuthUser, action: string, entityId?: string) {
    return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `people.${action}`, entity: 'people', entityId });
  }
  private admin(u: AuthUser) { return u.permissions.has('people.admin'); }
  private me(u: AuthUser) { return this.prisma.hrEmployee.findFirst({ where: { organizationId: u.organizationId, userId: u.id } }); }
  private async employee(u: AuthUser, id: string) {
    const e = await this.prisma.hrEmployee.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!e) throw new NotFoundException('Employee not found');
    return e;
  }
  /** The person themself, or a people administrator. */
  private async ownOrAdmin(u: AuthUser, employeeId: string) {
    const e = await this.employee(u, employeeId);
    if (!this.admin(u) && e.userId !== u.id) throw new ForbiddenException('You can only see your own records');
    return e;
  }

  // ───────── shifts and pay details ─────────
  shifts(u: AuthUser) { return this.prisma.hrShift.findMany({ where: { organizationId: u.organizationId }, orderBy: { name: 'asc' } }); }
  async addShift(u: AuthUser, b: ShiftDto) {
    if (await this.prisma.hrShift.findUnique({ where: { organizationId_name: { organizationId: u.organizationId, name: b.name } } })) throw new ConflictException('A shift with that name exists');
    return this.prisma.hrShift.create({ data: { organizationId: u.organizationId, ...b } });
  }
  async payDetails(u: AuthUser, id: string) {
    const e = await this.ownOrAdmin(u, id);
    return { monthlyTdsPaise: e.monthlyTdsPaise, bankAccount: e.bankAccount, bankIfsc: e.bankIfsc, shiftId: e.shiftId };
  }
  async setPayDetails(u: AuthUser, id: string, b: EmployeePayDto) {
    await this.employee(u, id);
    if (b.shiftId && !(await this.prisma.hrShift.findFirst({ where: { id: b.shiftId, organizationId: u.organizationId } }))) throw new BadRequestException('Shift not found');
    await this.prisma.hrEmployee.update({ where: { id }, data: { monthlyTdsPaise: b.monthlyTdsPaise === undefined ? undefined : BigInt(b.monthlyTdsPaise), bankAccount: b.bankAccount, bankIfsc: b.bankIfsc, shiftId: b.shiftId } });
    await this.record(u, 'employee.pay_details', id);
    return this.payDetails(u, id);
  }
  /** Days in the month on which someone checked in after their shift start plus the grace period. */
  async lateArrivals(u: AuthUser, month: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month ?? '')) throw new BadRequestException('month must be YYYY-MM');
    const from = day(`${month}-01`), to = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 1));
    const [shifts, employees, records] = await Promise.all([this.shifts(u), this.prisma.hrEmployee.findMany({ where: { organizationId: u.organizationId, shiftId: { not: null } } }),
      this.prisma.hrAttendance.findMany({ where: { organizationId: u.organizationId, date: { gte: from, lt: to }, checkInAt: { not: null } } })]);
    const tz = await orgZone(this.prisma, u.organizationId);
    const clock = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
    const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
    return records.flatMap((r) => {
      const e = employees.find((x) => x.id === r.employeeId), s = shifts.find((x) => x.id === e?.shiftId);
      if (!e || !s) return [];
      const late = minutes(clock(r.checkInAt!)) - minutes(s.startTime);
      return late > s.graceMinutes ? [{ id: r.id, employee: e.fullName, date: r.date.toISOString().slice(0, 10), shift: s.name, checkIn: clock(r.checkInAt!), lateMinutes: late }] : [];
    });
  }

  // ───────── payslips and payouts ─────────
  async payslip(u: AuthUser, id: string) {
    const p = await this.prisma.hrPayslip.findFirst({ where: { id, organizationId: u.organizationId }, include: { run: true } });
    if (!p) throw new NotFoundException('Payslip not found');
    const e = await this.prisma.hrEmployee.findUniqueOrThrow({ where: { id: p.employeeId } });
    if (!this.admin(u) && (e.userId !== u.id || p.run.status !== 'FINALIZED')) throw new NotFoundException('Payslip not found');
    const org = await this.prisma.organization.findUnique({ where: { id: u.organizationId }, select: { name: true } });
    return { organization: org?.name, month: p.run.month, status: p.run.status, workingDays: p.run.workingDays, employee: { code: e.code, name: e.fullName, designation: e.designation, bankAccount: e.bankAccount ? `••••${e.bankAccount.slice(-4)}` : null },
      grossPaise: p.grossPaise, payableHalfDays: p.payableHalfDays, lopHalfDays: p.lopHalfDays, deductionPaise: p.deductionPaise, netPaise: p.netPaise, employerPaise: p.employerPaise, lines: p.lines };
  }
  /** A file to upload to the bank. Paying is done there; nothing is sent from here. */
  async payoutFile(u: AuthUser, runId: string) {
    const run = await this.prisma.hrPayrollRun.findFirst({ where: { id: runId, organizationId: u.organizationId }, include: { payslips: true } });
    if (!run) throw new NotFoundException('Payroll run not found');
    if (run.status !== 'FINALIZED') throw new ConflictException('Finalize the payroll first');
    const emps = await this.prisma.hrEmployee.findMany({ where: { organizationId: u.organizationId, id: { in: run.payslips.map((p) => p.employeeId) } } });
    const missing = run.payslips.filter((p) => p.netPaise > 0n).map((p) => emps.find((e) => e.id === p.employeeId)!).filter((e) => !e.bankAccount || !e.bankIfsc);
    if (missing.length) throw new BadRequestException(`Add bank details for: ${missing.map((e) => e.fullName).join(', ')}`);
    await this.record(u, 'payroll.payout_file', runId);
    const rows = run.payslips.filter((p) => p.netPaise > 0n).map((p) => { const e = emps.find((x) => x.id === p.employeeId)!; return [e.code, e.fullName, e.bankAccount, e.bankIfsc, (Number(p.netPaise) / 100).toFixed(2), `Salary ${run.month}`]; });
    return { month: run.month, csv: toCsv(['employeeCode', 'name', 'account', 'ifsc', 'amount', 'remark'], rows) };
  }

  /** Starting values commonly used in India. They are only suggestions: check current law before running payroll. */
  async indiaTemplate(u: AuthUser) {
    const existing = new Set((await this.prisma.hrPayComponent.findMany({ where: { organizationId: u.organizationId }, select: { code: true } })).map((c) => c.code));
    const template = [
      { code: 'BASIC', name: 'Basic', kind: 'EARNING', calc: 'PERCENT_GROSS', value: 5000 },
      { code: 'PF_EE', name: 'Provident fund (employee)', kind: 'DEDUCTION', calc: 'PERCENT_BASIC', value: 1200, wageCeilingPaise: 1_500_000n },
      { code: 'PF_ER', name: 'Provident fund (employer)', kind: 'EMPLOYER', calc: 'PERCENT_BASIC', value: 1200, wageCeilingPaise: 1_500_000n },
      { code: 'ESI_EE', name: 'ESI (employee)', kind: 'DEDUCTION', calc: 'PERCENT_GROSS', value: 75, eligibilityMaxPaise: 2_100_000n },
      { code: 'ESI_ER', name: 'ESI (employer)', kind: 'EMPLOYER', calc: 'PERCENT_GROSS', value: 325, eligibilityMaxPaise: 2_100_000n },
      { code: 'PT', name: 'Professional tax', kind: 'DEDUCTION', calc: 'SLAB', value: 0, slabs: [{ uptoPaise: 2_499_999, amountPaise: 0 }, { uptoPaise: null, amountPaise: 20000 }] },
    ].filter((c) => !existing.has(c.code));
    if (template.length) await this.prisma.hrPayComponent.createMany({ data: template.map((c) => ({ organizationId: u.organizationId, ...c })) });
    await this.record(u, 'payroll.template_loaded');
    return { added: template.map((c) => c.code), note: 'Verify every rate, ceiling and slab against current law for your state before running payroll.' };
  }

  // ───────── performance reviews ─────────
  async reviews(u: AuthUser) {
    const me = await this.me(u);
    const reports = me ? (await this.prisma.hrEmployee.findMany({ where: { organizationId: u.organizationId, managerId: me.id }, select: { id: true } })).map((r) => r.id) : [];
    const rows = await this.prisma.hrReview.findMany({ where: { organizationId: u.organizationId, ...(this.admin(u) ? {} : { OR: [{ employeeId: { in: [...reports, me?.id ?? '00000000-0000-0000-0000-000000000000'] } }] }) }, orderBy: { createdAt: 'desc' }, take: 500 });
    const emps = await this.prisma.hrEmployee.findMany({ where: { id: { in: rows.map((r) => r.employeeId) } }, select: { id: true, fullName: true } });
    return rows.map((r) => ({ ...r, employee: emps.find((e) => e.id === r.employeeId)?.fullName, mine: r.employeeId === me?.id, canAssess: r.status === 'MANAGER' && r.employeeId !== me?.id && (this.admin(u) || reports.includes(r.employeeId)) }));
  }
  async addReview(u: AuthUser, b: ReviewDto) {
    const e = await this.employee(u, b.employeeId);
    if (await this.prisma.hrReview.findUnique({ where: { organizationId_cycle_employeeId: { organizationId: u.organizationId, cycle: b.cycle, employeeId: b.employeeId } } })) throw new ConflictException('That person already has a review in this cycle');
    const r = await this.prisma.hrReview.create({ data: { organizationId: u.organizationId, ...b, reviewerId: e.managerId } });
    if (e.userId) await this.notices.notify(u.organizationId, [e.userId], { title: `Your ${b.cycle} review is open`, link: '/people/reviews' }, u.id);
    return r;
  }
  async selfAssess(u: AuthUser, id: string, b: AssessDto) {
    const me = await this.me(u);
    const n = await this.prisma.hrReview.updateMany({ where: { id, organizationId: u.organizationId, status: 'SELF', employeeId: me?.id ?? '00000000-0000-0000-0000-000000000000' }, data: { selfRating: b.rating, selfComment: b.comment, status: 'MANAGER' } });
    if (!n.count) throw new ConflictException('This review is not waiting for your self-assessment');
    return { status: 'MANAGER' };
  }
  async assess(u: AuthUser, id: string, b: AssessDto) {
    const row = (await this.reviews(u)).find((r) => r.id === id);
    if (!row?.canAssess) throw new ForbiddenException('You cannot complete this review');
    await this.prisma.hrReview.update({ where: { id }, data: { managerRating: b.rating, managerComment: b.comment, status: 'DONE' } });
    await this.record(u, 'review.completed', id);
    return { status: 'DONE' };
  }

  // ───────── onboarding and documents ─────────
  async checklist(u: AuthUser, employeeId: string) {
    await this.ownOrAdmin(u, employeeId);
    return this.prisma.hrChecklistTask.findMany({ where: { organizationId: u.organizationId, employeeId }, orderBy: [{ kind: 'asc' }, { createdAt: 'asc' }] });
  }
  /** One task, or the standard list when no title is given. */
  async addChecklist(u: AuthUser, b: ChecklistDto) {
    await this.employee(u, b.employeeId);
    const have = new Set((await this.prisma.hrChecklistTask.findMany({ where: { organizationId: u.organizationId, employeeId: b.employeeId, kind: b.kind }, select: { title: true } })).map((t) => t.title));
    const titles = (b.title ? [b.title] : DEFAULT_TASKS[b.kind]).filter((t) => !have.has(t));
    await this.prisma.hrChecklistTask.createMany({ data: titles.map((title) => ({ organizationId: u.organizationId, employeeId: b.employeeId, kind: b.kind, title, dueDate: b.dueDate ? day(b.dueDate) : null })) });
    return { added: titles.length };
  }
  async toggleTask(u: AuthUser, id: string) {
    const t = await this.prisma.hrChecklistTask.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!t) throw new NotFoundException('Task not found');
    await this.ownOrAdmin(u, t.employeeId);
    return this.prisma.hrChecklistTask.update({ where: { id }, data: t.doneAt ? { doneAt: null, doneById: null } : { doneAt: new Date(), doneById: u.id } });
  }
  async documents(u: AuthUser, employeeId: string) {
    await this.ownOrAdmin(u, employeeId);
    return this.prisma.hrDocument.findMany({ where: { organizationId: u.organizationId, employeeId }, orderBy: { createdAt: 'desc' }, select: { id: true, title: true, fileName: true, sizeBytes: true, createdAt: true } });
  }
  async addDocument(u: AuthUser, employeeId: string, b: DocumentDto, file?: UploadedBlob) {
    await this.ownOrAdmin(u, employeeId);
    const f = await this.storage.put(u.organizationId, file, { allow: ['application/pdf', 'image/png', 'image/jpeg'] });
    const d = await this.prisma.hrDocument.create({ data: { organizationId: u.organizationId, employeeId, title: b.title, storageKey: f.storageKey, fileName: f.name, mimeType: f.mimeType, sizeBytes: f.sizeBytes, uploadedById: u.id } });
    await this.record(u, 'document.added', d.id);
    return { id: d.id, title: d.title };
  }
  async download(u: AuthUser, id: string) {
    const d = await this.prisma.hrDocument.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!d) throw new NotFoundException('Document not found');
    await this.ownOrAdmin(u, d.employeeId);
    return attachment(await this.storage.get(u.organizationId, d.storageKey), d.fileName, d.mimeType);
  }
  async removeDocument(u: AuthUser, id: string) {
    const doc = await this.prisma.hrDocument.findFirst({ where: { id, organizationId: u.organizationId } });
    const r = await this.prisma.hrDocument.deleteMany({ where: { id, organizationId: u.organizationId } });
    if (!r.count) throw new NotFoundException('Document not found');
    if (doc) await releaseObjects(this.prisma, this.storage, u.organizationId, [doc.storageKey]);
    await this.record(u, 'document.removed', id);
    return { deleted: true };
  }
}

const R = RequirePermissions('people.read'), A = RequirePermissions('people.admin');
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('people') @ApiBearerAuth() @RequireProduct('people')
@Controller('people')
export class HrExtrasController {
  constructor(private s: HrExtrasService) {}
  @Get('shifts') @R shifts(@CurrentUser() u: AuthUser) { return this.s.shifts(u); }
  @Post('shifts') @A addShift(@CurrentUser() u: AuthUser, @Body() b: ShiftDto) { return this.s.addShift(u, b); }
  @Get('late-arrivals') @A late(@CurrentUser() u: AuthUser, @Query('month') month: string) { return this.s.lateArrivals(u, month); }
  @Get('employees/:id/pay-details') @R details(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.payDetails(u, id); }
  @Patch('employees/:id/pay-details') @A setDetails(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: EmployeePayDto) { return this.s.setPayDetails(u, id, b); }
  @Get('payslips/:id') @R payslip(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.payslip(u, id); }
  @Get('payroll-payout/:id') @A async payout(@CurrentUser() u: AuthUser, @Id() id: string, @Res() res: Response) { const f = await this.s.payoutFile(u, id); res.type('text/csv').attachment(`salary-${f.month}.csv`).send(f.csv); }
  @Post('payroll-template/india') @A @HttpCode(200) india(@CurrentUser() u: AuthUser) { return this.s.indiaTemplate(u); }
  @Get('reviews') @R reviews(@CurrentUser() u: AuthUser) { return this.s.reviews(u); }
  @Post('reviews') @A addReview(@CurrentUser() u: AuthUser, @Body() b: ReviewDto) { return this.s.addReview(u, b); }
  @Post('reviews/:id/self') @R @HttpCode(200) self(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: AssessDto) { return this.s.selfAssess(u, id, b); }
  @Post('reviews/:id/assess') @R @HttpCode(200) assess(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: AssessDto) { return this.s.assess(u, id, b); }
  @Get('employees/:id/checklist') @R checklist(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.checklist(u, id); }
  @Post('checklist') @A addChecklist(@CurrentUser() u: AuthUser, @Body() b: ChecklistDto) { return this.s.addChecklist(u, b); }
  @Post('checklist/:id/toggle') @R @HttpCode(200) toggle(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.toggleTask(u, id); }
  @Get('employees/:id/documents') @R docs(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.documents(u, id); }
  @Post('employees/:id/documents') @R @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  addDoc(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: DocumentDto, @UploadedFile() f?: UploadedBlob) { return this.s.addDocument(u, id, b, f); }
  @Get('documents/:id/download') @R download(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.download(u, id); }
  @Delete('documents/:id') @A removeDoc(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.removeDocument(u, id); }
}
