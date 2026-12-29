import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, HttpException, HttpStatus, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { richHtml } from './rich';
import { applyRules } from './rules';
import { releaseObjects } from '../common/storage-refs';
import { attachment, MAX_UPLOAD_BYTES, StorageService, type UploadedBlob } from '../common/storage.service';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min } from 'class-validator';
import type { Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { MailService } from '../common/mail.service';
import { NotificationService } from '../common/notification.service';
import { CurrentUser } from '../common/guards';
import { RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';

const FOLDERS = ['INBOX', 'SENT', 'DRAFTS', 'ARCHIVE', 'TRASH'] as const;
const MAX_RECIPIENTS = 50;
const lower = Transform(({ value }) => (Array.isArray(value) ? [...new Set(value.map((v) => (typeof v === 'string' ? v.trim().toLowerCase() : v)))] : value));

export class ComposeDto {
  @IsOptional() @lower @IsArray() @ArrayMaxSize(MAX_RECIPIENTS) @IsEmail({}, { each: true }) to?: string[];
  @IsOptional() @lower @IsArray() @ArrayMaxSize(MAX_RECIPIENTS) @IsEmail({}, { each: true }) cc?: string[];
  @IsOptional() @lower @IsArray() @ArrayMaxSize(MAX_RECIPIENTS) @IsEmail({}, { each: true }) bcc?: string[];
  @IsString() @Length(0, 200) subject: string;
  @IsString() @Length(0, 100_000) body: string;
  /** The mailbox entry being replied to. */
  @IsOptional() @IsUUID() replyToId?: string;
}
export class EntryPatchDto {
  @IsOptional() @IsBoolean() isRead?: boolean;
  @IsOptional() @IsBoolean() isStarred?: boolean;
  @IsOptional() @IsIn(['INBOX', 'ARCHIVE', 'TRASH', 'SENT']) folder?: string;
}
export class LabelsDto { @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @Length(1, 30, { each: true }) labels: string[] }
export class SignatureDto { @IsString() @Length(0, 2000) text: string }
export class MailQuery {
  @IsOptional() @IsString() @Length(1, 30) label?: string;
  @IsOptional() @IsIn(FOLDERS as unknown as string[]) folder?: string;
  @IsOptional() @IsString() @Length(0, 80) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

/** Each person has their own mailbox; every query is scoped to the signed-in user, administrators included. */
@Injectable()
export class MailboxService {
  constructor(private prisma: PrismaService, private audit: AuditService, private mail: MailService, private notices: NotificationService, private storage: StorageService) {}

  private files(messageId: string) {
    return this.prisma.mailAttachment.findMany({ where: { messageId }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, sizeBytes: true, mimeType: true } });
  }
  private async draftOf(u: AuthUser, id: string) {
    const e = await this.entry(u, id);
    if (e.message.sentAt || e.message.senderId !== u.id) throw new ConflictException('Only an unsent draft can be changed');
    return e;
  }
  async attach(u: AuthUser, id: string, file?: UploadedBlob) {
    const e = await this.draftOf(u, id);
    const have = await this.files(e.messageId);
    if (have.length >= 10) throw new BadRequestException('At most 10 attachments');
    if (have.reduce((n, f) => n + f.sizeBytes, file?.size ?? 0) > MAX_UPLOAD_BYTES) throw new BadRequestException('Attachments are too large together');
    const s = await this.storage.put(u.organizationId, file);
    const a = await this.prisma.mailAttachment.create({ data: { organizationId: u.organizationId, messageId: e.messageId, name: s.name, mimeType: s.mimeType, sizeBytes: s.sizeBytes, storageKey: s.storageKey } });
    return { id: a.id, name: a.name, sizeBytes: a.sizeBytes };
  }
  async detach(u: AuthUser, id: string, attachmentId: string) {
    const e = await this.draftOf(u, id);
    const n = await this.prisma.mailAttachment.deleteMany({ where: { id: attachmentId, messageId: e.messageId } });
    if (!n.count) throw new NotFoundException('Attachment not found');
    return { deleted: true };
  }
  async attachmentFile(u: AuthUser, id: string, attachmentId: string) {
    const e = await this.entry(u, id);
    const a = await this.prisma.mailAttachment.findFirst({ where: { id: attachmentId, messageId: e.messageId } });
    if (!a) throw new NotFoundException('Attachment not found');
    return attachment(await this.storage.get(u.organizationId, a.storageKey), a.name, a.mimeType);
  }
  async labels(u: AuthUser, id: string, b: LabelsDto) {
    await this.entry(u, id);
    const labels = [...new Set(b.labels.map((l) => l.trim()).filter(Boolean))];
    await this.prisma.mailEntry.update({ where: { id }, data: { labels } });
    return { id, labels };
  }
  async setSignature(u: AuthUser, b: SignatureDto) {
    const key = { organizationId: u.organizationId, userId: u.id };
    await this.prisma.mailSignature.upsert({ where: { organizationId_userId: key }, create: { ...key, text: b.text }, update: { text: b.text } });
    return { signature: b.text };
  }

  private record(u: AuthUser, action: string, entityId: string) {
    return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `mail.${action}`, entity: 'mail', entityId });
  }
  private async entry(u: AuthUser, id: string) {
    const e = await this.prisma.mailEntry.findFirst({ where: { id, organizationId: u.organizationId, userId: u.id }, include: { message: true } });
    if (!e) throw new NotFoundException('Message not found');
    return e;
  }
  /** Active members of this organization who have the Mail product. */
  private async mailboxes(org: string, emails?: string[]) {
    return this.prisma.user.findMany({
      where: {
        deletedAt: null, ...(emails ? { email: { in: emails } } : {}),
        memberships: { some: { organizationId: org, status: 'ACTIVE' } },
        productAccess: { some: { organizationId: org, product: { key: 'mail' } } },
        userRoles: { some: { organizationId: org, role: { permissions: { some: { permission: { key: 'mail.read' } } } } } },
      },
      select: { id: true, email: true, fullName: true }, orderBy: { fullName: 'asc' }, take: 1000,
    });
  }

  async status(u: AuthUser) {
    const [unread, people] = await Promise.all([this.prisma.mailEntry.count({ where: { organizationId: u.organizationId, userId: u.id, folder: 'INBOX', isRead: false } }), this.mailboxes(u.organizationId)]);
    const [sig, labelled] = await Promise.all([
      this.prisma.mailSignature.findUnique({ where: { organizationId_userId: { organizationId: u.organizationId, userId: u.id } } }),
      this.prisma.mailEntry.findMany({ where: { organizationId: u.organizationId, userId: u.id, NOT: { labels: { isEmpty: true } } }, select: { labels: true } }),
    ]);
    return { signature: sig?.text ?? '', labels: [...new Set(labelled.flatMap((e) => e.labels))].sort(), externalDelivery: this.mail.delivers, unread, people: people.map((p) => ({ email: p.email, name: p.fullName })) };
  }

  async list(u: AuthUser, q: MailQuery) {
    const page = q.page ?? 1, pageSize = q.pageSize ?? 25;
    const where: Prisma.MailEntryWhereInput = { organizationId: u.organizationId, userId: u.id, ...(q.label ? { labels: { has: q.label } } : { folder: q.folder ?? 'INBOX' }),
      ...(q.q ? { message: { OR: [{ subject: { contains: q.q, mode: 'insensitive' } }, { body: { contains: q.q, mode: 'insensitive' } }] } } : {}) };
    const [total, rows] = await Promise.all([
      this.prisma.mailEntry.count({ where }),
      this.prisma.mailEntry.findMany({ where, include: { message: true }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }),
    ]);
    const senders = await this.prisma.user.findMany({ where: { id: { in: rows.map((r) => r.message.senderId) } }, select: { id: true, fullName: true } });
    return { total, page, pageSize, items: rows.map((r) => ({ id: r.id, labels: r.labels, folder: r.folder, isRead: r.isRead, isStarred: r.isStarred, subject: r.message.subject, from: senders.find((s) => s.id === r.message.senderId)?.fullName ?? 'Unknown', to: r.message.to, at: r.message.sentAt ?? r.message.updatedAt })) };
  }

  async get(u: AuthUser, id: string) {
    const e = await this.entry(u, id);
    const m = e.message;
    if (e.inbound && !e.isRead) await this.prisma.mailEntry.update({ where: { id }, data: { isRead: true } });
    const sender = await this.prisma.user.findUnique({ where: { id: m.senderId }, select: { fullName: true, email: true } });
    const own = m.senderId === u.id && !e.inbound;
    return {
      id: e.id, folder: e.folder, inbound: e.inbound, isRead: e.isRead || e.inbound, isStarred: e.isStarred,
      from: { name: sender?.fullName, email: sender?.email }, to: m.to, cc: m.cc, subject: m.subject, body: m.body, html: richHtml(m.body), at: m.sentAt ?? m.updatedAt, labels: e.labels, attachments: await this.files(m.id),
      ...(own ? { bcc: m.bcc, deliveries: await this.prisma.mailDelivery.findMany({ where: { messageId: m.id }, select: { email: true, status: true, error: true }, orderBy: { email: 'asc' } }) } : {}),
    };
  }

  private async thread(u: AuthUser, replyToId?: string) {
    return replyToId ? (await this.entry(u, replyToId)).message.threadId : randomUUID();
  }
  async saveDraft(u: AuthUser, b: ComposeDto, id?: string) {
    const data = { to: b.to ?? [], cc: b.cc ?? [], bcc: b.bcc ?? [], subject: b.subject, body: b.body };
    if (id) {
      const e = await this.entry(u, id);
      const n = await this.prisma.mailMessage.updateMany({ where: { id: e.messageId, senderId: u.id, sentAt: null }, data });
      if (!n.count) throw new ConflictException('That message has already been sent');
      return { id };
    }
    const threadId = await this.thread(u, b.replyToId);
    const m = await this.prisma.mailMessage.create({ data: { ...data, organizationId: u.organizationId, senderId: u.id, threadId, entries: { create: { organizationId: u.organizationId, userId: u.id, inbound: false, folder: 'DRAFTS', isRead: true } } }, include: { entries: true } });
    return { id: m.entries[0].id };
  }

  /** Sends a new message, or the draft `draftId`. Nothing is recorded as sent unless every address can be handled. */
  async send(u: AuthUser, b: ComposeDto, draftId?: string) {
    const to = b.to ?? [], cc = (b.cc ?? []).filter((a) => !to.includes(a)), bcc = (b.bcc ?? []).filter((a) => !to.includes(a) && !cc.includes(a));
    const all = [...to, ...cc, ...bcc];
    if (!all.length) throw new BadRequestException('Add at least one recipient');
    if (all.length > MAX_RECIPIENTS) throw new BadRequestException(`At most ${MAX_RECIPIENTS} recipients`);
    if (!b.subject.trim() && !b.body.trim()) throw new BadRequestException('The message is empty');
    // A shared address stands for its members.
    const groups = await this.prisma.mailGroup.findMany({ where: { organizationId: u.organizationId, address: { in: all } } });
    const direct = await this.mailboxes(u.organizationId, all);
    const viaGroup = groups.length ? (await this.mailboxes(u.organizationId)).filter((p) => groups.some((g) => g.memberIds.includes(p.id)) && !direct.some((d) => d.id === p.id)) : [];
    const inside = [...direct, ...viaGroup];
    const outside = all.filter((a) => !direct.some((p) => p.email === a) && !groups.some((g) => g.address === a));
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    if (outside.length) {
      if (!this.mail.delivers) throw new BadRequestException(`No mail server is configured, so these cannot be reached: ${outside.join(', ')}`);
      if (!me.emailVerifiedAt) throw new BadRequestException('Verify your email address before sending outside your organization');
      const today = new Date(); today.setUTCHours(0, 0, 0, 0);
      const used = await this.prisma.mailDelivery.count({ where: { organizationId: u.organizationId, createdAt: { gte: today }, message: { senderId: u.id } } });
      if (used + outside.length > Number(process.env.MAIL_DAILY_LIMIT ?? 200)) throw new HttpException('You have reached today’s limit for outside recipients', HttpStatus.TOO_MANY_REQUESTS);
    }
    const draft = draftId ? await this.entry(u, draftId) : null;
    const threadId = draft?.message.threadId ?? (await this.thread(u, b.replyToId));
    const data = { to, cc, bcc, subject: b.subject, body: b.body, sentAt: new Date() };

    const { entryId, messageId } = await this.prisma.$transaction(async (tx) => {
      let messageId: string, entryId: string;
      if (draft) {
        const n = await tx.mailMessage.updateMany({ where: { id: draft.messageId, senderId: u.id, sentAt: null }, data });
        if (!n.count) throw new ConflictException('That message has already been sent');
        await tx.mailEntry.update({ where: { id: draft.id }, data: { folder: 'SENT', createdAt: new Date() } });
        messageId = draft.messageId; entryId = draft.id;
      } else {
        const m = await tx.mailMessage.create({ data: { ...data, organizationId: u.organizationId, senderId: u.id, threadId, entries: { create: { organizationId: u.organizationId, userId: u.id, inbound: false, folder: 'SENT', isRead: true } } }, include: { entries: true } });
        messageId = m.id; entryId = m.entries[0].id;
      }
      if (inside.length) await tx.mailEntry.createMany({ data: inside.map((p) => ({ organizationId: u.organizationId, userId: p.id, messageId, inbound: true, folder: 'INBOX', labels: groups.filter((g) => g.memberIds.includes(p.id)).map((g) => g.name) })) });
      if (inside.length) await applyRules(tx, u.organizationId, messageId, { from: `${me.fullName} <${me.email}>`, subject: b.subject, body: b.body });
      if (outside.length) await tx.mailDelivery.createMany({ data: outside.map((email) => ({ organizationId: u.organizationId, messageId, email })) });
      return { entryId, messageId };
    });

    await this.record(u, 'message.sent', messageId);
    await this.notices.notify(u.organizationId, inside.filter((p) => p.id !== u.id).map((p) => p.id), { title: `New mail from ${me.fullName}`, body: b.subject || '(no subject)', link: '/mail' });
    return { id: entryId, delivered: inside.length, ...(await this.dispatch(u, messageId, { name: me.fullName, email: me.email })) };
  }

  /** One SMTP message per outside address, so Bcc stays private and one bad address does not stop the rest. */
  private async dispatch(u: AuthUser, messageId: string, sender: { name: string; email: string }) {
    const m = await this.prisma.mailMessage.findUniqueOrThrow({ where: { id: messageId }, include: { deliveries: true } });
    let external = 0; const failed: string[] = [];
    const stale = new Date(Date.now() - 10 * 60_000);
    const attachments = await Promise.all((await this.prisma.mailAttachment.findMany({ where: { messageId } }))
      .map(async (a) => ({ filename: a.name, contentType: a.mimeType, content: await this.storage.get(u.organizationId, a.storageKey) })));
    for (const d of m.deliveries) {
      // Claimed first, so two retries cannot send the same copy twice.
      const claim = await this.prisma.mailDelivery.updateMany({ where: { id: d.id, OR: [{ status: { in: ['PENDING', 'FAILED'] } }, { status: 'SENDING', attemptedAt: { lt: stale } }] }, data: { status: 'SENDING', attemptedAt: new Date() } });
      if (!claim.count) continue;
      try {
        await this.mail.deliver({ to: d.email, subject: m.subject, text: m.body, html: richHtml(m.body), attachments, sender, headers: { to: m.to, cc: m.cc } });
        await this.prisma.mailDelivery.update({ where: { id: d.id }, data: { status: 'SENT', error: null } });
        external++;
      } catch (e) {
        await this.prisma.mailDelivery.update({ where: { id: d.id }, data: { status: 'FAILED', error: (e as Error).message.slice(0, 300) } });
        failed.push(d.email);
      }
    }
    return { external, failed };
  }
  async retry(u: AuthUser, id: string) {
    const e = await this.entry(u, id);
    if (e.inbound || e.message.senderId !== u.id || !e.message.sentAt) throw new BadRequestException('Only your sent messages can be retried');
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id } });
    return this.dispatch(u, e.messageId, { name: me.fullName, email: me.email });
  }

  async patch(u: AuthUser, id: string, b: EntryPatchDto) {
    const e = await this.entry(u, id);
    if (b.folder) {
      if (!e.message.sentAt && b.folder !== 'TRASH') throw new BadRequestException('A draft can only be deleted');
      if (b.folder === 'SENT' && e.inbound) throw new BadRequestException('That message was received, not sent');
      if (b.folder === 'INBOX' && !e.inbound) throw new BadRequestException('That message was sent, not received');
    }
    await this.prisma.mailEntry.update({ where: { id }, data: b });
    return { id };
  }
  /** First to Trash; from Trash (or a draft) it is gone for this person. The message goes once nobody holds it. */
  async remove(u: AuthUser, id: string) {
    const e = await this.entry(u, id);
    if (e.folder !== 'TRASH' && e.folder !== 'DRAFTS') {
      await this.prisma.mailEntry.update({ where: { id }, data: { folder: 'TRASH' } });
      return { deleted: false };
    }
    let files: string[] = [];
    await this.prisma.$transaction(async (tx) => {
      await tx.mailEntry.delete({ where: { id } });
      files = (await tx.mailAttachment.findMany({ where: { messageId: e.messageId } })).map((a) => a.storageKey);
      if (!(await tx.mailMessage.deleteMany({ where: { id: e.messageId, entries: { none: {} } } })).count) files = [];
    });
    await releaseObjects(this.prisma, this.storage, u.organizationId, files);
    await this.record(u, 'message.deleted', e.messageId);
    return { deleted: true };
  }
}

const R = RequirePermissions('mail.read'), W = RequirePermissions('mail.write');
const Id = () => Param('id', ParseUUIDPipe);
const Limit = Throttle({ default: { limit: Number(process.env.AUTH_THROTTLE_LIMIT ?? 20), ttl: 60_000 } });

@ApiTags('mail') @ApiBearerAuth() @RequireProduct('mail')
@Controller('mail')
export class MailboxController {
  constructor(private s: MailboxService) {}
  @Get('status') @R status(@CurrentUser() u: AuthUser) { return this.s.status(u); }
  @Get('messages') @R list(@CurrentUser() u: AuthUser, @Query() q: MailQuery) { return this.s.list(u, q); }
  @Get('messages/:id') @R get(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.get(u, id); }
  @Patch('messages/:id') @R patch(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: EntryPatchDto) { return this.s.patch(u, id, b); }
  @Delete('messages/:id') @R remove(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.remove(u, id); }
  @Post('messages/:id/retry') @W @Limit @HttpCode(200) retry(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.retry(u, id); }
  @Put('signature') @W signature(@CurrentUser() u: AuthUser, @Body() b: SignatureDto) { return this.s.setSignature(u, b); }
  @Put('messages/:id/labels') @R labels(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: LabelsDto) { return this.s.labels(u, id, b); }
  @Get('messages/:id/attachments/:attachmentId') @R file(@CurrentUser() u: AuthUser, @Id() id: string, @Param('attachmentId', ParseUUIDPipe) a: string) { return this.s.attachmentFile(u, id, a); }
  @Post('drafts/:id/attachments') @W @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  attach(@CurrentUser() u: AuthUser, @Id() id: string, @UploadedFile() f?: UploadedBlob) { return this.s.attach(u, id, f); }
  @Delete('drafts/:id/attachments/:attachmentId') @W detach(@CurrentUser() u: AuthUser, @Id() id: string, @Param('attachmentId', ParseUUIDPipe) a: string) { return this.s.detach(u, id, a); }
  @Post('send') @W @Limit send(@CurrentUser() u: AuthUser, @Body() b: ComposeDto) { return this.s.send(u, b); }
  @Post('drafts') @W draft(@CurrentUser() u: AuthUser, @Body() b: ComposeDto) { return this.s.saveDraft(u, b); }
  @Put('drafts/:id') @W update(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: ComposeDto) { return this.s.saveDraft(u, b, id); }
  @Post('drafts/:id/send') @W @Limit @HttpCode(200) sendDraft(@CurrentUser() u: AuthUser, @Id() id: string, @Body() b: ComposeDto) { return this.s.send(u, b, id); }
}
