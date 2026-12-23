import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min, ValidateNested } from 'class-validator';
import type { Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { AccessService } from '../common/access.service';
import { NotificationService } from '../common/notification.service';
import { CurrentUser } from '../common/guards';
import { Public, RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { StockService } from '../inventory/stock.service';
import { computeTotals } from '../books/gst';
import { nextCode } from '../common/sequence';

const MAX_OPEN_PER_EMAIL = 5, MAX_OPEN_PER_STORE = 500;

export class StoreDto {
  @Matches(/^[a-z0-9][a-z0-9-]{2,39}$/, { message: 'Address must be 3-40 lower-case letters, digits or -' }) slug: string;
  @IsString() @Length(2, 120) name: string;
  @IsUUID() warehouseId: string;
  @IsBoolean() isOpen: boolean;
}
export class ListingDto {
  @IsUUID() productId: string;
  @IsOptional() @IsString() @Length(2, 160) title?: string;
  @IsOptional() @IsString() @Length(1, 2000) description?: string;
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000_000_00) pricePaise?: number;
}
export class ListingPatchDto {
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000_000_00) pricePaise?: number;
  @IsOptional() @IsBoolean() isPublished?: boolean;
}
export class OrderLineDto {
  @IsUUID() listingId: string;
  @IsInt() @Min(1) @Max(1000) quantity: number;
}
export class PlaceOrderDto {
  @IsUUID() requestId: string;
  @IsString() @Length(2, 120) customerName: string;
  @IsEmail() email: string;
  @Matches(/^[0-9+() -]{7,20}$/, { message: 'phone is not valid' }) phone: string;
  @IsString() @Length(10, 500) address: string;
  @Matches(/^(0[1-9]|[12][0-9]|3[0-8]|97)$/, { message: 'stateCode is not a GST state code' }) stateCode: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => OrderLineDto) lines: OrderLineDto[];
}
export class DecisionDto {
  @IsIn(['accept', 'reject']) action: 'accept' | 'reject';
  @IsOptional() @IsString() @Length(1, 300) reason?: string;
}

interface StoredLine { listingId: string; productId: string; title: string; quantity: number; ratePaise: number; gstRate: number }

/**
 * Online store over Inventory. A shopper's order reserves and posts nothing; accepting it creates an ordinary
 * confirmed sales order, so shipping, cost of goods and the draft invoice follow the existing Inventory → Books path.
 */
@Injectable()
export class CommerceService {
  constructor(private prisma: PrismaService, private audit: AuditService, private access: AccessService,
    private notices: NotificationService, private stock: StockService) {}

  private record(u: AuthUser, action: string, entityId: string) {
    return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `commerce.${action}`, entity: 'commerce', entityId });
  }
  private async hasProduct(org: string, key: string) {
    return (await this.prisma.subscription.count({ where: { organizationId: org, status: 'ACTIVE', product: { key } } })) > 0;
  }
  private async store(org: string) {
    const s = await this.prisma.comStore.findUnique({ where: { organizationId: org } });
    if (!s) throw new BadRequestException('Set up the store first');
    return s;
  }

  // ───────── store and listings ─────────
  async settings(u: AuthUser) {
    const [store, warehouses, products] = await Promise.all([
      this.prisma.comStore.findUnique({ where: { organizationId: u.organizationId } }),
      this.prisma.invWarehouse.findMany({ where: { organizationId: u.organizationId, isActive: true }, select: { id: true, name: true } }),
      this.prisma.invProduct.findMany({ where: { organizationId: u.organizationId, isActive: true, deletedAt: null }, select: { id: true, sku: true, name: true, sellPaise: true }, orderBy: { name: 'asc' }, take: 1000 }),
    ]);
    return { store, warehouses, products };
  }
  async saveStore(u: AuthUser, b: StoreDto) {
    if (!(await this.prisma.invWarehouse.findFirst({ where: { id: b.warehouseId, organizationId: u.organizationId, isActive: true } }))) throw new BadRequestException('Warehouse not found');
    const taken = await this.prisma.comStore.findUnique({ where: { slug: b.slug } });
    if (taken && taken.organizationId !== u.organizationId) throw new ConflictException('That store address is already taken');
    const s = await this.prisma.comStore.upsert({ where: { organizationId: u.organizationId }, create: { ...b, organizationId: u.organizationId }, update: b });
    await this.record(u, 'store.saved', s.id);
    return s;
  }
  async listings(u: AuthUser) {
    return this.prisma.comListing.findMany({ where: { organizationId: u.organizationId }, orderBy: { title: 'asc' } });
  }
  async addListing(u: AuthUser, b: ListingDto) {
    const store = await this.store(u.organizationId);
    const p = await this.prisma.invProduct.findFirst({ where: { id: b.productId, organizationId: u.organizationId, isActive: true, deletedAt: null } });
    if (!p) throw new BadRequestException('Product not found');
    const price = b.pricePaise !== undefined ? BigInt(b.pricePaise) : p.sellPaise;
    if (price <= 0n) throw new BadRequestException('Give a price, or set a selling price on the product');
    if (await this.prisma.comListing.findUnique({ where: { storeId_productId: { storeId: store.id, productId: p.id } } })) throw new ConflictException('That product is already listed');
    const l = await this.prisma.comListing.create({ data: { organizationId: u.organizationId, storeId: store.id, productId: p.id, title: b.title ?? p.name, description: b.description, pricePaise: price } });
    await this.record(u, 'listing.created', l.id);
    return l;
  }
  async patchListing(u: AuthUser, id: string, b: ListingPatchDto) {
    if (!(await this.prisma.comListing.findFirst({ where: { id, organizationId: u.organizationId } }))) throw new NotFoundException('Listing not found');
    const l = await this.prisma.comListing.update({ where: { id }, data: { isPublished: b.isPublished, pricePaise: b.pricePaise === undefined ? undefined : BigInt(b.pricePaise) } });
    await this.record(u, 'listing.updated', id);
    return l;
  }
  async removeListing(u: AuthUser, id: string) {
    const r = await this.prisma.comListing.deleteMany({ where: { id, organizationId: u.organizationId } });
    if (!r.count) throw new NotFoundException('Listing not found');
    await this.record(u, 'listing.deleted', id);
    return { deleted: true };
  }

  // ───────── public storefront ─────────
  private async openStore(slug: string) {
    const s = await this.prisma.comStore.findUnique({ where: { slug } });
    if (!s || !s.isOpen || !(await this.hasProduct(s.organizationId, 'commerce'))) throw new NotFoundException('This shop is not available');
    return s;
  }
  private async sellable(organizationId: string, storeId: string) {
    const listings = await this.prisma.comListing.findMany({ where: { storeId, isPublished: true }, orderBy: { title: 'asc' } });
    const products = await this.prisma.invProduct.findMany({ where: { id: { in: listings.map((l) => l.productId) }, organizationId, isActive: true, deletedAt: null } });
    return listings.flatMap((l) => { const p = products.find((x) => x.id === l.productId); return p ? [{ ...l, gstRate: p.gstRate, hsn: p.hsn }] : []; });
  }
  async shop(slug: string) {
    const s = await this.openStore(slug);
    const [items, org] = await Promise.all([this.sellable(s.organizationId, s.id), this.prisma.organization.findUnique({ where: { id: s.organizationId }, select: { name: true } })]);
    const levels = await this.prisma.invStockLevel.findMany({ where: { organizationId: s.organizationId, warehouseId: s.warehouseId, productId: { in: items.map((i) => i.productId) } } });
    // Availability only: quantities are not public.
    return { name: s.name, seller: org?.name, items: items.map((i) => ({ id: i.id, title: i.title, description: i.description, gstRate: i.gstRate, pricePaise: i.pricePaise, priceWithTaxPaise: computeTotals([{ description: i.title, quantity: 1, ratePaise: Number(i.pricePaise), gstRate: i.gstRate }], true).total, inStock: (levels.find((x) => x.productId === i.productId)?.qty ?? 0) > 0 })) };
  }
  /** Prices come from the listings, never from the shopper. */
  async placeOrder(slug: string, b: PlaceOrderDto) {
    const s = await this.openStore(slug);
    const again = await this.prisma.comOrder.findUnique({ where: { storeId_requestId: { storeId: s.id, requestId: b.requestId } } });
    if (again) return { code: again.code, token: again.publicToken, totalPaise: again.totalPaise };
    const email = b.email.toLowerCase();
    const [mine, all] = await Promise.all([this.prisma.comOrder.count({ where: { storeId: s.id, email, status: 'NEW' } }), this.prisma.comOrder.count({ where: { storeId: s.id, status: 'NEW' } })]);
    if (mine >= MAX_OPEN_PER_EMAIL || all >= MAX_OPEN_PER_STORE) throw new ConflictException('There are too many orders waiting to be processed. Please contact the shop.');
    const items = await this.sellable(s.organizationId, s.id);
    if (new Set(b.lines.map((l) => l.listingId)).size !== b.lines.length) throw new BadRequestException('Each item may appear once');
    const lines: StoredLine[] = b.lines.map((l) => {
      const item = items.find((i) => i.id === l.listingId);
      if (!item) throw new BadRequestException('An item is no longer available');
      return { listingId: item.id, productId: item.productId, title: item.title, quantity: l.quantity, ratePaise: Number(item.pricePaise), gstRate: item.gstRate };
    });
    const t = computeTotals(lines.map((l) => ({ description: l.title, quantity: l.quantity, ratePaise: l.ratePaise, gstRate: l.gstRate })), true);
    const order = await this.prisma.$transaction(async (tx) => {
      const o = await tx.comOrder.create({ data: {
        organizationId: s.organizationId, storeId: s.id, code: await nextCode(tx, s.organizationId, 'WEB'), requestId: b.requestId, publicToken: randomBytes(18).toString('base64url'),
        customerName: b.customerName, email, phone: b.phone, address: b.address, stateCode: b.stateCode, lines: lines as unknown as Prisma.InputJsonValue,
        subtotalPaise: t.subtotal, taxPaise: t.total - t.subtotal, totalPaise: t.total,
      } });
      await tx.outboxEvent.create({ data: { organizationId: s.organizationId, type: 'commerce.order.placed', payload: { orderId: o.id } } });
      return o;
    });
    await this.notices.notify(s.organizationId, await this.notices.usersWithPermission(s.organizationId, 'commerce.write'), { title: `New online order ${order.code}`, body: order.customerName, link: '/commerce/orders' });
    return { code: order.code, token: order.publicToken, totalPaise: order.totalPaise };
  }
  private async progress(o: { status: string; salesOrderId: string | null }) {
    if (o.status !== 'ACCEPTED') return o.status === 'NEW' ? 'RECEIVED' : 'DECLINED';
    const so = o.salesOrderId ? await this.prisma.invSalesOrder.findUnique({ where: { id: o.salesOrderId }, select: { status: true } }) : null;
    return ({ FULFILLED: 'SHIPPED', PARTIAL: 'PARTLY_SHIPPED', CANCELLED: 'CANCELLED' } as Record<string, string>)[so?.status ?? ''] ?? 'ACCEPTED';
  }
  /** The shopper's own view, by unguessable token. No address or contact details are echoed. */
  async track(token: string) {
    const o = await this.prisma.comOrder.findUnique({ where: { publicToken: token }, include: { store: true } });
    if (!o) throw new NotFoundException('Order not found');
    return { code: o.code, shop: o.store.name, progress: await this.progress(o), totalPaise: o.totalPaise, lines: (o.lines as unknown as StoredLine[]).map((l) => ({ title: l.title, quantity: l.quantity })) };
  }

  // ───────── staff: orders ─────────
  async orders(u: AuthUser) {
    const rows = await this.prisma.comOrder.findMany({ where: { organizationId: u.organizationId }, orderBy: { createdAt: 'desc' }, take: 200 });
    return Promise.all(rows.map(async ({ publicToken: _t, requestId: _r, ...o }) => ({ ...o, progress: await this.progress(o) })));
  }
  async decide(u: AuthUser, id: string, b: DecisionDto) {
    const o = await this.prisma.comOrder.findFirst({ where: { id, organizationId: u.organizationId }, include: { store: true } });
    if (!o) throw new NotFoundException('Order not found');
    if (b.action === 'reject') {
      if (!b.reason) throw new BadRequestException('A reason is required when rejecting');
      const n = await this.prisma.comOrder.updateMany({ where: { id, status: 'NEW' }, data: { status: 'REJECTED', rejectReason: b.reason, decidedById: u.id, decidedAt: new Date() } });
      if (!n.count) throw new ConflictException('This order has already been handled');
      await this.record(u, 'order.rejected', id);
      return { status: 'REJECTED' };
    }
    if (!(u.permissions.has('inventory.write') && (await this.access.productsFor(u.id, u.organizationId)).some((p) => p.key === 'inventory')))
      throw new ForbiddenException('Accepting creates a sales order, which needs Inventory write access');
    const books = await this.hasProduct(u.organizationId, 'books');
    const salesOrder = await this.prisma.$transaction(async (tx) => {
      const n = await tx.comOrder.updateMany({ where: { id, status: 'NEW' }, data: { status: 'ACCEPTED', decidedById: u.id, decidedAt: new Date() } });
      if (!n.count) throw new ConflictException('This order has already been handled');
      const customerId = await this.customer(tx, u.organizationId, o, books);
      const so = await tx.invSalesOrder.create({ data: {
        organizationId: u.organizationId, customerId, warehouseId: o.store.warehouseId, status: 'CONFIRMED',
        number: await this.stock.nextNumber(tx, u.organizationId, 'SO', 'SO'), notes: `Online order ${o.code}. Deliver to: ${o.address} (${o.phone})`,
        lines: { create: (o.lines as unknown as StoredLine[]).map((l) => ({ productId: l.productId, qty: l.quantity, unitPricePaise: BigInt(l.ratePaise) })) },
      } });
      await tx.comOrder.update({ where: { id }, data: { salesOrderId: so.id } });
      return so;
    });
    await this.record(u, 'order.accepted', id);
    return { status: 'ACCEPTED', salesOrderId: salesOrder.id, salesOrderNumber: salesOrder.number };
  }

  /**
   * One Inventory customer per email and state. When Books is on, its customer is linked up front with the
   * shopper's state, so the invoice drafted on shipment gets the right CGST/SGST or IGST split.
   */
  private async customer(tx: Prisma.TransactionClient, org: string, o: { customerName: string; email: string; phone: string; address: string; stateCode: string }, books: boolean) {
    const key = `com.customer:${o.stateCode}:${o.email}`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${org + key}))`;
    const link = await tx.integrationLink.findUnique({ where: { organizationId_key: { organizationId: org, key } } });
    if (link?.entityId && (await tx.invPartner.findFirst({ where: { id: link.entityId, organizationId: org, deletedAt: null } }))) return link.entityId;
    const partner = await tx.invPartner.create({ data: { organizationId: org, kind: 'CUSTOMER', name: o.customerName, email: o.email, phone: o.phone, address: o.address } });
    await tx.integrationLink.upsert({ where: { organizationId_key: { organizationId: org, key } }, create: { organizationId: org, key, entityType: 'InvPartner', entityId: partner.id }, update: { entityId: partner.id } });
    if (books) {
      const party = await tx.booksParty.create({ data: { organizationId: org, kind: 'CUSTOMER', name: o.customerName, email: o.email, phone: o.phone, address: o.address, stateCode: o.stateCode } });
      await tx.integrationLink.create({ data: { organizationId: org, key: `inv.partner:${partner.id}`, entityType: 'BooksParty', entityId: party.id } });
    }
    return partner.id;
  }
}

const R = RequirePermissions('commerce.read'), W = RequirePermissions('commerce.write'), A = RequirePermissions('commerce.admin');
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('commerce') @ApiBearerAuth() @RequireProduct('commerce')
@Controller('commerce')
export class CommerceController {
  constructor(private s: CommerceService) {}
  @Get('settings') @R settings(@CurrentUser() u: AuthUser) { return this.s.settings(u); }
  @Put('store') @A store(@CurrentUser() u: AuthUser, @Body() b: StoreDto) { return this.s.saveStore(u, b); }
  @Get('listings') @R listings(@CurrentUser() u: AuthUser) { return this.s.listings(u); }
  @Post('listings') @W add(@CurrentUser() u: AuthUser, @Body() b: ListingDto) { return this.s.addListing(u, b); }
  @Patch('listings/:id') @W patch(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: ListingPatchDto) { return this.s.patchListing(u, id, b); }
  @Delete('listings/:id') @W remove(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.removeListing(u, id); }
  @Get('orders') @R orders(@CurrentUser() u: AuthUser) { return this.s.orders(u); }
  @Post('orders/:id/decision') @W @HttpCode(200) decide(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: DecisionDto) { return this.s.decide(u, id, b); }
}

@ApiTags('shop (public)')
@Controller('public')
export class PublicShopController {
  constructor(private s: CommerceService) {}
  @Public() @Get('shop/:slug') shop(@Param('slug') slug: string) { return this.s.shop(slug); }
  @Public() @Throttle({ default: { limit: Number(process.env.AUTH_THROTTLE_LIMIT ?? 10), ttl: 60_000 } }) @Post('shop/:slug/orders') @HttpCode(200)
  place(@Param('slug') slug: string, @Body() b: PlaceOrderDto) { return this.s.placeOrder(slug, b); }
  @Public() @Get('orders/:token') track(@Param('token') token: string) { return this.s.track(token); }
}
