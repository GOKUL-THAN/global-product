import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Injectable, Logger, NotFoundException, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min, ValidateNested } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { NotificationService } from '../common/notification.service';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { StockService } from './stock.service';
import { InventoryService } from './inventory.service';

const STATUSES = ['SUBMITTED', 'APPROVED', 'REJECTED', 'ORDERED', 'CANCELLED'];
export class RequestLineDto {
  @IsUUID() productId: string;
  @IsInt() @Min(1) @Max(1_000_000) qty: number;
  /** Estimated cost; the product's purchase cost if left out. */
  @IsOptional() @IsInt() @Min(0) @Max(100_000_000_000) unitCostPaise?: number;
}
export class PurchaseRequestDto {
  @IsUUID() warehouseId: string;
  @IsOptional() @IsString() @Length(1, 500) reason?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => RequestLineDto) lines: RequestLineDto[];
}
export class LowStockRequestDto { @IsUUID() warehouseId: string }
export class DecisionDto { @IsOptional() @IsString() @Length(1, 500) note?: string }
export class RequestOrderDto { @IsUUID() supplierId: string; @IsOptional() @IsDateString() expectedDate?: string }
export class RequestListQuery { @IsOptional() @IsIn(STATUSES) status?: string }

/**
 * Low stock → purchase request → approval → purchase order. Receiving, billing and paying
 * then follow the purchase order, as before.
 */
@Injectable()
export class PurchaseRequestService {
  constructor(private prisma: PrismaService, private stock: StockService, private inventory: InventoryService, private audit: AuditService, private notices: NotificationService) {}

  private timer?: NodeJS.Timeout;
  private readonly logger = new Logger('AutoReorder');

  private log(u: AuthUser, action: string, id: string, metadata?: object) {
    return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `inventory.purchase_request.${action}`, entity: 'inv_purchase_request', entityId: id, metadata });
  }

  private async find(u: AuthUser, id: string) {
    const r = await this.prisma.invPurchaseRequest.findFirst({ where: { id, organizationId: u.organizationId }, include: { lines: true } });
    if (!r) throw new NotFoundException('Purchase request not found');
    return r;
  }

  async list(u: AuthUser, status?: string) {
    const rows = await this.prisma.invPurchaseRequest.findMany({ where: { organizationId: u.organizationId, ...(status ? { status } : {}) }, include: { lines: true }, orderBy: { createdAt: 'desc' }, take: 200 });
    const [people, products] = await Promise.all([
      this.prisma.user.findMany({ where: { id: { in: rows.flatMap((r) => [r.requestedById, r.decidedById ?? r.requestedById]) } }, select: { id: true, fullName: true } }),
      this.prisma.invProduct.findMany({ where: { organizationId: u.organizationId, id: { in: rows.flatMap((r) => r.lines.map((l) => l.productId)) } }, select: { id: true, sku: true, name: true } }),
    ]);
    const name = (id: string | null) => people.find((p) => p.id === id)?.fullName;
    return {
      items: rows.map((r) => ({
        ...r, requestedBy: name(r.requestedById), decidedBy: name(r.decidedById),
        lines: r.lines.map((l) => ({ ...l, sku: products.find((p) => p.id === l.productId)?.sku, productName: products.find((p) => p.id === l.productId)?.name })),
        totalPaise: r.lines.reduce((s, l) => s + l.unitCostPaise * BigInt(l.qty), 0n),
      })),
    };
  }

  async create(u: AuthUser, b: PurchaseRequestDto) {
    const org = u.organizationId;
    await this.stock.warehouse(this.prisma, org, b.warehouseId);
    const ids = [...new Set(b.lines.map((l) => l.productId))];
    if (ids.length !== b.lines.length) throw new BadRequestException('Each product may appear once');
    const products = await this.prisma.invProduct.findMany({ where: { id: { in: ids }, organizationId: org, deletedAt: null, isActive: true } });
    if (products.length !== ids.length) throw new BadRequestException('One or more products are invalid or inactive');
    const lines = b.lines.map((l) => ({ productId: l.productId, qty: l.qty, unitCostPaise: l.unitCostPaise === undefined ? products.find((p) => p.id === l.productId)!.costPaise : BigInt(l.unitCostPaise) }));
    const r = await this.prisma.$transaction(async (tx) => tx.invPurchaseRequest.create({
      data: { organizationId: org, requestedById: u.id, warehouseId: b.warehouseId, reason: b.reason, number: await this.stock.nextNumber(tx, org, 'PR', 'PR'), lines: { create: lines } }, include: { lines: true },
    }));
    await this.log(u, 'submitted', r.id, { number: r.number });
    await this.notices.notify(org, await this.notices.usersWithPermission(org, 'inventory.admin'), { title: `Purchase request ${r.number} needs approval`, body: b.reason, link: '/inventory/requests' }, u.id);
    return r;
  }

  /** Requests everything that is low on stock and not already being requested. */
  async fromLowStock(u: AuthUser, b: LowStockRequestDto) {
    const [{ items }, open] = await Promise.all([
      this.inventory.reorder(u),
      this.prisma.invPurchaseReqLine.findMany({ where: { request: { organizationId: u.organizationId, status: { in: ['SUBMITTED', 'APPROVED'] } } }, select: { productId: true } }),
    ]);
    const already = new Set(open.map((l) => l.productId));
    const low = items.filter((i) => i.suggestedQty > 0 && !already.has(i.id)).slice(0, 100);
    if (!low.length) throw new BadRequestException('Nothing is low on stock that is not already requested');
    return this.create(u, { warehouseId: b.warehouseId, reason: 'Low stock', lines: low.map((i) => ({ productId: i.id, qty: i.suggestedQty })) });
  }

  /** Raises a request for anything newly low, for organisations that switched this on. A person still approves it. */
  async runDue(organizationId?: string) {
    const warehouses = await this.prisma.invWarehouse.findMany({ where: { autoReorderById: { not: null }, isActive: true, organizationId } });
    let raised = 0;
    for (const w of warehouses) {
      const member = await this.prisma.organizationUser.findFirst({ where: { organizationId: w.organizationId, userId: w.autoReorderById!, status: 'ACTIVE' } });
      const enabled = await this.prisma.subscription.count({ where: { organizationId: w.organizationId, status: 'ACTIVE', product: { key: 'inventory' } } });
      if (!member || !enabled) continue;
      try {
        await this.fromLowStock({ id: w.autoReorderById!, organizationId: w.organizationId } as AuthUser, { warehouseId: w.id });
        raised++;
      } catch (e) {
        if (!(e instanceof BadRequestException)) this.logger.error(e); // BadRequest: nothing new is low
      }
    }
    return raised;
  }

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.runDue().catch((e) => this.logger.error(e)), 3_600_000);
    this.timer.unref();
  }
  onModuleDestroy() { clearInterval(this.timer); }

  async decide(u: AuthUser, id: string, approve: boolean, note?: string) {
    const r = await this.find(u, id);
    if (!approve && !note) throw new BadRequestException('Say why the request is rejected');
    // A second person approves, whenever the organization has one who can.
    if (approve && r.requestedById === u.id) {
      const approvers = await this.notices.usersWithPermission(u.organizationId, 'inventory.admin');
      const others = await this.prisma.organizationUser.count({ where: { organizationId: u.organizationId, status: 'ACTIVE', userId: { in: approvers.filter((x) => x !== u.id) } } });
      if (others) throw new ForbiddenException('Someone else must approve your own request');
    }
    const status = approve ? 'APPROVED' : 'REJECTED';
    const done = await this.prisma.invPurchaseRequest.updateMany({ where: { id, organizationId: u.organizationId, status: 'SUBMITTED' }, data: { status, decidedById: u.id, decidedAt: new Date(), decisionNote: note } });
    if (!done.count) throw new ConflictException('This request has already been decided');
    await this.log(u, status.toLowerCase(), id, { number: r.number, own: r.requestedById === u.id });
    await this.notices.notify(u.organizationId, [r.requestedById], { title: `Purchase request ${r.number} ${status.toLowerCase()}`, body: note, link: '/inventory/requests' }, u.id);
    return this.find(u, id);
  }

  async cancel(u: AuthUser, id: string) {
    const r = await this.find(u, id);
    if (r.requestedById !== u.id && !u.permissions.has('inventory.admin')) throw new ForbiddenException('Only the requester or an inventory administrator can cancel this');
    const done = await this.prisma.invPurchaseRequest.updateMany({ where: { id, organizationId: u.organizationId, status: { in: ['SUBMITTED', 'APPROVED'] } }, data: { status: 'CANCELLED' } });
    if (!done.count) throw new ConflictException('This request can no longer be cancelled');
    await this.log(u, 'cancelled', id, { number: r.number });
    return this.find(u, id);
  }

  /** Turns an approved request into a draft purchase order, once. */
  async order(u: AuthUser, id: string, b: RequestOrderDto) {
    const r = await this.find(u, id);
    const org = u.organizationId;
    if (!(await this.prisma.invPartner.findFirst({ where: { id: b.supplierId, organizationId: org, kind: 'SUPPLIER', deletedAt: null } }))) throw new BadRequestException('supplier not found');
    const po = await this.prisma.$transaction(async (tx) => {
      // Claiming the request first makes a second, concurrent order fail instead of duplicating it.
      const claimed = await tx.invPurchaseRequest.updateMany({ where: { id, organizationId: org, status: 'APPROVED' }, data: { status: 'ORDERED' } });
      if (!claimed.count) throw new ConflictException('Only an approved request can be ordered, once');
      const created = await tx.invPurchaseOrder.create({ data: {
        organizationId: org, supplierId: b.supplierId, warehouseId: r.warehouseId, notes: `From purchase request ${r.number}`,
        expectedDate: b.expectedDate ? new Date(`${b.expectedDate.slice(0, 10)}T00:00:00Z`) : undefined,
        lines: { create: r.lines.map((l) => ({ productId: l.productId, qty: l.qty, unitCostPaise: l.unitCostPaise })) },
      } });
      await tx.invPurchaseRequest.update({ where: { id }, data: { purchaseOrderId: created.id } });
      return created;
    });
    await this.log(u, 'ordered', id, { number: r.number, purchaseOrderId: po.id });
    return { purchaseOrderId: po.id };
  }
}

const R = RequirePermissions('inventory.read'), W = RequirePermissions('inventory.write'), A = RequirePermissions('inventory.admin');
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('inventory') @ApiBearerAuth() @RequireProduct('inventory')
@Controller('inventory/purchase-requests')
export class PurchaseRequestController {
  constructor(private s: PurchaseRequestService) {}
  @Get() @R list(@CurrentUser() u: AuthUser, @Query() q: RequestListQuery) { return this.s.list(u, q.status); }
  @Post() @W create(@CurrentUser() u: AuthUser, @Body() b: PurchaseRequestDto) { return this.s.create(u, b); }
  @Post('from-low-stock') @W low(@CurrentUser() u: AuthUser, @Body() b: LowStockRequestDto) { return this.s.fromLowStock(u, b); }
  @Post(':id/approve') @A approve(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: DecisionDto) { return this.s.decide(u, id, true, b.note); }
  @Post(':id/reject') @A reject(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: DecisionDto) { return this.s.decide(u, id, false, b.note); }
  @Post(':id/cancel') @W cancel(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.cancel(u, id); }
  @Post(':id/order') @W order(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: RequestOrderDto) { return this.s.order(u, id, b); }
}
