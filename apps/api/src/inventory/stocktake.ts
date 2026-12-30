import { BadRequestException, Body, ConflictException, Controller, Get, Header, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { AuditService } from '../common/audit.service';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { CurrentUser } from '../common/guards';
import { customColumns } from '../common/custom-fields';
import { parseCsv, toCsv } from '../crm/csv';
import { PrismaService } from '../prisma/prisma.service';
import { InventoryService } from './inventory.service';

export class StockTakeDto {
  @IsUUID() warehouseId: string;
  @IsOptional() @IsString() @Length(1, 200) note?: string;
}
export class CountLineDto {
  @IsUUID() productId: string;
  @IsInt() @Min(0) @Max(1_000_000_000) countedQty: number;
}
export class CountDto { @IsArray() @ArrayMinSize(1) @ArrayMaxSize(2000) @ValidateNested({ each: true }) @Type(() => CountLineDto) lines: CountLineDto[] }
export class ImportDto { @IsString() @MaxLength(400_000) csv: string }

const COLUMNS = ['sku', 'name', 'unit', 'barcode', 'costRupees', 'sellRupees', 'hsn', 'gstRate', 'reorderLevel', 'reorderQty'];
const paise = (v: string) => (/^\d{1,9}(\.\d{1,2})?$/.test(v) ? Math.round(Number(v) * 100) : null);

/** Physical counts, and bulk loading of the product catalogue from a spreadsheet. */
@Injectable()
export class StockTakeService {
  constructor(private prisma: PrismaService, private audit: AuditService, private inventory: InventoryService) {}
  private log(u: AuthUser, action: string, entityId?: string, metadata?: any) { return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `inventory.${action}`, entity: 'inventory', entityId, metadata }); }

  private async load(u: AuthUser, id: string) {
    const t = await this.prisma.invStockTake.findFirst({ where: { id, organizationId: u.organizationId }, include: { lines: true } });
    if (!t) throw new NotFoundException('Stock take not found');
    return t;
  }
  async list(u: AuthUser) {
    return { items: await this.prisma.invStockTake.findMany({ where: { organizationId: u.organizationId }, orderBy: { createdAt: 'desc' }, take: 100, include: { _count: { select: { lines: true } } } }) };
  }
  async get(u: AuthUser, id: string) {
    const t = await this.load(u, id);
    const products = await this.prisma.invProduct.findMany({ where: { id: { in: t.lines.map((l) => l.productId) } }, select: { id: true, sku: true, name: true, unit: true } });
    const lines = t.lines.map((l) => ({ productId: l.productId, ...(({ sku, name, unit }) => ({ sku, name, unit }))(products.find((p) => p.id === l.productId)!), expectedQty: l.expectedQty, countedQty: l.countedQty, difference: l.countedQty === null ? null : l.countedQty - l.expectedQty }));
    return { ...t, lines: lines.sort((a, b) => a.sku.localeCompare(b.sku)) };
  }
  /** Snapshots what the books say is in the warehouse. Batch and serial tracked items are counted through adjustments instead. */
  async create(u: AuthUser, b: StockTakeDto) {
    const wh = await this.prisma.invWarehouse.findFirst({ where: { id: b.warehouseId, organizationId: u.organizationId } });
    if (!wh) throw new BadRequestException('Warehouse not found');
    const products = await this.prisma.invProduct.findMany({ where: { organizationId: u.organizationId, deletedAt: null, isActive: true, tracking: 'NONE' }, select: { id: true }, take: 2000 });
    if (!products.length) throw new BadRequestException('There are no untracked products to count');
    const levels = await this.prisma.invStockLevel.findMany({ where: { organizationId: u.organizationId, warehouseId: wh.id } });
    const t = await this.prisma.invStockTake.create({ data: { organizationId: u.organizationId, warehouseId: wh.id, note: b.note, createdById: u.id, lines: { create: products.map((p) => ({ productId: p.id, expectedQty: levels.find((l) => l.productId === p.id)?.qty ?? 0 })) } } });
    await this.log(u, 'stocktake.created', t.id);
    return this.get(u, t.id);
  }
  async count(u: AuthUser, id: string, b: CountDto) {
    const t = await this.load(u, id);
    if (t.status !== 'DRAFT') throw new ConflictException('This stock take is no longer open');
    const known = new Set(t.lines.map((l) => l.productId));
    if (b.lines.some((l) => !known.has(l.productId))) throw new BadRequestException('A product is not part of this stock take');
    await this.prisma.$transaction(b.lines.map((l) => this.prisma.invStockTakeLine.update({ where: { stockTakeId_productId: { stockTakeId: id, productId: l.productId } }, data: { countedQty: l.countedQty } })));
    return this.get(u, id);
  }
  /** Posts each difference as an ordinary stock adjustment, so valuation and Books follow as usual. */
  async post(u: AuthUser, id: string) {
    const t = await this.load(u, id);
    if (t.status !== 'DRAFT') throw new ConflictException('This stock take is no longer open');
    const counted = t.lines.filter((l) => l.countedQty !== null);
    if (!counted.length) throw new BadRequestException('Enter at least one count first');
    const levels = await this.prisma.invStockLevel.findMany({ where: { organizationId: u.organizationId, warehouseId: t.warehouseId } });
    const moved = counted.filter((l) => (levels.find((x) => x.productId === l.productId)?.qty ?? 0) !== l.expectedQty);
    if (moved.length) throw new ConflictException(`Stock moved for ${moved.length} product(s) after this count was started — start a new stock take`);
    if (!(await this.prisma.invStockTake.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'POSTED', postedAt: new Date() } })).count) throw new ConflictException('Already posted');
    let adjusted = 0;
    try {
      for (const l of counted) {
        const delta = l.countedQty! - l.expectedQty;
        if (!delta) continue;
        await this.inventory.adjust(u, { warehouseId: t.warehouseId, productId: l.productId, delta, reason: `Stock take ${id.slice(0, 8)}` });
        // Recorded per line: if a later line fails, a second post does not repeat this adjustment.
        await this.prisma.invStockTakeLine.update({ where: { stockTakeId_productId: { stockTakeId: id, productId: l.productId } }, data: { expectedQty: l.countedQty! } });
        adjusted++;
      }
    } catch (e) {
      await this.prisma.invStockTake.update({ where: { id }, data: { status: 'DRAFT', postedAt: null } });
      throw e;
    }
    await this.log(u, 'stocktake.posted', id, { adjusted });
    return { posted: true, adjusted };
  }
  async cancel(u: AuthUser, id: string) {
    await this.load(u, id);
    if (!(await this.prisma.invStockTake.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'CANCELLED' } })).count) throw new ConflictException('This stock take is no longer open');
    return { cancelled: true };
  }

  async exportProducts(u: AuthUser) {
    const rows = await this.prisma.invProduct.findMany({ where: { organizationId: u.organizationId, deletedAt: null }, orderBy: { sku: 'asc' }, take: 5000 });
    // Custom columns come last; importing the file back ignores them.
    const custom = await customColumns(this.prisma, u.organizationId, 'product', rows.map((p) => p.id));
    return toCsv([...COLUMNS, ...custom.header], rows.map((p) => [p.sku, p.name, p.unit, p.barcode, (Number(p.costPaise) / 100).toFixed(2), (Number(p.sellPaise) / 100).toFixed(2), p.hsn, p.gstRate, p.reorderLevel, p.reorderQty, ...custom.cells(p.id)]));
  }
  /** All or nothing: every row is checked before any product is written. Existing SKUs are updated. */
  async importProducts(u: AuthUser, b: ImportDto) {
    const [head, ...rows] = parseCsv(b.csv.replace(/^\uFEFF/, ''));
    const header = (head ?? []).map((h) => h.trim());
    const col = (name: string) => header.findIndex((h) => h.toLowerCase() === name.toLowerCase());
    if (col('sku') < 0 || col('name') < 0) throw new BadRequestException('The first row must include the columns sku and name');
    if (!rows.length || rows.length > 2000) throw new BadRequestException('Import between 1 and 2000 rows at a time');
    const errors: string[] = []; const seen = new Set<string>(); const barcodes = new Set<string>();
    const parsed = rows.map((r, i) => {
      const get = (n: string) => (col(n) < 0 ? '' : (r[col(n)] ?? '').trim());
      const bad = (m: string) => errors.push(`Row ${i + 2}: ${m}`);
      const sku = get('sku'), name = get('name');
      if (!/^[A-Za-z0-9][A-Za-z0-9._\-\/]{0,39}$/.test(sku)) bad('invalid sku');
      else if (seen.has(sku)) bad(`sku ${sku} appears twice`);
      seen.add(sku);
      if (!name || name.length > 160) bad('name is required (max 160 characters)');
      const data: Record<string, any> = { name };
      if (get('unit')) data.unit = get('unit').slice(0, 20);
      const code = get('barcode');
      if (code) { if (!/^[0-9A-Za-z\-]{4,32}$/.test(code) || barcodes.has(code)) bad('invalid or repeated barcode'); barcodes.add(code); data.barcode = code; }
      for (const [c, field] of [['costRupees', 'costPaise'], ['sellRupees', 'sellPaise']] as const) if (get(c)) { const v = paise(get(c)); if (v === null) bad(`${c} must be an amount`); else data[field] = BigInt(v); }
      if (get('hsn')) { if (!/^\d{4,8}$/.test(get('hsn'))) bad('hsn must be 4 to 8 digits'); data.hsn = get('hsn'); }
      if (get('gstRate')) { if (!['0', '5', '12', '18', '28'].includes(get('gstRate'))) bad('gstRate must be 0, 5, 12, 18 or 28'); data.gstRate = Number(get('gstRate')); }
      for (const c of ['reorderLevel', 'reorderQty']) if (get(c)) { if (!/^\d{1,9}$/.test(get(c))) bad(`${c} must be a whole number`); data[c] = Number(get(c)); }
      return { sku, data };
    });
    if (errors.length) throw new BadRequestException(errors.slice(0, 20));
    let created = 0, updated = 0;
    try {
      await this.prisma.$transaction(async (tx) => {
        const existing = await tx.invProduct.findMany({ where: { organizationId: u.organizationId, sku: { in: parsed.map((p) => p.sku) } } });
        for (const p of parsed) {
          const old = existing.find((e) => e.sku === p.sku);
          if (old?.deletedAt) throw new ConflictException(`SKU ${p.sku} belongs to a deleted product`);
          if (old) { await tx.invProduct.update({ where: { id: old.id }, data: p.data }); updated++; }
          else { await tx.invProduct.create({ data: { ...(p.data as { name: string }), sku: p.sku, organizationId: u.organizationId } }); created++; }
        }
      }, { timeout: 60000 });
    } catch (e: any) { if (e?.code === 'P2002') throw new ConflictException('A barcode in the file is already used by another product'); throw e; }
    await this.log(u, 'products.imported', undefined, { created, updated });
    return { created, updated };
  }
}

const R = RequirePermissions('inventory.read'), W = RequirePermissions('inventory.write'), A = RequirePermissions('inventory.admin');
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('inventory') @ApiBearerAuth() @RequireProduct('inventory')
@Controller('inventory')
export class StockTakeController {
  constructor(private s: StockTakeService) {}
  @Get('stock-takes') @R list(@CurrentUser() u: AuthUser) { return this.s.list(u); }
  @Post('stock-takes') @W create(@CurrentUser() u: AuthUser, @Body() b: StockTakeDto) { return this.s.create(u, b); }
  @Get('stock-takes/:id') @R get(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.get(u, id); }
  @Put('stock-takes/:id/counts') @W count(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: CountDto) { return this.s.count(u, id, b); }
  @Post('stock-takes/:id/post') @A @HttpCode(200) post(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.post(u, id); }
  @Post('stock-takes/:id/cancel') @W @HttpCode(200) cancel(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.cancel(u, id); }
  // Declared before InventoryController so that "products/export" is not read as a product id.
  @Get('products/export') @R @Header('Content-Type', 'text/csv') @Header('Content-Disposition', 'attachment; filename="products.csv"') export(@CurrentUser() u: AuthUser) { return this.s.exportProducts(u); }
  @Post('products/import') @W @HttpCode(200) import(@CurrentUser() u: AuthUser, @Body() b: ImportDto) { return this.s.importProducts(u, b); }
}
