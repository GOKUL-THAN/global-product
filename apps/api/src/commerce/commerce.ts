import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Res, UploadedFile, UseInterceptors, Headers, UnauthorizedException } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { MAX_UPLOAD_BYTES, StorageService, type UploadedBlob } from '../common/storage.service';
import { MailService } from '../common/mail.service';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, Min, ValidateNested } from 'class-validator';
import type { Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { hashPassword, sha256, verifyPassword } from '../common/crypto.util';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { AccessService } from '../common/access.service';
import { NotificationService } from '../common/notification.service';
import { CurrentUser } from '../common/guards';
import { Public, RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { StockService } from '../inventory/stock.service';
import { indiaGst } from '../books/tax/engine';
import { primaryEntity, requireGst } from '../books/tax/entity';
import { nextCode } from '../common/sequence';

const MAX_OPEN_PER_EMAIL = 5, MAX_OPEN_PER_STORE = 500;
const CHECKOUT_HOLD_MS = 72 * 3600e3;

export class StoreDto {
  @Matches(/^[a-z0-9][a-z0-9-]{2,39}$/, { message: 'Address must be 3-40 lower-case letters, digits or -' }) slug: string;
  @IsString() @Length(2, 120) name: string;
  @IsUUID() warehouseId: string;
  @IsBoolean() isOpen: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000_00) shippingPaise?: number;
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000_000_00) freeShippingAbovePaise?: number;
  /** Refuse orders for more than is in stock and not already promised. */
  @IsOptional() @IsBoolean() requireStock?: boolean;
}
export class CouponDto {
  @Matches(/^[A-Z0-9_-]{2,30}$/, { message: 'code must be 2-30 capital letters, digits, - or _' }) code: string;
  @IsOptional() @IsInt() @Min(1) @Max(100) percent?: number;
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000_000_00) amountPaise?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000_000_00) minOrderPaise?: number;
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000) maxUses?: number;
}
export class ReturnDto { @IsString() @Length(5, 500) reason: string; }
export class ReturnDecisionDto { @IsIn(['approve', 'reject']) action: 'approve' | 'reject'; }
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
export class ShopperDto {
  @IsEmail() email: string;
  @IsString() @Length(8, 100) password: string;
  @IsOptional() @IsString() @Length(2, 120) name?: string;
}
export class ShopperForgotDto { @IsEmail() email: string }
export class ShopperResetDto {
  @IsString() @Length(10, 100) token: string;
  @IsString() @Length(8, 100) password: string;
}
export class ReviewDto {
  @IsUUID() listingId: string;
  @IsInt() @Min(1) @Max(5) rating: number;
  @IsOptional() @IsString() @Length(0, 1000) comment?: string;
}
export class ReviewDecisionDto { @IsIn(['APPROVED', 'REJECTED']) status: string }
export class PlaceOrderDto {
  /** From signing in at the shop, so the order shows under the shopper's account. */
  @IsOptional() @IsString() @Length(20, 100) shopperToken?: string;
  @IsUUID() requestId: string;
  @IsString() @Length(2, 120) customerName: string;
  @IsEmail() email: string;
  @Matches(/^[0-9+() -]{7,20}$/, { message: 'phone is not valid' }) phone: string;
  @IsString() @Length(10, 500) address: string;
  @Matches(/^(0[1-9]|[12][0-9]|3[0-8]|97)$/, { message: 'stateCode is not a GST state code' }) stateCode: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => OrderLineDto) lines: OrderLineDto[];
  @IsOptional() @IsString() @Length(2, 30) couponCode?: string;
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
    private notices: NotificationService, private stock: StockService, private storage: StorageService, private mail: MailService) {}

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
    await requireGst(this.prisma, u.organizationId, 'The online store');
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

  // ───────── images and coupons ─────────
  async setImage(u: AuthUser, id: string, file?: UploadedBlob) {
    const l = await this.prisma.comListing.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!l) throw new NotFoundException('Listing not found');
    const f = await this.storage.put(u.organizationId, file, { allow: ['image/png', 'image/jpeg'] });
    await this.prisma.comListing.update({ where: { id }, data: { imageKey: f.storageKey, imageType: f.mimeType } });
    await this.record(u, 'listing.image', id);
    return { hasImage: true };
  }
  async image(slug: string, listingId: string) {
    const s = await this.openStore(slug);
    const l = await this.prisma.comListing.findFirst({ where: { id: listingId, storeId: s.id, isPublished: true, imageKey: { not: null } } });
    if (!l) throw new NotFoundException('No image');
    return { content: await this.storage.get(s.organizationId, l.imageKey!), type: l.imageType! };
  }
  coupons(u: AuthUser) { return this.prisma.comCoupon.findMany({ where: { organizationId: u.organizationId }, orderBy: { code: 'asc' } }); }
  async addCoupon(u: AuthUser, b: CouponDto) {
    if (!b.percent === !b.amountPaise) throw new BadRequestException('Give either a percentage or an amount');
    if (await this.prisma.comCoupon.findUnique({ where: { organizationId_code: { organizationId: u.organizationId, code: b.code } } })) throw new ConflictException('That coupon code exists');
    const c = await this.prisma.comCoupon.create({ data: { organizationId: u.organizationId, code: b.code, percent: b.percent, amountPaise: b.amountPaise ? BigInt(b.amountPaise) : null, minOrderPaise: BigInt(b.minOrderPaise ?? 0), maxUses: b.maxUses } });
    await this.record(u, 'coupon.created', c.id);
    return c;
  }
  async removeCoupon(u: AuthUser, id: string) {
    const r = await this.prisma.comCoupon.updateMany({ where: { id, organizationId: u.organizationId }, data: { isActive: false } });
    if (!r.count) throw new NotFoundException('Coupon not found');
    return { deactivated: true };
  }
  /** Stock on hand minus what confirmed orders have not shipped, and what recent undecided web orders are holding. */
  private async available(org: string, warehouseId: string, productIds: string[]) {
    const [levels, promised, waiting] = await Promise.all([
      this.prisma.invStockLevel.findMany({ where: { organizationId: org, warehouseId, productId: { in: productIds } } }),
      this.prisma.invSalesLine.findMany({ where: { productId: { in: productIds }, order: { organizationId: org, warehouseId, status: { in: ['CONFIRMED', 'PARTIAL'] } } }, select: { productId: true, qty: true, fulfilledQty: true } }),
      // An order nobody has decided on stops holding stock after the hold window, so it cannot block the shop for ever.
      this.prisma.comOrder.findMany({ where: { organizationId: org, status: 'NEW', createdAt: { gt: new Date(Date.now() - CHECKOUT_HOLD_MS) }, store: { warehouseId } }, select: { lines: true } }),
    ]);
    const held = waiting.flatMap((o) => o.lines as unknown as StoredLine[]);
    return new Map(productIds.map((id) => [id, (levels.find((x) => x.productId === id)?.qty ?? 0) - promised.filter((x) => x.productId === id).reduce((n, x) => n + x.qty - x.fulfilledQty, 0) - held.filter((x) => x.productId === id).reduce((n, x) => n + x.quantity, 0)]));
  }

  // ───────── public storefront ─────────
  private async openStore(slug: string) {
    const s = await this.prisma.comStore.findUnique({ where: { slug } });
    if (!s || !s.isOpen || !(await this.hasProduct(s.organizationId, 'commerce'))) throw new NotFoundException('This shop is not available');
    // Prices and checkout work out GST only.
    if ((await primaryEntity(this.prisma, s.organizationId)).taxRegime !== 'IN_GST') throw new NotFoundException('This shop is not available');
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
    const free = await this.available(s.organizationId, s.warehouseId, items.map((i) => i.productId));
    const reviews = await this.prisma.comReview.findMany({ where: { storeId: s.id, status: 'APPROVED' }, orderBy: { createdAt: 'desc' }, take: 2000 });
    const reviewsOf = (listingId: string) => {
      const mine = reviews.filter((r) => r.listingId === listingId);
      return { rating: mine.length ? Math.round((mine.reduce((n, r) => n + r.rating, 0) / mine.length) * 10) / 10 : null, reviewCount: mine.length, reviews: mine.slice(0, 5).map((r) => ({ author: r.author, rating: r.rating, comment: r.comment })) };
    };
    // Availability only: quantities are not public.
    return { name: s.name, seller: org?.name, shippingPaise: s.shippingPaise, freeShippingAbovePaise: s.freeShippingAbovePaise, items: items.map((i) => ({ ...reviewsOf(i.id), id: i.id, title: i.title, description: i.description, gstRate: i.gstRate, pricePaise: i.pricePaise, priceWithTaxPaise: indiaGst.compute([{ description: i.title, quantity: 1, ratePaise: Number(i.pricePaise), gstRate: i.gstRate }], { sellerRegion: 'home', buyerRegion: 'home' }).total, inStock: (free.get(i.productId) ?? 0) > 0, hasImage: !!i.imageKey })) };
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
    const t = indiaGst.compute(lines.map((l) => ({ description: l.title, quantity: l.quantity, ratePaise: l.ratePaise, gstRate: l.gstRate })), { sellerRegion: 'home', buyerRegion: 'home' });
    if (s.requireStock) {
      const free = await this.available(s.organizationId, s.warehouseId, lines.map((l) => l.productId));
      const short = lines.find((l) => (free.get(l.productId) ?? 0) < l.quantity);
      if (short) throw new ConflictException(`Not enough stock of ${short.title}`);
    }
    const coupon = b.couponCode ? await this.prisma.comCoupon.findFirst({ where: { organizationId: s.organizationId, code: b.couponCode.toUpperCase(), isActive: true } }) : null;
    if (b.couponCode && (!coupon || (coupon.maxUses !== null && coupon.uses >= coupon.maxUses) || t.subtotal < coupon.minOrderPaise)) throw new BadRequestException('This discount code cannot be used on this order');
    // The discount comes off the pre-tax value, so GST is charged on what is actually paid for the goods.
    let discount = !coupon ? 0n : coupon.percent ? (t.subtotal * BigInt(coupon.percent)) / 100n : coupon.amountPaise!;
    if (discount > t.subtotal) discount = t.subtotal;
    const tax = t.subtotal ? ((t.total - t.subtotal) * (t.subtotal - discount)) / t.subtotal : 0n;
    const shipping = s.freeShippingAbovePaise !== null && t.subtotal - discount >= s.freeShippingAbovePaise ? 0n : s.shippingPaise;
    const total = t.subtotal - discount + tax + shipping;
    const shopper = b.shopperToken ? await this.shopper(s.id, b.shopperToken) : null;
    const order = await this.prisma.$transaction(async (tx) => {
      if (s.requireStock) {
        // Checked again under a lock, so two shoppers cannot both take the last unit.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'shop' + s.id}))`;
        const free = await this.available(s.organizationId, s.warehouseId, lines.map((l) => l.productId));
        const short = lines.find((l) => (free.get(l.productId) ?? 0) < l.quantity);
        if (short) throw new ConflictException(`Not enough stock of ${short.title}`);
      }
      if (coupon) {
        const used = await tx.comCoupon.updateMany({ where: { id: coupon.id, ...(coupon.maxUses !== null ? { uses: { lt: coupon.maxUses } } : {}) }, data: { uses: { increment: 1 } } });
        if (!used.count) throw new ConflictException('This discount code has been used up');
      }
      const o = await tx.comOrder.create({ data: {
        organizationId: s.organizationId, storeId: s.id, code: await nextCode(tx, s.organizationId, 'WEB'), requestId: b.requestId, publicToken: randomBytes(18).toString('base64url'),
        shopperId: shopper?.id, customerName: b.customerName, email, phone: b.phone, address: b.address, stateCode: b.stateCode, lines: lines as unknown as Prisma.InputJsonValue,
        subtotalPaise: t.subtotal, taxPaise: tax, shippingPaise: shipping, discountPaise: discount, couponCode: coupon?.code, totalPaise: total,
      } });
      await tx.outboxEvent.create({ data: { organizationId: s.organizationId, type: 'commerce.order.placed', payload: { orderId: o.id } } });
      return o;
    });
    await this.notices.notify(s.organizationId, await this.notices.usersWithPermission(s.organizationId, 'commerce.write'), { title: `New online order ${order.code}`, body: order.customerName, link: '/commerce/orders' });
    // Nothing the buyer typed goes into the mail, so the public form cannot be used to send arbitrary text.
    await this.mail.send({ to: email, subject: `Order ${order.code} received`, text: `We have received your order ${order.code} for Rs ${(Number(order.totalPaise) / 100).toFixed(2)}.\n\nTrack it here: ${process.env.WEB_ORIGIN?.split(',')[0] ?? 'http://localhost:3000'}/order/${order.publicToken}\n` }, { retry: true });
    return { code: order.code, token: order.publicToken, totalPaise: order.totalPaise };
  }
  /** Answers the same whether or not the account exists. */
  async forgotPassword(slug: string, email: string) {
    const s = await this.openStore(slug);
    const c = await this.prisma.comShopper.findUnique({ where: { storeId_email: { storeId: s.id, email: email.toLowerCase() } } });
    if (c) {
      const token = randomBytes(24).toString('base64url');
      await this.prisma.comShopper.update({ where: { id: c.id }, data: { resetHash: sha256(token), resetExpires: new Date(Date.now() + 3600e3) } });
      await this.mail.send({ to: c.email, subject: 'Reset your shop password', text: `Open this link within an hour to set a new password:\n\n${process.env.WEB_ORIGIN?.split(',')[0] ?? 'http://localhost:3000'}/shop/${slug}?reset=${token}\n\nIf you did not ask for this, ignore this mail.\n` });
    }
    return { sent: true };
  }
  /** The link works once, and signs out any session the old password opened. */
  async resetPassword(slug: string, token: string, password: string) {
    const s = await this.openStore(slug);
    const r = await this.prisma.comShopper.updateMany({ where: { storeId: s.id, resetHash: sha256(token), resetExpires: { gt: new Date() } }, data: { passwordHash: await hashPassword(password), resetHash: null, resetExpires: null, sessionHash: null, sessionExpires: null } });
    if (!r.count) throw new BadRequestException('This reset link has expired or was already used');
    return { reset: true };
  }
  /** Removes the shopper's account. Orders stay, detached, because they are business records. */
  async deleteAccount(slug: string, token: string) {
    const s = await this.openStore(slug);
    const c = await this.shopper(s.id, token);
    await this.prisma.$transaction([
      this.prisma.comOrder.updateMany({ where: { shopperId: c.id }, data: { shopperId: null } }),
      this.prisma.comShopper.delete({ where: { id: c.id } }),
    ]);
    return { deleted: true };
  }
  private async shopper(storeId: string, token: string) {
    const s = await this.prisma.comShopper.findFirst({ where: { storeId, sessionHash: sha256(token), sessionExpires: { gt: new Date() } } });
    if (!s) throw new UnauthorizedException('Please sign in again');
    return s;
  }
  private async session(id: string) {
    const token = randomBytes(24).toString('base64url');
    await this.prisma.comShopper.update({ where: { id }, data: { sessionHash: sha256(token), sessionExpires: new Date(Date.now() + 30 * 86400e3) } });
    return { token };
  }
  async register(slug: string, b: ShopperDto) {
    const s = await this.openStore(slug);
    const email = b.email.toLowerCase();
    if (await this.prisma.comShopper.findUnique({ where: { storeId_email: { storeId: s.id, email } } })) throw new ConflictException('There is already an account for this email. Sign in instead.');
    const c = await this.prisma.comShopper.create({ data: { organizationId: s.organizationId, storeId: s.id, email, name: b.name ?? email, passwordHash: await hashPassword(b.password) } });
    return this.session(c.id);
  }
  async login(slug: string, b: ShopperDto) {
    const s = await this.openStore(slug);
    const c = await this.prisma.comShopper.findUnique({ where: { storeId_email: { storeId: s.id, email: b.email.toLowerCase() } } });
    if (!c || !(await verifyPassword(c.passwordHash, b.password))) throw new UnauthorizedException('Invalid email or password');
    return this.session(c.id);
  }
  /** Only orders placed while signed in: an email address alone is not proof of who someone is. */
  async myOrders(slug: string, token: string) {
    const s = await this.openStore(slug);
    const c = await this.shopper(s.id, token);
    const rows = await this.prisma.comOrder.findMany({ where: { storeId: s.id, shopperId: c.id }, orderBy: { createdAt: 'desc' }, take: 100 });
    return { name: c.name, email: c.email, orders: await Promise.all(rows.map(async (o) => ({ code: o.code, token: o.publicToken, totalPaise: o.totalPaise, createdAt: o.createdAt, progress: await this.progress(o) }))) };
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
    return { code: o.code, shop: o.store.name, progress: await this.progress(o), totalPaise: o.totalPaise, shippingPaise: o.shippingPaise, discountPaise: o.discountPaise, returnStatus: o.returnStatus, lines: (o.lines as unknown as StoredLine[]).map((l) => ({ listingId: l.listingId, title: l.title, quantity: l.quantity })), reviewed: (await this.prisma.comReview.findMany({ where: { orderId: o.id }, select: { listingId: true } })).map((r) => r.listingId) };
  }

  /** Only someone holding the order link, after the goods were sent, once per item. */
  async addReview(token: string, b: ReviewDto) {
    const o = await this.prisma.comOrder.findUnique({ where: { publicToken: token } });
    if (!o) throw new NotFoundException('Order not found');
    if (!['SHIPPED', 'PARTLY_SHIPPED'].includes(await this.progress(o))) throw new ConflictException('You can review once the order has shipped');
    if (!(o.lines as unknown as StoredLine[]).some((l) => l.listingId === b.listingId)) throw new BadRequestException('That item is not part of this order');
    // First name only: the full name, email and address stay private.
    const author = o.customerName.trim().split(/\s+/)[0].slice(0, 40);
    const made = await this.prisma.comReview.createMany({ data: [{ organizationId: o.organizationId, storeId: o.storeId, listingId: b.listingId, orderId: o.id, rating: b.rating, comment: b.comment?.trim() ?? '', author }], skipDuplicates: true });
    if (!made.count) throw new ConflictException('You have already reviewed this item');
    await this.notices.notify(o.organizationId, await this.notices.usersWithPermission(o.organizationId, 'commerce.write'), { title: 'A product review is waiting', body: o.code, link: '/commerce/reviews' });
    return { status: 'PENDING' };
  }
  async reviews(u: AuthUser) {
    const rows = await this.prisma.comReview.findMany({ where: { organizationId: u.organizationId }, orderBy: { createdAt: 'desc' }, take: 200 });
    const listings = await this.prisma.comListing.findMany({ where: { id: { in: rows.map((r) => r.listingId) }, organizationId: u.organizationId }, select: { id: true, title: true } });
    return rows.map((r) => ({ ...r, title: listings.find((l) => l.id === r.listingId)?.title }));
  }
  async decideReview(u: AuthUser, id: string, status: string) {
    const r = await this.prisma.comReview.updateMany({ where: { id, organizationId: u.organizationId }, data: { status } });
    if (!r.count) throw new NotFoundException('Review not found');
    await this.record(u, `review.${status.toLowerCase()}`, id);
    return { status };
  }

  async requestReturn(token: string, b: ReturnDto) {
    const o = await this.prisma.comOrder.findUnique({ where: { publicToken: token } });
    if (!o) throw new NotFoundException('Order not found');
    if (!['SHIPPED', 'PARTLY_SHIPPED'].includes(await this.progress(o))) throw new ConflictException('A return can be requested once the order has shipped');
    const r = await this.prisma.comOrder.updateMany({ where: { id: o.id, returnStatus: null }, data: { returnStatus: 'REQUESTED', returnReason: b.reason } });
    if (!r.count) throw new ConflictException('A return was already requested for this order');
    await this.notices.notify(o.organizationId, await this.notices.usersWithPermission(o.organizationId, 'commerce.write'), { title: `Return requested for ${o.code}`, body: b.reason, link: '/commerce/orders' });
    return { returnStatus: 'REQUESTED' };
  }
  /** Approving records the decision; the goods are booked back through the sales order's return in Inventory. */
  async decideReturn(u: AuthUser, id: string, b: ReturnDecisionDto) {
    const status = b.action === 'approve' ? 'APPROVED' : 'REJECTED';
    const r = await this.prisma.comOrder.updateMany({ where: { id, organizationId: u.organizationId, returnStatus: 'REQUESTED' }, data: { returnStatus: status } });
    if (!r.count) throw new ConflictException('There is no open return request on this order');
    await this.record(u, `order.return_${status.toLowerCase()}`, id);
    return { returnStatus: status };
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
  @Post('listings/:id/image') @W @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  image(@CurrentUser() u: AuthUser, @Id() id: string, @UploadedFile() f?: UploadedBlob) { return this.s.setImage(u, id, f); }
  @Get('coupons') @R coupons(@CurrentUser() u: AuthUser) { return this.s.coupons(u); }
  @Post('coupons') @A addCoupon(@CurrentUser() u: AuthUser, @Body() b: CouponDto) { return this.s.addCoupon(u, b); }
  @Delete('coupons/:id') @A removeCoupon(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.removeCoupon(u, id); }
  @Post('orders/:id/return') @W @HttpCode(200) ret(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: ReturnDecisionDto) { return this.s.decideReturn(u, id, b); }
  @Get('reviews') @R reviews(@CurrentUser() u: AuthUser) { return this.s.reviews(u); }
  @Post('reviews/:id/decision') @W @HttpCode(200) decideReview(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() b: ReviewDecisionDto) { return this.s.decideReview(u, id, b.status); }
  @Get('orders') @R orders(@CurrentUser() u: AuthUser) { return this.s.orders(u); }
  @Post('orders/:id/decision') @W @HttpCode(200) decide(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: DecisionDto) { return this.s.decide(u, id, b); }
}

@ApiTags('shop (public)')
@Controller('public')
export class PublicShopController {
  constructor(private s: CommerceService) {}
  @Public() @Throttle({ default: { limit: Number(process.env.AUTH_THROTTLE_LIMIT ?? 10), ttl: 60_000 } }) @Post('shop/:slug/register') @HttpCode(200)
  register(@Param('slug') slug: string, @Body() b: ShopperDto) { return this.s.register(slug, b); }
  @Public() @Throttle({ default: { limit: Number(process.env.AUTH_THROTTLE_LIMIT ?? 10), ttl: 60_000 } }) @Post('shop/:slug/login') @HttpCode(200)
  login(@Param('slug') slug: string, @Body() b: ShopperDto) { return this.s.login(slug, b); }
  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('shop/:slug/delete-account') @HttpCode(200)
  erase(@Param('slug') slug: string, @Headers('x-shopper-token') token = '') { return this.s.deleteAccount(slug, token); }
  @Public() @Throttle({ default: { limit: Number(process.env.AUTH_THROTTLE_LIMIT ?? 10), ttl: 60_000 } }) @Post('shop/:slug/forgot') @HttpCode(200)
  forgot(@Param('slug') slug: string, @Body() b: ShopperForgotDto) { return this.s.forgotPassword(slug, b.email); }
  @Public() @Throttle({ default: { limit: Number(process.env.AUTH_THROTTLE_LIMIT ?? 10), ttl: 60_000 } }) @Post('shop/:slug/reset') @HttpCode(200)
  reset(@Param('slug') slug: string, @Body() b: ShopperResetDto) { return this.s.resetPassword(slug, b.token, b.password); }
  @Public() @Get('shop/:slug/my-orders') mine(@Param('slug') slug: string, @Headers('x-shopper-token') token = '') { return this.s.myOrders(slug, token); }
  @Public() @Get('shop/:slug') shop(@Param('slug') slug: string) { return this.s.shop(slug); }
  @Public() @Throttle({ default: { limit: Number(process.env.AUTH_THROTTLE_LIMIT ?? 10), ttl: 60_000 } }) @Post('shop/:slug/orders') @HttpCode(200)
  place(@Param('slug') slug: string, @Body() b: PlaceOrderDto) { return this.s.placeOrder(slug, b); }
  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('orders/:token/reviews') @HttpCode(200) review(@Param('token') token: string, @Body() b: ReviewDto) { return this.s.addReview(token, b); }
  @Public() @Get('orders/:token') track(@Param('token') token: string) { return this.s.track(token); }
  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('orders/:token/return') @HttpCode(200) askReturn(@Param('token') token: string, @Body() b: ReturnDto) { return this.s.requestReturn(token, b); }
  @Public() @Get('shop/:slug/images/:id') async img(@Param('slug') slug: string, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const i = await this.s.image(slug, id);
    // The web app is another origin; Helmet's default would block the picture.
    res.set({ 'Cross-Origin-Resource-Policy': 'cross-origin', 'Cache-Control': 'public, max-age=300' }).type(i.type).send(i.content);
  }
}
