import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

type Tx = Prisma.TransactionClient;
export interface Alloc { batchId?: string; batchNo?: string; mfgDate?: Date | null; expiryDate?: Date | null; qty: number; costPaise: bigint; serialNos?: string[] }
interface Common { warehouseId: string; productId: string; qty: number; type: string; refType?: string; refId?: string; note?: string; userId?: string }
export interface ReceiveIn extends Common { totalCostPaise: bigint; batchNo?: string; mfgDate?: Date; expiryDate?: Date; serialNos?: string[] }
export interface IssueIn extends Common { batchNo?: string; serialNos?: string[] }

const startOfToday = () => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return d; };

/** Core stock engine. Every function runs inside a caller-supplied transaction. */
@Injectable()
export class StockService {
  constructor(private prisma: PrismaService) {}

  async product(tx: Tx | PrismaService, org: string, id: string) {
    const p = await tx.invProduct.findFirst({ where: { id, organizationId: org, deletedAt: null } });
    if (!p) throw new BadRequestException('Product not found');
    if (!p.isActive) throw new BadRequestException(`Product ${p.sku} is inactive`);
    return p;
  }
  async warehouse(tx: Tx | PrismaService, org: string, id: string) {
    const w = await tx.invWarehouse.findFirst({ where: { id, organizationId: org, isActive: true } });
    if (!w) throw new BadRequestException('Warehouse not found or inactive');
    return w;
  }
  async nextNumber(tx: Tx, org: string, key: string, prefix: string) {
    const r = await tx.$queryRaw<{ n: number }[]>`INSERT INTO inv_sequences ("organizationId", key, next) VALUES (${org}::uuid, ${key}, 2)
      ON CONFLICT ("organizationId", key) DO UPDATE SET next = inv_sequences.next + 1 RETURNING next - 1 AS n`;
    return `${prefix}-${String(r[0].n).padStart(5, '0')}`;
  }

  private checkTracking(p: { tracking: string; sku: string }, qty: number, batchNo?: string, serialNos?: string[], allowNoBatch = false) {
    if (!Number.isInteger(qty) || qty <= 0) throw new BadRequestException('qty must be a positive integer');
    if (p.tracking === 'NONE' && (batchNo || serialNos?.length)) throw new BadRequestException(`${p.sku} is not batch/serial tracked`);
    if (p.tracking === 'BATCH' && !batchNo && !allowNoBatch) throw new BadRequestException(`${p.sku} requires batchNo`);
    if (p.tracking === 'BATCH' && serialNos?.length) throw new BadRequestException(`${p.sku} is batch tracked, not serial tracked`);
    if (p.tracking === 'SERIAL') {
      if (batchNo) throw new BadRequestException(`${p.sku} is serial tracked, not batch tracked`);
      if (!serialNos || serialNos.length !== qty || new Set(serialNos).size !== qty) throw new BadRequestException(`${p.sku} requires exactly ${qty} unique serial numbers`);
    }
  }

  async receive(tx: Tx, org: string, i: ReceiveIn): Promise<void> {
    const p = await this.product(tx, org, i.productId); await this.warehouse(tx, org, i.warehouseId);
    this.checkTracking(p, i.qty, i.batchNo, i.serialNos);
    if (i.totalCostPaise < 0n) throw new BadRequestException('Cost cannot be negative');
    let batchId: string | undefined;
    if (p.tracking === 'BATCH') {
      let b = await tx.invBatch.findUnique({ where: { organizationId_productId_batchNo: { organizationId: org, productId: p.id, batchNo: i.batchNo! } } });
      if (!b) b = await tx.invBatch.create({ data: { organizationId: org, productId: p.id, batchNo: i.batchNo!, mfgDate: i.mfgDate, expiryDate: i.expiryDate } });
      else if (i.expiryDate && b.expiryDate && b.expiryDate.getTime() !== i.expiryDate.getTime()) throw new BadRequestException(`Batch ${b.batchNo} already exists with a different expiry date`);
      batchId = b.id;
      await tx.$executeRaw`INSERT INTO inv_batch_levels (id, "organizationId", "batchId", "warehouseId", qty) VALUES (gen_random_uuid(), ${org}::uuid, ${batchId}::uuid, ${i.warehouseId}::uuid, ${i.qty}::int)
        ON CONFLICT ("batchId", "warehouseId") DO UPDATE SET qty = inv_batch_levels.qty + EXCLUDED.qty`;
    }
    if (p.tracking === 'SERIAL') {
      const existing = await tx.invSerial.findMany({ where: { organizationId: org, productId: p.id, serialNo: { in: i.serialNos! } } });
      const live = existing.filter((s) => s.status === 'IN_STOCK');
      if (live.length) throw new ConflictException(`Serial number(s) already in stock: ${live.map((s) => s.serialNo).join(', ')}`);
      const known = new Set(existing.map((s) => s.serialNo));
      await tx.invSerial.createMany({ data: i.serialNos!.filter((s) => !known.has(s)).map((serialNo) => ({ organizationId: org, productId: p.id, serialNo, warehouseId: i.warehouseId })) });
      if (existing.length) await tx.invSerial.updateMany({ where: { id: { in: existing.map((s) => s.id) } }, data: { status: 'IN_STOCK', warehouseId: i.warehouseId } });
    }
    if (p.costingMethod !== 'AVERAGE') await tx.invCostLayer.create({ data: { organizationId: org, productId: i.productId, warehouseId: i.warehouseId, qtyLeft: i.qty, costLeftPaise: i.totalCostPaise } });
    await tx.$executeRaw`INSERT INTO inv_stock_levels (id, "organizationId", "productId", "warehouseId", qty, "valuePaise", "updatedAt")
      VALUES (gen_random_uuid(), ${org}::uuid, ${i.productId}::uuid, ${i.warehouseId}::uuid, ${i.qty}::int, ${i.totalCostPaise}::bigint, timezone('utc', now()))
      ON CONFLICT ("organizationId", "productId", "warehouseId") DO UPDATE SET qty = inv_stock_levels.qty + EXCLUDED.qty, "valuePaise" = inv_stock_levels."valuePaise" + EXCLUDED."valuePaise", "updatedAt" = timezone('utc', now())`;
    await tx.invMove.create({ data: { organizationId: org, productId: i.productId, warehouseId: i.warehouseId, batchId, type: i.type, qtyDelta: i.qty, totalCostPaise: i.totalCostPaise, refType: i.refType, refId: i.refId, note: i.note, serialNos: i.serialNos ?? [], createdById: i.userId } });
  }

  /** Takes units from the oldest (FIFO) or newest (LIFO) receipts and returns what they cost. */
  private async consumeLayers(tx: Tx, org: string, warehouseId: string, productId: string, qty: number, newestFirst: boolean) {
    await tx.$queryRaw`SELECT id FROM inv_cost_layers WHERE "organizationId" = ${org}::uuid AND "productId" = ${productId}::uuid AND "warehouseId" = ${warehouseId}::uuid AND "qtyLeft" > 0 FOR UPDATE`;
    const layers = await tx.invCostLayer.findMany({ where: { organizationId: org, productId, warehouseId, qtyLeft: { gt: 0 } }, orderBy: [{ createdAt: newestFirst ? 'desc' : 'asc' }, { id: 'asc' }] });
    let need = qty, cost = 0n;
    for (const l of layers) {
      if (!need) break;
      const take = Math.min(need, l.qtyLeft);
      const part = take === l.qtyLeft ? l.costLeftPaise : (l.costLeftPaise * BigInt(take)) / BigInt(l.qtyLeft);
      await tx.invCostLayer.update({ where: { id: l.id }, data: { qtyLeft: l.qtyLeft - take, costLeftPaise: l.costLeftPaise - part } });
      need -= take; cost += part;
    }
    return need ? null : cost;
  }

  /** Removes stock at weighted-average, FIFO or LIFO cost. Returns the allocations (batch / serial / cost) so transfers can mirror them. */
  async issue(tx: Tx, org: string, i: IssueIn): Promise<{ totalCost: bigint; allocs: Alloc[] }> {
    const p = await this.product(tx, org, i.productId); await this.warehouse(tx, org, i.warehouseId);
    this.checkTracking(p, i.qty, i.batchNo, i.serialNos, true);
    let rows: { cost: bigint }[];
    if (p.costingMethod !== 'AVERAGE') {
      const cost = await this.consumeLayers(tx, org, i.warehouseId, i.productId, i.qty, p.costingMethod === 'LIFO');
      rows = cost === null ? [] : await tx.$queryRaw<{ cost: bigint }[]>`UPDATE inv_stock_levels SET qty = qty - ${i.qty}::int, "valuePaise" = "valuePaise" - ${cost}::bigint, "updatedAt" = timezone('utc', now())
        WHERE "organizationId" = ${org}::uuid AND "productId" = ${i.productId}::uuid AND "warehouseId" = ${i.warehouseId}::uuid AND qty >= ${i.qty}::int RETURNING ${cost}::bigint AS cost`;
    } else rows = await tx.$queryRaw<{ cost: bigint }[]>`
      WITH cur AS (SELECT id, "valuePaise" AS v FROM inv_stock_levels WHERE "organizationId" = ${org}::uuid AND "productId" = ${i.productId}::uuid AND "warehouseId" = ${i.warehouseId}::uuid FOR UPDATE)
      UPDATE inv_stock_levels l SET qty = l.qty - ${i.qty}::int,
        "valuePaise" = l."valuePaise" - (CASE WHEN l.qty = ${i.qty}::int THEN l."valuePaise" ELSE ROUND(l."valuePaise"::numeric * ${i.qty}::int / l.qty)::bigint END), "updatedAt" = timezone('utc', now())
      FROM cur WHERE l.id = cur.id AND l.qty >= ${i.qty}::int RETURNING (cur.v - l."valuePaise") AS cost`;
    if (!rows.length) throw new ConflictException(`Insufficient stock for ${p.sku} in this warehouse`);
    const total = rows[0].cost;
    await this.keepReserved(tx, org, i, p.sku);

    // Allocate to batches (explicit batch, otherwise first-expiry-first-out; expired batches are never issued).
    const parts: { batchId?: string; batchNo?: string; mfgDate?: Date | null; expiryDate?: Date | null; qty: number }[] = [];
    if (p.tracking === 'BATCH') {
      const lvl = await tx.$queryRaw<{ batchId: string; batchNo: string; mfgDate: Date | null; expiryDate: Date | null; qty: number }[]>`
        SELECT bl."batchId", b."batchNo", b."mfgDate", b."expiryDate", bl.qty FROM inv_batch_levels bl JOIN inv_batches b ON b.id = bl."batchId"
        WHERE bl."organizationId" = ${org}::uuid AND b."productId" = ${i.productId}::uuid AND bl."warehouseId" = ${i.warehouseId}::uuid AND bl.qty > 0
        ORDER BY b."expiryDate" ASC NULLS LAST, b."createdAt" ASC FOR UPDATE OF bl`;
      const today = startOfToday(); let need = i.qty;
      const usable = i.batchNo ? lvl.filter((l) => l.batchNo === i.batchNo) : lvl.filter((l) => !l.expiryDate || l.expiryDate >= today);
      if (i.batchNo && usable[0]?.expiryDate && usable[0].expiryDate < today) throw new BadRequestException(`Batch ${i.batchNo} has expired`);
      for (const l of usable) { if (!need) break; const take = Math.min(need, l.qty); parts.push({ batchId: l.batchId, batchNo: l.batchNo, mfgDate: l.mfgDate, expiryDate: l.expiryDate, qty: take }); need -= take; }
      if (need) throw new ConflictException(`Insufficient ${i.batchNo ? `stock in batch ${i.batchNo}` : 'non-expired batch stock'} for ${p.sku}`);
      for (const x of parts) await tx.$executeRaw`UPDATE inv_batch_levels SET qty = qty - ${x.qty}::int WHERE "batchId" = ${x.batchId}::uuid AND "warehouseId" = ${i.warehouseId}::uuid`;
    } else parts.push({ qty: i.qty });

    if (p.tracking === 'SERIAL') {
      const r = await tx.invSerial.updateMany({ where: { organizationId: org, productId: p.id, serialNo: { in: i.serialNos! }, status: 'IN_STOCK', warehouseId: i.warehouseId }, data: { status: 'ISSUED', warehouseId: null } });
      if (r.count !== i.qty) throw new ConflictException('One or more serial numbers are not in stock in this warehouse');
    }
    // Spread the exact total cost across parts (last part takes the remainder so values are conserved).
    let left = total; const allocs: Alloc[] = [];
    for (let k = 0; k < parts.length; k++) {
      const x = parts[k]; const cost = k === parts.length - 1 ? left : (total * BigInt(x.qty) + BigInt(i.qty) / 2n) / BigInt(i.qty); left -= cost;
      allocs.push({ ...x, costPaise: cost, serialNos: p.tracking === 'SERIAL' ? i.serialNos : undefined });
      await tx.invMove.create({ data: { organizationId: org, productId: i.productId, warehouseId: i.warehouseId, batchId: x.batchId, type: i.type, qtyDelta: -x.qty, totalCostPaise: cost, refType: i.refType, refId: i.refId, note: i.note, serialNos: p.tracking === 'SERIAL' ? i.serialNos! : [], createdById: i.userId } });
    }
    return { totalCost: total, allocs };
  }

  /** What is left must still cover the units held for other sales orders. */
  private async keepReserved(tx: Tx, org: string, i: IssueIn, sku: string) {
    const held = await tx.invSalesLine.aggregate({ where: { productId: i.productId, order: { organizationId: org, warehouseId: i.warehouseId, status: { in: ['CONFIRMED', 'PARTIAL'] }, ...(i.refType === 'SO' && i.refId ? { id: { not: i.refId } } : {}) } }, _sum: { reservedQty: true } });
    if (!held._sum.reservedQty) return;
    const level = await tx.invStockLevel.findUnique({ where: { organizationId_productId_warehouseId: { organizationId: org, productId: i.productId, warehouseId: i.warehouseId } } });
    if ((level?.qty ?? 0) < held._sum.reservedQty) throw new ConflictException(`${sku}: ${held._sum.reservedQty} unit(s) are reserved for sales orders`);
  }

  async currentAvgCost(tx: Tx | PrismaService, org: string, productId: string, warehouseId: string): Promise<bigint | null> {
    const l = await tx.invStockLevel.findUnique({ where: { organizationId_productId_warehouseId: { organizationId: org, productId, warehouseId } } });
    return l && l.qty > 0 ? (l.valuePaise + BigInt(l.qty) / 2n) / BigInt(l.qty) : null;
  }
  notFound(what: string): never { throw new NotFoundException(`${what} not found`); }
}
