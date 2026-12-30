import { BadRequestException, Body, Controller, Delete, Get, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, Length } from 'class-validator';
import { createHmac, randomBytes, randomUUID } from 'crypto';
import { lookup } from 'dns/promises';
import * as http from 'http';
import * as https from 'https';
import { isIP } from 'net';
import { AuditService } from '../common/audit.service';
import { RequirePermissions } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { decrypt, encrypt } from '../common/crypto.util';
import { CurrentUser } from '../common/guards';
import { PrismaService } from '../prisma/prisma.service';
import { isPublicIp } from './net-guard';

/** Business events an outside system can subscribe to. These are the events the suite already writes to its outbox. */
export const WEBHOOK_EVENTS = [
  'crm.lead.created', 'crm.deal.won', 'desk.ticket.created', 'forms.submitted', 'sign.request.completed',
  'projects.time.billed', 'people.payroll.finalized', 'expense.claim.approved', 'inventory.so.shipped', 'inventory.value', 'ping',
] as const;
const MAX_TRIES = 6;
const MAX_ENDPOINTS = 20;
// Local receivers are only reachable when an operator opts in (development and tests); never set in production.
const allowPrivate = () => process.env.WEBHOOK_ALLOW_PRIVATE === 'true' && process.env.NODE_ENV !== 'production';

export class WebhookDto {
  @IsString() @Length(8, 500) url: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(WEBHOOK_EVENTS.length) @IsIn(WEBHOOK_EVENTS as unknown as string[], { each: true }) events: string[];
}
export class WebhookPatchDto {
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsArray() @ArrayMinSize(1) @IsIn(WEBHOOK_EVENTS as unknown as string[], { each: true }) events?: string[];
}

export const sign = (secret: string, timestamp: number, body: string) => createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');

/** Resolves the host once and returns that address, so the connection cannot be re-pointed afterwards (DNS rebinding). */
export async function checkTarget(raw: string): Promise<{ url: URL; address: string; family: number }> {
  let url: URL;
  try { url = new URL(raw); } catch { throw new BadRequestException('Enter a full URL, such as https://example.com/hooks'); }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && allowPrivate())) throw new BadRequestException('Webhook URLs must use https');
  if (url.username || url.password) throw new BadRequestException('Do not put credentials in the URL');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const found = isIP(host) ? [{ address: host, family: isIP(host) }] : await lookup(host, { all: true }).catch(() => []);
  if (!found.length) throw new BadRequestException('The host name could not be resolved');
  if (!allowPrivate() && found.some((a) => !isPublicIp(a.address))) throw new BadRequestException('Webhook URLs must point to a public internet address');
  return { url, address: found[0].address, family: found[0].family };
}

export function send(target: { url: URL; address: string; family: number }, headers: Record<string, string>, body: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const lib = target.url.protocol === 'https:' ? https : http;
    const req = lib.request(target.url, {
      method: 'POST', headers, timeout: 10_000,
      lookup: ((_h: string, opts: any, cb: any) => (opts?.all ? cb(null, [{ address: target.address, family: target.family }]) : cb(null, target.address, target.family))) as any,
    }, (res) => { res.resume(); resolve(res.statusCode ?? 0); }); // the body is discarded; redirects are not followed
    req.on('timeout', () => req.destroy(new Error('Timed out')));
    req.on('error', reject);
    req.end(body);
  });
}

@Injectable()
export class WebhookService implements OnModuleInit, OnModuleDestroy {
  private log = new Logger('Webhooks');
  private timer?: NodeJS.Timeout; private running = false;
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  onModuleInit() {
    const ms = Number(process.env.OUTBOX_POLL_MS ?? 2000);
    if (ms > 0) {
      this.timer = setInterval(() => { if (!this.running) { this.running = true; this.processPending().catch((e) => this.log.error(e)).finally(() => (this.running = false)); } }, Math.max(ms, 1000));
      this.timer.unref();
    }
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  private record(u: AuthUser, action: string, entityId: string, metadata?: any) { return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `webhook.${action}`, entity: 'webhook', entityId, metadata }); }
  private view(e: any) { return { id: e.id, url: e.url, events: e.events, active: e.active, createdAt: e.createdAt }; }
  private async own(u: AuthUser, id: string) {
    const e = await this.prisma.webhookEndpoint.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!e) throw new NotFoundException('Webhook not found');
    return e;
  }

  async list(u: AuthUser) {
    return { events: WEBHOOK_EVENTS.filter((e) => e !== 'ping'), items: (await this.prisma.webhookEndpoint.findMany({ where: { organizationId: u.organizationId }, orderBy: { createdAt: 'desc' } })).map((e) => this.view(e)) };
  }
  async create(u: AuthUser, b: WebhookDto) {
    await checkTarget(b.url);
    if ((await this.prisma.webhookEndpoint.count({ where: { organizationId: u.organizationId } })) >= MAX_ENDPOINTS) throw new BadRequestException(`At most ${MAX_ENDPOINTS} webhooks per organization`);
    const secret = `whsec_${randomBytes(32).toString('base64url')}`;
    const e = await this.prisma.webhookEndpoint.create({ data: { organizationId: u.organizationId, url: b.url, events: [...new Set(b.events)], secretEnc: encrypt(secret), createdById: u.id } });
    await this.record(u, 'created', e.id, { url: b.url });
    return { ...this.view(e), secret, note: 'Store this signing secret now; it cannot be shown again.' };
  }
  async patch(u: AuthUser, id: string, b: WebhookPatchDto) {
    await this.own(u, id);
    const e = await this.prisma.webhookEndpoint.update({ where: { id }, data: { active: b.active, events: b.events ? [...new Set(b.events)] : undefined } });
    await this.record(u, 'updated', id, { active: b.active });
    return this.view(e);
  }
  async remove(u: AuthUser, id: string) {
    await this.own(u, id);
    await this.prisma.webhookEndpoint.delete({ where: { id } });
    await this.record(u, 'deleted', id);
    return { deleted: true };
  }
  async deliveries(u: AuthUser, id: string) {
    await this.own(u, id);
    return { items: await this.prisma.webhookDelivery.findMany({ where: { endpointId: id }, orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, type: true, status: true, attempts: true, responseCode: true, lastError: true, createdAt: true, deliveredAt: true } }) };
  }
  async ping(u: AuthUser, id: string) {
    await this.own(u, id);
    await this.prisma.webhookDelivery.create({ data: { organizationId: u.organizationId, endpointId: id, eventId: randomUUID(), type: 'ping', payload: { message: 'Test delivery from Global Minds' } } });
    return { queued: true };
  }
  async redeliver(u: AuthUser, deliveryId: string) {
    const r = await this.prisma.webhookDelivery.updateMany({ where: { id: deliveryId, organizationId: u.organizationId, status: { not: 'PENDING' } }, data: { status: 'PENDING', attempts: 0, nextAttemptAt: new Date(), lastError: null } });
    if (!r.count) throw new NotFoundException('Delivery not found or already waiting');
    return { queued: true };
  }

  /** Called by the outbox dispatcher. Queues one delivery per subscribed endpoint; a replayed event adds nothing. */
  async enqueue(db: Prisma.TransactionClient, organizationId: string, type: string, eventId: string, payload: unknown) {
    const endpoints = await db.webhookEndpoint.findMany({ where: { organizationId, active: true, events: { has: type } }, select: { id: true } });
    if (!endpoints.length) return;
    await db.webhookDelivery.createMany({ data: endpoints.map((e) => ({ organizationId, endpointId: e.id, eventId, type, payload: (payload ?? {}) as Prisma.InputJsonValue })), skipDuplicates: true });
  }

  async processPending(limit = 20): Promise<number> {
    // Claiming pushes nextAttemptAt into the future, so a second server cannot send the same delivery meanwhile.
    const claimed = await this.prisma.$queryRaw<{ id: string }[]>`
      UPDATE webhook_deliveries SET "nextAttemptAt" = timezone('utc', now()) + interval '2 minutes' WHERE id IN (
        SELECT id FROM webhook_deliveries WHERE status = 'PENDING' AND "nextAttemptAt" <= timezone('utc', now()) ORDER BY "createdAt" LIMIT ${limit} FOR UPDATE SKIP LOCKED
      ) RETURNING id`;
    for (const c of claimed) await this.deliver(c.id);
    return claimed.length;
  }

  private async deliver(id: string) {
    const d = await this.prisma.webhookDelivery.findUnique({ where: { id }, include: { endpoint: true } });
    if (!d || d.status !== 'PENDING') return;
    if (!d.endpoint.active) { await this.prisma.webhookDelivery.update({ where: { id }, data: { status: 'FAILED', lastError: 'Webhook is switched off' } }); return; }
    const body = JSON.stringify({ id: d.eventId, type: d.type, createdAt: d.createdAt.toISOString(), data: d.payload });
    let code: number | null = null; let error: string | null = null;
    try {
      const target = await checkTarget(d.endpoint.url); // re-checked each time: DNS can change after registration
      const t = Math.floor(Date.now() / 1000);
      code = await send(target, {
        'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body)), 'user-agent': 'GlobalMinds-Webhooks/1.0',
        'x-gm-event': d.type, 'x-gm-delivery': d.id, 'x-gm-signature': `t=${t},v1=${sign(decrypt(d.endpoint.secretEnc), t, body)}`,
      }, body);
      if (code < 200 || code >= 300) error = `HTTP ${code}`;
    } catch (e: any) { error = String(e?.message ?? e).slice(0, 300); }
    const attempts = d.attempts + 1;
    await this.prisma.webhookDelivery.update({
      where: { id },
      data: error
        ? { attempts, responseCode: code, lastError: error, status: attempts >= MAX_TRIES ? 'FAILED' : 'PENDING', nextAttemptAt: new Date(Date.now() + Math.min(3600, 30 * 2 ** attempts) * 1000) }
        : { attempts, responseCode: code, lastError: null, status: 'DELIVERED', deliveredAt: new Date() },
    });
  }
}

@ApiTags('webhooks') @ApiBearerAuth() @RequirePermissions('admin.apikeys.manage')
@Controller('admin/webhooks')
export class WebhookController {
  constructor(private s: WebhookService) {}
  @Get() list(@CurrentUser() u: AuthUser) { return this.s.list(u); }
  @Post() create(@CurrentUser() u: AuthUser, @Body() b: WebhookDto) { return this.s.create(u, b); }
  @Patch(':id') patch(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() b: WebhookPatchDto) { return this.s.patch(u, id, b); }
  @Delete(':id') remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.remove(u, id); }
  @Get(':id/deliveries') deliveries(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.deliveries(u, id); }
  @Post(':id/ping') ping(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.ping(u, id); }
  @Post('deliveries/:id/redeliver') redeliver(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.redeliver(u, id); }
}
