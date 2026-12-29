import { BadRequestException, Body, ConflictException, Controller, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min } from 'class-validator';
import { AuditService } from '../common/audit.service';
import { Public, RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { randomToken, sha256 } from '../common/crypto.util';
import { loadEnv } from '../common/env';
import { CurrentUser } from '../common/guards';
import { MailService } from '../common/mail.service';
import { attachment, MAX_UPLOAD_BYTES, StorageService, type UploadedBlob } from '../common/storage.service';
import { PrismaService } from '../prisma/prisma.service';

export class DeskSettingsDto {
  @IsBoolean() autoAssign: boolean;
  @IsBoolean() csatEnabled: boolean;
  @IsBoolean() businessHoursOnly: boolean;
  @IsArray() @ArrayMaxSize(7) @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) businessDays: number[];
  @IsInt() @Min(0) @Max(1439) startMinute: number;
  @IsInt() @Min(1) @Max(1440) endMinute: number;
}
export class MergeDto { @IsUUID() intoId: string }
export class RatingDto {
  @IsInt() @Min(1) @Max(5) rating: number;
  @IsOptional() @IsString() @Length(0, 1000) comment?: string;
}
export const DESK_DEFAULTS = { autoAssign: false, csatEnabled: false, businessHoursOnly: false, businessDays: [1, 2, 3, 4, 5], startMinute: 9 * 60, endMinute: 18 * 60 };

/** Attachments, merging, desk settings and customer satisfaction ratings. */
@Injectable()
export class DeskExtrasService {
  constructor(private prisma: PrismaService, private audit: AuditService, private storage: StorageService, private mail: MailService) {}
  private log(u: AuthUser, action: string, entityId?: string, metadata?: any) { return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `desk.${action}`, entity: 'ticket', entityId, metadata }); }

  private async ticket(org: string, id: string) {
    const t = await this.prisma.deskTicket.findFirst({ where: { id, organizationId: org } });
    if (!t) throw new NotFoundException('Ticket not found');
    return t;
  }

  async settings(org: string) {
    const s = await this.prisma.deskSettings.findUnique({ where: { organizationId: org } });
    if (!s) return { ...DESK_DEFAULTS };
    const { organizationId, inboundKeyHash, widgetKey, widgetEnabled, ...rest } = s; return rest;
  }
  async saveSettings(u: AuthUser, b: DeskSettingsDto) {
    if (b.endMinute <= b.startMinute) throw new BadRequestException('Closing time must be after opening time');
    if (b.businessHoursOnly && !b.businessDays.length) throw new BadRequestException('Choose at least one working day');
    const data = { ...b, businessDays: [...new Set(b.businessDays)].sort() };
    await this.prisma.deskSettings.upsert({ where: { organizationId: u.organizationId }, create: { organizationId: u.organizationId, ...data }, update: data });
    await this.log(u, 'settings.updated');
    return this.settings(u.organizationId);
  }

  async attach(u: AuthUser, ticketId: string, file?: UploadedBlob) {
    const t = await this.ticket(u.organizationId, ticketId);
    if (t.status === 'CLOSED') throw new ConflictException('Ticket is closed');
    if ((await this.prisma.deskAttachment.count({ where: { ticketId } })) >= 20) throw new BadRequestException('A ticket can hold at most 20 attachments');
    const f = await this.storage.put(u.organizationId, file);
    const a = await this.prisma.deskAttachment.create({ data: { organizationId: u.organizationId, ticketId, storageKey: f.storageKey, name: f.name, mimeType: f.mimeType, sizeBytes: f.sizeBytes, uploadedById: u.id } });
    await this.log(u, 'attachment.added', ticketId, { name: f.name });
    return { id: a.id, name: a.name, mimeType: a.mimeType, sizeBytes: a.sizeBytes, createdAt: a.createdAt };
  }
  async attachments(u: AuthUser, ticketId: string) {
    await this.ticket(u.organizationId, ticketId);
    return { items: await this.prisma.deskAttachment.findMany({ where: { ticketId }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, mimeType: true, sizeBytes: true, createdAt: true } }) };
  }
  async download(u: AuthUser, id: string) {
    const a = await this.prisma.deskAttachment.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!a) throw new NotFoundException('Attachment not found');
    return attachment(await this.storage.get(u.organizationId, a.storageKey), a.name, a.mimeType);
  }

  /** Closes a duplicate and points it at the ticket that carries on. Messages are immutable, so both get a note instead. */
  async merge(u: AuthUser, sourceId: string, b: MergeDto) {
    if (sourceId === b.intoId) throw new BadRequestException('Choose a different ticket to merge into');
    const author = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id }, select: { fullName: true } });
    await this.prisma.$transaction(async (tx) => {
      for (const id of [sourceId, b.intoId].sort()) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'tkt' + id}))`;
      const find = (id: string) => tx.deskTicket.findFirst({ where: { id, organizationId: u.organizationId } });
      const source = await find(sourceId), target = await find(b.intoId);
      if (!source || !target) throw new NotFoundException('Ticket not found');
      if (source.status === 'CLOSED' || target.status === 'CLOSED') throw new ConflictException('Closed tickets cannot be merged');
      if (source.requesterEmail !== target.requesterEmail) throw new BadRequestException('Only tickets from the same requester can be merged');
      const note = (ticketId: string, body: string) => tx.deskMessage.create({ data: { organizationId: u.organizationId, ticketId, kind: 'NOTE', authorId: u.id, authorName: author.fullName, body } });
      await note(source.id, `Merged into ${target.code}.`);
      await note(target.id, `${source.code} "${source.subject}" was merged into this ticket.${source.description ? `\n\n${source.description}` : ''}`);
      const now = new Date();
      await tx.deskTicket.update({ where: { id: source.id }, data: { status: 'CLOSED', resolvedAt: source.resolvedAt ?? now, closedAt: now, mergedIntoId: target.id } });
    });
    await this.log(u, 'ticket.merged', sourceId, { into: b.intoId });
    return { merged: true, intoId: b.intoId };
  }

  /** Emails a one-off rating link when a ticket has just been resolved. Safe to call after any status change. */
  async inviteRating(org: string, ticketId: string) {
    if (!(await this.settings(org)).csatEnabled) return;
    const t = await this.ticket(org, ticketId);
    if (t.status !== 'RESOLVED') return;
    const token = randomToken(32);
    const made = await this.prisma.deskCsat.createMany({ data: [{ organizationId: org, ticketId, tokenHash: sha256(token) }], skipDuplicates: true });
    if (!made.count) return; // one rating request per ticket
    await this.mail.send({ organizationId: org, to: t.requesterEmail, subject: `[${t.code}] How did we do?`, text: `Your request "${t.subject}" was marked resolved. Please rate our help from 1 to 5:\n${loadEnv().webOrigin}/rate/${token}` });
  }
  private async byToken(token: string) {
    const c = token.length <= 100 ? await this.prisma.deskCsat.findUnique({ where: { tokenHash: sha256(token) } }) : null;
    if (!c) throw new NotFoundException('This rating link is not valid');
    return c;
  }
  async ratingView(token: string) {
    const c = await this.byToken(token);
    const [t, org] = await Promise.all([this.ticket(c.organizationId, c.ticketId), this.prisma.organization.findUniqueOrThrow({ where: { id: c.organizationId }, select: { name: true } })]);
    return { from: org.name, code: t.code, subject: t.subject, rated: c.rating !== null };
  }
  async rate(token: string, b: RatingDto) {
    const c = await this.byToken(token);
    const r = await this.prisma.deskCsat.updateMany({ where: { id: c.id, rating: null }, data: { rating: b.rating, comment: b.comment || null, ratedAt: new Date() } });
    if (!r.count) throw new ConflictException('You have already rated this ticket');
    return { received: true };
  }
  async csatReport(u: AuthUser) {
    const rows = await this.prisma.deskCsat.findMany({ where: { organizationId: u.organizationId }, orderBy: { createdAt: 'desc' }, take: 500 });
    const rated = rows.filter((r) => r.rating !== null);
    const tickets = await this.prisma.deskTicket.findMany({ where: { id: { in: rated.slice(0, 50).map((r) => r.ticketId) } }, select: { id: true, code: true, subject: true } });
    return {
      sent: rows.length, answered: rated.length,
      average: rated.length ? Math.round((rated.reduce((s, r) => s + r.rating!, 0) / rated.length) * 10) / 10 : null,
      satisfiedPct: rated.length ? Math.round((rated.filter((r) => r.rating! >= 4).length / rated.length) * 100) : null,
      recent: rated.slice(0, 50).map((r) => ({ ticketId: r.ticketId, code: tickets.find((t) => t.id === r.ticketId)?.code, subject: tickets.find((t) => t.id === r.ticketId)?.subject, rating: r.rating, comment: r.comment, ratedAt: r.ratedAt })),
    };
  }
}

const R = RequirePermissions('desk.read'), W = RequirePermissions('desk.write'), A = RequirePermissions('desk.admin');
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('desk') @ApiBearerAuth() @RequireProduct('desk')
@Controller('desk')
export class DeskExtrasController {
  constructor(private s: DeskExtrasService) {}
  @Get('settings') @R settings(@CurrentUser() u: AuthUser) { return this.s.settings(u.organizationId); }
  @Put('settings') @A save(@CurrentUser() u: AuthUser, @Body() b: DeskSettingsDto) { return this.s.saveSettings(u, b); }
  @Get('reports/csat') @R csat(@CurrentUser() u: AuthUser) { return this.s.csatReport(u); }
  @Post('tickets/:id/attachments') @W @ApiConsumes('multipart/form-data') @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  attach(@CurrentUser() u: AuthUser, @Id() id: string, @UploadedFile() f?: UploadedBlob) { return this.s.attach(u, id, f); }
  @Get('tickets/:id/attachments') @R list(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.attachments(u, id); }
  @Get('attachments/:id') @R download(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.download(u, id); }
  @Post('tickets/:id/merge') @W @HttpCode(200) merge(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: MergeDto) { return this.s.merge(u, id, b); }
}

@ApiTags('public')
@Controller('public/csat')
export class PublicCsatController {
  constructor(private s: DeskExtrasService) {}
  @Public() @Get(':token') view(@Param('token') t: string) { return this.s.ratingView(t); }
  @Public() @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post(':token') @HttpCode(200) rate(@Param('token') t: string, @Body() b: RatingDto) { return this.s.rate(t, b); }
}
