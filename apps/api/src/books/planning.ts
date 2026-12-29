import { BadRequestException, Body, Controller, Get, Injectable, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsDateString, IsInt, IsOptional, IsUUID, Matches, Max, Min, ValidateNested } from 'class-validator';
import { AuditService } from '../common/audit.service';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { CurrentUser } from '../common/guards';
import { PrismaService } from '../prisma/prisma.service';
import { orgDay } from '../common/time';
import { LedgerService } from './ledger.service';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export class BudgetLineDto {
  @IsUUID() accountId: string;
  @IsInt() @Min(0) @Max(1_000_000_000_000) amountPaise: number;
}
export class BudgetDto {
  @Matches(MONTH, { message: 'month must look like 2030-01' }) month: string;
  @IsArray() @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => BudgetLineDto) lines: BudgetLineDto[];
}
export class MonthQ { @Matches(MONTH, { message: 'month must look like 2030-01' }) month: string }
export class FlowQ { @IsOptional() @IsDateString() from?: string; @IsOptional() @IsDateString() to?: string }

const day = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00.000Z`);

/** Monthly budgets and the cash-flow statement (direct method, read from the ledger). */
@Injectable()
export class BooksPlanningService {
  constructor(private prisma: PrismaService, private ledger: LedgerService, private audit: AuditService) {}

  async saveBudget(u: AuthUser, b: BudgetDto) {
    await this.ledger.ensureChart(u.organizationId);
    const ids = b.lines.map((l) => l.accountId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('Each account can appear once');
    const ok = await this.prisma.booksAccount.count({ where: { organizationId: u.organizationId, id: { in: ids }, type: { in: ['INCOME', 'EXPENSE'] } } });
    if (ok !== ids.length) throw new BadRequestException('Budgets can only be set on your income and expense accounts');
    await this.prisma.$transaction([
      this.prisma.booksBudget.deleteMany({ where: { organizationId: u.organizationId, month: b.month } }),
      this.prisma.booksBudget.createMany({ data: b.lines.filter((l) => l.amountPaise > 0).map((l) => ({ organizationId: u.organizationId, month: b.month, accountId: l.accountId, amountPaise: BigInt(l.amountPaise) })) }),
    ]);
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'books.budget.saved', entity: 'books_budget', metadata: { month: b.month } });
    return this.budgetReport(u, b.month);
  }

  async budgetReport(u: AuthUser, month: string) {
    await this.ledger.ensureChart(u.organizationId);
    const [y, m] = month.split('-').map(Number);
    const range = { gte: new Date(Date.UTC(y, m - 1, 1)), lt: new Date(Date.UTC(y, m, 1)) };
    const [accounts, budgets, actual] = await Promise.all([
      this.prisma.booksAccount.findMany({ where: { organizationId: u.organizationId, type: { in: ['INCOME', 'EXPENSE'] } }, orderBy: { code: 'asc' } }),
      this.prisma.booksBudget.findMany({ where: { organizationId: u.organizationId, month } }),
      this.prisma.booksJournalLine.groupBy({ by: ['accountId'], where: { entry: { organizationId: u.organizationId, date: range, source: { not: 'CLOSING' } } }, _sum: { debitPaise: true, creditPaise: true } }),
    ]);
    const rows = accounts.map((a) => {
      const x = actual.find((r) => r.accountId === a.id);
      const net = (x?._sum.debitPaise ?? 0n) - (x?._sum.creditPaise ?? 0n);
      const actualPaise = Number(a.type === 'EXPENSE' ? net : -net);
      const budgetPaise = Number(budgets.find((r) => r.accountId === a.id)?.amountPaise ?? 0n);
      // Positive is good news: spending less than planned, or earning more.
      const variancePaise = a.type === 'EXPENSE' ? budgetPaise - actualPaise : actualPaise - budgetPaise;
      return { accountId: a.id, code: a.code, name: a.name, type: a.type, budgetPaise, actualPaise, variancePaise, usedPct: budgetPaise ? Math.round((actualPaise / budgetPaise) * 100) : null };
    });
    return { month, rows };
  }

  async cashFlow(u: AuthUser, q: FlowQ) {
    await this.ledger.ensureChart(u.organizationId);
    const to = day(q.to ?? await orgDay(this.prisma, u.organizationId));
    const from = q.from ? day(q.from) : new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), 1));
    if (from > to) throw new BadRequestException('from is after to');
    const accounts = await this.prisma.booksAccount.findMany({ where: { organizationId: u.organizationId } });
    const cashIds = accounts.filter((a) => a.systemKey === 'CASH' || a.systemKey === 'BANK').map((a) => a.id);
    const before = await this.prisma.booksJournalLine.aggregate({ where: { accountId: { in: cashIds }, entry: { organizationId: u.organizationId, date: { lt: from } } }, _sum: { debitPaise: true, creditPaise: true } });
    const opening = (before._sum.debitPaise ?? 0n) - (before._sum.creditPaise ?? 0n);
    // The other side of every entry that touched cash explains why the cash moved. Transfers between cash and bank net to zero.
    const other = await this.prisma.booksJournalLine.groupBy({
      by: ['accountId'],
      where: { accountId: { notIn: cashIds }, entry: { organizationId: u.organizationId, date: { gte: from, lte: to }, lines: { some: { accountId: { in: cashIds } } } } },
      _sum: { debitPaise: true, creditPaise: true },
    });
    const items = other.map((o) => {
      const a = accounts.find((x) => x.id === o.accountId)!;
      return { code: a.code, name: a.name, activity: a.type === 'EQUITY' ? 'financing' : 'operating', amountPaise: Number((o._sum.creditPaise ?? 0n) - (o._sum.debitPaise ?? 0n)) };
    }).filter((i) => i.amountPaise).sort((a, b) => a.code.localeCompare(b.code));
    const total = (activity: string) => items.filter((i) => i.activity === activity).reduce((s, i) => s + i.amountPaise, 0);
    const operating = total('operating'), financing = total('financing');
    return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10), openingPaise: Number(opening), items, operatingPaise: operating, financingPaise: financing, netChangePaise: operating + financing, closingPaise: Number(opening) + operating + financing };
  }
}

const R = RequirePermissions('books.read'), A = RequirePermissions('books.admin');

@ApiTags('books') @ApiBearerAuth() @RequireProduct('books')
@Controller('books')
export class BooksPlanningController {
  constructor(private s: BooksPlanningService) {}
  @Get('reports/cash-flow') @R flow(@CurrentUser() u: AuthUser, @Query() q: FlowQ) { return this.s.cashFlow(u, q); }
  @Get('reports/budget') @R budget(@CurrentUser() u: AuthUser, @Query() q: MonthQ) { return this.s.budgetReport(u, q.month); }
  @Put('budgets') @A save(@CurrentUser() u: AuthUser, @Body() b: BudgetDto) { return this.s.saveBudget(u, b); }
}
