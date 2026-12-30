import { Controller, Get, Injectable, NotFoundException, Param, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createHmac, timingSafeEqual } from 'crypto';
import type { Response } from 'express';
import { Public } from '../common/auth.types';
import { PrismaService } from '../prisma/prisma.service';

/** Where recipients' mail programs reach this API. */
const apiOrigin = () => (process.env.API_PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 4000}`).replace(/\/$/, '');
const sign = (value: string) => createHmac('sha256', `tracking:${process.env.JWT_ACCESS_SECRET}`).update(value).digest('base64url').slice(0, 32);
const verify = (value: string, mac: string) => { const a = Buffer.from(sign(value)), b = Buffer.from(mac ?? ''); return a.length === b.length && timingSafeEqual(a, b); };
export const openUrl = (sendId: string) => `${apiOrigin()}/public/t/o/${sendId}.${sign(sendId)}`;
/** The destination is part of the signature, so the link cannot be turned into a redirect to somewhere else. */
export const clickUrl = (sendId: string, to: string) => `${apiOrigin()}/public/t/c/${sendId}.${sign(`${sendId}|${to}`)}?u=${encodeURIComponent(to)}`;
/** Rewrites web links and adds the open pixel and unsubscribe line. */
export function trackedHtml(html: string, sendId: string, unsubscribe: string) {
  const linked = html.replace(/href\s*=\s*"(https?:\/\/[^"]+)"/gi, (_, to) => `href="${clickUrl(sendId, to.replace(/&amp;/g, '&'))}"`);
  return `${linked}<p style="font-size:12px;color:#666"><a href="${unsubscribe}">Unsubscribe</a></p><img src="${openUrl(sendId)}" width="1" height="1" alt="">`;
}

const PIXEL = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

@Injectable()
export class TrackingService {
  constructor(private prisma: PrismaService) {}
  /** Counts each recipient once per campaign for opens and once for clicks. */
  async record(sendId: string, type: 'OPENED' | 'CLICKED') {
    const send = await this.prisma.campaignSend.findUnique({ where: { id: sendId } });
    if (!send) return;
    const column = type === 'OPENED' ? 'openedAt' : 'clickedAt';
    const first = await this.prisma.campaignSend.updateMany({ where: { id: sendId, [column]: null }, data: { [column]: new Date() } });
    if (!first.count) return;
    await this.prisma.campaignEvent.create({ data: { organizationId: send.organizationId, campaignId: send.campaignId, contactId: send.contactId, sendId, type } });
    await this.prisma.campaignCampaign.update({ where: { id: send.campaignId }, data: type === 'OPENED' ? { openCount: { increment: 1 } } : { clickCount: { increment: 1 } } });
    if (type === 'CLICKED') await this.record(sendId, 'OPENED');
  }
}

@ApiTags('tracking (public)')
@Controller('public/t')
export class TrackingController {
  constructor(private s: TrackingService) {}
  @Public() @Get('o/:token')
  async open(@Param('token') token: string, @Res() res: Response) {
    const [id, mac] = token.split('.');
    if (/^[0-9a-f-]{36}$/i.test(id) && verify(id, mac)) await this.s.record(id, 'OPENED');
    res.set('Cache-Control', 'no-store').type('image/gif').send(PIXEL);
  }
  @Public() @Get('c/:token')
  async click(@Param('token') token: string, @Query('u') to: string, @Res() res: Response) {
    const [id, mac] = token.split('.');
    if (!/^[0-9a-f-]{36}$/i.test(id) || typeof to !== 'string' || !/^https?:\/\//i.test(to) || !verify(`${id}|${to}`, mac)) throw new NotFoundException('This link is not valid');
    await this.s.record(id, 'CLICKED');
    res.redirect(302, to);
  }
}
