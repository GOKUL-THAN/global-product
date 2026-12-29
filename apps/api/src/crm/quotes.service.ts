import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { orgDate } from '../common/time';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import { indiaGst, TaxResult } from '../books/tax/engine';
import { STATE_RE } from '../books/coa';
import { requireGst, storedRate } from '../books/tax/entity';
import { STAGE_PROB } from './crm.dto';
import * as d from './quotes.dto';

const day = (s: string) => new Date(`${s}T00:00:00.000Z`);
const iso = (t: Date) => t.toISOString().slice(0, 10);
const n = (v: bigint) => Number(v);

/** Quotes raised against a deal. Accepting a quote closes the deal as won (and so feeds Books through the existing outbox event). */
/** A quote's amounts are in its own currency; the deal and the books are in rupees. */
const inr = (minor: bigint, fx: { toString(): string }) => BigInt(Math.round(Number(minor) * Number(fx.toString())));

@Injectable()
export class CrmQuotesService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}
  private log(u: AuthUser, action: string, id: string, metadata?: any) { return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `crm.quote.${action}`, entity: 'crm_quote', entityId: id, metadata }); }

  private today(org: string) { return orgDate(this.prisma, org); }
  private ser(q: any, today: Date) {
    const expired = q.status === 'SENT' && q.validUntil < today;
    return { id: q.id, number: q.number, currency: q.currency, fxRate: Number(q.fxRate), dealId: q.dealId, dealName: q.deal?.name, status: q.status, expired, title: q.title, validUntil: iso(q.validUntil), stateCode: q.stateCode, intraState: q.intraState, notes: q.notes, version: q.version, rootId: q.rootId ?? q.id,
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
    const t = indiaGst.compute(lines, { sellerRegion: home, buyerRegion: stateCode || home }); return { intra, t };
  }
  private async checkDate(org: string, v: string) {
    if (Number.isNaN(day(v).getTime()) || iso(day(v)) !== v) throw new BadRequestException('Invalid validUntil date');
    if (day(v) < await this.today(org)) throw new BadRequestException('validUntil cannot be in the past');
  }
  private async nextNumber(tx: any, org: string) {
    const r = await tx.$queryRaw`INSERT INTO crm_sequences ("organizationId", key, next) VALUES (${org}::uuid, 'QT', 2) ON CONFLICT ("organizationId", key) DO UPDATE SET next = crm_sequences.next + 1 RETURNING next - 1 AS n` as { n: number }[];
    return `QT-${String(r[0].n).padStart(5, '0')}`;
  }
  private data(t: TaxResult, intra: boolean) {
    return { intraState: intra, subtotalPaise: t.subtotal, cgstPaise: t.cgst, sgstPaise: t.sgst, igstPaise: t.igst, totalPaise: t.total };
  }
  private lineRows(t: TaxResult) {
    return t.lines.map((l, i) => ({ position: i + 1, description: l.description, hsn: l.hsn, quantity: l.quantity, ratePaise: BigInt(l.ratePaise), gstRate: l.gstRate, taxablePaise: l.taxablePaise, taxPaise: l.taxPaise }));
  }
  private async load(org: string, id: string) {
    const q = await this.prisma.crmQuote.findFirst({ where: { id, organizationId: org }, include: { lines: { orderBy: { position: 'asc' } }, deal: { select: { name: true, stage: true } } } });
    if (!q) throw new NotFoundException('Quote not found'); return q;
  }

  async list(u: AuthUser, q: d.QuoteListQ) {
    const page = q.page ?? 1, pageSize = q.pageSize ?? 20; const where: any = { organizationId: u.organizationId }; if (q.dealId) where.dealId = q.dealId; if (q.status) where.status = q.status;
    const [items, total] = await Promise.all([this.prisma.crmQuote.findMany({ where, include: { deal: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }), this.prisma.crmQuote.count({ where })]);
    const now = await this.today(u.organizationId);
    return { items: items.map((x) => this.ser(x, now)), total, page, pageSize };
  }
  async get(u: AuthUser, id: string) {
    const q = await this.load(u.organizationId, id);
    // Set by the Books integration once it has drafted the invoice for this accepted quote (asynchronous, via the outbox).
    const link = q.status === 'ACCEPTED' ? await this.prisma.integrationLink.findUnique({ where: { organizationId_key: { organizationId: u.organizationId, key: `crm.quote:${id}` } } }) : null;
    const rootId = q.rootId ?? q.id;
    const newer = await this.prisma.crmQuote.count({ where: { organizationId: u.organizationId, rootId, version: { gt: q.version } } });
    return { ...this.ser(q, await this.today(u.organizationId)), invoiceId: link?.entityId ?? null, latest: newer === 0 };
  }

  private async openDeal(org: string, dealId: string) {
    const deal = await this.prisma.crmDeal.findFirst({ where: { id: dealId, organizationId: org, deletedAt: null } });
    if (!deal) throw new BadRequestException('Deal not found');
    if (deal.stage === 'WON' || deal.stage === 'LOST') throw new BadRequestException(`Deal is already ${deal.stage.toLowerCase()}; quotes can only be raised on open deals`);
    return deal;
  }

  async create(u: AuthUser, b: d.QuoteDto) {
    const currency = b.currency ?? 'INR';
    const entity = await requireGst(this.prisma, u.organizationId, 'Quoting');
    const now = await this.today(u.organizationId);
    const fxRate = currency === 'INR' ? 1 : (b.fxRate ?? (await storedRate(this.prisma, entity, currency, now)));
    if (!fxRate) throw new BadRequestException('Give fxRate for a foreign-currency quote');
    const money = { currency, fxRate, legalEntityId: entity.id };
    await this.checkDate(u.organizationId, b.validUntil); await this.openDeal(u.organizationId, b.dealId); const { intra, t } = await this.calc(u.organizationId, b.stateCode, b.lines);
    const q = await this.prisma.$transaction(async (tx) => tx.crmQuote.create({ data: { organizationId: u.organizationId, number: await this.nextNumber(tx, u.organizationId), dealId: b.dealId, title: b.title, validUntil: day(b.validUntil), stateCode: b.stateCode, notes: b.notes, createdById: u.id, ...money, ...this.data(t, intra), lines: { create: this.lineRows(t) } }, include: { lines: { orderBy: { position: 'asc' } }, deal: { select: { name: true } } } }));
    await this.log(u, 'created', q.id, { number: q.number, total: n(q.totalPaise) }); return this.ser(q, await this.today(u.organizationId));
  }

  async update(u: AuthUser, id: string, b: d.QuotePatchDto) {
    const cur = await this.load(u.organizationId, id); if (cur.status !== 'DRAFT') throw new BadRequestException('Only draft quotes can be edited');
    if (b.validUntil) await this.checkDate(u.organizationId, b.validUntil);
    const lines = b.lines ?? cur.lines.map((l) => ({ description: l.description, hsn: l.hsn ?? undefined, quantity: l.quantity, ratePaise: n(l.ratePaise), gstRate: l.gstRate }));
    const stateCode = b.stateCode ?? cur.stateCode; const { intra, t } = await this.calc(u.organizationId, stateCode, lines);
    const done = await this.prisma.$transaction(async (tx) => {
      const r = await tx.crmQuote.updateMany({ where: { id, organizationId: u.organizationId, status: 'DRAFT' }, data: { title: b.title, validUntil: b.validUntil ? day(b.validUntil) : undefined, stateCode: stateCode ?? undefined, notes: b.notes, ...this.data(t, intra) } });
      if (r.count !== 1) throw new ConflictException('Quote is no longer a draft');
      await tx.crmQuoteLine.deleteMany({ where: { quoteId: id } }); await tx.crmQuoteLine.createMany({ data: this.lineRows(t).map((l) => ({ ...l, quoteId: id })) });
      return tx.crmQuote.findFirstOrThrow({ where: { id }, include: { lines: { orderBy: { position: 'asc' } }, deal: { select: { name: true } } } });
    });
    await this.log(u, 'updated', id); return this.ser(done, await this.today(u.organizationId));
  }

  async remove(u: AuthUser, id: string) {
    const r = await this.prisma.crmQuote.deleteMany({ where: { id, organizationId: u.organizationId, status: 'DRAFT' } });
    if (r.count !== 1) { await this.load(u.organizationId, id); throw new BadRequestException('Only draft quotes can be deleted'); }
    await this.log(u, 'deleted', id); return { deleted: true };
  }

  async duplicate(u: AuthUser, id: string) {
    const q = await this.load(u.organizationId, id); await this.openDeal(u.organizationId, q.dealId);
    const now = await this.today(u.organizationId); const until = new Date(now.getTime() + 30 * 86400e3);
    const c = await this.prisma.$transaction(async (tx) => tx.crmQuote.create({ data: { organizationId: u.organizationId, number: await this.nextNumber(tx, u.organizationId), dealId: q.dealId, title: `${q.title} (copy)`.slice(0, 150), validUntil: until, stateCode: q.stateCode, notes: q.notes, createdById: u.id, legalEntityId: q.legalEntityId, currency: q.currency, fxRate: q.fxRate, intraState: q.intraState, subtotalPaise: q.subtotalPaise, cgstPaise: q.cgstPaise, sgstPaise: q.sgstPaise, igstPaise: q.igstPaise, totalPaise: q.totalPaise,
      lines: { create: q.lines.map((l) => ({ position: l.position, description: l.description, hsn: l.hsn, quantity: l.quantity, ratePaise: l.ratePaise, gstRate: l.gstRate, taxablePaise: l.taxablePaise, taxPaise: l.taxPaise })) } }, include: { lines: { orderBy: { position: 'asc' } }, deal: { select: { name: true } } } }));
    await this.log(u, 'duplicated', c.id, { from: q.number }); return this.ser(c, now);
  }

  /**
   * The next version of a quote the customer has seen. The earlier one can no longer be accepted;
   * its record stays as it was sent.
   */
  async revise(u: AuthUser, id: string) {
    const q = await this.load(u.organizationId, id);
    if (!['SENT', 'REJECTED', 'SUPERSEDED'].includes(q.status)) throw new BadRequestException(q.status === 'DRAFT' ? 'This quote is still a draft; edit it instead' : 'An accepted quote cannot be revised');
    await this.openDeal(u.organizationId, q.dealId);
    const rootId = q.rootId ?? q.id;
    const family = await this.prisma.crmQuote.findMany({ where: { organizationId: u.organizationId, OR: [{ id: rootId }, { rootId }] }, select: { version: true, number: true, id: true } });
    const latest = Math.max(...family.map((x) => x.version));
    if (q.version !== latest) throw new BadRequestException('Only the latest version can be revised');
    const base = family.find((x) => x.id === rootId)?.number ?? q.number.replace(/-v\d+$/, '');
    const now = await this.today(u.organizationId); const until = q.validUntil > now ? q.validUntil : new Date(now.getTime() + 30 * 86400e3);
    try {
      const c = await this.prisma.$transaction(async (tx) => {
        await tx.crmQuote.updateMany({ where: { id: q.id, organizationId: u.organizationId, status: 'SENT' }, data: { status: 'SUPERSEDED', decidedAt: new Date(), decisionNote: `Revised as ${base}-v${latest + 1}` } });
        return tx.crmQuote.create({ data: { organizationId: u.organizationId, number: `${base}-v${latest + 1}`, version: latest + 1, rootId, dealId: q.dealId, title: q.title, validUntil: until, stateCode: q.stateCode, notes: q.notes, createdById: u.id, legalEntityId: q.legalEntityId, currency: q.currency, fxRate: q.fxRate, intraState: q.intraState, subtotalPaise: q.subtotalPaise, cgstPaise: q.cgstPaise, sgstPaise: q.sgstPaise, igstPaise: q.igstPaise, totalPaise: q.totalPaise,
          lines: { create: q.lines.map((l) => ({ position: l.position, description: l.description, hsn: l.hsn, quantity: l.quantity, ratePaise: l.ratePaise, gstRate: l.gstRate, taxablePaise: l.taxablePaise, taxPaise: l.taxPaise })) } }, include: { lines: { orderBy: { position: 'asc' } }, deal: { select: { name: true } } } });
      });
      await this.log(u, 'revised', c.id, { from: q.number, version: c.version }); return this.ser(c, now);
    } catch (e: any) {
      if (e?.code === 'P2002') throw new ConflictException('This quote was just revised by someone else');
      throw e;
    }
  }

  async send(u: AuthUser, id: string) {
    const q = await this.load(u.organizationId, id); if (q.status !== 'DRAFT') throw new BadRequestException('Only draft quotes can be sent');
    if (q.validUntil < await this.today(u.organizationId)) throw new BadRequestException('This quote has already passed its validity date — extend validUntil first');
    await this.openDeal(u.organizationId, q.dealId);
    const r = await this.prisma.crmQuote.updateMany({ where: { id, organizationId: u.organizationId, status: 'DRAFT' }, data: { status: 'SENT', sentAt: new Date() } });
    if (r.count !== 1) throw new ConflictException('Quote is no longer a draft');
    await this.log(u, 'sent', id); return this.get(u, id); // no email is sent: delivery needs SMTP (not wired); the status records that it was handed to the customer
  }

  async accept(u: AuthUser, id: string, b: d.DecisionDto) {
    const q = await this.load(u.organizationId, id);
    if (q.status !== 'SENT') throw new BadRequestException('Only a sent quote can be accepted');
    if (q.validUntil < await this.today(u.organizationId)) throw new BadRequestException('This quote has expired');
    const deal = await this.openDeal(u.organizationId, q.dealId);
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.crmQuote.updateMany({ where: { id, organizationId: u.organizationId, status: 'SENT' }, data: { status: 'ACCEPTED', decidedAt: new Date(), decisionNote: b.note } });
      if (r.count !== 1) throw new ConflictException('Quote was already decided');
      const w = await tx.crmDeal.updateMany({ where: { id: q.dealId, organizationId: u.organizationId, stage: { notIn: ['WON', 'LOST'] } }, data: { amountPaise: inr(q.subtotalPaise, q.fxRate), stage: 'WON', probability: STAGE_PROB.WON, closedAt: new Date(), lostReason: null } });
      if (w.count !== 1) throw new ConflictException('Deal was closed meanwhile');
      await tx.crmQuote.updateMany({ where: { organizationId: u.organizationId, dealId: q.dealId, id: { not: id }, status: { in: ['DRAFT', 'SENT'] } }, data: { status: 'SUPERSEDED', decidedAt: new Date(), decisionNote: `Superseded by ${q.number}` } });
      await tx.outboxEvent.create({ data: { organizationId: u.organizationId, type: 'crm.deal.won', payload: { dealId: q.dealId, accountId: deal.accountId, contactId: deal.contactId, amountPaise: Number(inr(q.subtotalPaise, q.fxRate)), quoteId: id } } });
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
