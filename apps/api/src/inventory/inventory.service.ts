import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import { StockService } from './stock.service';
import * as d from './inventory.dto';

const day = (s?: string) => (s ? new Date(`${s.slice(0, 10)}T00:00:00.000Z`) : undefined);
const clean = (o: any) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const pg = (q: d.ListQ, def = 20) => ({ page: q.page ?? 1, pageSize: q.pageSize ?? def });
const POL = (l: d.PoLineDto) => ({ productId: l.productId, qty: l.qty, unitCostPaise: BigInt(l.unitCostPaise) });
const SOL = (l: d.SoLineDto) => ({ productId: l.productId, qty: l.qty, unitPricePaise: BigInt(l.unitPricePaise!) });

@Injectable()
export class InventoryService {
  constructor(private prisma: PrismaService, private stock: StockService, private audit: AuditService) {}
  private log(u: AuthUser, action: string, entityId?: string, metadata?: any) {
    return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `inventory.${action}`, entity: 'inventory', entityId, metadata });
  }
  /** Outbox event in the same transaction as the stock change; Books consumes it asynchronously. */
  private emit(tx: any, u: AuthUser, type: string, payload: any) { return tx.outboxEvent.create({ data: { organizationId: u.organizationId, type, payload } }); }
  private value(tx: any, u: AuthUser, kind: string, valuePaise: bigint, refId: string, note?: string) { return valuePaise > 0n ? this.emit(tx, u, 'inventory.value', { kind, valuePaise: Number(valuePaise), refId, note }) : Promise.resolve(); }
  private uniq(e: any, msg: string): never { if (e?.code === 'P2002') throw new ConflictException(msg); throw e; }

  // ───────── categories ─────────
  categories(u: AuthUser) { return this.prisma.invCategory.findMany({ where: { organizationId: u.organizationId }, orderBy: { name: 'asc' }, include: { _count: { select: { products: true } } } }); }
  async createCategory(u: AuthUser, b: d.CategoryDto) { try { return await this.prisma.invCategory.create({ data: { organizationId: u.organizationId, name: b.name } }); } catch (e) { this.uniq(e, 'Category already exists'); } }
  async deleteCategory(u: AuthUser, id: string) {
    const c = await this.prisma.invCategory.findFirst({ where: { id, organizationId: u.organizationId }, include: { _count: { select: { products: true } } } });
    if (!c) throw new NotFoundException('Category not found');
    if (c._count.products) throw new ConflictException('Category still has products');
    await this.prisma.invCategory.delete({ where: { id } }); return { deleted: true };
  }

  // ───────── products ─────────
  private async checkCategory(u: AuthUser, id?: string) { if (id && !(await this.prisma.invCategory.findFirst({ where: { id, organizationId: u.organizationId } }))) throw new BadRequestException('categoryId not found'); }
  async listProducts(u: AuthUser, q: d.ListQ) {
    const { page: p, pageSize } = pg(q); const where: any = { organizationId: u.organizationId, deletedAt: null };
    if (q.q) where.OR = [{ name: { contains: q.q, mode: 'insensitive' } }, { sku: { contains: q.q, mode: 'insensitive' } }, { barcode: { equals: q.q } }];
    if (q.categoryId) where.categoryId = q.categoryId; if (q.activeOnly) where.isActive = true;
    const [total, items] = await Promise.all([this.prisma.invProduct.count({ where }), this.prisma.invProduct.findMany({ where, orderBy: { name: 'asc' }, skip: (p - 1) * pageSize, take: pageSize, include: { category: { select: { name: true } } } })]);
    const lv = await this.prisma.invStockLevel.groupBy({ by: ['productId'], where: { organizationId: u.organizationId, productId: { in: items.map((i) => i.id) } }, _sum: { qty: true } });
    return { total, page: p, pageSize, items: items.map((i) => ({ ...i, onHand: lv.find((l) => l.productId === i.id)?._sum.qty ?? 0 })) };
  }
  async createProduct(u: AuthUser, b: d.ProductDto) {
    await this.checkCategory(u, b.categoryId);
    try {
      const p = await this.prisma.invProduct.create({ data: { ...(clean(b) as any), organizationId: u.organizationId, costPaise: BigInt(b.costPaise ?? 0), sellPaise: BigInt(b.sellPaise ?? 0) } });
      await this.log(u, 'product.created', p.id); return p;
    } catch (e: any) { this.uniq(e, e?.meta?.target?.includes('barcode') ? 'Barcode already in use' : 'SKU already exists'); }
  }
  async getProduct(u: AuthUser, id: string) {
    const p = await this.prisma.invProduct.findFirst({ where: { id, organizationId: u.organizationId, deletedAt: null }, include: { category: true } });
    if (!p) throw new NotFoundException('Product not found');
    const levels = await this.prisma.invStockLevel.findMany({ where: { organizationId: u.organizationId, productId: id } });
    const batches = p.tracking === 'BATCH' ? await this.prisma.$queryRaw<any[]>`SELECT b."batchNo", b."expiryDate", bl."warehouseId", bl.qty FROM inv_batch_levels bl JOIN inv_batches b ON b.id = bl."batchId" WHERE bl."organizationId" = ${u.organizationId}::uuid AND b."productId" = ${id}::uuid AND bl.qty > 0 ORDER BY b."expiryDate" NULLS LAST` : [];
    const serials = p.tracking === 'SERIAL' ? await this.prisma.invSerial.findMany({ where: { organizationId: u.organizationId, productId: id, status: 'IN_STOCK' }, select: { serialNo: true, warehouseId: true }, take: 500 }) : [];
    return { ...p, stock: levels.map((l) => ({ warehouseId: l.warehouseId, qty: l.qty, valuePaise: l.valuePaise })), batches, serials, onHand: levels.reduce((s, l) => s + l.qty, 0) };
  }
  async patchProduct(u: AuthUser, id: string, b: d.ProductPatchDto) {
    const p = await this.prisma.invProduct.findFirst({ where: { id, organizationId: u.organizationId, deletedAt: null } });
    if (!p) throw new NotFoundException('Product not found');
    await this.checkCategory(u, b.categoryId);
    if (b.tracking && b.tracking !== p.tracking && (await this.prisma.invMove.count({ where: { organizationId: u.organizationId, productId: id } }))) throw new ConflictException('Tracking type cannot change once the product has stock movements');
    const data: any = clean(b); if (data.costPaise !== undefined) data.costPaise = BigInt(data.costPaise); if (data.sellPaise !== undefined) data.sellPaise = BigInt(data.sellPaise);
    try { return await this.prisma.invProduct.update({ where: { id }, data }); } catch (e) { this.uniq(e, 'Barcode already in use'); }
  }
  async deleteProduct(u: AuthUser, id: string) {
    const p = await this.prisma.invProduct.findFirst({ where: { id, organizationId: u.organizationId, deletedAt: null } });
    if (!p) throw new NotFoundException('Product not found');
    const on = await this.prisma.invStockLevel.aggregate({ where: { organizationId: u.organizationId, productId: id }, _sum: { qty: true } });
    if ((on._sum.qty ?? 0) > 0) throw new ConflictException('Product still has stock on hand');
    const open = (await this.prisma.invPurchaseLine.count({ where: { productId: id, order: { organizationId: u.organizationId, status: { in: ['DRAFT', 'ORDERED', 'PARTIAL'] } } } })) + (await this.prisma.invSalesLine.count({ where: { productId: id, order: { organizationId: u.organizationId, status: { in: ['DRAFT', 'CONFIRMED', 'PARTIAL'] } } } }));
    if (open) throw new ConflictException('Product is on open orders');
    await this.prisma.invProduct.update({ where: { id }, data: { deletedAt: new Date(), isActive: false, barcode: null, sku: `${p.sku}~del~${Date.now()}` } });
    await this.log(u, 'product.deleted', id); return { deleted: true };
  }
  async lookup(u: AuthUser, code?: string) {
    if (!code) throw new BadRequestException('code is required');
    const p = await this.prisma.invProduct.findFirst({ where: { organizationId: u.organizationId, deletedAt: null, OR: [{ barcode: code }, { sku: code }] } });
    if (!p) throw new NotFoundException('No product matches that barcode or SKU');
    return p;
  }

  // ───────── warehouses & partners ─────────
  warehouses(u: AuthUser) { return this.prisma.invWarehouse.findMany({ where: { organizationId: u.organizationId }, orderBy: { code: 'asc' } }); }
  async createWarehouse(u: AuthUser, b: d.WarehouseDto) { try { return await this.prisma.invWarehouse.create({ data: { ...b, code: b.code.toUpperCase(), organizationId: u.organizationId } }); } catch (e) { this.uniq(e, 'Warehouse code already exists'); } }
  async patchWarehouse(u: AuthUser, id: string, b: d.WarehousePatchDto) {
    const w = await this.prisma.invWarehouse.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!w) throw new NotFoundException('Warehouse not found');
    if (b.isActive === false) { const s = await this.prisma.invStockLevel.aggregate({ where: { organizationId: u.organizationId, warehouseId: id }, _sum: { qty: true } }); if ((s._sum.qty ?? 0) > 0) throw new ConflictException('Warehouse still holds stock; transfer it first'); }
    const { autoReorder, ...rest } = b;
    // Stock levels are compared organisation-wide, so only one warehouse can receive automatic requests.
    if (autoReorder) await this.prisma.invWarehouse.updateMany({ where: { organizationId: u.organizationId, id: { not: id } }, data: { autoReorderById: null } });
    return this.prisma.invWarehouse.update({ where: { id }, data: { ...clean(rest), ...(autoReorder === undefined ? {} : { autoReorderById: autoReorder ? u.id : null }) } });
  }
  async partners(u: AuthUser, q: d.ListQ) {
    const { page: p, pageSize } = pg(q); const where: any = { organizationId: u.organizationId, deletedAt: null }; if (q.kind) where.kind = q.kind; if (q.q) where.name = { contains: q.q, mode: 'insensitive' };
    const [total, items] = await Promise.all([this.prisma.invPartner.count({ where }), this.prisma.invPartner.findMany({ where, orderBy: { name: 'asc' }, skip: (p - 1) * pageSize, take: pageSize })]);
    return { total, page: p, pageSize, items };
  }
  createPartner(u: AuthUser, b: d.PartnerDto) { return this.prisma.invPartner.create({ data: { ...b, organizationId: u.organizationId } }); }
  private async partner(u: AuthUser, id: string, kind: string) { const p = await this.prisma.invPartner.findFirst({ where: { id, organizationId: u.organizationId, kind, deletedAt: null } }); if (!p) throw new BadRequestException(`${kind.toLowerCase()} not found`); return p; }

  // ───────── direct stock operations ─────────
  private ex(l: d.StockLineDto) { return { batchNo: l.batchNo, mfgDate: day(l.mfgDate), expiryDate: day(l.expiryDate), serialNos: l.serialNos }; }
  async receipt(u: AuthUser, b: d.ReceiptDto) {
    const ref = randomUUID();
    await this.prisma.$transaction(async (tx) => {
      let total = 0n;
      for (const l of b.lines) {
        const p = await this.stock.product(tx, u.organizationId, l.productId); const unit = BigInt(l.unitCostPaise ?? p.costPaise); total += unit * BigInt(l.qty);
        await this.stock.receive(tx, u.organizationId, { warehouseId: b.warehouseId, productId: l.productId, qty: l.qty, totalCostPaise: unit * BigInt(l.qty), type: 'RECEIPT', refType: 'DIRECT', refId: ref, note: b.note, userId: u.id, ...this.ex(l) });
      }
      await this.value(tx, u, 'DIRECT_RECEIPT', total, ref, b.note);
    }, { timeout: 30000 });
    await this.log(u, 'stock.received', ref, { lines: b.lines.length }); return { reference: ref, lines: b.lines.length };
  }
  async issueStock(u: AuthUser, b: d.IssueDto) {
    const ref = randomUUID(); let value = 0n;
    await this.prisma.$transaction(async (tx) => { for (const l of b.lines) value += (await this.stock.issue(tx, u.organizationId, { warehouseId: b.warehouseId, productId: l.productId, qty: l.qty, type: 'ISSUE', refType: 'DIRECT', refId: ref, note: b.note, userId: u.id, batchNo: l.batchNo, serialNos: l.serialNos })).totalCost; await this.value(tx, u, 'DIRECT_ISSUE', value, ref, b.note); }, { timeout: 30000 });
    await this.log(u, 'stock.issued', ref); return { reference: ref, costPaise: value };
  }
  async transfer(u: AuthUser, b: d.TransferDto) {
    if (b.fromWarehouseId === b.toWarehouseId) throw new BadRequestException('Source and destination must differ');
    const ref = randomUUID();
    await this.prisma.$transaction(async (tx) => {
      for (const l of b.lines) {
        const out = await this.stock.issue(tx, u.organizationId, { warehouseId: b.fromWarehouseId, productId: l.productId, qty: l.qty, type: 'TRANSFER_OUT', refType: 'TRANSFER', refId: ref, note: b.note, userId: u.id, batchNo: l.batchNo, serialNos: l.serialNos });
        for (const a of out.allocs) await this.stock.receive(tx, u.organizationId, { warehouseId: b.toWarehouseId, productId: l.productId, qty: a.qty, totalCostPaise: a.costPaise, type: 'TRANSFER_IN', refType: 'TRANSFER', refId: ref, note: b.note, userId: u.id, batchNo: a.batchNo, mfgDate: a.mfgDate ?? undefined, expiryDate: a.expiryDate ?? undefined, serialNos: a.serialNos });
      }
    }, { timeout: 30000 });
    await this.log(u, 'stock.transferred', ref); return { reference: ref };
  }
  async adjust(u: AuthUser, b: d.AdjustmentDto) {
    if (b.delta === 0) throw new BadRequestException('delta cannot be zero');
    const ref = randomUUID();
    await this.prisma.$transaction(async (tx) => {
      if (b.delta > 0) {
        const p = await this.stock.product(tx, u.organizationId, b.productId);
        const unit = b.unitCostPaise !== undefined ? BigInt(b.unitCostPaise) : (await this.stock.currentAvgCost(tx, u.organizationId, b.productId, b.warehouseId)) ?? p.costPaise;
        await this.value(tx, u, 'ADJUST_IN', unit * BigInt(b.delta), ref, b.reason);
        await this.stock.receive(tx, u.organizationId, { warehouseId: b.warehouseId, productId: b.productId, qty: b.delta, totalCostPaise: unit * BigInt(b.delta), type: 'ADJUSTMENT_IN', refType: 'ADJUSTMENT', refId: ref, note: b.reason, userId: u.id, batchNo: b.batchNo, expiryDate: day(b.expiryDate), serialNos: b.serialNos });
      } else { const out = await this.stock.issue(tx, u.organizationId, { warehouseId: b.warehouseId, productId: b.productId, qty: -b.delta, type: 'ADJUSTMENT_OUT', refType: 'ADJUSTMENT', refId: ref, note: b.reason, userId: u.id, batchNo: b.batchNo, serialNos: b.serialNos }); await this.value(tx, u, 'ADJUST_OUT', out.totalCost, ref, b.reason); }
    }, { timeout: 30000 });
    await this.log(u, 'stock.adjusted', ref, { delta: b.delta, reason: b.reason }); return { reference: ref };
  }

  // ───────── purchase orders ─────────
  /** Converts alternate units to stock units, so orders and stock always count the same thing. */
  private async baseUnits<T extends { productId: string; qty: number; uom?: string }>(org: string, lines: T[], price: 'unitCostPaise' | 'unitPricePaise'): Promise<T[]> {
    const out: T[] = [];
    for (const l of lines) {
      if (!l.uom) { out.push(l); continue; }
      const unit = await this.prisma.invUom.findFirst({ where: { organizationId: org, productId: l.productId, name: l.uom } });
      if (!unit) throw new BadRequestException(`Unknown unit "${l.uom}"`);
      const per = (l as any)[price];
      out.push({ ...l, qty: l.qty * unit.factor, ...(per === undefined ? {} : { [price]: Math.round(per / unit.factor) }) });
    }
    return out;
  }
  /** Fills missing sale prices from the customer's price list, then the product. */
  private async priced(org: string, customerId: string, lines: d.SoLineDto[]) {
    lines = await this.baseUnits(org, lines, 'unitPricePaise');
    const missing = lines.filter((l) => l.unitPricePaise === undefined);
    if (!missing.length) return lines;
    const customer = await this.prisma.invPartner.findFirst({ where: { id: customerId, organizationId: org } });
    const items = customer?.priceListId ? await this.prisma.invPriceItem.findMany({ where: { organizationId: org, listId: customer.priceListId } }) : [];
    const products = await this.prisma.invProduct.findMany({ where: { organizationId: org, id: { in: missing.map((l) => l.productId) } } });
    return lines.map((l) => (l.unitPricePaise !== undefined ? l : { ...l, unitPricePaise: Number(items.find((i) => i.productId === l.productId)?.pricePaise ?? products.find((p) => p.id === l.productId)!.sellPaise) }));
  }
  private async checkRefs(u: AuthUser, partnerId: string, kind: string, warehouseId: string, lines: { productId: string }[]) {
    await this.partner(u, partnerId, kind); await this.stock.warehouse(this.prisma, u.organizationId, warehouseId);
    const ids = [...new Set(lines.map((l) => l.productId))];
    if ((await this.prisma.invProduct.count({ where: { id: { in: ids }, organizationId: u.organizationId, deletedAt: null, isActive: true } })) !== ids.length) throw new BadRequestException('One or more products are invalid or inactive');
  }
  async listPOs(u: AuthUser, q: d.ListQ) {
    const { page: p, pageSize } = pg(q); const where: any = { organizationId: u.organizationId }; if (q.status) where.status = q.status;
    const [total, items] = await Promise.all([this.prisma.invPurchaseOrder.count({ where }), this.prisma.invPurchaseOrder.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (p - 1) * pageSize, take: pageSize, include: { lines: true } })]);
    const sup = await this.prisma.invPartner.findMany({ where: { id: { in: items.map((i) => i.supplierId) } }, select: { id: true, name: true } });
    return { total, page: p, pageSize, items: items.map((i) => ({ ...i, supplier: sup.find((s) => s.id === i.supplierId)?.name, totalPaise: i.lines.reduce((s, l) => s + l.unitCostPaise * BigInt(l.qty), 0n) })) };
  }
  async getPO(u: AuthUser, id: string) { const o = await this.prisma.invPurchaseOrder.findFirst({ where: { id, organizationId: u.organizationId }, include: { lines: true } }); if (!o) throw new NotFoundException('Purchase order not found'); return o; }
  async createPO(u: AuthUser, b: d.PurchaseOrderDto) {
    await this.checkRefs(u, b.supplierId, 'SUPPLIER', b.warehouseId, b.lines);
    const o = await this.prisma.invPurchaseOrder.create({ data: { organizationId: u.organizationId, supplierId: b.supplierId, warehouseId: b.warehouseId, expectedDate: day(b.expectedDate), notes: b.notes, lines: { create: (await this.baseUnits(u.organizationId, b.lines, 'unitCostPaise')).map(POL) } }, include: { lines: true } });
    await this.log(u, 'po.created', o.id); return o;
  }
  async patchPO(u: AuthUser, id: string, b: Partial<d.PurchaseOrderDto>) {
    const o = await this.getPO(u, id); if (o.status !== 'DRAFT') throw new ConflictException('Only draft orders can be edited');
    await this.checkRefs(u, b.supplierId ?? o.supplierId, 'SUPPLIER', b.warehouseId ?? o.warehouseId, b.lines ?? o.lines);
    return this.prisma.$transaction(async (tx) => {
      if (b.lines) await tx.invPurchaseLine.deleteMany({ where: { orderId: id } });
      return tx.invPurchaseOrder.update({ where: { id }, include: { lines: true }, data: { supplierId: b.supplierId, warehouseId: b.warehouseId, expectedDate: day(b.expectedDate), notes: b.notes, ...(b.lines ? { lines: { create: (await this.baseUnits(u.organizationId, b.lines, 'unitCostPaise')).map(POL) } } : {}) } });
    });
  }
  async placePO(u: AuthUser, id: string) {
    const o = await this.prisma.$transaction(async (tx) => {
      const r = await tx.invPurchaseOrder.updateMany({ where: { id, organizationId: u.organizationId, status: 'DRAFT' }, data: { status: 'ORDERED' } });
      if (!r.count) throw new ConflictException('Only existing draft orders can be placed');
      return tx.invPurchaseOrder.update({ where: { id }, data: { number: await this.stock.nextNumber(tx, u.organizationId, 'PO', 'PO') } });
    });
    await this.log(u, 'po.placed', id, { number: o.number }); return o;
  }
  async cancelPO(u: AuthUser, id: string) {
    const o = await this.getPO(u, id);
    if (!['DRAFT', 'ORDERED'].includes(o.status) || o.lines.some((l) => l.receivedQty > 0)) throw new ConflictException('Orders with receipts cannot be cancelled');
    return this.prisma.invPurchaseOrder.update({ where: { id }, data: { status: 'CANCELLED' } });
  }
  async receivePO(u: AuthUser, id: string, b: d.OrderMoveDto) {
    await this.prisma.$transaction(async (tx) => {
      const o = await tx.invPurchaseOrder.findFirst({ where: { id, organizationId: u.organizationId, status: { in: ['ORDERED', 'PARTIAL'] } }, include: { lines: true } });
      if (!o) throw new ConflictException('Order not found or not open for receiving');
      if (o.salesOrderId) throw new ConflictException('This is a drop-ship order: mark it delivered instead');
      let value = 0n; const ref = randomUUID();
      for (const m of b.lines) {
        const line = o.lines.find((l) => l.id === m.lineId); if (!line) throw new BadRequestException('lineId does not belong to this order');
        const n = await tx.$executeRaw`UPDATE inv_purchase_lines SET "receivedQty" = "receivedQty" + ${m.qty}::int WHERE id = ${line.id}::uuid AND "receivedQty" + ${m.qty}::int <= qty`;
        if (!n) throw new ConflictException('Receiving more than ordered');
        value += line.unitCostPaise * BigInt(m.qty);
        await this.stock.receive(tx, u.organizationId, { warehouseId: o.warehouseId, productId: line.productId, qty: m.qty, totalCostPaise: line.unitCostPaise * BigInt(m.qty), type: 'RECEIPT', refType: 'PO', refId: id, note: `PO ${o.number}`, userId: u.id, batchNo: m.batchNo, mfgDate: day(m.mfgDate), expiryDate: day(m.expiryDate), serialNos: m.serialNos });
      }
      await this.value(tx, u, 'PO_RECEIPT', value, ref, o.number ?? undefined);
      const fresh = await tx.invPurchaseLine.findMany({ where: { orderId: id } });
      await tx.invPurchaseOrder.update({ where: { id }, data: { status: fresh.every((l) => l.receivedQty >= l.qty) ? 'RECEIVED' : 'PARTIAL' } });
    }, { timeout: 30000 });
    await this.log(u, 'po.received', id); return this.getPO(u, id);
  }
  async returnPO(u: AuthUser, id: string, b: d.OrderMoveDto) {
    await this.prisma.$transaction(async (tx) => {
      const o = await tx.invPurchaseOrder.findFirst({ where: { id, organizationId: u.organizationId }, include: { lines: true } });
      if (!o) throw new NotFoundException('Purchase order not found');
      let value = 0n;
      for (const m of b.lines) {
        const line = o.lines.find((l) => l.id === m.lineId); if (!line) throw new BadRequestException('lineId does not belong to this order');
        const n = await tx.$executeRaw`UPDATE inv_purchase_lines SET "returnedQty" = "returnedQty" + ${m.qty}::int WHERE id = ${line.id}::uuid AND "returnedQty" + ${m.qty}::int <= "receivedQty"`;
        if (!n) throw new ConflictException('Returning more than was received');
        value += (await this.stock.issue(tx, u.organizationId, { warehouseId: o.warehouseId, productId: line.productId, qty: m.qty, type: 'RETURN_OUT', refType: 'PO', refId: id, note: `Return to supplier, PO ${o.number}`, userId: u.id, batchNo: m.batchNo, serialNos: m.serialNos })).totalCost;
      }
      await this.value(tx, u, 'PO_RETURN', value, randomUUID(), o.number ?? undefined);
    }, { timeout: 30000 });
    await this.log(u, 'po.returned', id); return this.getPO(u, id);
  }

  // ───────── sales orders ─────────
  async listSOs(u: AuthUser, q: d.ListQ) {
    const { page: p, pageSize } = pg(q); const where: any = { organizationId: u.organizationId }; if (q.status) where.status = q.status;
    const [total, items] = await Promise.all([this.prisma.invSalesOrder.count({ where }), this.prisma.invSalesOrder.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (p - 1) * pageSize, take: pageSize, include: { lines: true } })]);
    const cu = await this.prisma.invPartner.findMany({ where: { id: { in: items.map((i) => i.customerId) } }, select: { id: true, name: true } });
    return { total, page: p, pageSize, items: items.map((i) => ({ ...i, customer: cu.find((c) => c.id === i.customerId)?.name, totalPaise: i.lines.reduce((s, l) => s + l.unitPricePaise * BigInt(l.qty), 0n) })) };
  }
  async getSO(u: AuthUser, id: string) { const o = await this.prisma.invSalesOrder.findFirst({ where: { id, organizationId: u.organizationId }, include: { lines: true } }); if (!o) throw new NotFoundException('Sales order not found'); return o; }
  async createSO(u: AuthUser, b: d.SalesOrderDto) {
    await this.checkRefs(u, b.customerId, 'CUSTOMER', b.warehouseId, b.lines);
    const o = await this.prisma.invSalesOrder.create({ data: { organizationId: u.organizationId, customerId: b.customerId, warehouseId: b.warehouseId, notes: b.notes, lines: { create: (await this.priced(u.organizationId, b.customerId, b.lines)).map(SOL) } }, include: { lines: true } });
    await this.log(u, 'so.created', o.id); return o;
  }
  async patchSO(u: AuthUser, id: string, b: Partial<d.SalesOrderDto>) {
    const o = await this.getSO(u, id); if (o.status !== 'DRAFT') throw new ConflictException('Only draft orders can be edited');
    await this.checkRefs(u, b.customerId ?? o.customerId, 'CUSTOMER', b.warehouseId ?? o.warehouseId, b.lines ?? o.lines);
    const soLines = b.lines ? await this.priced(u.organizationId, b.customerId ?? o.customerId, b.lines) : undefined;
    return this.prisma.$transaction(async (tx) => {
      if (b.lines) await tx.invSalesLine.deleteMany({ where: { orderId: id } });
      return tx.invSalesOrder.update({ where: { id }, include: { lines: true }, data: { customerId: b.customerId, warehouseId: b.warehouseId, notes: b.notes, ...(soLines ? { lines: { create: soLines.map(SOL) } } : {}) } });
    });
  }
  async confirmSO(u: AuthUser, id: string) {
    const o = await this.prisma.$transaction(async (tx) => {
      const r = await tx.invSalesOrder.updateMany({ where: { id, organizationId: u.organizationId, status: 'DRAFT' }, data: { status: 'CONFIRMED' } });
      if (!r.count) throw new ConflictException('Only existing draft orders can be confirmed');
      return tx.invSalesOrder.update({ where: { id }, data: { number: await this.stock.nextNumber(tx, u.organizationId, 'SO', 'SO') } });
    });
    await this.log(u, 'so.confirmed', id, { number: o.number }); return o;
  }
  async cancelSO(u: AuthUser, id: string) {
    const o = await this.getSO(u, id);
    if (!['DRAFT', 'CONFIRMED'].includes(o.status) || o.lines.some((l) => l.fulfilledQty > 0)) throw new ConflictException('Orders with shipments cannot be cancelled');
    return this.prisma.invSalesOrder.update({ where: { id }, data: { status: 'CANCELLED', lines: { updateMany: { where: {}, data: { reservedQty: 0 } } } } });
  }
  async fulfilSO(u: AuthUser, id: string, b: d.OrderMoveDto) {
    await this.prisma.$transaction(async (tx) => {
      const o = await tx.invSalesOrder.findFirst({ where: { id, organizationId: u.organizationId, status: { in: ['CONFIRMED', 'PARTIAL'] } }, include: { lines: true } });
      if (!o) throw new ConflictException('Order not found or not open for shipping');
      let cost = 0n; const shipped: { productId: string; qty: number; unitPricePaise: number }[] = [];
      for (const m of b.lines) {
        const line = o.lines.find((l) => l.id === m.lineId); if (!line) throw new BadRequestException('lineId does not belong to this order');
        const n = await tx.$executeRaw`UPDATE inv_sales_lines SET "fulfilledQty" = "fulfilledQty" + ${m.qty}::int WHERE id = ${line.id}::uuid AND "fulfilledQty" + ${m.qty}::int <= qty`;
        if (!n) throw new ConflictException('Shipping more than ordered');
        const out = await this.stock.issue(tx, u.organizationId, { warehouseId: o.warehouseId, productId: line.productId, qty: m.qty, type: 'ISSUE', refType: 'SO', refId: id, note: `SO ${o.number}`, userId: u.id, batchNo: m.batchNo, serialNos: m.serialNos });
        await tx.$executeRaw`UPDATE inv_sales_lines SET "issuedCostPaise" = "issuedCostPaise" + ${out.totalCost}::bigint, "reservedQty" = GREATEST("reservedQty" - ${m.qty}::int, 0) WHERE id = ${line.id}::uuid`;
        cost += out.totalCost; shipped.push({ productId: line.productId, qty: m.qty, unitPricePaise: Number(line.unitPricePaise) });
      }
      await this.emit(tx, u, 'inventory.so.shipped', { orderId: id, number: o.number, costPaise: Number(cost), partnerId: o.customerId, lines: shipped });
      const fresh = await tx.invSalesLine.findMany({ where: { orderId: id } });
      await tx.invSalesOrder.update({ where: { id }, data: { status: fresh.every((l) => l.fulfilledQty >= l.qty) ? 'FULFILLED' : 'PARTIAL' } });
    }, { timeout: 30000 });
    await this.log(u, 'so.fulfilled', id); return this.getSO(u, id);
  }
  async returnSO(u: AuthUser, id: string, b: d.OrderMoveDto) {
    await this.prisma.$transaction(async (tx) => {
      const o = await tx.invSalesOrder.findFirst({ where: { id, organizationId: u.organizationId }, include: { lines: true } });
      if (!o) throw new NotFoundException('Sales order not found');
      let restocked = 0n;
      for (const m of b.lines) {
        const line = o.lines.find((l) => l.id === m.lineId); if (!line) throw new BadRequestException('lineId does not belong to this order');
        const net = line.fulfilledQty - line.returnedQty;
        const n = await tx.$executeRaw`UPDATE inv_sales_lines SET "returnedQty" = "returnedQty" + ${m.qty}::int WHERE id = ${line.id}::uuid AND "returnedQty" + ${m.qty}::int <= "fulfilledQty"`;
        if (!n) throw new ConflictException('Returning more than was shipped');
        const cost = net > 0 ? (line.issuedCostPaise * BigInt(m.qty) + BigInt(net) / 2n) / BigInt(net) : 0n;
        await tx.$executeRaw`UPDATE inv_sales_lines SET "issuedCostPaise" = "issuedCostPaise" - ${cost}::bigint WHERE id = ${line.id}::uuid`;
        restocked += cost;
        await this.stock.receive(tx, u.organizationId, { warehouseId: o.warehouseId, productId: line.productId, qty: m.qty, totalCostPaise: cost, type: 'RETURN_IN', refType: 'SO', refId: id, note: `Customer return, SO ${o.number}`, userId: u.id, batchNo: m.batchNo, mfgDate: day(m.mfgDate), expiryDate: day(m.expiryDate), serialNos: m.serialNos });
      }
      await this.value(tx, u, 'SO_RETURN', restocked, randomUUID(), o.number ?? undefined);
    }, { timeout: 30000 });
    await this.log(u, 'so.returned', id); return this.getSO(u, id);
  }

  // ───────── reorder → draft PO ─────────
  async reorderPO(u: AuthUser, b: d.ReorderPoDto) {
    const prods = await this.prisma.invProduct.findMany({ where: { id: { in: b.productIds }, organizationId: u.organizationId, deletedAt: null, isActive: true } });
    if (prods.length !== new Set(b.productIds).size) throw new BadRequestException('One or more products are invalid');
    const bad = prods.find((p) => p.reorderQty <= 0); if (bad) throw new BadRequestException(`${bad.sku} has no reorder quantity configured`);
    return this.createPO(u, { supplierId: b.supplierId, warehouseId: b.warehouseId, lines: prods.map((p) => ({ productId: p.id, qty: p.reorderQty, unitCostPaise: Number(p.costPaise) })) } as d.PurchaseOrderDto);
  }

  // ───────── ledger & reports ─────────
  async movements(u: AuthUser, q: d.ListQ) {
    const { page: p, pageSize } = pg(q, 25); const where: any = { organizationId: u.organizationId };
    if (q.productId) where.productId = q.productId; if (q.warehouseId) where.warehouseId = q.warehouseId; if (q.type) where.type = q.type;
    const [total, items] = await Promise.all([this.prisma.invMove.count({ where }), this.prisma.invMove.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (p - 1) * pageSize, take: pageSize })]);
    const prods = await this.prisma.invProduct.findMany({ where: { id: { in: items.map((i) => i.productId) } }, select: { id: true, sku: true, name: true } });
    const whs = await this.prisma.invWarehouse.findMany({ where: { organizationId: u.organizationId }, select: { id: true, code: true } });
    return { total, page: p, pageSize, items: items.map((m) => ({ ...m, sku: prods.find((x) => x.id === m.productId)?.sku, productName: prods.find((x) => x.id === m.productId)?.name, warehouse: whs.find((w) => w.id === m.warehouseId)?.code })) };
  }
  async valuation(u: AuthUser, q: d.ListQ) {
    const where: any = { organizationId: u.organizationId, qty: { gt: 0 } }; if (q.warehouseId) where.warehouseId = q.warehouseId; if (q.productId) where.productId = q.productId;
    const lv = await this.prisma.invStockLevel.findMany({ where });
    const prods = await this.prisma.invProduct.findMany({ where: { id: { in: [...new Set(lv.map((l) => l.productId))] } } });
    const whs = await this.prisma.invWarehouse.findMany({ where: { organizationId: u.organizationId } });
    const rows = lv.map((l) => ({ sku: prods.find((p) => p.id === l.productId)?.sku, name: prods.find((p) => p.id === l.productId)?.name, warehouse: whs.find((w) => w.id === l.warehouseId)?.code, qty: l.qty, valuePaise: l.valuePaise, avgCostPaise: (l.valuePaise + BigInt(l.qty) / 2n) / BigInt(l.qty) })).sort((a, b) => `${a.sku}${a.warehouse}`.localeCompare(`${b.sku}${b.warehouse}`));
    return { rows, totalQty: rows.reduce((s, r) => s + r.qty, 0), totalValuePaise: rows.reduce((s, r) => s + r.valuePaise, 0n), method: 'Weighted average cost' };
  }
  async stockSummary(u: AuthUser, q: d.ListQ) {
    const prods = await this.prisma.invProduct.findMany({ where: { organizationId: u.organizationId, deletedAt: null, isActive: true }, orderBy: { name: 'asc' }, include: { category: { select: { name: true } } } });
    const lv = await this.prisma.invStockLevel.groupBy({ by: ['productId'], where: { organizationId: u.organizationId, ...(q.warehouseId ? { warehouseId: q.warehouseId } : {}) }, _sum: { qty: true, valuePaise: true } });
    const levels = new Map(lv.map((x) => [x.productId, x]));
    let rows = prods.map((p) => { const l = levels.get(p.id); const onHand = l?._sum.qty ?? 0; return { id: p.id, sku: p.sku, name: p.name, category: p.category?.name ?? null, unit: p.unit, onHand, valuePaise: l?._sum.valuePaise ?? 0n, reorderLevel: p.reorderLevel, reorderQty: p.reorderQty, low: p.reorderLevel > 0 && onHand <= p.reorderLevel }; });
    if (q.lowStock) rows = rows.filter((r) => r.low);
    if (q.q) rows = rows.filter((r) => `${r.sku} ${r.name}`.toLowerCase().includes(q.q!.toLowerCase()));
    return { rows };
  }
  /** Stock value and the number of products at or below their reorder level, without loading the products. */
  async stockTotals(organizationId: string) {
    const [r] = await this.prisma.$queryRaw<{ value: bigint; low: number }[]>`
      SELECT COALESCE(SUM(l.value), 0)::bigint AS value, COUNT(*) FILTER (WHERE p."reorderLevel" > 0 AND COALESCE(l.qty, 0) <= p."reorderLevel")::int AS low
      FROM inv_products p
      LEFT JOIN (SELECT "productId", SUM(qty) AS qty, SUM("valuePaise") AS value FROM inv_stock_levels WHERE "organizationId" = ${organizationId}::uuid GROUP BY 1) l ON l."productId" = p.id
      WHERE p."organizationId" = ${organizationId}::uuid AND p."deletedAt" IS NULL AND p."isActive"`;
    return { stockValuePaise: Number(r.value), lowStockProducts: r.low };
  }
  async reorder(u: AuthUser) {
    const s = await this.stockSummary(u, { lowStock: 'true' } as d.ListQ);
    return { items: s.rows.map((r) => ({ ...r, suggestedQty: Math.max(r.reorderQty, r.reorderLevel * 2 - r.onHand) })) };
  }
  async expiring(u: AuthUser, days = 30) {
    const rows = await this.prisma.$queryRaw<any[]>`SELECT p.sku, p.name, b."batchNo", b."expiryDate", w.code AS warehouse, bl.qty, (b."expiryDate" < CURRENT_DATE) AS expired FROM inv_batch_levels bl JOIN inv_batches b ON b.id = bl."batchId" JOIN inv_products p ON p.id = b."productId" JOIN inv_warehouses w ON w.id = bl."warehouseId"
      WHERE bl."organizationId" = ${u.organizationId}::uuid AND bl.qty > 0 AND b."expiryDate" IS NOT NULL AND b."expiryDate" <= (CURRENT_DATE + ${days}::int) ORDER BY b."expiryDate"`;
    return { days, items: rows };
  }
  async dashboard(u: AuthUser) {
    const o = u.organizationId;
    const [skus, val, openPOs, openSOs, expiring, sum] = await Promise.all([
      this.prisma.invProduct.count({ where: { organizationId: o, deletedAt: null, isActive: true } }),
      this.prisma.invStockLevel.aggregate({ where: { organizationId: o }, _sum: { qty: true, valuePaise: true } }),
      this.prisma.invPurchaseOrder.count({ where: { organizationId: o, status: { in: ['ORDERED', 'PARTIAL'] } } }),
      this.prisma.invSalesOrder.count({ where: { organizationId: o, status: { in: ['CONFIRMED', 'PARTIAL'] } } }),
      this.expiring(u, 30), this.stockTotals(o),
    ]);
    return { activeProducts: skus, unitsOnHand: val._sum.qty ?? 0, stockValuePaise: val._sum.valuePaise ?? 0n, lowStockProducts: sum.lowStockProducts, openPurchaseOrders: openPOs, openSalesOrders: openSOs, expiringBatches: expiring.items.length };
  }
}
