import { unsubscribeUrl } from './unsubscribe';
import { trackedHtml } from './tracking';
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { MailService } from '../common/mail.service';
import type { AuthUser } from '../common/auth.types';
import * as d from './campaign.dto';
import { OutboxService } from '../integration/outbox.service';

type Op = 'equals' | 'contains' | 'startsWith' | 'endsWith' | 'isEmpty' | 'isNotEmpty';

const BATCH = 100;

@Injectable()
export class CampaignsService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;
  onModuleInit() {
    if (process.env.OUTBOX_POLL_MS === '0') return; // tests call runDue() themselves
    this.timer = setInterval(() => {
      if (this.running) return;
      this.running = true;
      this.runDue().catch((e) => new Logger('Campaigns').error(e)).finally(() => (this.running = false));
    }, 30_000);
    this.timer.unref();
  }
  onModuleDestroy() { clearInterval(this.timer); }

  constructor(private prisma: PrismaService, private audit: AuditService, private outbox: OutboxService, private mail: MailService) {}

  // ───────── campaigns ─────────

  async list(u: AuthUser, q: d.CampaignListQuery) {
    const page = Number(q.page ?? 1), pageSize = Number(q.pageSize ?? 20);
    const where: any = { organizationId: u.organizationId };
    if (q.status) where.status = q.status;
    if (q.segmentId) where.segmentId = q.segmentId;
    if (q.q) where.OR = [{ name: { contains: q.q, mode: 'insensitive' } }, { subject: { contains: q.q, mode: 'insensitive' } }];
    const sort = ['createdAt', 'updatedAt', 'name', 'sentCount', 'openCount', 'clickCount'].includes(q.sort ?? '') ? q.sort! : 'createdAt';
    const [total, items] = await Promise.all([
      this.prisma.campaignCampaign.count({ where }),
      this.prisma.campaignCampaign.findMany({
        where, orderBy: { [sort]: q.dir ?? 'desc' }, skip: (page - 1) * pageSize, take: pageSize,
        include: { template: { select: { id: true, name: true } }, segment: { select: { id: true, name: true } } },
      }),
    ]);
    return { total, page, pageSize, items };
  }

  async get(u: AuthUser, id: string) {
    const c = await this.prisma.campaignCampaign.findFirst({ where: { id, organizationId: u.organizationId }, include: { template: true, segment: true } });
    if (!c) throw new NotFoundException('Campaign not found');
    const sends = await this.prisma.campaignSend.groupBy({ by: ['status'], _count: { id: true }, where: { campaignId: id } });
    const events = await this.prisma.campaignEvent.groupBy({ by: ['type'], _count: { id: true }, where: { campaignId: id } });
    const rows = c.subjectB ? await this.prisma.campaignSend.findMany({ where: { campaignId: id }, select: { variant: true, openedAt: true, clickedAt: true } }) : [];
    const variants = ['A', 'B'].filter(() => !!c.subjectB).map((v) => { const x = rows.filter((r) => r.variant === v); return { variant: v, subject: v === 'A' ? c.subject : c.subjectB, sent: x.length, opened: x.filter((r) => r.openedAt).length, clicked: x.filter((r) => r.clickedAt).length }; });
    return { ...c, sends, events, variants };
  }

  async create(u: AuthUser, body: d.CampaignDto) {
    if (body.templateId && !(await this.prisma.campaignTemplate.findFirst({ where: { id: body.templateId, organizationId: u.organizationId } })))
      throw new BadRequestException('templateId not found');
    if (body.segmentId && !(await this.prisma.campaignSegment.findFirst({ where: { id: body.segmentId, organizationId: u.organizationId } })))
      throw new BadRequestException('segmentId not found');
    if (body.followUpOfId) {
      if (!(await this.prisma.campaignCampaign.findFirst({ where: { id: body.followUpOfId, organizationId: u.organizationId } }))) throw new BadRequestException('followUpOfId not found');
      body.status = 'SCHEDULED'; body.followUpDays ??= 3; body.followUpAudience ??= 'ALL';
    }
    const row = await this.prisma.campaignCampaign.create({
      data: { organizationId: u.organizationId, createdById: u.id, ...body, scheduledAt: body.scheduledAt ? new Date(body.scheduledAt) : null },
    });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'campaign.created', entity: 'campaign_campaigns', entityId: row.id });
    return row;
  }

  async update(u: AuthUser, id: string, rawBody: d.CampaignPatchDto) {
    const body: any = Object.fromEntries(Object.entries(rawBody).filter(([, v]) => v !== undefined));
    const cur = await this.prisma.campaignCampaign.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!cur) throw new NotFoundException('Campaign not found');
    if (['COMPLETED', 'CANCELLED'].includes(cur.status)) throw new ConflictException('Completed or cancelled campaigns cannot be edited');
    if (cur.status === 'SENDING') throw new ConflictException('A campaign that is sending cannot be edited');
    if (body.templateId && !(await this.prisma.campaignTemplate.findFirst({ where: { id: body.templateId, organizationId: u.organizationId } })))
      throw new BadRequestException('templateId not found');
    if (body.segmentId && !(await this.prisma.campaignSegment.findFirst({ where: { id: body.segmentId, organizationId: u.organizationId } })))
      throw new BadRequestException('segmentId not found');
    const row = await this.prisma.campaignCampaign.update({ where: { id }, data: { ...body, scheduledAt: body.scheduledAt !== undefined ? (body.scheduledAt ? new Date(body.scheduledAt) : null) : undefined } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'campaign.updated', entity: 'campaign_campaigns', entityId: id, metadata: { fields: Object.keys(body) } });
    return row;
  }

  async remove(u: AuthUser, id: string) {
    const cur = await this.prisma.campaignCampaign.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!cur) throw new NotFoundException('Campaign not found');
    if (cur.status === 'SENDING') throw new ConflictException('Cannot delete a campaign that is sending');
    await this.prisma.campaignCampaign.delete({ where: { id } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'campaign.deleted', entity: 'campaign_campaigns', entityId: id });
    return { deleted: true };
  }

  // ───────── templates ─────────

  async listTemplates(u: AuthUser, q: d.ListQuery) {
    const page = Number(q.page ?? 1), pageSize = Number(q.pageSize ?? 20);
    const where: any = { organizationId: u.organizationId };
    if (q.q) where.name = { contains: q.q, mode: 'insensitive' };
    const [total, items] = await Promise.all([
      this.prisma.campaignTemplate.count({ where }),
      this.prisma.campaignTemplate.findMany({ where, orderBy: { updatedAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
    ]);
    return { total, page, pageSize, items };
  }

  async createTemplate(u: AuthUser, body: d.TemplateDto) {
    if (body.isDefault) {
      await this.prisma.campaignTemplate.updateMany({ where: { organizationId: u.organizationId }, data: { isDefault: false } });
    }
    const row = await this.prisma.campaignTemplate.create({ data: { organizationId: u.organizationId, ...body } });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'campaign.template.created', entity: 'campaign_templates', entityId: row.id });
    return row;
  }

  async updateTemplate(u: AuthUser, id: string, rawBody: d.TemplatePatchDto) {
    const body: any = Object.fromEntries(Object.entries(rawBody).filter(([, v]) => v !== undefined));
    const cur = await this.prisma.campaignTemplate.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!cur) throw new NotFoundException('Template not found');
    if (body.isDefault) {
      await this.prisma.campaignTemplate.updateMany({ where: { organizationId: u.organizationId, id: { not: id } }, data: { isDefault: false } });
    }
    return this.prisma.campaignTemplate.update({ where: { id }, data: body });
  }

  async removeTemplate(u: AuthUser, id: string) {
    const cur = await this.prisma.campaignTemplate.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!cur) throw new NotFoundException('Template not found');
    const used = await this.prisma.campaignCampaign.findFirst({ where: { templateId: id } });
    if (used) throw new ConflictException('Template is used by a campaign and cannot be deleted');
    await this.prisma.campaignTemplate.delete({ where: { id } });
    return { deleted: true };
  }

  // ───────── segments ─────────

  async listSegments(u: AuthUser, q: d.ListQuery) {
    const page = Number(q.page ?? 1), pageSize = Number(q.pageSize ?? 20);
    const where: any = { organizationId: u.organizationId };
    if (q.q) where.name = { contains: q.q, mode: 'insensitive' };
    const [total, items] = await Promise.all([
      this.prisma.campaignSegment.count({ where }),
      this.prisma.campaignSegment.findMany({ where, orderBy: { updatedAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
    ]);
    return { total, page, pageSize, items };
  }

  async createSegment(u: AuthUser, body: d.SegmentDto) {
    const row = await this.prisma.campaignSegment.create({ data: { organizationId: u.organizationId, ...body, conditions: body.conditions as any } });
    await this.refreshSegmentMembers(u, row.id);
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'campaign.segment.created', entity: 'campaign_segments', entityId: row.id });
    return { ...row, members: await this.segmentMemberCount(row.id) };
  }

  async updateSegment(u: AuthUser, id: string, rawBody: d.SegmentPatchDto) {
    const body: any = Object.fromEntries(Object.entries(rawBody).filter(([, v]) => v !== undefined));
    const cur = await this.prisma.campaignSegment.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!cur) throw new NotFoundException('Segment not found');
    const row = await this.prisma.campaignSegment.update({ where: { id }, data: body });
    if (body.conditions) await this.refreshSegmentMembers(u, id);
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'campaign.segment.updated', entity: 'campaign_segments', entityId: id, metadata: { fields: Object.keys(body) } });
    return row;
  }

  async removeSegment(u: AuthUser, id: string) {
    const cur = await this.prisma.campaignSegment.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!cur) throw new NotFoundException('Segment not found');
    const used = await this.prisma.campaignCampaign.findFirst({ where: { segmentId: id } });
    if (used) throw new ConflictException('Segment is used by a campaign and cannot be deleted');
    await this.prisma.campaignSegment.delete({ where: { id } });
    return { deleted: true };
  }

  async refreshSegmentMembers(u: AuthUser, segmentId: string) {
    const seg = await this.prisma.campaignSegment.findFirst({ where: { id: segmentId, organizationId: u.organizationId } });
    if (!seg) throw new NotFoundException('Segment not found');
    const conditions: { field: string; operator: Op; value: any }[] = Array.isArray(seg.conditions) ? (seg.conditions as any) : [];
    const contacts = await this.prisma.crmContact.findMany({ where: { organizationId: u.organizationId, deletedAt: null, marketingOptOut: false } });
    const matched = contacts.filter((c) => conditions.every((cond) => this.match((c as any)[cond.field], cond.operator, cond.value)));
    await this.prisma.$transaction(async (tx) => {
      await tx.campaignSegmentMember.deleteMany({ where: { segmentId } });
      await tx.campaignSegmentMember.createMany({ data: matched.map((c) => ({ organizationId: u.organizationId, segmentId, contactId: c.id })) });
      await tx.campaignSegment.update({ where: { id: segmentId }, data: { memberCount: matched.length } });
    });
    return { count: matched.length };
  }

  private segmentMemberCount(segmentId: string) {
    return this.prisma.campaignSegmentMember.count({ where: { segmentId } });
  }

  private match(value: any, op: Op, expected: any): boolean {
    if (value === null || value === undefined) {
      return op === 'isEmpty';
    }
    const s = String(value);
    const e = String(expected ?? '');
    switch (op) {
      case 'equals': return s.toLowerCase() === e.toLowerCase();
      case 'contains': return s.toLowerCase().includes(e.toLowerCase());
      case 'startsWith': return s.toLowerCase().startsWith(e.toLowerCase());
      case 'endsWith': return s.toLowerCase().endsWith(e.toLowerCase());
      case 'isEmpty': return s.length === 0;
      case 'isNotEmpty': return s.length > 0;
      default: return false;
    }
  }

  // ───────── send ─────────

  async sendCampaign(u: AuthUser, body: d.SendCampaignDto) {
    const campaign = await this.prisma.campaignCampaign.findFirst({ where: { id: body.campaignId, organizationId: u.organizationId } });
    if (!campaign) throw new NotFoundException('Campaign not found');
    if (campaign.status === 'COMPLETED') throw new ConflictException('Campaign already completed');
    if (campaign.status === 'SENDING') throw new ConflictException('Campaign is already sending');

    // Resolve recipients: explicit contacts or segment members.
    let contactIds: string[];
    if (body.contactIds?.length) {
      contactIds = body.contactIds;
    } else if (campaign.segmentId) {
      const members = await this.prisma.campaignSegmentMember.findMany({ where: { segmentId: campaign.segmentId } });
      contactIds = members.map((m) => m.contactId);
      if (contactIds.length === 0) throw new BadRequestException('Segment has no members');
    } else {
      throw new BadRequestException('Campaign must have a segment or explicit contactIds');
    }

    // Validate contacts belong to this org and have an email.
    const contacts = await this.prisma.crmContact.findMany({ where: { id: { in: contactIds }, organizationId: u.organizationId } });
    // Consent: people who opted out are never sent to, even if a segment was built before they did.
    const withEmail = contacts.filter((c) => !!c.email && !c.marketingOptOut && !c.deletedAt);

    const queued = withEmail.filter((c) => !c.emailBouncedAt);
    await this.prisma.$transaction(async (tx) => {
      // Conditional, so two concurrent requests cannot both send.
      const claimed = await tx.campaignCampaign.updateMany({ where: { id: campaign.id, status: campaign.status }, data: { status: 'SENDING', sentAt: new Date() } });
      if (!claimed.count) throw new ConflictException('Campaign is already sending');
      if (queued.length) await tx.campaignSend.createMany({ data: queued.map((c, i) => ({ organizationId: u.organizationId, campaignId: campaign.id, contactId: c.id, email: c.email!, status: 'QUEUED', variant: campaign.subjectB ? (i % 2 ? 'B' : 'A') : null })) });
    });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'campaign.sent', entity: 'campaign_campaigns', entityId: campaign.id, metadata: { recipients: queued.length } });
    // The first batch goes out now; anything left is picked up by the queue runner.
    await this.processQueue(campaign.id);
    return { campaignId: campaign.id, recipients: queued.length };
  }

  /** Delivers one batch of a sending campaign. Each row is claimed before mailing, so nobody is mailed twice. */
  async processQueue(campaignId: string, limit = BATCH) {
    const campaign = await this.prisma.campaignCampaign.findUnique({ where: { id: campaignId } });
    if (!campaign || campaign.status !== 'SENDING') return 0;
    const due = await this.prisma.campaignSend.findMany({ where: { campaignId, status: 'QUEUED' }, orderBy: { createdAt: 'asc' }, take: limit });
    const template = campaign.templateId ? await this.prisma.campaignTemplate.findFirst({ where: { id: campaign.templateId, organizationId: campaign.organizationId } }) : null;
    let done = 0;
    for (const send of due) {
      const claim = await this.prisma.campaignSend.updateMany({ where: { id: send.id, status: 'QUEUED' }, data: { status: 'SENT', sentAt: new Date() } });
      if (!claim.count) continue;
      const c = await this.prisma.crmContact.findUnique({ where: { id: send.contactId } });
      if (!c || c.marketingOptOut || c.deletedAt || c.emailBouncedAt) { await this.prisma.campaignSend.update({ where: { id: send.id }, data: { status: 'UNSUBSCRIBED', sentAt: null } }); continue; }
      const fill = (t: string, escape = false) => t.replace(/\{\{\s*(name|firstName|lastName)\s*\}\}/g, (_, k) => {
        const v = k === 'name' ? `${c.firstName} ${c.lastName ?? ''}`.trim() : String((c as any)[k] ?? '');
        return escape ? v.replace(/[&<>"]/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[x]!) : v;
      });
      const subject = fill(send.variant === 'B' && campaign.subjectB ? campaign.subjectB : campaign.subject);
      const text = fill(template?.textBody || (template?.htmlBody ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() || campaign.subject);
      const out = unsubscribeUrl(c.id);
      const html = template?.htmlBody ? trackedHtml(fill(template.htmlBody, true), send.id, out) : undefined;
      const ok = await this.mail.send({ organizationId: campaign.organizationId, to: send.email, subject, text: `${text}\n\n--\nUnsubscribe: ${out}`, html }, { retry: false });
      if (ok) {
        done++;
        await this.prisma.campaignEvent.create({ data: { organizationId: campaign.organizationId, campaignId, contactId: c.id, sendId: send.id, type: 'SENT' } });
        await this.prisma.campaignCampaign.update({ where: { id: campaignId }, data: { sentCount: { increment: 1 } } });
      } else await this.prisma.campaignSend.update({ where: { id: send.id }, data: { status: 'FAILED' } });
    }
    if (!(await this.prisma.campaignSend.count({ where: { campaignId, status: 'QUEUED' } }))) await this.prisma.campaignCampaign.updateMany({ where: { id: campaignId, status: 'SENDING' }, data: { status: 'COMPLETED' } });
    return done;
  }

  /** Starts scheduled and follow-up campaigns that are due, then drains the queues. */
  async runDue(now = new Date()) {
    let started = 0, sent = 0;
    const waiting = await this.prisma.campaignCampaign.findMany({ where: { status: 'SCHEDULED', OR: [{ scheduledAt: { lte: now } }, { followUpOfId: { not: null } }] }, take: 100 });
    for (const c of waiting) {
      let contactIds: string[] | undefined;
      if (c.followUpOfId) {
        const parent = await this.prisma.campaignCampaign.findFirst({ where: { id: c.followUpOfId, organizationId: c.organizationId } });
        if (!parent || parent.status !== 'COMPLETED' || !parent.sentAt || parent.sentAt.getTime() + (c.followUpDays ?? 0) * 86400e3 > now.getTime()) continue;
        const rows = await this.prisma.campaignSend.findMany({ where: { campaignId: parent.id, status: 'SENT', ...(c.followUpAudience === 'UNOPENED' ? { openedAt: null } : c.followUpAudience === 'UNCLICKED' ? { clickedAt: null } : {}) }, select: { contactId: true } });
        contactIds = rows.map((r) => r.contactId);
        if (!contactIds.length) { await this.prisma.campaignCampaign.update({ where: { id: c.id }, data: { status: 'COMPLETED' } }); continue; }
      }
      try { await this.sendCampaign({ organizationId: c.organizationId, id: c.createdById! } as AuthUser, { campaignId: c.id, contactIds }); started++; }
      catch (e) { new Logger('Campaigns').warn(`could not start ${c.id}: ${(e as Error).message}`); }
    }
    for (const c of await this.prisma.campaignCampaign.findMany({ where: { status: 'SENDING' }, select: { id: true }, take: 50 })) sent += await this.processQueue(c.id);
    return { started, sent };
  }

  /** Addresses reported as undeliverable are not mailed again. */
  async bounces(u: AuthUser, emails: string[]) {
    let marked = 0;
    for (const email of new Set(emails.map((e) => e.toLowerCase()))) {
      const contacts = await this.prisma.crmContact.findMany({ where: { organizationId: u.organizationId, email: { equals: email, mode: 'insensitive' }, emailBouncedAt: null }, select: { id: true } });
      for (const c of contacts) {
        await this.prisma.crmContact.update({ where: { id: c.id }, data: { emailBouncedAt: new Date() } });
        marked++;
        const last = await this.prisma.campaignSend.findFirst({ where: { organizationId: u.organizationId, contactId: c.id, status: 'SENT' }, orderBy: { createdAt: 'desc' } });
        if (!last) continue;
        await this.prisma.campaignSend.update({ where: { id: last.id }, data: { status: 'BOUNCED' } });
        await this.prisma.campaignEvent.create({ data: { organizationId: u.organizationId, campaignId: last.campaignId, contactId: c.id, sendId: last.id, type: 'BOUNCED' } });
        await this.prisma.campaignCampaign.update({ where: { id: last.campaignId }, data: { bounceCount: { increment: 1 } } });
      }
    }
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'campaign.bounces', entity: 'crm_contacts', metadata: { marked } });
    return { marked };
  }

  // ───────── events (tracking endpoint) ─────────

  async trackEvent(u: AuthUser, campaignId: string, body: d.CampaignEventDto) {
    const campaign = await this.prisma.campaignCampaign.findFirst({ where: { id: campaignId, organizationId: u.organizationId } });
    if (!campaign) throw new NotFoundException('Campaign not found');
    // Only the first OPENED / CLICKED / BOUNCED from a real recipient moves the counters.
    const counter = ({ OPENED: 'openCount', CLICKED: 'clickCount', BOUNCED: 'bounceCount' } as const)[body.type as 'OPENED'];
    if (counter && body.contactId && (await this.prisma.campaignSend.findFirst({ where: { campaignId, contactId: body.contactId } }))
      && !(await this.prisma.campaignEvent.findFirst({ where: { campaignId, contactId: body.contactId, type: body.type } })))
      await this.prisma.campaignCampaign.update({ where: { id: campaignId }, data: { [counter]: { increment: 1 } } });
    const event = await this.prisma.campaignEvent.create({
      data: {
        organizationId: campaign.organizationId, campaignId, type: body.type,
        ...(body.sendId ? { sendId: body.sendId } : {}),
        ...(body.contactId ? { contactId: body.contactId } : {}),
        ...(body.metadata ? { metadata: body.metadata as any } : {}),
      },
    });
    if ((body.type === 'UNSUBSCRIBED' || body.type === 'COMPLAINED') && body.contactId
      && (await this.prisma.campaignSend.findFirst({ where: { campaignId, contactId: body.contactId } })))
      await this.prisma.crmContact.updateMany({ where: { id: body.contactId, organizationId: campaign.organizationId }, data: { marketingOptOut: true } });
    return { accepted: true, id: event.id };
  }

  // ───────── analytics ─────────

  async analytics(u: AuthUser) {
    const campaigns = await this.prisma.campaignCampaign.findMany({ where: { organizationId: u.organizationId } });
    const totalSent = campaigns.reduce((a, c) => a + c.sentCount, 0);
    const totalOpened = campaigns.reduce((a, c) => a + c.openCount, 0);
    const totalClicked = campaigns.reduce((a, c) => a + c.clickCount, 0);
    const totalBounced = campaigns.reduce((a, c) => a + c.bounceCount, 0);
    const openRate = totalSent ? Math.round((totalOpened / totalSent) * 1000) / 10 : 0;
    const clickRate = totalSent ? Math.round((totalClicked / totalSent) * 1000) / 10 : 0;
    return { campaigns: campaigns.length, totalSent, totalOpened, totalClicked, totalBounced, openRate, clickRate, byCampaign: campaigns.map((c) => ({ id: c.id, name: c.name, status: c.status, sent: c.sentCount, opened: c.openCount, clicked: c.clickCount })) };
  }
}
