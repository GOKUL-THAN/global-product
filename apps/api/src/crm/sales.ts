import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsString, IsUUID, Length, Matches, ValidateNested , IsOptional } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { AccessService } from '../common/access.service';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { StockService } from '../inventory/stock.service';

export class OrderMapDto {
  @IsUUID() quoteLineId: string;
  @IsUUID() productId: string;
}
export class QuoteOrderDto {
  @IsUUID() warehouseId: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => OrderMapDto) lines: OrderMapDto[];
}
export class TerritoryDto {
  @IsString() @Length(2, 80) name: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(40) @Matches(/^\d{2}$/, { each: true, message: 'State codes are 2 digits' }) stateCodes: string[];
  @IsUUID() ownerId: string;
  @IsOptional() @IsUUID() parentId?: string;
}
export class CrmSettingsDto { @IsBoolean() privateRecords: boolean; }

@Injectable()
export class CrmSalesService {
  constructor(private prisma: PrismaService, private audit: AuditService, private access: AccessService, private stock: StockService) {}

  /** Turns an accepted quote into a confirmed Inventory sales order, once. */
  async quoteOrder(u: AuthUser, quoteId: string, b: QuoteOrderDto) {
    if (!(u.permissions.has('inventory.write') && (await this.access.productsFor(u.id, u.organizationId)).some((p) => p.key === 'inventory')))
      throw new ForbiddenException('Creating a sales order needs Inventory write access');
    const org = u.organizationId;
    const q = await this.prisma.crmQuote.findFirst({ where: { id: quoteId, organizationId: org }, include: { lines: { orderBy: { position: 'asc' } }, deal: { include: { account: true, contact: true } } } });
    if (!q) throw new NotFoundException('Quote not found');
    if (q.status !== 'ACCEPTED') throw new BadRequestException('Only an accepted quote can become a sales order');
    if (!(await this.prisma.invWarehouse.findFirst({ where: { id: b.warehouseId, organizationId: org, isActive: true } }))) throw new BadRequestException('Warehouse not found');
    const products = await this.prisma.invProduct.findMany({ where: { id: { in: b.lines.map((l) => l.productId) }, organizationId: org, deletedAt: null, isActive: true } });
    const lines = b.lines.map((m) => {
      const l = q.lines.find((x) => x.id === m.quoteLineId);
      if (!l) throw new BadRequestException('A line does not belong to this quote');
      if (!products.some((p) => p.id === m.productId)) throw new BadRequestException('Product not found');
      if (!Number.isInteger(Number(l.quantity))) throw new BadRequestException(`"${l.description}" has a fractional quantity; stock is ordered in whole units`);
      return { productId: m.productId, qty: Number(l.quantity), unitPricePaise: BigInt(Math.round(Number(l.ratePaise) * Number(q.fxRate))) };
    });
    if (new Set(b.lines.map((l) => l.quoteLineId)).size !== b.lines.length) throw new BadRequestException('Each quote line may appear once');
    const key = `crm.quote.so:${quoteId}`;
    const so = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${org + key}))`;
      if (await tx.integrationLink.findUnique({ where: { organizationId_key: { organizationId: org, key } } })) throw new ConflictException('A sales order was already created from this quote');
      const name = q.deal.account?.name ?? (q.deal.contact ? `${q.deal.contact.firstName} ${q.deal.contact.lastName}` : q.deal.name);
      const partner = (await tx.invPartner.findFirst({ where: { organizationId: org, kind: 'CUSTOMER', name, deletedAt: null } }))
        ?? (await tx.invPartner.create({ data: { organizationId: org, kind: 'CUSTOMER', name, email: q.deal.contact?.email, phone: q.deal.contact?.phone } }));
      const order = await tx.invSalesOrder.create({ data: { organizationId: org, customerId: partner.id, warehouseId: b.warehouseId, status: 'CONFIRMED', number: await this.stock.nextNumber(tx, org, 'SO', 'SO'), notes: `From quote ${q.number}`, lines: { create: lines } } });
      await tx.integrationLink.create({ data: { organizationId: org, key, entityType: 'InvSalesOrder', entityId: order.id } });
      return order;
    });
    await this.audit.record({ organizationId: org, userId: u.id, action: 'crm.quote.ordered', entity: 'crm_quote', entityId: quoteId, metadata: { salesOrder: so.number } });
    return { salesOrderId: so.id, number: so.number };
  }
  async orderOptions(u: AuthUser) {
    const [warehouses, products] = await Promise.all([
      this.prisma.invWarehouse.findMany({ where: { organizationId: u.organizationId, isActive: true }, select: { id: true, name: true } }),
      this.prisma.invProduct.findMany({ where: { organizationId: u.organizationId, isActive: true, deletedAt: null }, select: { id: true, sku: true, name: true }, orderBy: { name: 'asc' }, take: 1000 }),
    ]);
    return { warehouses, products };
  }

  /** Inventory price lists, so quotes can be filled from them without Inventory access. */
  async priceBooks(u: AuthUser) {
    const lists = await this.prisma.invPriceList.findMany({ where: { organizationId: u.organizationId, isActive: true }, orderBy: { name: 'asc' } });
    const items = await this.prisma.invPriceItem.findMany({ where: { organizationId: u.organizationId, listId: { in: lists.map((l) => l.id) } } });
    const products = await this.prisma.invProduct.findMany({ where: { organizationId: u.organizationId, id: { in: items.map((i) => i.productId) }, deletedAt: null } });
    return lists.map((l) => ({ id: l.id, name: l.name, items: items.filter((i) => i.listId === l.id).flatMap((i) => { const p = products.find((x) => x.id === i.productId); return p ? [{ description: p.name, hsn: p.hsn, gstRate: p.gstRate, ratePaise: i.pricePaise }] : []; }) }));
  }

  async settings(u: AuthUser) {
    const [s, territories, members] = await Promise.all([
      this.prisma.crmSettings.findUnique({ where: { organizationId: u.organizationId } }),
      this.prisma.crmTerritory.findMany({ where: { organizationId: u.organizationId }, orderBy: { name: 'asc' } }),
      this.prisma.organizationUser.findMany({ where: { organizationId: u.organizationId, status: 'ACTIVE' }, include: { user: { select: { id: true, fullName: true } } } }),
    ]);
    return { privateRecords: !!s?.privateRecords, territories, members: members.map((m) => ({ id: m.user.id, name: m.user.fullName })) };
  }
  async saveSettings(u: AuthUser, b: CrmSettingsDto) {
    await this.prisma.crmSettings.upsert({ where: { organizationId: u.organizationId }, create: { organizationId: u.organizationId, privateRecords: b.privateRecords }, update: b });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'crm.settings.saved', metadata: { ...b } });
    return { privateRecords: b.privateRecords };
  }
  async addTerritory(u: AuthUser, b: TerritoryDto) {
    if (!(await this.prisma.organizationUser.findFirst({ where: { organizationId: u.organizationId, userId: b.ownerId, status: 'ACTIVE' } }))) throw new BadRequestException('The owner is not an active member');
    if (await this.prisma.crmTerritory.findUnique({ where: { organizationId_name: { organizationId: u.organizationId, name: b.name } } })) throw new ConflictException('A territory with that name exists');
    if (b.parentId && !(await this.prisma.crmTerritory.findFirst({ where: { id: b.parentId, organizationId: u.organizationId } }))) throw new BadRequestException('parentId not found');
    return this.prisma.crmTerritory.create({ data: { ...b, organizationId: u.organizationId } });
  }
  async removeTerritory(u: AuthUser, id: string) {
    // Children move up to the removed territory's parent.
    const cur = await this.prisma.crmTerritory.findFirst({ where: { id, organizationId: u.organizationId } });
    if (cur) await this.prisma.crmTerritory.updateMany({ where: { parentId: id, organizationId: u.organizationId }, data: { parentId: cur.parentId } });
    const r = await this.prisma.crmTerritory.deleteMany({ where: { id, organizationId: u.organizationId } });
    if (!r.count) throw new NotFoundException('Territory not found');
    return { deleted: true };
  }
}

const R = RequirePermissions('crm.read'), W = RequirePermissions('crm.write'), A = RequirePermissions('crm.admin');

@ApiTags('crm') @ApiBearerAuth() @RequireProduct('crm')
@Controller('crm')
export class CrmSalesController {
  constructor(private s: CrmSalesService) {}
  @Get('price-books') @R books(@CurrentUser() u: AuthUser) { return this.s.priceBooks(u); }
  @Get('order-options') @W options(@CurrentUser() u: AuthUser) { return this.s.orderOptions(u); }
  @Post('quotes/:id/sales-order') @W order(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() b: QuoteOrderDto) { return this.s.quoteOrder(u, id, b); }
  @Get('settings') @R settings(@CurrentUser() u: AuthUser) { return this.s.settings(u); }
  @Put('settings') @A save(@CurrentUser() u: AuthUser, @Body() b: CrmSettingsDto) { return this.s.saveSettings(u, b); }
  @Post('territories') @A add(@CurrentUser() u: AuthUser, @Body() b: TerritoryDto) { return this.s.addTerritory(u, b); }
  @Delete('territories/:id') @A remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.removeTerritory(u, id); }
}
