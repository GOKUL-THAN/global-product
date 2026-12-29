import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min, ValidateNested } from 'class-validator';
import { Prisma } from '@prisma/client';
import { AuditService } from '../common/audit.service';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { CurrentUser } from '../common/guards';
import { PrismaService } from '../prisma/prisma.service';
import { StockLineDto } from './inventory.dto';
import { Alloc, StockService } from './stock.service';

export class SendTransferDto {
  @IsUUID() fromWarehouseId: string;
  @IsUUID() toWarehouseId: string;
  @IsOptional() @IsString() @Length(1, 200) note?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => StockLineDto) lines: StockLineDto[];
}
export class DropShipDto {
  @IsUUID() supplierId: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => DropLineDto) lines: DropLineDto[];
}
export class DropLineDto {
  @IsUUID() lineId: string;
  @IsInt() @Min(1) @Max(1_000_000) qty: number;
  @IsInt() @Min(0) @Max(100_000_000_00) unitCostPaise: number;
}
export class LandedCostDto {
  @IsInt() @Min(1) @Max(100_000_000_00) amountPaise: number;
  @IsIn(['VALUE', 'QUANTITY']) basis: 'VALUE' | 'QUANTITY';
  @IsOptional() @IsString() @Length(1, 200) note?: string;
}

interface TransferLine { productId: string; qty: number; allocs: (Omit<Alloc, 'costPaise' | 'mfgDate' | 'expiryDate'> & { costPaise: string; mfgDate?: string | null; expiryDate?: string | null })[] }

/** Reservations, backorders, two-step transfers, drop shipping and landed cost. */
@Injectable()
export class FulfilmentService {
  constructor(private prisma: PrismaService, private stock: StockService, private audit: AuditService) {}
  private log(u: AuthUser, action: string, entityId: string, metadata?: any) {
    return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `inventory.${action}`, entity: 'inventory', entityId, metadata });
  }
  private async order(tx: Prisma.TransactionClient | PrismaService, org: string, id: string) {
    const o = await tx.invSalesOrder.findFirst({ where: { id, organizationId: org }, include: { lines: true } });
    if (!o) throw new NotFoundException('Sales order not found');
    return o;
  }

  /** Holds stock for a confirmed order, as much as is free. Held units cannot be issued to anything else. */
  async reserve(u: AuthUser, id: string) {
    const lines = await this.prisma.$transaction(async (tx) => {
      const o = await this.order(tx, u.organizationId, id);
      if (!['CONFIRMED', 'PARTIAL'].includes(o.status)) throw new ConflictException('Only confirmed orders can reserve stock');
      const out: { lineId: string; reserved: number; short: number }[] = [];
      for (const line of [...o.lines].sort((a, b) => a.productId.localeCompare(b.productId))) {
        // The level row is the lock that issues take too, so a reservation cannot race a shipment.
        const level = await tx.$queryRaw<{ qty: number }[]>`SELECT qty FROM inv_stock_levels WHERE "organizationId" = ${u.organizationId}::uuid AND "productId" = ${line.productId}::uuid AND "warehouseId" = ${o.warehouseId}::uuid FOR UPDATE`;
        const held = await tx.invSalesLine.aggregate({ where: { productId: line.productId, id: { not: line.id }, order: { organizationId: u.organizationId, warehouseId: o.warehouseId, status: { in: ['CONFIRMED', 'PARTIAL'] } } }, _sum: { reservedQty: true } });
        const open = line.qty - line.fulfilledQty;
        const reserved = Math.max(0, Math.min(open, (level[0]?.qty ?? 0) - (held._sum.reservedQty ?? 0)));
        await tx.invSalesLine.update({ where: { id: line.id }, data: { reservedQty: reserved } });
        out.push({ lineId: line.id, reserved, short: open - reserved });
      }
      return out;
    });
    await this.log(u, 'so.reserved', id);
    return { lines };
  }
  async release(u: AuthUser, id: string) {
    await this.order(this.prisma, u.organizationId, id);
    await this.prisma.invSalesLine.updateMany({ where: { orderId: id }, data: { reservedQty: 0 } });
    await this.log(u, 'so.released', id);
    return { released: true };
  }

  /** Confirmed demand that the warehouse cannot ship today, oldest order first. */
  async backorders(u: AuthUser) {
    const org = u.organizationId;
    const orders = await this.prisma.invSalesOrder.findMany({ where: { organizationId: org, status: { in: ['CONFIRMED', 'PARTIAL'] } }, orderBy: { createdAt: 'asc' }, include: { lines: true }, take: 1000 });
    const [levels, products, warehouses, customers, incoming] = await Promise.all([
      this.prisma.invStockLevel.findMany({ where: { organizationId: org } }),
      this.prisma.invProduct.findMany({ where: { organizationId: org }, select: { id: true, sku: true, name: true } }),
      this.prisma.invWarehouse.findMany({ where: { organizationId: org }, select: { id: true, name: true } }),
      this.prisma.invPartner.findMany({ where: { organizationId: org, kind: 'CUSTOMER' }, select: { id: true, name: true } }),
      this.prisma.invPurchaseLine.findMany({ where: { order: { organizationId: org, status: { in: ['ORDERED', 'PARTIAL'] }, salesOrderId: null } }, include: { order: { select: { warehouseId: true } } } }),
    ]);
    const free = new Map(levels.map((l) => [`${l.productId}|${l.warehouseId}`, l.qty]));
    const items: any[] = [];
    // Reservations come off first, then the remaining demand in order of age.
    for (const o of orders) for (const l of o.lines) { const k = `${l.productId}|${o.warehouseId}`; free.set(k, (free.get(k) ?? 0) - l.reservedQty); }
    for (const o of orders) for (const l of o.lines) {
      const open = l.qty - l.fulfilledQty - l.reservedQty;
      if (open <= 0) continue;
      const k = `${l.productId}|${o.warehouseId}`, have = Math.max(0, free.get(k) ?? 0), take = Math.min(open, have);
      free.set(k, have - take);
      if (open === take) continue;
      const p = products.find((x) => x.id === l.productId);
      items.push({ id: l.id, orderId: o.id, number: o.number, customer: customers.find((c) => c.id === o.customerId)?.name, sku: p?.sku, name: p?.name, warehouse: warehouses.find((w) => w.id === o.warehouseId)?.name, ordered: l.qty, shipped: l.fulfilledQty, short: open - take,
        incoming: incoming.filter((i) => i.productId === l.productId && i.order.warehouseId === o.warehouseId).reduce((n, i) => n + i.qty - i.receivedQty, 0) });
    }
    return { items };
  }

  // ───────── two-step transfers ─────────
  async transfers(u: AuthUser) {
    const [rows, warehouses] = await Promise.all([
      this.prisma.invTransfer.findMany({ where: { organizationId: u.organizationId }, orderBy: { createdAt: 'desc' }, take: 200 }),
      this.prisma.invWarehouse.findMany({ where: { organizationId: u.organizationId }, select: { id: true, name: true } }),
    ]);
    return rows.map((r) => {
      const lines = r.lines as unknown as TransferLine[];
      return { id: r.id, number: r.number, status: r.status, note: r.note, createdAt: r.createdAt, receivedAt: r.receivedAt, from: warehouses.find((w) => w.id === r.fromWarehouseId)?.name, to: warehouses.find((w) => w.id === r.toWarehouseId)?.name,
        units: lines.reduce((n, l) => n + l.qty, 0), valuePaise: r.valuePaise, lines: lines.map((l) => ({ productId: l.productId, qty: l.qty })) };
    });
  }
  /** Stock leaves the source now and arrives only when the destination confirms it. */
  async send(u: AuthUser, b: SendTransferDto) {
    if (b.fromWarehouseId === b.toWarehouseId) throw new BadRequestException('Source and destination must differ');
    const org = u.organizationId;
    const made = await this.prisma.$transaction(async (tx) => {
      await this.stock.warehouse(tx, org, b.toWarehouseId);
      const number = await this.stock.nextNumber(tx, org, 'TR', 'TR');
      const row = await tx.invTransfer.create({ data: { organizationId: org, number, fromWarehouseId: b.fromWarehouseId, toWarehouseId: b.toWarehouseId, note: b.note, lines: [], createdById: u.id } });
      const lines: TransferLine[] = []; let value = 0n;
      for (const l of b.lines) {
        const out = await this.stock.issue(tx, org, { warehouseId: b.fromWarehouseId, productId: l.productId, qty: l.qty, type: 'TRANSFER_OUT', refType: 'TRANSFER', refId: row.id, note: b.note ?? number, userId: u.id, batchNo: l.batchNo, serialNos: l.serialNos });
        value += out.totalCost;
        lines.push({ productId: l.productId, qty: l.qty, allocs: out.allocs.map((a) => ({ ...a, costPaise: a.costPaise.toString(), mfgDate: a.mfgDate?.toISOString() ?? null, expiryDate: a.expiryDate?.toISOString() ?? null })) });
      }
      return tx.invTransfer.update({ where: { id: row.id }, data: { lines: lines as unknown as Prisma.InputJsonValue, valuePaise: value } });
    }, { timeout: 30000 });
    await this.log(u, 'transfer.sent', made.id);
    return { id: made.id, number: made.number, status: made.status };
  }
  /** Receiving books the goods into the destination; cancelling books them back into the source. */
  async finish(u: AuthUser, id: string, action: 'receive' | 'cancel') {
    const org = u.organizationId;
    await this.prisma.$transaction(async (tx) => {
      const t = await tx.invTransfer.findFirst({ where: { id, organizationId: org } });
      if (!t) throw new NotFoundException('Transfer not found');
      const claimed = await tx.invTransfer.updateMany({ where: { id, status: 'IN_TRANSIT' }, data: { status: action === 'receive' ? 'RECEIVED' : 'CANCELLED', receivedAt: action === 'receive' ? new Date() : null } });
      if (!claimed.count) throw new ConflictException('This transfer is no longer in transit');
      const warehouseId = action === 'receive' ? t.toWarehouseId : t.fromWarehouseId;
      for (const l of t.lines as unknown as TransferLine[]) for (const a of l.allocs) {
        await this.stock.receive(tx, org, { warehouseId, productId: l.productId, qty: a.qty, totalCostPaise: BigInt(a.costPaise), type: 'TRANSFER_IN', refType: 'TRANSFER', refId: t.id, note: t.number, userId: u.id, batchNo: a.batchNo, mfgDate: a.mfgDate ? new Date(a.mfgDate) : undefined, expiryDate: a.expiryDate ? new Date(a.expiryDate) : undefined, serialNos: a.serialNos });
      }
    }, { timeout: 30000 });
    await this.log(u, `transfer.${action === 'receive' ? 'received' : 'cancelled'}`, id);
    return { status: action === 'receive' ? 'RECEIVED' : 'CANCELLED' };
  }

  // ───────── drop shipping ─────────
  /** A purchase order whose goods go from the supplier straight to the customer of a sales order. */
  async dropShip(u: AuthUser, soId: string, b: DropShipDto) {
    const org = u.organizationId;
    const supplier = await this.prisma.invPartner.findFirst({ where: { id: b.supplierId, organizationId: org, kind: 'SUPPLIER', deletedAt: null } });
    if (!supplier) throw new BadRequestException('Supplier not found');
    const po = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'drop' + soId}))`;
      const so = await this.order(tx, org, soId);
      if (!['CONFIRMED', 'PARTIAL'].includes(so.status)) throw new ConflictException('Only confirmed orders can be drop shipped');
      const open = await tx.invPurchaseLine.findMany({ where: { order: { organizationId: org, salesOrderId: soId, status: { in: ['DRAFT', 'ORDERED'] } } } });
      if (new Set(b.lines.map((l) => l.lineId)).size !== b.lines.length) throw new BadRequestException('Each order line may appear once');
      const lines = b.lines.map((l) => {
        const line = so.lines.find((x) => x.id === l.lineId);
        if (!line) throw new BadRequestException('lineId does not belong to this order');
        const already = open.filter((x) => x.salesLineId === line.id).reduce((n, x) => n + x.qty, 0);
        if (l.qty > line.qty - line.fulfilledQty - already) throw new ConflictException('More than the order still needs');
        return { productId: line.productId, qty: l.qty, unitCostPaise: BigInt(l.unitCostPaise), salesLineId: line.id };
      });
      return tx.invPurchaseOrder.create({ data: { organizationId: org, supplierId: b.supplierId, warehouseId: so.warehouseId, salesOrderId: soId, status: 'ORDERED', number: await this.stock.nextNumber(tx, org, 'PO', 'PO'), notes: `Drop ship for ${so.number}`, lines: { create: lines } } });
    });
    await this.log(u, 'so.drop_ship_ordered', soId, { purchaseOrder: po.number });
    return { purchaseOrderId: po.id, number: po.number };
  }
  /** The supplier has delivered to the customer: received and shipped in one step, so stock is unchanged. */
  async delivered(u: AuthUser, poId: string) {
    const org = u.organizationId;
    const soId = await this.prisma.$transaction(async (tx) => {
      const po = await tx.invPurchaseOrder.findFirst({ where: { id: poId, organizationId: org }, include: { lines: true } });
      if (!po?.salesOrderId) throw new NotFoundException('Drop-ship order not found');
      const claimed = await tx.invPurchaseOrder.updateMany({ where: { id: poId, status: 'ORDERED' }, data: { status: 'RECEIVED' } });
      if (!claimed.count) throw new ConflictException('This drop-ship order is not waiting for delivery');
      const so = await this.order(tx, org, po.salesOrderId);
      if (!['CONFIRMED', 'PARTIAL'].includes(so.status)) throw new ConflictException('The sales order is no longer open');
      let value = 0n, cost = 0n; const shipped: { productId: string; qty: number; unitPricePaise: number }[] = [];
      for (const l of po.lines) {
        const line = so.lines.find((x) => x.id === l.salesLineId);
        const product = await this.stock.product(tx, org, l.productId);
        if (product.tracking !== 'NONE') throw new BadRequestException(`${product.sku} is batch or serial tracked; receive it into a warehouse instead`);
        const n = await tx.$executeRaw`UPDATE inv_sales_lines SET "fulfilledQty" = "fulfilledQty" + ${l.qty}::int, "reservedQty" = GREATEST("reservedQty" - ${l.qty}::int, 0) WHERE id = ${l.salesLineId}::uuid AND "fulfilledQty" + ${l.qty}::int <= qty`;
        if (!line || !n) throw new ConflictException('The sales order has already been shipped');
        const total = l.unitCostPaise * BigInt(l.qty);
        await this.stock.receive(tx, org, { warehouseId: po.warehouseId, productId: l.productId, qty: l.qty, totalCostPaise: total, type: 'RECEIPT', refType: 'PO', refId: po.id, note: `Drop ship ${po.number}`, userId: u.id });
        const out = await this.stock.issue(tx, org, { warehouseId: po.warehouseId, productId: l.productId, qty: l.qty, type: 'ISSUE', refType: 'SO', refId: so.id, note: `Drop ship ${po.number}`, userId: u.id });
        await tx.$executeRaw`UPDATE inv_purchase_lines SET "receivedQty" = qty WHERE id = ${l.id}::uuid`;
        await tx.$executeRaw`UPDATE inv_sales_lines SET "issuedCostPaise" = "issuedCostPaise" + ${out.totalCost}::bigint WHERE id = ${l.salesLineId}::uuid`;
        value += total; cost += out.totalCost; shipped.push({ productId: l.productId, qty: l.qty, unitPricePaise: Number(line.unitPricePaise) });
      }
      if (value > 0n) await tx.outboxEvent.create({ data: { organizationId: org, type: 'inventory.value', payload: { kind: 'PO_RECEIPT', valuePaise: Number(value), refId: po.id, note: po.number } } });
      await tx.outboxEvent.create({ data: { organizationId: org, type: 'inventory.so.shipped', payload: { orderId: so.id, number: so.number, costPaise: Number(cost), partnerId: so.customerId, lines: shipped } } });
      const fresh = await tx.invSalesLine.findMany({ where: { orderId: so.id } });
      await tx.invSalesOrder.update({ where: { id: so.id }, data: { status: fresh.every((x) => x.fulfilledQty >= x.qty) ? 'FULFILLED' : 'PARTIAL' } });
      return so.id;
    }, { timeout: 30000 });
    await this.log(u, 'so.drop_shipped', soId);
    return { delivered: true, salesOrderId: soId };
  }

  // ───────── landed cost ─────────
  async landedCosts(u: AuthUser, poId: string) {
    return this.prisma.invLandedCost.findMany({ where: { organizationId: u.organizationId, purchaseOrderId: poId }, orderBy: { createdAt: 'desc' } });
  }
  /**
   * Spreads freight, duty and the like over what was received. The share of units still in stock raises their value;
   * the share of units already gone is charged straight to cost of goods sold.
   */
  async addLandedCost(u: AuthUser, poId: string, b: LandedCostDto) {
    const org = u.organizationId;
    const made = await this.prisma.$transaction(async (tx) => {
      const po = await tx.invPurchaseOrder.findFirst({ where: { id: poId, organizationId: org }, include: { lines: true } });
      if (!po) throw new NotFoundException('Purchase order not found');
      if (po.salesOrderId) throw new BadRequestException('Drop-shipped goods never enter stock');
      const got = po.lines.filter((l) => l.receivedQty > l.returnedQty).map((l) => { const qty = l.receivedQty - l.returnedQty; return { line: l, qty, weight: b.basis === 'VALUE' ? l.unitCostPaise * BigInt(qty) : BigInt(qty) }; });
      const total = got.reduce((n, g) => n + g.weight, 0n);
      if (!total) throw new ConflictException(got.length ? 'Nothing to share the cost by; use the quantity basis' : 'Nothing has been received on this order yet');
      const amount = BigInt(b.amountPaise); let left = amount, toStock = 0n;
      const allocations: { productId: string; qty: number; sharePaise: number; inStockPaise: number }[] = [];
      for (let i = 0; i < got.length; i++) {
        const g = got[i];
        const share = i === got.length - 1 ? left : (amount * g.weight) / total; left -= share;
        const level = await tx.$queryRaw<{ qty: number }[]>`SELECT qty FROM inv_stock_levels WHERE "organizationId" = ${org}::uuid AND "productId" = ${g.line.productId}::uuid AND "warehouseId" = ${po.warehouseId}::uuid FOR UPDATE`;
        const still = Math.min(g.qty, level[0]?.qty ?? 0);
        const part = (share * BigInt(still)) / BigInt(g.qty);
        if (part > 0n) {
          await tx.$executeRaw`UPDATE inv_stock_levels SET "valuePaise" = "valuePaise" + ${part}::bigint, "updatedAt" = timezone('utc', now()) WHERE "organizationId" = ${org}::uuid AND "productId" = ${g.line.productId}::uuid AND "warehouseId" = ${po.warehouseId}::uuid`;
          const layer = await tx.invCostLayer.findFirst({ where: { organizationId: org, productId: g.line.productId, warehouseId: po.warehouseId, qtyLeft: { gt: 0 } }, orderBy: { createdAt: 'desc' } });
          if (layer) await tx.invCostLayer.update({ where: { id: layer.id }, data: { costLeftPaise: layer.costLeftPaise + part } });
        }
        toStock += part;
        allocations.push({ productId: g.line.productId, qty: g.qty, sharePaise: Number(share), inStockPaise: Number(part) });
      }
      const row = await tx.invLandedCost.create({ data: { organizationId: org, purchaseOrderId: poId, amountPaise: amount, basis: b.basis, note: b.note, allocations, createdById: u.id } });
      for (const [kind, value] of [['LANDED_INV', toStock], ['LANDED_COGS', amount - toStock]] as const) {
        if (value > 0n) await tx.outboxEvent.create({ data: { organizationId: org, type: 'inventory.value', payload: { kind, valuePaise: Number(value), refId: row.id, note: po.number } } });
      }
      return row;
    }, { timeout: 30000 });
    await this.log(u, 'po.landed_cost', poId, { amountPaise: b.amountPaise });
    return made;
  }
}

const R = RequirePermissions('inventory.read'), W = RequirePermissions('inventory.write'), A = RequirePermissions('inventory.admin');
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('inventory') @ApiBearerAuth() @RequireProduct('inventory')
@Controller('inventory')
export class FulfilmentController {
  constructor(private s: FulfilmentService) {}
  @Post('sales-orders/:id/reserve') @HttpCode(200) @W reserve(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.reserve(u, id); }
  @Post('sales-orders/:id/release') @HttpCode(200) @W release(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.release(u, id); }
  @Get('reports/backorders') @R backorders(@CurrentUser() u: AuthUser) { return this.s.backorders(u); }
  @Get('transit') @R transfers(@CurrentUser() u: AuthUser) { return this.s.transfers(u); }
  @Post('transit') @W send(@CurrentUser() u: AuthUser, @Body() b: SendTransferDto) { return this.s.send(u, b); }
  @Post('transit/:id/receive') @HttpCode(200) @W receive(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.finish(u, id, 'receive'); }
  @Post('transit/:id/cancel') @HttpCode(200) @W cancel(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.finish(u, id, 'cancel'); }
  @Post('sales-orders/:id/drop-ship') @W dropShip(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: DropShipDto) { return this.s.dropShip(u, id, b); }
  @Post('purchase-orders/:id/delivered') @HttpCode(200) @W delivered(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.delivered(u, id); }
  @Get('purchase-orders/:id/landed-costs') @R landed(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.landedCosts(u, id); }
  @Post('purchase-orders/:id/landed-costs') @A addLanded(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: LandedCostDto) { return this.s.addLandedCost(u, id, b); }
}
