import { resumeClock } from './sla';
import { BadRequestException, Body, Controller, ForbiddenException, Get, HttpCode, Injectable, NotFoundException, Param, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsEmail, IsOptional, IsString, Length } from 'class-validator';
import { AuditService } from '../common/audit.service';
import { Public, RequirePermissions, RequireProduct } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { randomToken, sha256 } from '../common/crypto.util';
import { CurrentUser } from '../common/guards';
import { PrismaService } from '../prisma/prisma.service';
import { DeskService } from './desk.service';

export class WidgetDto { @IsBoolean() enabled: boolean; }
export class InboundMailDto {
  @IsEmail() from: string;
  @IsOptional() @IsString() @Length(1, 120) fromName?: string;
  @IsString() @Length(1, 300) subject: string;
  @IsString() @Length(1, 20000) text: string;
  @IsString() @Length(1, 300) messageId: string;
}
export class ChatStartDto {
  @IsString() @Length(2, 120) name: string;
  @IsEmail() email: string;
  @IsString() @Length(1, 2000) message: string;
}
export class ChatMessageDto { @IsString() @Length(1, 2000) message: string; }

/** Tickets from a mail provider's inbound webhook, and from an embeddable chat window. */
@Injectable()
export class DeskInboundService {
  constructor(private prisma: PrismaService, private desk: DeskService, private audit: AuditService) {}

  async channels(u: AuthUser) {
    const s = await this.prisma.deskSettings.findUnique({ where: { organizationId: u.organizationId } });
    return { inboundConfigured: !!s?.inboundKeyHash, widgetEnabled: !!s?.widgetEnabled, widgetKey: s?.widgetKey ?? null };
  }
  private save(org: string, data: { inboundKeyHash?: string; widgetKey?: string; widgetEnabled?: boolean }) {
    return this.prisma.deskSettings.upsert({ where: { organizationId: org }, create: { organizationId: org, businessDays: [1, 2, 3, 4, 5], ...data }, update: data });
  }
  /** Shown once; making a new one switches the old address off. */
  async newInboundKey(u: AuthUser) {
    const key = randomToken(32);
    await this.save(u.organizationId, { inboundKeyHash: sha256(key) });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'desk.inbound.key_created' });
    return { key, path: `/public/desk/inbound/${key}` };
  }
  async widget(u: AuthUser, enabled: boolean) {
    const s = await this.prisma.deskSettings.findUnique({ where: { organizationId: u.organizationId } });
    await this.save(u.organizationId, { widgetEnabled: enabled, widgetKey: s?.widgetKey ?? randomToken(18) });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'desk.widget.updated', metadata: { enabled } });
    return this.channels(u);
  }

  private async active(org: string) {
    if (!(await this.prisma.subscription.count({ where: { organizationId: org, status: 'ACTIVE', product: { key: 'desk' } } }))) throw new NotFoundException('Not available');
  }
  private async customerMessage(org: string, ticketId: string, name: string, body: string) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'tkt' + ticketId}))`;
      const t = await tx.deskTicket.findFirstOrThrow({ where: { id: ticketId, organizationId: org } });
      if (t.status === 'CLOSED') throw new ForbiddenException('This ticket is closed');
      await tx.deskMessage.create({ data: { organizationId: org, ticketId, kind: 'CUSTOMER', authorName: name, body } });
      if (t.status !== 'OPEN') await tx.deskTicket.update({ where: { id: ticketId }, data: { status: 'OPEN', resolvedAt: null, ...resumeClock(t), ...(t.status === 'RESOLVED' ? { reopenCount: { increment: 1 } } : {}) } });
    });
  }
  private open(org: string, channel: string, subject: string, body: string, name: string, email: string) {
    return this.prisma.$transaction(async (tx) => {
      const t = await this.desk.createFromFlow(tx, org, null, { subject: subject.slice(0, 200), description: body, priority: 'MEDIUM', requesterName: name, requesterEmail: email.toLowerCase() }, channel);
      await tx.deskMessage.create({ data: { organizationId: org, ticketId: t.id, kind: 'CUSTOMER', authorName: name, body } });
      await tx.outboxEvent.create({ data: { organizationId: org, type: 'desk.ticket.created', payload: { ticketId: t.id } } });
      return t;
    });
  }

  /** A reply carrying [TKT-00001] from the same address joins that ticket; anything else opens a new one. */
  async inbound(key: string, m: InboundMailDto) {
    const s = await this.prisma.deskSettings.findUnique({ where: { inboundKeyHash: sha256(key) } });
    if (!s) throw new NotFoundException('Not available');
    const org = s.organizationId; await this.active(org);
    const dedupe = `desk.mail:${sha256(m.messageId)}`;
    // Mail providers retry: the unique key makes a repeat of the same message a no-op.
    const claim = await this.prisma.integrationLink.createMany({ data: [{ organizationId: org, key: dedupe, entityType: 'desk_mail' }], skipDuplicates: true });
    if (!claim.count) return { duplicate: true };
    try {
      const from = m.from.toLowerCase(), name = m.fromName ?? from;
      const code = m.subject.match(/\[(TKT-\d+)\]/)?.[1];
      const t = code ? await this.prisma.deskTicket.findFirst({ where: { organizationId: org, code, requesterEmail: from, status: { not: 'CLOSED' } } }) : null;
      if (t) { await this.customerMessage(org, t.id, name, m.text.slice(0, 20000)); return { ticket: t.code, appended: true }; }
      const made = await this.open(org, 'EMAIL', m.subject, m.text, name, from);
      return { ticket: made.code, appended: false };
    } catch (e) {
      await this.prisma.integrationLink.deleteMany({ where: { organizationId: org, key: dedupe } });
      throw e;
    }
  }

  private async widgetOrg(key: string) {
    const s = await this.prisma.deskSettings.findUnique({ where: { widgetKey: key } });
    if (!s?.widgetEnabled) throw new NotFoundException('Chat is not available');
    await this.active(s.organizationId);
    return s.organizationId;
  }
  async widgetInfo(key: string) {
    const org = await this.widgetOrg(key);
    return { company: (await this.prisma.organization.findUnique({ where: { id: org }, select: { name: true } }))?.name };
  }
  async chatStart(key: string, b: ChatStartDto) {
    const org = await this.widgetOrg(key);
    const t = await this.open(org, 'CHAT', `Chat: ${b.message.replace(/\s+/g, ' ').slice(0, 80)}`, b.message, b.name, b.email);
    const token = randomToken(32);
    await this.prisma.deskChatSession.create({ data: { organizationId: org, ticketId: t.id, tokenHash: sha256(token) } });
    return { token };
  }
  private async session(token: string) {
    const s = await this.prisma.deskChatSession.findUnique({ where: { tokenHash: sha256(token) } });
    if (!s) throw new NotFoundException('This chat has ended');
    return s;
  }
  /** Internal notes are never included. */
  async chatView(token: string) {
    const s = await this.session(token);
    const t = await this.prisma.deskTicket.findUniqueOrThrow({ where: { id: s.ticketId } });
    const messages = await this.prisma.deskMessage.findMany({ where: { ticketId: s.ticketId, kind: { in: ['CUSTOMER', 'REPLY'] } }, orderBy: { createdAt: 'asc' } });
    return { code: t.code, closed: t.status === 'CLOSED', messages: messages.map((m) => ({ id: m.id, mine: m.kind === 'CUSTOMER', author: m.authorName, body: m.body, at: m.createdAt })) };
  }
  async chatSend(token: string, message: string) {
    const s = await this.session(token);
    if ((await this.prisma.deskMessage.count({ where: { ticketId: s.ticketId } })) >= 500) throw new BadRequestException('This conversation is too long; please start a new one');
    const t = await this.prisma.deskTicket.findUniqueOrThrow({ where: { id: s.ticketId } });
    await this.customerMessage(s.organizationId, s.ticketId, t.requesterName, message);
    return this.chatView(token);
  }
}

const A = RequirePermissions('desk.admin');
@ApiTags('desk') @ApiBearerAuth() @RequireProduct('desk')
@Controller('desk/channels')
export class DeskChannelsController {
  constructor(private s: DeskInboundService) {}
  @Get() @A get(@CurrentUser() u: AuthUser) { return this.s.channels(u); }
  @Post('inbound-key') @A key(@CurrentUser() u: AuthUser) { return this.s.newInboundKey(u); }
  @Put('widget') @A widget(@CurrentUser() u: AuthUser, @Body() b: WidgetDto) { return this.s.widget(u, b.enabled); }
}

const limit = (n: number) => Throttle({ default: { limit: Number(process.env.AUTH_THROTTLE_LIMIT ?? n), ttl: 60_000 } });
@ApiTags('desk (public)')
@Controller('public/desk')
export class PublicDeskController {
  constructor(private s: DeskInboundService) {}
  @Public() @limit(60) @Post('inbound/:key') @HttpCode(200) inbound(@Param('key') k: string, @Body() b: InboundMailDto) { return this.s.inbound(k, b); }
  @Public() @Get('widget/:key') info(@Param('key') k: string) { return this.s.widgetInfo(k); }
  @Public() @limit(5) @Post('widget/:key') start(@Param('key') k: string, @Body() b: ChatStartDto) { return this.s.chatStart(k, b); }
  @Public() @Get('chat/:token') view(@Param('token') t: string) { return this.s.chatView(t); }
  @Public() @limit(20) @Post('chat/:token') @HttpCode(200) send(@Param('token') t: string, @Body() b: ChatMessageDto) { return this.s.chatSend(t, b.message); }
}
