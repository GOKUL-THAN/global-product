import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { AccessService } from '../common/access.service';
import { AuditService } from '../common/audit.service';
import { Public, RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { randomToken, sha256 } from '../common/crypto.util';
import { loadEnv } from '../common/env';
import { CurrentUser } from '../common/guards';
import { NotificationService } from '../common/notification.service';
import { CrmQuotesService } from '../crm/quotes.service';
import { PrismaService } from '../prisma/prisma.service';
import { WorkDriveService } from '../workdrive/workdrive.service';

export class LinkDto { @IsOptional() @IsInt() @Min(1) @Max(90) days?: number }
export class QuoteAnswerDto {
  @IsString() @Length(2, 120) name: string;
  @IsOptional() @IsString() @Length(0, 300) note?: string;
}

/**
 * Links that let someone without an account see one quote or one file. The token is shown once and stored hashed.
 * A link acts for the person who made it, so it stops working as soon as that person loses access.
 */
@Injectable()
export class ShareLinkService {
  constructor(private prisma: PrismaService, private access: AccessService, private audit: AuditService, private notices: NotificationService, private quotes: CrmQuotesService, private drive: WorkDriveService) {}

  private async actingAs(organizationId: string, userId: string | null, product: string, permission: string): Promise<AuthUser> {
    const m = userId ? await this.prisma.organizationUser.findUnique({ where: { organizationId_userId: { organizationId, userId } }, include: { user: true } }) : null;
    if (m?.status === 'ACTIVE' && !m.user.deletedAt) {
      const permissions = await this.access.permissionsFor(m.userId, organizationId);
      if (permissions.has(permission) && (await this.access.productsFor(m.userId, organizationId)).some((p) => p.key === product))
        return { id: m.userId, email: m.user.email, isSuperAdmin: false, organizationId, sessionId: '', permissions };
    }
    throw new NotFoundException('This link is no longer valid');
  }

  private async issue(u: AuthUser, kind: 'QUOTE' | 'FILE', targetId: string, expiresAt: Date) {
    const token = randomToken(32);
    const link = await this.prisma.shareLink.create({ data: { organizationId: u.organizationId, kind, targetId, tokenHash: sha256(token), expiresAt, createdById: u.id } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `share_link.created`, entity: kind.toLowerCase(), entityId: targetId });
    return { id: link.id, expiresAt, url: `${loadEnv().webOrigin}/${kind === 'QUOTE' ? 'quote' : 'file'}/${token}` };
  }
  private async resolve(token: string, kind: 'QUOTE' | 'FILE') {
    const l = token.length <= 100 ? await this.prisma.shareLink.findUnique({ where: { tokenHash: sha256(token) } }) : null;
    if (!l || l.kind !== kind || l.revokedAt || l.expiresAt < new Date()) throw new NotFoundException('This link is no longer valid');
    return l;
  }

  // ───── quotes ─────
  async shareQuote(u: AuthUser, id: string) {
    const q = await this.quotes.get(u, id);
    if (q.status !== 'SENT' || q.expired) throw new BadRequestException('Mark the quote as sent (and keep it in date) before sharing it');
    await this.prisma.shareLink.updateMany({ where: { organizationId: u.organizationId, kind: 'QUOTE', targetId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    return this.issue(u, 'QUOTE', id, new Date(`${q.validUntil}T23:59:59.999Z`));
  }
  private async quoteFor(token: string) {
    const l = await this.resolve(token, 'QUOTE');
    const u = await this.actingAs(l.organizationId, l.createdById, 'crm', 'crm.write');
    return { l, u, q: await this.quotes.get(u, l.targetId) };
  }
  async quoteView(token: string) {
    const { u, q } = await this.quoteFor(token);
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: u.organizationId }, select: { name: true, gstin: true } });
    // Only what the customer is meant to see: no deal name, internal ids or decision history.
    const { number, currency, title, status, expired, validUntil, notes, subtotalPaise, cgstPaise, sgstPaise, igstPaise, totalPaise } = q;
    return { from: org.name, gstin: org.gstin, number, currency, title, status, expired, validUntil, notes, subtotalPaise, cgstPaise, sgstPaise, igstPaise, totalPaise,
      lines: q.lines!.map((x: any) => ({ description: x.description, hsn: x.hsn, quantity: x.quantity, ratePaise: x.ratePaise, gstRate: x.gstRate, taxablePaise: x.taxablePaise })) };
  }
  async answerQuote(token: string, accept: boolean, b: QuoteAnswerDto) {
    const { l, u, q } = await this.quoteFor(token);
    const note = `${accept ? 'Accepted' : 'Declined'} online by ${b.name}${b.note ? `: ${b.note}` : ''}`.slice(0, 300);
    if (accept) await this.quotes.accept(u, l.targetId, { note });
    else await this.quotes.reject(u, l.targetId, { note });
    await this.notices.notify(u.organizationId, [u.id], { title: `Quote ${q.number} ${accept ? 'accepted' : 'declined'} online`, body: note, link: `/crm/quotes/${l.targetId}` });
    return { received: true, status: accept ? 'ACCEPTED' : 'REJECTED' };
  }

  // ───── files ─────
  async shareFile(u: AuthUser, id: string, b: LinkDto) {
    const f = await this.drive.getFile(u, id);
    if (f.access < 3) throw new ForbiddenException('Only someone who manages the file can create a public link');
    return this.issue(u, 'FILE', id, new Date(Date.now() + (b.days ?? 7) * 86400e3));
  }
  async fileLinks(u: AuthUser, id: string) {
    const f = await this.drive.getFile(u, id);
    if (f.access < 3) throw new ForbiddenException('Only someone who manages the file can see its links');
    return { items: await this.prisma.shareLink.findMany({ where: { organizationId: u.organizationId, kind: 'FILE', targetId: id, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' }, select: { id: true, expiresAt: true, createdAt: true } }) };
  }
  async revoke(u: AuthUser, linkId: string) {
    const l = await this.prisma.shareLink.findFirst({ where: { id: linkId, organizationId: u.organizationId, kind: 'FILE', revokedAt: null } });
    if (!l) throw new NotFoundException('Link not found');
    if ((await this.drive.getFile(u, l.targetId)).access < 3) throw new ForbiddenException('Only someone who manages the file can remove its links');
    await this.prisma.shareLink.update({ where: { id: linkId }, data: { revokedAt: new Date() } });
    return { revoked: true };
  }
  private async fileForToken(token: string) {
    const l = await this.resolve(token, 'FILE');
    const u = await this.actingAs(l.organizationId, l.createdById, 'workdrive', 'workdrive.read');
    const f = await this.drive.getFile(u, l.targetId).catch(() => { throw new NotFoundException('This link is no longer valid'); });
    if (f.access < 3) throw new NotFoundException('This link is no longer valid');
    return { l, u, f };
  }
  async fileView(token: string) {
    const { l, u, f } = await this.fileForToken(token);
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: u.organizationId }, select: { name: true } });
    return { from: org.name, name: f.name, sizeBytes: f.sizeBytes, expiresAt: l.expiresAt };
  }
  async fileDownload(token: string) {
    const { u, f } = await this.fileForToken(token);
    return this.drive.download(u, f.id);
  }
}

const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('crm') @ApiBearerAuth() @RequireProduct('crm')
@Controller('crm')
export class QuoteLinkController {
  constructor(private s: ShareLinkService) {}
  @Post('quotes/:id/share') @RequirePermissions('crm.write') share(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.shareQuote(u, id); }
}

@ApiTags('workdrive') @ApiBearerAuth() @RequireProduct('workdrive')
@Controller('workdrive')
export class FileLinkController {
  constructor(private s: ShareLinkService) {}
  @Post('files/:id/links') @RequirePermissions('workdrive.write') create(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: LinkDto) { return this.s.shareFile(u, id, b); }
  @Get('files/:id/links') @RequirePermissions('workdrive.write') list(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.fileLinks(u, id); }
  @Delete('links/:id') @RequirePermissions('workdrive.write') revoke(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.revoke(u, id); }
}

@ApiTags('public') @Throttle({ default: { limit: 30, ttl: 60_000 } })
@Controller('public')
export class PublicLinkController {
  constructor(private s: ShareLinkService) {}
  @Public() @Get('quotes/:token') quote(@Param('token') t: string) { return this.s.quoteView(t); }
  @Public() @Post('quotes/:token/accept') @HttpCode(200) accept(@Param('token') t: string, @Body() b: QuoteAnswerDto) { return this.s.answerQuote(t, true, b); }
  @Public() @Post('quotes/:token/decline') @HttpCode(200) decline(@Param('token') t: string, @Body() b: QuoteAnswerDto) { return this.s.answerQuote(t, false, b); }
  @Public() @Get('files/:token') file(@Param('token') t: string) { return this.s.fileView(t); }
  @Public() @Get('files/:token/download') download(@Param('token') t: string) { return this.s.fileDownload(t); }
}
