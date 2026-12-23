import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { AccessService } from '../common/access.service';
import { NotificationService } from '../common/notification.service';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { BooksService } from '../books/books.service';
import { computeTotals } from '../books/gst';
import { nextCode } from '../common/sequence';
import { MONTHS, periodStart } from './periods';

const MAX_CATCH_UP = 12, DUE_DAYS = 15;
const day = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00.000Z`);
const today = () => day(new Intl.DateTimeFormat('en-CA', { timeZone: process.env.ORG_TIMEZONE ?? 'Asia/Kolkata' }).format(new Date()));
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400e3);

export class PlanDto {
  @Matches(/^[A-Z0-9][A-Z0-9_-]{1,19}$/, { message: 'code must be 2-20 capital letters, digits, - or _' }) code: string;
  @IsString() @Length(2, 120) name: string;
  @IsInt() @Min(1) @Max(1_000_000_000_00) amountPaise: number;
  @IsIn([0, 5, 12, 18, 28]) gstRate: number;
  @IsOptional() @IsString() @Length(4, 8) hsnSac?: string;
  @IsIn(Object.keys(MONTHS)) interval: string;
  @IsOptional() @IsInt() @Min(0) @Max(365) trialDays?: number;
}
export class PlanPatchDto {
  @IsOptional() @IsString() @Length(2, 120) name?: string;
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000_000_00) amountPaise?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
export class SubscriptionDto {
  @IsUUID() customerId: string;
  @IsUUID() planId: string;
  @IsOptional() @IsInt() @Min(1) @Max(100000) quantity?: number;
  @IsDateString() startDate: string;
  @IsOptional() @IsBoolean() autoIssue?: boolean;
}
export class SubscriptionPatchDto {
  @IsOptional() @IsInt() @Min(1) @Max(100000) quantity?: number;
  @IsOptional() @IsIn(['ACTIVE', 'PAUSED', 'CANCELLED']) status?: string;
}

/**
 * Subscriptions and recurring invoices. Invoices are ordinary Books invoices; a unique (subscription, period start)
 * means a period can never be billed twice, however often or concurrently billing runs.
 */
@Injectable()
export class BillingService implements OnModuleInit, OnModuleDestroy {
  private log = new Logger('Billing');
  private timers: NodeJS.Timeout[] = [];
  constructor(private prisma: PrismaService, private audit: AuditService, private access: AccessService,
    private notices: NotificationService, private books: BooksService) {}

  onModuleInit() {
    const ms = process.env.NODE_ENV === 'test' ? 0 : Number(process.env.BILLING_POLL_MS ?? 3_600_000);
    if (ms <= 0) return;
    const tick = () => this.runDue().catch((e) => this.log.error(e));
    this.timers = [setTimeout(tick, 15_000), setInterval(tick, ms)];
    this.timers.forEach((t) => t.unref());
  }
  onModuleDestroy() { this.timers.forEach((t) => clearTimeout(t)); }

  private record(u: AuthUser, action: string, entityId: string, metadata?: any) {
    return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `billing.${action}`, entity: 'billing', entityId, metadata });
  }
  private async booksOn(org: string) {
    return (await this.prisma.subscription.count({ where: { organizationId: org, status: 'ACTIVE', product: { key: 'books' } } })) > 0;
  }

  // ───────── plans ─────────
  plans(u: AuthUser) { return this.prisma.billPlan.findMany({ where: { organizationId: u.organizationId }, orderBy: { code: 'asc' } }); }
  async createPlan(u: AuthUser, b: PlanDto) {
    if (await this.prisma.billPlan.findUnique({ where: { organizationId_code: { organizationId: u.organizationId, code: b.code } } })) throw new ConflictException('A plan with that code already exists');
    const p = await this.prisma.billPlan.create({ data: { ...b, organizationId: u.organizationId, amountPaise: BigInt(b.amountPaise) } });
    await this.record(u, 'plan.created', p.id);
    return p;
  }
  /** A new price applies to new subscriptions; existing ones keep the price they signed up at. */
  async patchPlan(u: AuthUser, id: string, b: PlanPatchDto) {
    if (!(await this.prisma.billPlan.findFirst({ where: { id, organizationId: u.organizationId } }))) throw new NotFoundException('Plan not found');
    const p = await this.prisma.billPlan.update({ where: { id }, data: { name: b.name, isActive: b.isActive, amountPaise: b.amountPaise === undefined ? undefined : BigInt(b.amountPaise) } });
    await this.record(u, 'plan.updated', id);
    return p;
  }

  // ───────── subscriptions ─────────
  /** Names only: billing users need not have Books access. */
  customers(u: AuthUser) {
    return this.prisma.booksParty.findMany({ where: { organizationId: u.organizationId, kind: 'CUSTOMER', deletedAt: null }, select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 1000 });
  }
  private async withNames<T extends { customerId: string }>(rows: T[]) {
    const parties = await this.prisma.booksParty.findMany({ where: { id: { in: rows.map((r) => r.customerId) } }, select: { id: true, name: true } });
    return rows.map((r) => ({ ...r, customer: parties.find((p) => p.id === r.customerId)?.name }));
  }
  async subscriptions(u: AuthUser) {
    return this.withNames(await this.prisma.billSubscription.findMany({ where: { organizationId: u.organizationId }, orderBy: { createdAt: 'desc' }, include: { plan: true }, take: 500 }));
  }
  async subscription(u: AuthUser, id: string) {
    const s = await this.prisma.billSubscription.findFirst({ where: { id, organizationId: u.organizationId }, include: { plan: true, charges: { orderBy: { periodStart: 'desc' } } } });
    if (!s) throw new NotFoundException('Subscription not found');
    const invoices = await this.prisma.booksInvoice.findMany({ where: { id: { in: s.charges.map((c) => c.invoiceId!).filter(Boolean) }, organizationId: u.organizationId }, select: { id: true, number: true, status: true, totalPaise: true } });
    const [named] = await this.withNames([s]);
    return { ...named, charges: s.charges.map((c) => ({ ...c, invoice: invoices.find((i) => i.id === c.invoiceId) ?? null })) };
  }
  async subscribe(u: AuthUser, b: SubscriptionDto) {
    if (!(await this.booksOn(u.organizationId))) throw new BadRequestException('Billing raises its invoices in Books, which is not active for this organization');
    // Issuing posts to the ledger, so it needs the same right as issuing by hand.
    if (b.autoIssue && !(u.permissions.has('books.write') && (await this.access.productsFor(u.id, u.organizationId)).some((p) => p.key === 'books')))
      throw new ForbiddenException('Issuing invoices automatically needs Books write access');
    const plan = await this.prisma.billPlan.findFirst({ where: { id: b.planId, organizationId: u.organizationId, isActive: true } });
    if (!plan) throw new BadRequestException('Plan not found or inactive');
    if (!(await this.prisma.booksParty.findFirst({ where: { id: b.customerId, organizationId: u.organizationId, kind: 'CUSTOMER', deletedAt: null } }))) throw new BadRequestException('Customer not found');
    const requested = day(b.startDate);
    if (requested < addDays(today(), -366)) throw new BadRequestException('startDate cannot be more than a year ago');
    const start = addDays(requested, plan.trialDays);
    const s = await this.prisma.$transaction(async (tx) => tx.billSubscription.create({ data: {
      organizationId: u.organizationId, code: await nextCode(tx, u.organizationId, 'SUB'), customerId: b.customerId, planId: plan.id, quantity: b.quantity ?? 1,
      ratePaise: plan.amountPaise, startDate: start, nextBillingDate: start, autoIssue: !!b.autoIssue, createdById: u.id,
    } }));
    await this.record(u, 'subscription.created', s.id);
    return this.subscription(u, s.id);
  }
  async patchSubscription(u: AuthUser, id: string, b: SubscriptionPatchDto) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM bill_subscriptions WHERE id = ${id}::uuid FOR UPDATE`;
      const s = await tx.billSubscription.findFirst({ where: { id, organizationId: u.organizationId }, include: { plan: true } });
      if (!s) throw new NotFoundException('Subscription not found');
      if (s.status === 'CANCELLED') throw new ConflictException('A cancelled subscription cannot be changed');
      let { cycle, nextBillingDate } = s;
      if (s.status === 'PAUSED' && b.status === 'ACTIVE') // paused periods are never billed afterwards
        while (nextBillingDate < today()) nextBillingDate = periodStart(s.startDate, s.plan.interval, ++cycle);
      await tx.billSubscription.update({ where: { id }, data: { quantity: b.quantity, status: b.status, cycle, nextBillingDate, cancelledAt: b.status === 'CANCELLED' ? new Date() : undefined } });
    });
    await this.record(u, 'subscription.updated', id, { ...b });
    return this.subscription(u, id);
  }

  // ───────── billing run ─────────
  /** Bills every due period, for one organization or all. */
  async runDue(organizationId?: string) {
    const due = await this.prisma.billSubscription.findMany({ where: { status: 'ACTIVE', nextBillingDate: { lte: today() }, organizationId }, select: { id: true, organizationId: true, createdById: true, code: true, lastError: true }, take: 500, orderBy: { nextBillingDate: 'asc' } });
    let invoices = 0, failed = 0;
    for (const s of due) {
      const active = await this.prisma.subscription.count({ where: { organizationId: s.organizationId, status: 'ACTIVE', product: { key: 'billing' } } });
      if (!active || !(await this.booksOn(s.organizationId))) continue;
      try {
        for (let i = 0; i < MAX_CATCH_UP && (await this.billOne(s.id)); i++) invoices++;
      } catch (e: any) {
        failed++;
        const msg = String(e?.response?.message ?? e?.message ?? e).slice(0, 300);
        this.log.warn(`subscription ${s.code}: ${msg}`);
        await this.prisma.billSubscription.update({ where: { id: s.id }, data: { lastError: msg } });
        if (s.lastError !== msg) await this.notices.notify(s.organizationId, [s.createdById], { title: `Billing failed for ${s.code}`, body: msg, link: `/billing/${s.id}` });
      }
    }
    return { invoices, failed };
  }

  /** Bills the next due period in one transaction. Returns false when nothing is due. */
  private async billOne(id: string) {
    const s0 = await this.prisma.billSubscription.findUniqueOrThrow({ where: { id } });
    await this.books.prepareLedger(s0.organizationId);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM bill_subscriptions WHERE id = ${id}::uuid FOR UPDATE`;
      const s = await tx.billSubscription.findUniqueOrThrow({ where: { id }, include: { plan: true } });
      if (s.status !== 'ACTIVE' || s.nextBillingDate > today()) return false;
      const org = await tx.organization.findUniqueOrThrow({ where: { id: s.organizationId }, select: { stateCode: true } });
      if (!org.stateCode) throw new BadRequestException('Organization GSTIN / state is not set — add it under Admin → Organization');
      const party = await tx.booksParty.findFirst({ where: { id: s.customerId, organizationId: s.organizationId, deletedAt: null } });
      if (!party) throw new BadRequestException('The customer no longer exists in Books');

      const from = s.nextBillingDate, next = periodStart(s.startDate, s.plan.interval, s.cycle + 1), to = addDays(next, -1);
      const pos = party.stateCode ?? org.stateCode;
      const iso = (d: Date) => d.toISOString().slice(0, 10);
      const t = computeTotals([{ description: `${s.plan.name} (${iso(from)} to ${iso(to)})`, hsn: s.plan.hsnSac ?? undefined, quantity: s.quantity, ratePaise: Number(s.ratePaise), gstRate: s.plan.gstRate }], pos === org.stateCode);
      const invoice = await tx.booksInvoice.create({ data: {
        organizationId: s.organizationId, customerId: party.id, issueDate: today(), dueDate: addDays(today(), DUE_DAYS), placeOfSupply: pos, notes: `Subscription ${s.code}`,
        subtotalPaise: t.subtotal, cgstPaise: t.cgst, sgstPaise: t.sgst, igstPaise: t.igst, totalPaise: t.total,
        lines: { create: t.lines.map((l) => ({ description: l.description, hsn: l.hsn, quantity: l.quantity, ratePaise: BigInt(l.ratePaise), gstRate: l.gstRate, taxablePaise: l.taxablePaise, taxPaise: l.taxPaise })) },
      } });
      if (s.autoIssue) await this.books.issueTx(tx, s.organizationId, 'invoice', invoice.id);
      const charge = await tx.billCharge.create({ data: { organizationId: s.organizationId, subscriptionId: s.id, periodStart: from, periodEnd: to, invoiceId: invoice.id, amountPaise: t.total } });
      await tx.billSubscription.update({ where: { id }, data: { cycle: s.cycle + 1, nextBillingDate: next, lastError: null } });
      await tx.outboxEvent.create({ data: { organizationId: s.organizationId, type: 'billing.invoice.created', payload: { chargeId: charge.id } } });
      return true;
    }, { timeout: 30000 });
  }

  async report(u: AuthUser) {
    const subs = await this.prisma.billSubscription.findMany({ where: { organizationId: u.organizationId }, include: { plan: true } });
    const active = subs.filter((s) => s.status === 'ACTIVE');
    // Monthly recurring revenue before tax, excluding subscriptions still in trial.
    const mrr = active.filter((s) => s.startDate <= today()).reduce((n, s) => n + (s.ratePaise * BigInt(s.quantity)) / BigInt(MONTHS[s.plan.interval]), 0n);
    return { active: active.length, inTrial: active.filter((s) => s.startDate > today()).length, paused: subs.filter((s) => s.status === 'PAUSED').length, cancelled: subs.filter((s) => s.status === 'CANCELLED').length, mrrPaise: mrr };
  }
}

const R = RequirePermissions('billing.read'), W = RequirePermissions('billing.write'), A = RequirePermissions('billing.admin');
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('billing') @ApiBearerAuth() @RequireProduct('billing')
@Controller('billing')
export class BillingController {
  constructor(private s: BillingService) {}
  @Get('report') @R report(@CurrentUser() u: AuthUser) { return this.s.report(u); }
  @Get('plans') @R plans(@CurrentUser() u: AuthUser) { return this.s.plans(u); }
  @Post('plans') @A createPlan(@CurrentUser() u: AuthUser, @Body() b: PlanDto) { return this.s.createPlan(u, b); }
  @Patch('plans/:id') @A patchPlan(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: PlanPatchDto) { return this.s.patchPlan(u, id, b); }
  @Get('customers') @W customers(@CurrentUser() u: AuthUser) { return this.s.customers(u); }
  @Get('subscriptions') @R list(@CurrentUser() u: AuthUser) { return this.s.subscriptions(u); }
  @Post('subscriptions') @W create(@CurrentUser() u: AuthUser, @Body() b: SubscriptionDto) { return this.s.subscribe(u, b); }
  @Get('subscriptions/:id') @R get(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.subscription(u, id); }
  @Patch('subscriptions/:id') @W patch(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: SubscriptionPatchDto) { return this.s.patchSubscription(u, id, b); }
  @Post('run') @A @HttpCode(200) run(@CurrentUser() u: AuthUser) { return this.s.runDue(u.organizationId); }
}
