import { Controller, Get, HttpCode, Injectable, NotFoundException, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createHmac, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { Public } from '../common/auth.types';
import { loadEnv } from '../common/env';

const sign = (contactId: string) => createHmac('sha256', `unsubscribe:${process.env.JWT_ACCESS_SECRET}`).update(contactId).digest('base64url');
/** A link that opts out one contact and nothing else; it cannot be made up for someone else. */
export const unsubscribeUrl = (contactId: string) => `${loadEnv().webOrigin}/unsubscribe/${contactId}.${sign(contactId)}`;

@Injectable()
export class UnsubscribeService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}
  private async contact(token: string) {
    const [id, mac] = token.split('.');
    const want = Buffer.from(sign(id ?? '')), got = Buffer.from(mac ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(id ?? '') || got.length !== want.length || !timingSafeEqual(got, want)) throw new NotFoundException('This link is not valid');
    const c = await this.prisma.crmContact.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('This link is not valid');
    return c;
  }
  async show(token: string) { const c = await this.contact(token); return { email: c.email, unsubscribed: c.marketingOptOut }; }
  async confirm(token: string) {
    const c = await this.contact(token);
    if (!c.marketingOptOut) {
      await this.prisma.crmContact.update({ where: { id: c.id }, data: { marketingOptOut: true } });
      await this.audit.record({ organizationId: c.organizationId, action: 'campaign.unsubscribed', entity: 'crm_contacts', entityId: c.id });
    }
    return { email: c.email, unsubscribed: true };
  }
}

// Opting out is a POST from the page, so a mail scanner that opens links changes nothing.
@ApiTags('unsubscribe (public)')
@Controller('public/unsubscribe')
export class UnsubscribeController {
  constructor(private s: UnsubscribeService) {}
  @Public() @Get(':token') show(@Param('token') t: string) { return this.s.show(t); }
  @Public() @Post(':token') @HttpCode(200) confirm(@Param('token') t: string) { return this.s.confirm(t); }
}
