import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import { computeTotals } from '../books/gst';
import { STATE_RE } from '../books/coa';
import { STAGE_PROB } from './crm.dto';
import * as d from './quotes.dto';

const day = (s: string) => new Date(`${s}T00:00:00.000Z`);
const iso = (t: Date) => t.toISOString().slice(0, 10);
const today = () => day(iso(new Date()));
const n = (v: bigint) => Number(v);

/** Quotes raised against a deal. Accepting a quote closes the deal as won (and so feeds Books through the existing outbox event). */
@Injectable()
export class CrmQuotesService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}
  private log(u: AuthUser, action: string, id: string, metadata?: any) { return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `crm.quote.${action}`, entity: 'crm_quote', entityId: id, metadata }); }

  private ser(q: any) {
    const expired = q.status === 'SENT' && q.validUntil < today();
    return { id: q.id, number: q.number, dealId: q.dealId, dealName: q.deal?.name, status: q.status, expired, title: q.title, validUntil: iso(q.validUntil), stateCode: q.stateCode, intraState: q.intraState, notes: q.notes,
      subtotalPaise: n(q.subtotalPaise), cgstPaise: n(q.cgstPaise), sgstPaise: n(q.sgstPaise), igstPaise: n(q.igstPaise), totalPaise: n(q.totalPaise), sentAt: q.sentAt, decidedAt: q.decidedAt, decisionNote: q.decisionNote, createdAt: q.createdAt,
      lines: q.lines?.map((l: any) => ({ id: l.id, description: l.description, hsn: l.hsn, quantity: l.quantity, ratePaise: n(l.ratePaise), gstRate: l.gstRate, taxablePaise: n(l.taxablePaise), taxPaise: n(l.taxPaise) })) };
  }
  private async orgState(org: string) {
    const o = await this.prisma.organization.findUniqueOrThrow({ where: { id: org } }); const s = o.stateCode ?? o.gstin?.slice(0, 2);
    if (!s || !STATE_RE.test(s)) throw new BadRequestException('Set your organization GSTIN or state code (Admin → Organization) before creating quotes'); return s;
  }
  private async calc(org: string, stateCode: string | undefined | null, lines: d.QuoteLineDto[]) {
    if (stateCode && !STATE_RE.test(stateCode)) throw new BadRequestException('stateCode must be a 2-digit GST state code');
    const home = await this.orgState(org); const intra = !stateCode || stateCode === home;
    const t = computeTotals(lines, intra); return { intra, t };
  }
  private checkDate(v: string) {
    if (Number.isNaN(day(v).getTime()) || iso(day(v)) !== v) throw new BadRequestException('Invalid validUntil date');
    if (day(v) < today()) throw new BadRequestException('validUntil cannot be in the past');
  }
  private async nextNumber(tx: any, org: string) {
    const r = await tx.$queryRaw`INSERT INTO crm_sequences ("organizationId", key, next) VALUES (${org}::uuid, 'QT', 2) ON CONFLICT ("organizationId", key) DO UPDATE SET next = crm_sequences.next + 1 RETURNING next - 1 AS n` as { n: number }[];
    return `QT-${String(r[0].n).padStart(5, '0')}`;
  }
  private data(t: ReturnType<typeof computeTotals>, intra: boolean) {
    return { intraState: intra, subtotalPaise: t.subtotal, cgstPaise: t.cgst, sgstPaise: t.sgst, igstPaise: t.igst, totalPaise: t.total };
  }
  private lineRows(t: ReturnType<typeof computeTotals>) {
    return t.lines.map((l, i) => ({ position: i + 1, description: l.description, hsn: l.hsn, quantity: l.quantity, ratePaise: BigInt(l.ratePaise), gstRate: l.gstRate, taxablePaise: l.taxablePaise, taxPaise: l.taxPaise }));
  }
  private async load(org: string, id: string) {
    const q = await this.prisma.crmQuote.findFirst({ where: { id, organizationId: org }, include: { lines: { orderBy: { position: 'asc' } }, deal: { select: { name: true, stage: true } } } });
    if (!q) throw new NotFoundException('Quote not found'); return q;
  }

  async list(u: AuthUser, q: d.QuoteListQ) {
    const page = q.page ?? 1, pageSize = q.pageSize ?? 20; const where: any = { organizationId: u.organizationId }; if (q.dealId) where.dealId = q.dealId; if (q.status) where.status = q.status;
    const [items, total] = await Promise.all([this.prisma.crmQuote.findMany({ where, include: { deal: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }), this.prisma.crmQuote.count({ where })]);
    return { items: items.map((x) => this.ser(x)), total, page, pageSize };
  }
  async get(u: AuthUser, id: string) {
    const q = await this.load(u.organizationId, id);
    // Set by the Books integration once it has drafted the invoice for this accepted quote (asynchronous, via the outbox).
    const link = q.status === 'ACCEPTED' ? await this.prisma.integrationLink.findUnique({ where: { organizationId_key: { organizationId: u.organizationId, key: `crm.quote:${id}` } } }) : null;
    return { ...this.ser(q), invoiceId: link?.entityId ?? null };
  }

  private async openDeal(org: string, dealId: string) {
    const deal = await this.prisma.crmDeal.findFirst({ where: { id: dealId, organizationId: org, deletedAt: null } });
    if (!deal) throw new BadRequestException('Deal not found');
    if (deal.stage === 'WON' || deal.stage === 'LOST') throw new BadRequestException(`Deal is already ${deal.stage.toLowerCase()}; quotes can only be raised on open deals`);
    return deal;
  }

  async create(u: AuthUser, b: d.QuoteDto) {
    this.checkDate(b.validUntil); await this.openDeal(u.organizationId, b.dealId); const { intra, t } = await this.calc(u.organizationId, b.stateCode, b.lines);
    const q = await this.prisma.$transaction(async (tx) => tx.crmQuote.create({ data: { organizationId: u.organizationId, number: await this.nextNumber(tx, u.organizationId), dealId: b.dealId, title: b.title, validUntil: day(b.validUntil), stateCode: b.stateCode, notes: b.notes, createdById: u.id, ...this.data(t, intra), lines: { create: this.lineRows(t) } }, include: { lines: { orderBy: { position: 'asc' } }, deal: { select: { name: true } } } }));
    await this.log(u, 'created', q.id, { number: q.number, total: n(q.totalPaise) }); return this.ser(q);
  }

  async update(u: AuthUser, id: string, b: d.QuotePatchDto) {
    const cur = await this.load(u.organizationId, id); if (cur.status !== 'DRAFT') throw new BadRequestException('Only draft quotes can be edited');
    if (b.validUntil) this.checkDate(b.validUntil);
    const lines = b.lines ?? cur.lines.map((l) => ({ description: l.description, hsn: l.hsn ?? undefined, quantity: l.quantity, ratePaise: n(l.ratePaise), gstRate: l.gstRate }));
    const stateCode = b.stateCode ?? cur.stateCode; const { intra, t } = await this.calc(u.organizationId, stateCode, lines);
    const done = await this.prisma.$transaction(async (tx) => {
      const r = await tx.crmQuote.updateMany({ where: { id, organizationId: u.organizationId, status: 'DRAFT' }, data: { title: b.title, validUntil: b.validUntil ? day(b.validUntil) : undefined, stateCode: stateCode ?? undefined, notes: b.notes, ...this.data(t, intra) } });
      if (r.count !== 1) throw new ConflictException('Quote is no longer a draft');
      await tx.crmQuoteLine.deleteMany({ where: { quoteId: id } }); await tx.crmQuoteLine.createMany({ data: this.lineRows(t).map((l) => ({ ...l, quoteId: id })) });
      return tx.crmQuote.findFirstOrThrow({ where: { id }, include: { lines: { orderBy: { position: 'asc' } }, deal: { select: { name: true } } } });
    });
    await this.log(u, 'updated', id); return this.ser(done);
  }

  async remove(u: AuthUser, id: string) {
    const r = await this.prisma.crmQuote.deleteMany({ where: { id, organizationId: u.organizationId, status: 'DRAFT' } });
    if (r.count !== 1) { await this.load(u.organizationId, id); throw new BadRequestException('Only draft quotes can be deleted'); }
    await this.log(u, 'deleted', id); return { deleted: true };
  }

  async duplicate(u: AuthUser, id: string) {
    const q = await this.load(u.organizationId, id); await this.openDeal(u.organizationId, q.dealId);
    const until = day(iso(new Date(Date.now() + 30 * 86400e3)));
    const c = await this.prisma.$transaction(async (tx) => tx.crmQuote.create({ data: { organizationId: u.organizationId, number: await this.nextNumber(tx, u.organizationId), dealId: q.dealId, title: `${q.title} (copy)`.slice(0, 150), validUntil: until, stateCode: q.stateCode, notes: q.notes, createdById: u.id, intraState: q.intraState, subtotalPaise: q.subtotalPaise, cgstPaise: q.cgstPaise, sgstPaise: q.sgstPaise, igstPaise: q.igstPaise, totalPaise: q.totalPaise,
      lines: { create: q.lines.map((l) => ({ position: l.position, description: l.description, hsn: l.hsn, quantity: l.quantity, ratePaise: l.ratePaise, gstRate: l.gstRate, taxablePaise: l.taxablePaise, taxPaise: l.taxPaise })) } }, include: { lines: { orderBy: { position: 'asc' } }, deal: { select: { name: true } } } }));
    await this.log(u, 'duplicated', c.id, { from: q.number }); return this.ser(c);
  }

  async send(u: AuthUser, id: string) {
    const q = await this.load(u.organizationId, id); if (q.status !== 'DRAFT') throw new BadRequestException('Only draft quotes can be sent');
    if (q.validUntil < today()) throw new BadRequestException('This quote has already passed its validity date — extend validUntil first');
    await this.openDeal(u.organizationId, q.dealId);
    const r = await this.prisma.crmQuote.updateMany({ where: { id, organizationId: u.organizationId, status: 'DRAFT' }, data: { status: 'SENT', sentAt: new Date() } });
    if (r.count !== 1) throw new ConflictException('Quote is no longer a draft');
    await this.log(u, 'sent', id); return this.get(u, id); // no email is sent: delivery needs SMTP (not wired); the status records that it was handed to the customer
  }

  async accept(u: AuthUser, id: string, b: d.DecisionDto) {
    const q = await this.load(u.organizationId, id);
    if (q.status !== 'SENT') throw new BadRequestException('Only a sent quote can be accepted');
    if (q.validUntil < today()) throw new BadRequestException('This quote has expired');
    const deal = await this.openDeal(u.organizationId, q.dealId);
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.crmQuote.updateMany({ where: { id, organizationId: u.organizationId, status: 'SENT' }, data: { status: 'ACCEPTED', decidedAt: new Date(), decisionNote: b.note } });
      if (r.count !== 1) throw new ConflictException('Quote was already decided');
      const w = await tx.crmDeal.updateMany({ where: { id: q.dealId, organizationId: u.organizationId, stage: { notIn: ['WON', 'LOST'] } }, data: { amountPaise: q.subtotalPaise, stage: 'WON', probability: STAGE_PROB.WON, closedAt: new Date(), lostReason: null } });
      if (w.count !== 1) throw new ConflictException('Deal was closed meanwhile');
      await tx.crmQuote.updateMany({ where: { organizationId: u.organizationId, dealId: q.dealId, id: { not: id }, status: { in: ['DRAFT', 'SENT'] } }, data: { status: 'SUPERSEDED', decidedAt: new Date(), decisionNote: `Superseded by ${q.number}` } });
      await tx.outboxEvent.create({ data: { organizationId: u.organizationId, type: 'crm.deal.won', payload: { dealId: q.dealId, accountId: deal.accountId, contactId: deal.contactId, amountPaise: n(q.subtotalPaise), quoteId: id } } });
      await tx.auditLog.create({ data: { organizationId: u.organizationId, userId: u.id, action: 'crm.deal.stage_changed', entity: 'crm_deal', entityId: q.dealId, metadata: { from: deal.stage, to: 'WON', viaQuote: q.number } } });
    });
    await this.log(u, 'accepted', id, { deal: q.dealId }); return this.get(u, id);
  }

  async reject(u: AuthUser, id: string, b: d.RejectDto) {
    const r = await this.prisma.crmQuote.updateMany({ where: { id, organizationId: u.organizationId, status: 'SENT' }, data: { status: 'REJECTED', decidedAt: new Date(), decisionNote: b.note } });
    if (r.count !== 1) { await this.load(u.organizationId, id); throw new BadRequestException('Only a sent quote can be rejected'); }
    await this.log(u, 'rejected', id); return this.get(u, id);
  }
}
