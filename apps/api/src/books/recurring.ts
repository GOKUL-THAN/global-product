import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min, ValidateNested } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { latestDate, orgDate } from '../common/time';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { addMonths } from '../billing/periods';
import { BooksService } from './books.service';
import { LineDto } from './books.dto';

export class RecurringDto {
  @IsIn(['invoice', 'bill']) kind: 'invoice' | 'bill';
  @IsString() @Length(2, 120) name: string;
  @IsIn(['WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY']) interval: string;
  @IsDateString() startDate: string;
  @IsOptional() @IsDateString() endDate?: string;
  @IsOptional() @IsBoolean() autoIssue?: boolean;
  @IsUUID() partyId: string;
  @IsOptional() @IsUUID() expenseAccountId?: string;
  @IsOptional() @IsInt() @Min(0) @Max(365) dueDays?: number;
  @IsOptional() @IsString() @Length(1, 500) notes?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => LineDto) lines: LineDto[];
}
export class RecurringPatchDto { @IsIn(['ACTIVE', 'PAUSED', 'ENDED']) status: string; }

const day = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00.000Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
/** Counted from the start date, so month ends never drift. */
export const occurrence = (start: Date, interval: string, n: number) =>
  interval === 'WEEKLY' ? new Date(start.getTime() + 7 * n * 86400e3) : addMonths(start, n * ({ MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 } as Record<string, number>)[interval]);

/** Recurring invoices and bills: a stored template that raises an ordinary Books document on each date. */
@Injectable()
export class RecurringService implements OnModuleInit, OnModuleDestroy {
  private log = new Logger('Recurring');
  private timers: NodeJS.Timeout[] = [];
  constructor(private prisma: PrismaService, private audit: AuditService, private books: BooksService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    const tick = () => this.runDue().catch((e) => this.log.error(e));
    this.timers = [setTimeout(tick, 20_000), setInterval(tick, 3_600_000)];
    this.timers.forEach((t) => t.unref());
  }
  onModuleDestroy() { this.timers.forEach((t) => clearTimeout(t)); }

  list(u: AuthUser) { return this.prisma.booksRecurring.findMany({ where: { organizationId: u.organizationId }, orderBy: { createdAt: 'desc' }, take: 200 }); }

  async create(u: AuthUser, b: RecurringDto) {
    if (b.kind === 'bill' && !b.expenseAccountId) throw new BadRequestException('A recurring bill needs an expense account');
    if (b.endDate && day(b.endDate) < day(b.startDate)) throw new BadRequestException('endDate cannot be before startDate');
    if (day(b.startDate) < new Date((await orgDate(this.prisma, u.organizationId)).getTime() - 366 * 86400e3)) throw new BadRequestException('startDate cannot be more than a year ago');
    const party = await this.prisma.booksParty.findFirst({ where: { id: b.partyId, organizationId: u.organizationId, deletedAt: null, kind: b.kind === 'invoice' ? 'CUSTOMER' : 'VENDOR' } });
    if (!party) throw new BadRequestException(b.kind === 'invoice' ? 'Customer not found' : 'Vendor not found');
    if (b.expenseAccountId && !(await this.prisma.booksAccount.findFirst({ where: { id: b.expenseAccountId, organizationId: u.organizationId, type: { in: ['EXPENSE', 'ASSET'] }, isActive: true } }))) throw new BadRequestException('Expense account not found');
    const { kind, name, interval, startDate, endDate, autoIssue, ...template } = b;
    const r = await this.prisma.booksRecurring.create({ data: {
      organizationId: u.organizationId, kind, name, interval, startDate: day(startDate), nextDate: day(startDate), endDate: endDate ? day(endDate) : null, autoIssue: !!autoIssue, createdById: u.id,
      template: JSON.parse(JSON.stringify(template)),
    } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'books.recurring.created', entity: 'books', entityId: r.id });
    return r;
  }
  async setStatus(u: AuthUser, id: string, b: RecurringPatchDto) {
    const r = await this.prisma.booksRecurring.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!r) throw new NotFoundException('Recurring document not found');
    if (r.status === 'ENDED') throw new ConflictException('An ended schedule cannot be restarted');
    let { cycle, nextDate } = r;
    // Dates missed while paused are not raised afterwards.
    const today = await orgDate(this.prisma, u.organizationId);
    if (r.status === 'PAUSED' && b.status === 'ACTIVE') while (nextDate < today) nextDate = occurrence(r.startDate, r.interval, ++cycle);
    return this.prisma.booksRecurring.update({ where: { id }, data: { status: b.status, cycle, nextDate } });
  }
  async remove(u: AuthUser, id: string) {
    const r = await this.prisma.booksRecurring.deleteMany({ where: { id, organizationId: u.organizationId } });
    if (!r.count) throw new NotFoundException('Recurring document not found');
    return { deleted: true };
  }

  async runDue(organizationId?: string) {
    const due = await this.prisma.booksRecurring.findMany({ where: { status: 'ACTIVE', nextDate: { lte: latestDate() }, organizationId }, orderBy: { nextDate: 'asc' }, take: 500 });
    let created = 0, failed = 0;
    for (const first of due) {
      let r = first;
      const today = await orgDate(this.prisma, first.organizationId);
      for (let i = 0; i < 12 && r.status === 'ACTIVE' && r.nextDate <= today; i++) {
        const next = occurrence(r.startDate, r.interval, r.cycle + 1);
        const status = r.endDate && next > r.endDate ? 'ENDED' : 'ACTIVE';
        // Claiming the date first means two runs can never raise the same document.
        const claim = await this.prisma.booksRecurring.updateMany({ where: { id: r.id, cycle: r.cycle, status: 'ACTIVE' }, data: { cycle: r.cycle + 1, nextDate: next, status } });
        if (!claim.count) break;
        try { await this.raise(r); created++; await this.prisma.booksRecurring.update({ where: { id: r.id }, data: { lastError: null } }); }
        catch (e: any) {
          failed++;
          await this.prisma.booksRecurring.update({ where: { id: r.id }, data: { cycle: r.cycle, nextDate: r.nextDate, status: 'ACTIVE', lastError: String(e?.response?.message ?? e?.message ?? e).slice(0, 300) } });
          break;
        }
        r = { ...r, cycle: r.cycle + 1, nextDate: next, status };
      }
    }
    return { created, failed };
  }

  private async raise(r: { organizationId: string; kind: string; nextDate: Date; template: any; autoIssue: boolean; createdById: string }) {
    const t = r.template as Omit<RecurringDto, 'kind' | 'name' | 'interval' | 'startDate'>;
    const u = { id: r.createdById, organizationId: r.organizationId, permissions: new Set<string>() } as AuthUser;
    const base = { issueDate: iso(r.nextDate), dueDate: iso(new Date(r.nextDate.getTime() + (t.dueDays ?? 15) * 86400e3)), notes: t.notes, lines: t.lines };
    const doc = r.kind === 'invoice' ? await this.books.createInvoice(u, { ...base, customerId: t.partyId })
      : await this.books.createBill(u, { ...base, vendorId: t.partyId, expenseAccountId: t.expenseAccountId! });
    if (r.autoIssue) await this.books.finalize(u, r.kind as 'invoice' | 'bill', doc.id);
  }
}

const R = RequirePermissions('books.read'), W = RequirePermissions('books.write');
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('books') @ApiBearerAuth() @RequireProduct('books')
@Controller('books/recurring')
export class RecurringController {
  constructor(private s: RecurringService) {}
  @Get() @R list(@CurrentUser() u: AuthUser) { return this.s.list(u); }
  @Post() @W create(@CurrentUser() u: AuthUser, @Body() b: RecurringDto) {
    if (b.autoIssue && !u.permissions.has('books.write')) throw new ForbiddenException('Missing permission');
    return this.s.create(u, b);
  }
  @Patch(':id') @W status(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: RecurringPatchDto) { return this.s.setStatus(u, id, b); }
  @Delete(':id') @W remove(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.remove(u, id); }
  @Post('run') @W @HttpCode(200) run(@CurrentUser() u: AuthUser) { return this.s.runDue(u.organizationId); }
}
