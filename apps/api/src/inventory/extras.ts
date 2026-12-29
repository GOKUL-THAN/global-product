import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min, ValidateNested } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { attachment, MAX_UPLOAD_BYTES, StorageService, type UploadedBlob } from '../common/storage.service';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { StockService } from './stock.service';

export class VariantsDto { @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @IsString({ each: true }) @Length(1, 40, { each: true }) labels: string[]; }
export class KitItemDto { @IsUUID() productId: string; @IsInt() @Min(1) @Max(10000) qty: number; }
export class KitDto { @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => KitItemDto) components: KitItemDto[]; }
export class AssembleDto { @IsUUID() warehouseId: string; @IsInt() @Min(1) @Max(100000) qty: number; }
export class UomDto { @IsString() @Length(1, 20) name: string; @IsInt() @Min(2) @Max(100000) factor: number; }
export class BinDto { @IsUUID() warehouseId: string; @IsString() @Length(1, 30) code: string; }
export class PutAwayDto { @IsUUID() warehouseId: string; @IsOptional() @IsUUID() binId?: string; }
export class CostingDto { @IsIn(['AVERAGE', 'FIFO', 'LIFO']) method: string; }
export class PriceItemDto { @IsUUID() productId: string; @IsInt() @Min(0) @Max(1_000_000_000_000) pricePaise: number; }
export class PriceListDto {
  @IsString() @Length(2, 80) name: string;
  @IsArray() @ArrayMaxSize(1000) @ValidateNested({ each: true }) @Type(() => PriceItemDto) items: PriceItemDto[];
}
export class PartnerPriceListDto { @IsOptional() @IsUUID() priceListId?: string; }

@Injectable()
export class InventoryExtrasService {
  constructor(private prisma: PrismaService, private stock: StockService, private audit: AuditService, private storage: StorageService) {}

  private record(u: AuthUser, action: string, entityId?: string) {
    return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `inventory.${action}`, entity: 'inventory', entityId });
  }
  private product(u: AuthUser, id: string) { return this.stock.product(this.prisma, u.organizationId, id); }

  async details(u: AuthUser, id: string) {
    const p = await this.product(u, id);
    const [variants, kit, uoms, bins] = await Promise.all([
      this.prisma.invProduct.findMany({ where: { organizationId: u.organizationId, parentId: id, deletedAt: null }, select: { id: true, sku: true, name: true, variantLabel: true }, orderBy: { sku: 'asc' } }),
      this.prisma.invKitComponent.findMany({ where: { organizationId: u.organizationId, kitId: id } }),
      this.prisma.invUom.findMany({ where: { organizationId: u.organizationId, productId: id }, orderBy: { factor: 'asc' } }),
      this.prisma.invProductBin.findMany({ where: { organizationId: u.organizationId, productId: id } }),
    ]);
    const names = await this.prisma.invProduct.findMany({ where: { id: { in: kit.map((k) => k.componentId) } }, select: { id: true, sku: true, name: true } });
    return { id, costingMethod: p.costingMethod, hasImage: !!p.imageKey, variants, uoms, bins, components: kit.map((k) => ({ productId: k.componentId, qty: k.qty, ...names.find((n) => n.id === k.componentId) && { sku: names.find((n) => n.id === k.componentId)!.sku, name: names.find((n) => n.id === k.componentId)!.name } })) };
  }

  /** The method can only change while nothing is in stock, so no existing value has to be restated. */
  async costing(u: AuthUser, id: string, b: CostingDto) {
    await this.product(u, id);
    await this.prisma.$transaction(async (tx) => {
      const held = await tx.invStockLevel.aggregate({ where: { organizationId: u.organizationId, productId: id }, _sum: { qty: true } });
      if (held._sum.qty) throw new ConflictException('Change the costing method only while the product has no stock');
      await tx.invCostLayer.deleteMany({ where: { organizationId: u.organizationId, productId: id } });
      await tx.invProduct.update({ where: { id }, data: { costingMethod: b.method } });
    });
    await this.record(u, 'product.costing', id);
    return { costingMethod: b.method };
  }

  async variants(u: AuthUser, id: string, b: VariantsDto) {
    const p = await this.product(u, id);
    if (p.parentId) throw new BadRequestException('A variant cannot have variants of its own');
    const made = [];
    for (const label of [...new Set(b.labels.map((l) => l.trim()).filter(Boolean))]) {
      const sku = `${p.sku}-${label.toUpperCase().replace(/[^A-Z0-9]+/g, '-')}`.slice(0, 60);
      if (await this.prisma.invProduct.findFirst({ where: { organizationId: u.organizationId, sku } })) continue;
      made.push(await this.prisma.invProduct.create({ data: { organizationId: u.organizationId, sku, name: `${p.name} (${label})`, parentId: p.id, variantLabel: label, categoryId: p.categoryId, unit: p.unit, tracking: p.tracking, costingMethod: p.costingMethod, costPaise: p.costPaise, sellPaise: p.sellPaise, hsn: p.hsn, gstRate: p.gstRate, reorderLevel: p.reorderLevel, reorderQty: p.reorderQty } }));
    }
    await this.record(u, 'product.variants', id);
    return { created: made.length, items: made.map((v) => ({ id: v.id, sku: v.sku })) };
  }

  async setKit(u: AuthUser, id: string, b: KitDto) {
    await this.product(u, id);
    const ids = b.components.map((c) => c.productId);
    if (ids.includes(id)) throw new BadRequestException('A kit cannot contain itself');
    if (new Set(ids).size !== ids.length) throw new BadRequestException('Each component may appear once');
    const found = await this.prisma.invProduct.findMany({ where: { id: { in: ids }, organizationId: u.organizationId, deletedAt: null } });
    if (found.length !== ids.length) throw new BadRequestException('Component not found');
    if (found.some((f) => f.tracking !== 'NONE')) throw new BadRequestException('Batch or serial tracked products cannot be kit components');
    await this.prisma.$transaction([
      this.prisma.invKitComponent.deleteMany({ where: { organizationId: u.organizationId, kitId: id } }),
      this.prisma.invKitComponent.createMany({ data: b.components.map((c) => ({ organizationId: u.organizationId, kitId: id, componentId: c.productId, qty: c.qty })) }),
    ]);
    await this.record(u, 'product.kit', id);
    return { components: b.components.length };
  }
  /** Uses up the components and receives the finished kit at exactly their combined cost. */
  async assemble(u: AuthUser, id: string, b: AssembleDto) {
    const kit = await this.product(u, id);
    if (kit.tracking !== 'NONE') throw new BadRequestException('Batch or serial tracked kits are not supported');
    const parts = await this.prisma.invKitComponent.findMany({ where: { organizationId: u.organizationId, kitId: id } });
    if (!parts.length) throw new BadRequestException('Define the kit components first');
    const total = await this.prisma.$transaction(async (tx) => {
      let cost = 0n;
      for (const part of parts) cost += (await this.stock.issue(tx, u.organizationId, { warehouseId: b.warehouseId, productId: part.componentId, qty: part.qty * b.qty, type: 'ASSEMBLY', refType: 'KIT', refId: id, userId: u.id })).totalCost;
      await this.stock.receive(tx, u.organizationId, { warehouseId: b.warehouseId, productId: id, qty: b.qty, type: 'ASSEMBLY', totalCostPaise: cost, refType: 'KIT', refId: id, userId: u.id });
      return cost;
    });
    await this.record(u, 'kit.assembled', id);
    return { qty: b.qty, totalCostPaise: total };
  }

  async addUom(u: AuthUser, id: string, b: UomDto) {
    const p = await this.product(u, id);
    if (p.tracking === 'SERIAL') throw new BadRequestException('Serial tracked products are counted one by one');
    if (await this.prisma.invUom.findUnique({ where: { productId_name: { productId: id, name: b.name } } })) throw new ConflictException('That unit already exists');
    return this.prisma.invUom.create({ data: { organizationId: u.organizationId, productId: id, ...b } });
  }

  bins(u: AuthUser) { return this.prisma.invBin.findMany({ where: { organizationId: u.organizationId }, orderBy: { code: 'asc' }, take: 1000 }); }
  async addBin(u: AuthUser, b: BinDto) {
    await this.stock.warehouse(this.prisma, u.organizationId, b.warehouseId);
    if (await this.prisma.invBin.findUnique({ where: { warehouseId_code: { warehouseId: b.warehouseId, code: b.code } } })) throw new ConflictException('That bin already exists');
    return this.prisma.invBin.create({ data: { organizationId: u.organizationId, ...b } });
  }
  async putAway(u: AuthUser, productId: string, b: PutAwayDto) {
    await this.product(u, productId);
    const key = { productId_warehouseId: { productId, warehouseId: b.warehouseId } };
    if (!b.binId) { await this.prisma.invProductBin.deleteMany({ where: { organizationId: u.organizationId, productId, warehouseId: b.warehouseId } }); return { binId: null }; }
    if (!(await this.prisma.invBin.findFirst({ where: { id: b.binId, organizationId: u.organizationId, warehouseId: b.warehouseId } }))) throw new BadRequestException('Bin not found in that warehouse');
    await this.prisma.invProductBin.upsert({ where: key, create: { organizationId: u.organizationId, productId, warehouseId: b.warehouseId, binId: b.binId }, update: { binId: b.binId } });
    return { binId: b.binId };
  }

  /** What a scanner typed: a barcode or an SKU. */
  async lookup(u: AuthUser, code: string) {
    const c = (code ?? '').trim();
    if (!c) throw new BadRequestException('code is required');
    const p = await this.prisma.invProduct.findFirst({ where: { organizationId: u.organizationId, deletedAt: null, OR: [{ barcode: c }, { sku: c }] } });
    if (!p) throw new NotFoundException('No product has that barcode or SKU');
    const [levels, warehouses, bins] = await Promise.all([
      this.prisma.invStockLevel.findMany({ where: { organizationId: u.organizationId, productId: p.id } }),
      this.prisma.invWarehouse.findMany({ where: { organizationId: u.organizationId }, select: { id: true, name: true } }),
      this.prisma.invProductBin.findMany({ where: { organizationId: u.organizationId, productId: p.id } }),
    ]);
    const codes = await this.prisma.invBin.findMany({ where: { id: { in: bins.map((b) => b.binId) } } });
    return { id: p.id, sku: p.sku, name: p.name, barcode: p.barcode, sellPaise: p.sellPaise, stock: levels.map((l) => ({ warehouse: warehouses.find((w) => w.id === l.warehouseId)?.name, qty: l.qty, bin: codes.find((x) => x.id === bins.find((b) => b.warehouseId === l.warehouseId)?.binId)?.code ?? null })) };
  }

  /** On hand, promised to confirmed sales orders, and what is left to sell. */
  async availability(u: AuthUser) {
    const [levels, lines, products, warehouses] = await Promise.all([
      this.prisma.invStockLevel.findMany({ where: { organizationId: u.organizationId }, take: 5000 }),
      this.prisma.invSalesLine.findMany({ where: { order: { organizationId: u.organizationId, status: { in: ['CONFIRMED', 'PARTIAL'] } } }, select: { productId: true, qty: true, fulfilledQty: true, order: { select: { warehouseId: true } } } }),
      this.prisma.invProduct.findMany({ where: { organizationId: u.organizationId }, select: { id: true, sku: true, name: true } }),
      this.prisma.invWarehouse.findMany({ where: { organizationId: u.organizationId }, select: { id: true, name: true } }),
    ]);
    const reserved = new Map<string, number>();
    for (const l of lines) { const k = `${l.productId}|${l.order.warehouseId}`; reserved.set(k, (reserved.get(k) ?? 0) + l.qty - l.fulfilledQty); }
    const keys = new Set([...levels.map((l) => `${l.productId}|${l.warehouseId}`), ...reserved.keys()]);
    return [...keys].map((k) => {
      const [productId, warehouseId] = k.split('|');
      const onHand = levels.find((l) => l.productId === productId && l.warehouseId === warehouseId)?.qty ?? 0, held = reserved.get(k) ?? 0;
      const p = products.find((x) => x.id === productId);
      return { id: k, productId, sku: p?.sku, name: p?.name, warehouse: warehouses.find((w) => w.id === warehouseId)?.name, onHand, reserved: held, available: onHand - held };
    }).sort((a, b) => (a.sku ?? '').localeCompare(b.sku ?? ''));
  }

  async setImage(u: AuthUser, id: string, file?: UploadedBlob) {
    await this.product(u, id);
    const f = await this.storage.put(u.organizationId, file, { allow: ['image/png', 'image/jpeg'] });
    await this.prisma.invProduct.update({ where: { id }, data: { imageKey: f.storageKey, imageType: f.mimeType } });
    return { hasImage: true };
  }
  async image(u: AuthUser, id: string) {
    const p = await this.product(u, id);
    if (!p.imageKey) throw new NotFoundException('No image');
    return attachment(await this.storage.get(u.organizationId, p.imageKey), `${p.sku}.${p.imageType === 'image/png' ? 'png' : 'jpg'}`, p.imageType!);
  }

  async priceLists(u: AuthUser) {
    const lists = await this.prisma.invPriceList.findMany({ where: { organizationId: u.organizationId }, orderBy: { name: 'asc' } });
    const items = await this.prisma.invPriceItem.findMany({ where: { organizationId: u.organizationId, listId: { in: lists.map((l) => l.id) } } });
    return lists.map((l) => ({ ...l, items: items.filter((i) => i.listId === l.id).map((i) => ({ productId: i.productId, pricePaise: i.pricePaise })) }));
  }
  /** Creates the list, or replaces the prices of the list with that name. */
  async savePriceList(u: AuthUser, b: PriceListDto) {
    const ids = b.items.map((i) => i.productId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('Each product may appear once');
    if ((await this.prisma.invProduct.count({ where: { id: { in: ids }, organizationId: u.organizationId, deletedAt: null } })) !== ids.length) throw new BadRequestException('Product not found');
    const list = await this.prisma.$transaction(async (tx) => {
      const l = await tx.invPriceList.upsert({ where: { organizationId_name: { organizationId: u.organizationId, name: b.name } }, create: { organizationId: u.organizationId, name: b.name }, update: {} });
      await tx.invPriceItem.deleteMany({ where: { listId: l.id } });
      await tx.invPriceItem.createMany({ data: b.items.map((i) => ({ organizationId: u.organizationId, listId: l.id, productId: i.productId, pricePaise: BigInt(i.pricePaise) })) });
      return l;
    });
    await this.record(u, 'price_list.saved', list.id);
    return list;
  }
  async assignPriceList(u: AuthUser, partnerId: string, b: PartnerPriceListDto) {
    if (b.priceListId && !(await this.prisma.invPriceList.findFirst({ where: { id: b.priceListId, organizationId: u.organizationId } }))) throw new BadRequestException('Price list not found');
    const r = await this.prisma.invPartner.updateMany({ where: { id: partnerId, organizationId: u.organizationId, kind: 'CUSTOMER', deletedAt: null }, data: { priceListId: b.priceListId ?? null } });
    if (!r.count) throw new NotFoundException('Customer not found');
    return { priceListId: b.priceListId ?? null };
  }
}

const R = RequirePermissions('inventory.read'), W = RequirePermissions('inventory.write'), A = RequirePermissions('inventory.admin');
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('inventory') @ApiBearerAuth() @RequireProduct('inventory')
@Controller('inventory')
export class InventoryExtrasController {
  constructor(private s: InventoryExtrasService) {}
  @Get('lookup') @R lookup(@CurrentUser() u: AuthUser, @Query('code') code: string) { return this.s.lookup(u, code); }
  @Get('availability') @R availability(@CurrentUser() u: AuthUser) { return this.s.availability(u); }
  @Get('bins') @R bins(@CurrentUser() u: AuthUser) { return this.s.bins(u); }
  @Post('bins') @W addBin(@CurrentUser() u: AuthUser, @Body() b: BinDto) { return this.s.addBin(u, b); }
  @Get('price-lists') @R lists(@CurrentUser() u: AuthUser) { return this.s.priceLists(u); }
  @Put('price-lists') @A save(@CurrentUser() u: AuthUser, @Body() b: PriceListDto) { return this.s.savePriceList(u, b); }
  @Put('partners/:id/price-list') @W assign(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: PartnerPriceListDto) { return this.s.assignPriceList(u, id, b); }
  @Get('products/:id/details') @R details(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.details(u, id); }
  @Put('products/:id/costing') @A costing(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: CostingDto) { return this.s.costing(u, id, b); }
  @Post('products/:id/variants') @W variants(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: VariantsDto) { return this.s.variants(u, id, b); }
  @Put('products/:id/kit') @W kit(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: KitDto) { return this.s.setKit(u, id, b); }
  @Post('products/:id/assemble') @W @HttpCode(200) assemble(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: AssembleDto) { return this.s.assemble(u, id, b); }
  @Post('products/:id/units') @W uom(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: UomDto) { return this.s.addUom(u, id, b); }
  @Put('products/:id/bin') @W bin(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: PutAwayDto) { return this.s.putAway(u, id, b); }
  @Post('products/:id/image') @W @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  upload(@CurrentUser() u: AuthUser, @Id() id: string, @UploadedFile() f?: UploadedBlob) { return this.s.setImage(u, id, f); }
  @Get('products/:id/image') @R image(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.image(u, id); }
}
