import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { latestDate, orgDate } from '../common/time';
import { AuditService } from '../common/audit.service';
import { AccessService } from '../common/access.service';
import { NotificationService } from '../common/notification.service';
import { CurrentUser } from '../common/guards';
import { Public, RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { BooksService } from '../books/books.service';
import { indiaGst } from '../books/tax/engine';
import { requireGst } from '../books/tax/entity';
import { nextCode } from '../common/sequence';
import { MONTHS, periodStart } from './periods';
import { randomToken, sha256 } from '../common/crypto.util';

const MAX_CATCH_UP = 12, DUE_DAYS = 15;
const day = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00.000Z`);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86400e3);

export class PlanDto {
  @Matches(/^[A-Z0-9][A-Z0-9_-]{1,19}$/, { message: 'code must be 2-20 capital letters, digits, - or _' }) code: string;
  @IsString() @Length(2, 120) name: string;
  @IsInt() @Min(1) @Max(1_000_000_000_00) amountPaise: number;
  @IsIn([0, 5, 12, 18, 28]) gstRate: number;
  @IsOptional() @IsString() @Length(4, 8) hsnSac?: string;
  @IsIn(Object.keys(MONTHS)) interval: string;
  @IsOptional() @IsInt() @Min(0) @Max(365) trialDays?: number;
  /** Metered add-on, billed in arrears with the next invoice. */
  @IsOptional() @IsString() @Length(1, 30) usageUnit?: string;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000_000) usagePricePaise?: number;
}
export class PlanPatchDto {
  @IsOptional() @IsString() @Length(2, 120) name?: string;
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000_000_00) amountPaise?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  /** Also reprice subscriptions still paying the old list price, from their next bill. */
  @IsOptional() @IsBoolean() applyToExisting?: boolean;
}
export class SubscriptionDto {
  @IsUUID() customerId: string;
  @IsUUID() planId: string;
  @IsOptional() @IsInt() @Min(1) @Max(100000) quantity?: number;
  @IsDateString() startDate: string;
  @IsOptional() @IsBoolean() autoIssue?: boolean;
  @IsOptional() @IsString() @Length(2, 30) couponCode?: string;
}
export class SubscriptionPatchDto {
  @IsOptional() @IsInt() @Min(1) @Max(100000) quantity?: number;
  @IsOptional() @IsIn(['ACTIVE', 'PAUSED', 'CANCELLED']) status?: string;
  /** Charge or credit the unused part of the current period when the quantity changes. */
  @IsOptional() @IsBoolean() prorate?: boolean;
}
export class BillCouponDto {
  @Matches(/^[A-Z0-9_-]{2,30}$/, { message: 'code must be 2-30 capital letters, digits, - or _' }) code: string;
  @IsOptional() @IsInt() @Min(1) @Max(100) percent?: number;
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000_000_00) amountPaise?: number;
  @IsOptional() @IsInt() @Min(1) @Max(120) cycles?: number;
}
export class UsageDto {
  @IsInt() @Min(1) @Max(1_000_000) quantity: number;
  @IsOptional() @IsString() @Length(1, 200) note?: string;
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
    const p = await this.prisma.billPlan.create({ data: { ...b, organizationId: u.organizationId, amountPaise: BigInt(b.amountPaise), usagePricePaise: BigInt(b.usagePricePaise ?? 0) } });
    await this.record(u, 'plan.created', p.id);
    return p;
  }
  /** A new price applies to new subscriptions; existing ones keep the price they signed up at. */
  async patchPlan(u: AuthUser, id: string, b: PlanPatchDto) {
    const old = await this.prisma.billPlan.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!old) throw new NotFoundException('Plan not found');
    const { p, repriced } = await this.prisma.$transaction(async (tx) => {
      const p = await tx.billPlan.update({ where: { id }, data: { name: b.name, isActive: b.isActive, amountPaise: b.amountPaise === undefined ? undefined : BigInt(b.amountPaise) } });
      // Negotiated rates differ from the old list price and are left alone.
      const r = b.applyToExisting && b.amountPaise !== undefined && p.amountPaise !== old.amountPaise
        ? await tx.billSubscription.updateMany({ where: { organizationId: u.organizationId, planId: id, status: { not: 'CANCELLED' }, ratePaise: old.amountPaise }, data: { ratePaise: p.amountPaise } })
        : { count: 0 };
      return { p, repriced: r.count };
    });
    await this.record(u, 'plan.updated', id);
    return { ...p, repriced };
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
    await requireGst(this.prisma, u.organizationId, 'Subscription billing');
    // Issuing posts to the ledger, so it needs the same right as issuing by hand.
    if (b.autoIssue && !(u.permissions.has('books.write') && (await this.access.productsFor(u.id, u.organizationId)).some((p) => p.key === 'books')))
      throw new ForbiddenException('Issuing invoices automatically needs Books write access');
    const plan = await this.prisma.billPlan.findFirst({ where: { id: b.planId, organizationId: u.organizationId, isActive: true } });
    if (!plan) throw new BadRequestException('Plan not found or inactive');
    if (!(await this.prisma.booksParty.findFirst({ where: { id: b.customerId, organizationId: u.organizationId, kind: 'CUSTOMER', deletedAt: null } }))) throw new BadRequestException('Customer not found');
    const requested = day(b.startDate);
    const today = await orgDate(this.prisma, u.organizationId);
    if (requested < addDays(today, -366)) throw new BadRequestException('startDate cannot be more than a year ago');
    const start = addDays(requested, plan.trialDays);
    const coupon = b.couponCode ? await this.prisma.billCoupon.findFirst({ where: { organizationId: u.organizationId, code: b.couponCode, isActive: true } }) : null;
    if (b.couponCode && !coupon) throw new BadRequestException('Coupon not found or inactive');
    const s = await this.prisma.$transaction(async (tx) => tx.billSubscription.create({ data: {
      organizationId: u.organizationId, code: await nextCode(tx, u.organizationId, 'SUB'), customerId: b.customerId, planId: plan.id, quantity: b.quantity ?? 1,
      ratePaise: plan.amountPaise, startDate: start, nextBillingDate: start, autoIssue: !!b.autoIssue, createdById: u.id, couponId: coupon?.id, couponCyclesLeft: coupon?.cycles,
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
      const today = await orgDate(tx, u.organizationId);
      if (s.status === 'PAUSED' && b.status === 'ACTIVE') // paused periods are never billed afterwards
        while (nextBillingDate < today) nextBillingDate = periodStart(s.startDate, s.plan.interval, ++cycle);
      // The unused days of the period already billed, at the difference in quantity.
      let adjustment = 0n;
      if (b.prorate && b.quantity !== undefined && b.quantity !== s.quantity && s.cycle > 0 && s.status === 'ACTIVE' && s.nextBillingDate > today) {
        const from = periodStart(s.startDate, s.plan.interval, s.cycle - 1);
        const days = BigInt(Math.round((s.nextBillingDate.getTime() - from.getTime()) / 86400e3));
        const left = BigInt(Math.round((s.nextBillingDate.getTime() - today.getTime()) / 86400e3));
        adjustment = (s.ratePaise * BigInt(b.quantity - s.quantity) * left) / days;
      }
      await tx.billSubscription.update({ where: { id }, data: { adjustmentPaise: { increment: adjustment }, quantity: b.quantity, status: b.status, cycle, nextBillingDate, cancelledAt: b.status === 'CANCELLED' ? new Date() : undefined } });
    });
    await this.record(u, 'subscription.updated', id, { ...b });
    return this.subscription(u, id);
  }

  // ───────── coupons, usage, customer portal ─────────
  coupons(u: AuthUser) { return this.prisma.billCoupon.findMany({ where: { organizationId: u.organizationId }, orderBy: { code: 'asc' } }); }
  async createCoupon(u: AuthUser, b: BillCouponDto) {
    if (!b.percent === !b.amountPaise) throw new BadRequestException('Give either a percentage or an amount');
    if (await this.prisma.billCoupon.findUnique({ where: { organizationId_code: { organizationId: u.organizationId, code: b.code } } })) throw new ConflictException('That coupon code exists');
    const c = await this.prisma.billCoupon.create({ data: { organizationId: u.organizationId, code: b.code, percent: b.percent, amountPaise: b.amountPaise ? BigInt(b.amountPaise) : null, cycles: b.cycles } });
    await this.record(u, 'coupon.created', c.id);
    return c;
  }
  async addUsage(u: AuthUser, id: string, b: UsageDto) {
    const s = await this.prisma.billSubscription.findFirst({ where: { id, organizationId: u.organizationId }, include: { plan: true } });
    if (!s) throw new NotFoundException('Subscription not found');
    if (s.status === 'CANCELLED') throw new ConflictException('This subscription is cancelled');
    if (s.plan.usagePricePaise <= 0n) throw new BadRequestException('This plan has no usage price');
    return this.prisma.billUsage.create({ data: { organizationId: u.organizationId, subscriptionId: id, quantity: b.quantity, note: b.note } });
  }
  usage(u: AuthUser, id: string) { return this.prisma.billUsage.findMany({ where: { organizationId: u.organizationId, subscriptionId: id }, orderBy: { createdAt: 'desc' }, take: 200 }); }
  /** A new link replaces the old one; only its hash is stored. */
  async portalLink(u: AuthUser, id: string) {
    const token = randomToken();
    const r = await this.prisma.billSubscription.updateMany({ where: { id, organizationId: u.organizationId }, data: { portalTokenHash: sha256(token) } });
    if (!r.count) throw new NotFoundException('Subscription not found');
    await this.record(u, 'portal.link', id);
    return { token };
  }
  private async byToken(token: string) {
    const s = await this.prisma.billSubscription.findUnique({ where: { portalTokenHash: sha256(token) }, include: { plan: true, charges: { orderBy: { periodStart: 'desc' }, take: 36 } } });
    if (!s) throw new NotFoundException('This link is not valid');
    return s;
  }
  async portal(token: string) {
    const s = await this.byToken(token);
    const [org, invoices] = await Promise.all([
      this.prisma.organization.findUnique({ where: { id: s.organizationId }, select: { name: true } }),
      this.prisma.booksInvoice.findMany({ where: { id: { in: s.charges.map((c) => c.invoiceId!).filter(Boolean) }, organizationId: s.organizationId, status: { notIn: ['DRAFT', 'VOID'] } }, orderBy: { issueDate: 'desc' }, select: { number: true, status: true, issueDate: true, dueDate: true, totalPaise: true, paidPaise: true } }),
    ]);
    return { seller: org?.name, code: s.code, plan: s.plan.name, interval: s.plan.interval, quantity: s.quantity, ratePaise: s.ratePaise, status: s.status, nextBillingDate: s.status === 'ACTIVE' ? s.nextBillingDate : null, cancelRequested: !!s.cancelRequestedAt, invoices };
  }
  /** The customer asks; staff decide, since cancellation terms are the seller's. */
  async requestCancel(token: string) {
    const s = await this.byToken(token);
    if (s.status !== 'CANCELLED' && !s.cancelRequestedAt) {
      await this.prisma.billSubscription.update({ where: { id: s.id }, data: { cancelRequestedAt: new Date() } });
      await this.notices.notify(s.organizationId, [s.createdById], { title: `Cancellation requested for ${s.code}`, link: `/billing/${s.id}` });
    }
    return { requested: true };
  }

  // ───────── billing run ─────────
  /** Bills every due period, for one organization or all. */
  async runDue(organizationId?: string) {
    const due = await this.prisma.billSubscription.findMany({ where: { status: 'ACTIVE', nextBillingDate: { lte: latestDate() }, organizationId }, select: { id: true, organizationId: true, createdById: true, code: true, lastError: true }, take: 500, orderBy: { nextBillingDate: 'asc' } });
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
    const today = await orgDate(this.prisma, s0.organizationId);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM bill_subscriptions WHERE id = ${id}::uuid FOR UPDATE`;
      const s = await tx.billSubscription.findUniqueOrThrow({ where: { id }, include: { plan: true } });
      if (s.status !== 'ACTIVE' || s.nextBillingDate > today) return false;
      const entity = await requireGst(tx, s.organizationId, 'Subscription billing');
      const org = await tx.organization.findUniqueOrThrow({ where: { id: s.organizationId }, select: { stateCode: true } });
      if (!org.stateCode) throw new BadRequestException('Organization GSTIN / state is not set — add it under Admin → Organization');
      const party = await tx.booksParty.findFirst({ where: { id: s.customerId, organizationId: s.organizationId, deletedAt: null } });
      if (!party) throw new BadRequestException('The customer no longer exists in Books');

      const from = s.nextBillingDate, next = periodStart(s.startDate, s.plan.interval, s.cycle + 1), to = addDays(next, -1);
      const pos = party.stateCode ?? org.stateCode;
      const iso = (d: Date) => d.toISOString().slice(0, 10);
      const item = (description: string, quantity: number, ratePaise: number) => ({ description, hsn: s.plan.hsnSac ?? undefined, quantity, ratePaise, gstRate: s.plan.gstRate });
      const usage = await tx.billUsage.findMany({ where: { subscriptionId: s.id, invoiceId: null } });
      const used = usage.reduce((n, x) => n + x.quantity, 0);
      // Discounts and credits come off the subscription line, which cannot go below zero; what is left of a credit is carried forward.
      let base = s.ratePaise * BigInt(s.quantity);
      const coupon = s.couponId && s.couponCyclesLeft !== 0 ? await tx.billCoupon.findUnique({ where: { id: s.couponId } }) : null;
      let discount = 0n;
      if (coupon) discount = coupon.percent ? (base * BigInt(coupon.percent)) / 100n : coupon.amountPaise!;
      if (discount > base) discount = base;
      base -= discount;
      let adjust = s.adjustmentPaise, carried = 0n;
      if (base + adjust < 0n) { carried = base + adjust; adjust = -base; }
      base += adjust;
      const notes = [discount ? `discount ${coupon!.code}` : '', adjust ? 'quantity change adjustment' : ''].filter(Boolean).join(', ');
      const plain = !discount && !adjust;
      const items = [item(`${s.plan.name} (${iso(from)} to ${iso(to)})${notes ? ` – ${notes}` : ''}`, plain ? s.quantity : 1, Number(plain ? s.ratePaise : base))];
      if (used && s.plan.usagePricePaise > 0n) items.push(item(`Usage: ${used} ${s.plan.usageUnit ?? 'units'}`, used, Number(s.plan.usagePricePaise)));
      const t = indiaGst.compute(items, { sellerRegion: org.stateCode, buyerRegion: pos });
      const invoice = await tx.booksInvoice.create({ data: {
        organizationId: s.organizationId, customerId: party.id, issueDate: today, dueDate: addDays(today, DUE_DAYS), placeOfSupply: pos, notes: `Subscription ${s.code}`, legalEntityId: entity.id,
        subtotalPaise: t.subtotal, cgstPaise: t.cgst, sgstPaise: t.sgst, igstPaise: t.igst, totalPaise: t.total,
        lines: { create: t.lines.map((l) => ({ description: l.description, hsn: l.hsn, quantity: l.quantity, ratePaise: BigInt(l.ratePaise), gstRate: l.gstRate, taxablePaise: l.taxablePaise, taxPaise: l.taxPaise })) },
      } });
      if (s.autoIssue) await this.books.issueTx(tx, s.organizationId, 'invoice', invoice.id);
      const charge = await tx.billCharge.create({ data: { organizationId: s.organizationId, subscriptionId: s.id, periodStart: from, periodEnd: to, invoiceId: invoice.id, amountPaise: t.total } });
      await tx.billUsage.updateMany({ where: { id: { in: usage.map((x) => x.id) } }, data: { invoiceId: invoice.id } });
      await tx.billSubscription.update({ where: { id }, data: { cycle: s.cycle + 1, nextBillingDate: next, lastError: null, adjustmentPaise: carried, couponCyclesLeft: coupon && s.couponCyclesLeft ? s.couponCyclesLeft - 1 : undefined } });
      await tx.outboxEvent.create({ data: { organizationId: s.organizationId, type: 'billing.invoice.created', payload: { chargeId: charge.id } } });
      return true;
    }, { timeout: 30000 });
  }

  async report(u: AuthUser) {
    const subs = await this.prisma.billSubscription.findMany({ where: { organizationId: u.organizationId }, include: { plan: true } });
    const active = subs.filter((s) => s.status === 'ACTIVE');
    const today = await orgDate(this.prisma, u.organizationId);
    // Monthly recurring revenue before tax, excluding subscriptions still in trial.
    const mrr = active.filter((s) => s.startDate <= today).reduce((n, s) => n + (s.ratePaise * BigInt(s.quantity)) / BigInt(MONTHS[s.plan.interval]), 0n);
    return { active: active.length, inTrial: active.filter((s) => s.startDate > today).length, paused: subs.filter((s) => s.status === 'PAUSED').length, cancelled: subs.filter((s) => s.status === 'CANCELLED').length, mrrPaise: mrr };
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
  @Get('coupons') @R coupons(@CurrentUser() u: AuthUser) { return this.s.coupons(u); }
  @Post('coupons') @A coupon(@CurrentUser() u: AuthUser, @Body() b: BillCouponDto) { return this.s.createCoupon(u, b); }
  @Get('subscriptions/:id/usage') @R usage(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.usage(u, id); }
  @Post('subscriptions/:id/usage') @W addUsage(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: UsageDto) { return this.s.addUsage(u, id, b); }
  @Post('subscriptions/:id/portal-link') @W @HttpCode(200) link(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.portalLink(u, id); }
}

@ApiTags('billing (public)')
@Controller('public/subscriptions')
export class BillingPortalController {
  constructor(private s: BillingService) {}
  @Public() @Get(':token') get(@Param('token') token: string) { return this.s.portal(token); }
  @Public() @Post(':token/cancel-request') @HttpCode(200) cancel(@Param('token') token: string) { return this.s.requestCancel(token); }
}
