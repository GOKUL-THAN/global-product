import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import { LedgerService, PostLine, Tx } from './ledger.service';
import { TaxResult } from './tax/engine';
import { primaryEntity, storedRate, taxContext } from './tax/entity';
import { STATE_RE } from './coa';
import * as d from './books.dto';
import { parseCsv } from '../crm/csv';
import { BooksExtraService } from './notes.service';

const day = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00.000Z`);
type Kind = 'invoice' | 'bill';

@Injectable()
export class BooksService {
  constructor(private prisma: PrismaService, private ledger: LedgerService, private audit: AuditService, private extra: BooksExtraService) {}

  // ───────── helpers ─────────
  private async orgState(orgId: string) {
    const o = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    const s = o.stateCode ?? o.gstin?.slice(0, 2);
    if (!s || !STATE_RE.test(s)) throw new BadRequestException('Set your organization GSTIN or state code (Admin → Organization) before creating tax documents');
    return s;
  }
  private async party(orgId: string, id: string, kind: 'CUSTOMER' | 'VENDOR') {
    const p = await this.prisma.booksParty.findFirst({ where: { id, organizationId: orgId, kind, deletedAt: null } });
    if (!p) throw new BadRequestException(`${kind.toLowerCase()} not found`);
    return p;
  }
  private async prepare(u: AuthUser, partyId: string, kind: 'CUSTOMER' | 'VENDOR', pos: string | undefined, lines: d.LineDto[], issue: string, due: string) {
    await this.ledger.ensureChart(u.organizationId);
    if (day(due) < day(issue)) throw new BadRequestException('dueDate cannot be before issueDate');
    const party = await this.party(u.organizationId, partyId, kind);
    const { entity, engine } = await taxContext(this.prisma, u.organizationId, day(issue));
    let placeOfSupply = entity.country, sellerRegion = entity.country;
    if (engine.regime === 'IN_GST') {
      sellerRegion = await this.orgState(u.organizationId);
      placeOfSupply = pos ?? party.stateCode ?? sellerRegion;
      if (!STATE_RE.test(placeOfSupply)) throw new BadRequestException('Invalid place of supply state code');
    }
    engine.checkEntry(lines);
    // Customers: tax split depends on place of supply. Vendors: on the vendor's supply location, i.e. its state.
    const t = engine.compute(lines, { sellerRegion, buyerRegion: placeOfSupply });
    return { party, placeOfSupply, t, entity, engine };
  }
  /** Converts foreign line rates to the base currency and keeps the foreign total for settlement. */
  private async fx(u: AuthUser, b: { currency?: string; fxRate?: number; issueDate: string; placeOfSupply?: string }, lines: d.LineDto[]) {
    const { entity, engine } = await taxContext(this.prisma, u.organizationId, day(b.issueDate));
    if (engine.regime !== 'IN_GST' && b.placeOfSupply) throw new BadRequestException('placeOfSupply applies to Indian GST only');
    const currency = b.currency ?? entity.baseCurrency;
    if (currency === entity.baseCurrency) return { lines, fields: { currency, fxRate: 1, foreignTotal: null as bigint | null } };
    const fxRate = b.fxRate ?? (await storedRate(this.prisma, entity, currency, day(b.issueDate)));
    if (!fxRate) throw new BadRequestException('fxRate is required for a foreign-currency document');
    engine.checkEntry(lines);
    // The foreign total is worked out as an out-of-state supply, so GST is rounded once per line.
    return { lines: lines.map((l) => ({ ...l, ratePaise: Math.round(l.ratePaise * fxRate) })), fields: { currency, fxRate, foreignTotal: engine.compute(lines, { sellerRegion: 'home', buyerRegion: 'away' }).total as bigint | null } };
  }
  private headerAmounts(t: TaxResult) {
    return { subtotalPaise: t.subtotal, cgstPaise: t.cgst, sgstPaise: t.sgst, igstPaise: t.igst, cessPaise: t.cess, otherTaxPaise: t.other };
  }
  private lineRows(t: TaxResult) {
    return t.lines.map((l) => ({ description: l.description, hsn: l.hsn, quantity: l.quantity, ratePaise: BigInt(l.ratePaise), gstRate: l.gstRate, taxablePaise: l.taxablePaise, taxPaise: l.taxPaise, cessRate: l.cessRate ?? 0, cessPaise: l.cessPaise, taxCode: l.taxCode, taxRateBps: l.taxRateBps, taxBreakdown: l.taxBreakdown }));
  }
  private async log(u: AuthUser, action: string, entityId?: string, metadata?: any) {
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `books.${action}`, entity: 'books', entityId, metadata });
  }

  // ───────── accounts ─────────
  async accounts(u: AuthUser) {
    await this.ledger.ensureChart(u.organizationId);
    return this.prisma.booksAccount.findMany({ where: { organizationId: u.organizationId }, orderBy: { code: 'asc' } });
  }
  async createAccount(u: AuthUser, b: d.AccountDto) {
    await this.ledger.ensureChart(u.organizationId);
    try { const a = await this.prisma.booksAccount.create({ data: { ...b, organizationId: u.organizationId } }); await this.log(u, 'account.created', a.id); return a; }
    catch (e: any) { if (e.code === 'P2002') throw new ConflictException('Account code already exists'); throw e; }
  }
  async patchAccount(u: AuthUser, id: string, b: d.AccountPatchDto) {
    const a = await this.prisma.booksAccount.findFirst({ where: { id, organizationId: u.organizationId } });
    if (!a) throw new NotFoundException('Account not found');
    if (b.active === 'false' && a.systemKey) throw new BadRequestException('System accounts cannot be deactivated');
    return this.prisma.booksAccount.update({ where: { id }, data: { name: b.name, isActive: b.active === undefined ? undefined : b.active === 'true' } });
  }

  // ───────── parties ─────────
  async listParties(u: AuthUser, q: d.ListQ) {
    const page = q.page ?? 1, pageSize = q.pageSize ?? 20;
    const where: any = { organizationId: u.organizationId, deletedAt: null };
    if (q.kind) where.kind = q.kind;
    if (q.q) where.OR = [{ name: { contains: q.q, mode: 'insensitive' } }, { email: { contains: q.q, mode: 'insensitive' } }, { gstin: { contains: q.q, mode: 'insensitive' } }];
    const [total, items] = await Promise.all([this.prisma.booksParty.count({ where }), this.prisma.booksParty.findMany({ where, orderBy: { name: 'asc' }, skip: (page - 1) * pageSize, take: pageSize })]);
    return { total, page, pageSize, items };
  }
  async createParty(u: AuthUser, b: d.PartyDto) {
    const stateCode = b.stateCode ?? b.gstin?.slice(0, 2);
    if (stateCode && !STATE_RE.test(stateCode)) throw new BadRequestException('Invalid state code');
    if (b.gstin && b.stateCode && b.gstin.slice(0, 2) !== b.stateCode) throw new BadRequestException('GSTIN state does not match stateCode');
    const p = await this.prisma.booksParty.create({ data: { ...b, stateCode, organizationId: u.organizationId } });
    await this.log(u, 'party.created', p.id); return p;
  }
  async patchParty(u: AuthUser, id: string, b: d.PartyPatchDto) {
    const p = await this.prisma.booksParty.findFirst({ where: { id, organizationId: u.organizationId, deletedAt: null } });
    if (!p) throw new NotFoundException('Party not found');
    const data: any = Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined));
    if (data.gstin && !data.stateCode) data.stateCode = data.gstin.slice(0, 2);
    const gstin = data.gstin === undefined ? p.gstin : data.gstin, state = data.stateCode === undefined ? p.stateCode : data.stateCode;
    if (gstin && state && gstin.slice(0, 2) !== state) throw new BadRequestException('GSTIN state does not match stateCode');
    if (data.name === null) throw new BadRequestException('name is required');
    if (data.stateCode && !STATE_RE.test(data.stateCode)) throw new BadRequestException('Invalid state code');
    return this.prisma.booksParty.update({ where: { id }, data });
  }
  async deleteParty(u: AuthUser, id: string) {
    const p = await this.prisma.booksParty.findFirst({ where: { id, organizationId: u.organizationId, deletedAt: null }, include: { _count: { select: { invoices: true, bills: true } } } });
    if (!p) throw new NotFoundException('Party not found');
    if (p._count.invoices + p._count.bills > 0) throw new ConflictException('Party has documents and cannot be deleted');
    await this.prisma.booksParty.update({ where: { id }, data: { deletedAt: new Date() } });
    return { deleted: true };
  }

  // ───────── invoices & bills (shared) ─────────
  private model(k: Kind): any { return k === 'invoice' ? this.prisma.booksInvoice : this.prisma.booksBill; }
  private lineModel(tx: Tx, k: Kind): any { return k === 'invoice' ? tx.booksInvoiceLine : tx.booksBillLine; }
  private fk(k: Kind) { return k === 'invoice' ? 'invoiceId' : 'billId'; }

  async listDocs(u: AuthUser, k: Kind, q: d.ListQ) {
    const page = q.page ?? 1, pageSize = q.pageSize ?? 20; const pf = k === 'invoice' ? 'customerId' : 'vendorId';
    const where: any = { organizationId: u.organizationId };
    if (q.status) where.status = q.status; if (q.partyId) where[pf] = q.partyId;
    if (q.q) where.OR = [{ number: { contains: q.q, mode: 'insensitive' } }, { [k === 'invoice' ? 'customer' : 'vendor']: { name: { contains: q.q, mode: 'insensitive' } } }];
    const [total, items] = await Promise.all([this.model(k).count({ where }), this.model(k).findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize, include: { [k === 'invoice' ? 'customer' : 'vendor']: { select: { id: true, name: true } } } })]);
    return { total, page, pageSize, items };
  }
  async getDoc(u: AuthUser, k: Kind, id: string) {
    const doc = await this.model(k).findFirst({ where: { id, organizationId: u.organizationId }, include: { lines: true, payments: true, [k === 'invoice' ? 'customer' : 'vendor']: true } });
    if (!doc) throw new NotFoundException(`${k} not found`);
    return doc;
  }
  async createInvoice(u: AuthUser, b: d.InvoiceDto) {
    const f = await this.fx(u, b, b.lines);
    const { placeOfSupply, t, entity, engine } = await this.prepare(u, b.customerId, 'CUSTOMER', b.placeOfSupply, f.lines, b.issueDate, b.dueDate);
    const inv = await this.prisma.booksInvoice.create({ data: { organizationId: u.organizationId, customerId: b.customerId, issueDate: day(b.issueDate), dueDate: day(b.dueDate), placeOfSupply, notes: b.notes, ...f.fields, legalEntityId: entity.id, taxRegime: engine.regime,
      ...this.headerAmounts(t), totalPaise: t.total, lines: { create: this.lineRows(t) } }, include: { lines: true } });
    await this.log(u, 'invoice.created', inv.id); return inv;
  }
  async createBill(u: AuthUser, b: d.BillDto) {
    const acct = await this.prisma.booksAccount.findFirst({ where: { id: b.expenseAccountId, organizationId: u.organizationId, type: { in: ['EXPENSE', 'ASSET'] }, isActive: true } });
    if (!acct) throw new BadRequestException('expenseAccountId must be an active expense or asset account');
    const f = await this.fx(u, b, b.lines);
    const { placeOfSupply, t, entity, engine } = await this.prepare(u, b.vendorId, 'VENDOR', b.placeOfSupply, f.lines, b.issueDate, b.dueDate);
    if (b.reverseCharge && engine.regime !== 'IN_GST') throw new BadRequestException('Reverse charge applies to Indian GST only');
    if (b.reverseCharge && f.fields.currency !== entity.baseCurrency) throw new BadRequestException('Reverse charge applies to rupee bills only');
    const bill = await this.prisma.booksBill.create({ data: { organizationId: u.organizationId, vendorId: b.vendorId, vendorRef: b.vendorRef, expenseAccountId: b.expenseAccountId, issueDate: day(b.issueDate), dueDate: day(b.dueDate), placeOfSupply, notes: b.notes, ...f.fields, legalEntityId: entity.id, taxRegime: engine.regime,
      ...this.headerAmounts(t), reverseCharge: !!b.reverseCharge, totalPaise: b.reverseCharge ? t.subtotal : t.total, lines: { create: this.lineRows(t) } }, include: { lines: true } });
    await this.log(u, 'bill.created', bill.id); return bill;
  }
  async updateDraft(u: AuthUser, k: Kind, id: string, b: any) {
    const cur = await this.model(k).findFirst({ where: { id, organizationId: u.organizationId } });
    if (!cur) throw new NotFoundException(`${k} not found`);
    if (cur.status !== 'DRAFT') throw new ConflictException('Only drafts can be edited');
    const { baseCurrency, taxRegime } = await primaryEntity(this.prisma, u.organizationId);
    if (cur.currency !== baseCurrency) throw new ConflictException('Foreign-currency drafts cannot be edited — delete the draft and create it again');
    if (k === 'bill' && cur.purchaseOrderId && b.lines) throw new ConflictException('Lines of a bill raised from a purchase order cannot be edited — delete the draft and bill again');
    const pf = k === 'invoice' ? 'customerId' : 'vendorId';
    const lines = b.lines ?? (await this.lineModel(this.prisma as any, k).findMany({ where: { [this.fk(k)]: id } })).map((l: any) => ({ description: l.description, hsn: l.hsn ?? undefined, quantity: Number(l.quantity), ratePaise: Number(l.ratePaise), gstRate: taxRegime === 'IN_GST' ? l.gstRate : undefined, taxCode: l.taxCode ?? undefined, cessRate: taxRegime === 'IN_GST' ? Number(l.cessRate) : undefined }));
    if (taxRegime !== 'IN_GST' && b.placeOfSupply) throw new BadRequestException('placeOfSupply applies to Indian GST only');
    const issue = b.issueDate ?? cur.issueDate.toISOString(); const due = b.dueDate ?? cur.dueDate.toISOString();
    const { placeOfSupply, t } = await this.prepare(u, b[pf] ?? cur[pf], k === 'invoice' ? 'CUSTOMER' : 'VENDOR', b.placeOfSupply ?? (b[pf] ? undefined : cur.placeOfSupply), lines, issue, due);
    const row = await this.prisma.$transaction(async (tx) => {
      if (b.lines) { await this.lineModel(tx, k).deleteMany({ where: { [this.fk(k)]: id } }); }
      return (tx as any)[k === 'invoice' ? 'booksInvoice' : 'booksBill'].update({ where: { id }, include: { lines: true }, data: { [pf]: b[pf], issueDate: b.issueDate ? day(b.issueDate) : undefined, dueDate: b.dueDate ? day(b.dueDate) : undefined, notes: b.notes, placeOfSupply,
        ...this.headerAmounts(t), totalPaise: k === 'bill' && (cur as any).reverseCharge ? t.subtotal : t.total, ...(b.lines ? { lines: { create: this.lineRows(t) } } : {}) } });
    });
    await this.log(u, `${k}.updated`, id); return row;
  }
  async deleteDraft(u: AuthUser, k: Kind, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const cur = await (tx as any)[k === 'invoice' ? 'booksInvoice' : 'booksBill'].findFirst({ where: { id, organizationId: u.organizationId, status: 'DRAFT' } });
      if (!cur) throw new ConflictException('Only existing drafts can be deleted');
      if (k === 'bill' && cur.purchaseOrderId) await this.extra.releasePoQty(tx, id);
      await (tx as any)[k === 'invoice' ? 'booksInvoice' : 'booksBill'].delete({ where: { id } });
    });
    await this.log(u, `${k}.deleted`, id); return { deleted: true };
  }

  async prepareLedger(organizationId: string) { await this.ledger.ensureChart(organizationId); }

  /** Issue an invoice / approve a bill: assigns the gapless number and posts the journal entry atomically. */
  async finalize(u: AuthUser, k: Kind, id: string) {
    await this.ledger.ensureChart(u.organizationId);
    const doc = await this.prisma.$transaction((tx) => this.issueTx(tx, u.organizationId, k, id, u.id));
    await this.log(u, `${k}.issued`, id, { number: doc.number }); return doc;
  }
  /** The issue step inside the caller's transaction. Call prepareLedger first. */
  async issueTx(tx: any, org: string, k: Kind, id: string, userId?: string): Promise<any> {
    const claimed = await (tx as any)[k === 'invoice' ? 'booksInvoice' : 'booksBill'].updateMany({ where: { id, organizationId: org, status: 'DRAFT' }, data: { status: k === 'invoice' ? 'SENT' : 'OPEN' } });
    if (!claimed.count) throw new ConflictException('Only existing drafts can be issued');
    const doc = await (tx as any)[k === 'invoice' ? 'booksInvoice' : 'booksBill'].findUniqueOrThrow({ where: { id } });
    if (doc.totalPaise <= 0n) throw new BadRequestException('Total must be greater than zero');
    const number = await this.ledger.nextNumber(tx, org, k.toUpperCase(), k === 'invoice' ? 'INV' : 'BILL');
    const L = (key: string) => this.ledger.sys(tx, org, key);
    const { engine } = await taxContext(tx, org, doc.issueDate, true);
    const tax = engine.postingLines(k === 'invoice' ? 'OUT' : 'IN', { cgst: doc.cgstPaise, sgst: doc.sgstPaise, igst: doc.igstPaise, cess: doc.cessPaise, other: doc.otherTaxPaise });
    const lines: PostLine[] = [];
    if (k === 'invoice') {
      lines.push({ accountId: await L('AR'), debit: doc.totalPaise, partyId: doc.customerId }, { accountId: await L('SALES'), credit: doc.subtotalPaise });
      for (const x of tax) lines.push({ accountId: await L(x.systemKey!), credit: x.amount });
    } else {
      lines.push({ accountId: doc.expenseAccountId, debit: doc.subtotalPaise });
      for (const x of tax) lines.push({ accountId: x.systemKey ? await L(x.systemKey) : doc.expenseAccountId, debit: x.amount });
      lines.push({ accountId: await L('AP'), credit: doc.totalPaise, partyId: doc.vendorId });
      // Reverse charge: the tax claimed above is owed by us to the government, not to the vendor.
      if (doc.reverseCharge) lines.push({ accountId: await L('RCM_PAY'), credit: doc.cgstPaise + doc.sgstPaise + doc.igstPaise + doc.cessPaise });
    }
    const je = await this.ledger.post(tx, org, { date: doc.issueDate, memo: `${k === 'invoice' ? 'Invoice' : 'Bill'} ${number}`, source: k.toUpperCase(), sourceId: id, userId, lines });
    return (tx as any)[k === 'invoice' ? 'booksInvoice' : 'booksBill'].update({ where: { id }, data: { number, journalEntryId: je.id } });
  }
  async voidDoc(u: AuthUser, k: Kind, id: string) {
    const doc = await this.prisma.$transaction(async (tx) => {
      const cur = await (tx as any)[k === 'invoice' ? 'booksInvoice' : 'booksBill'].findFirst({ where: { id, organizationId: u.organizationId } });
      if (!cur) throw new NotFoundException(`${k} not found`);
      if (cur.status === 'DRAFT') throw new ConflictException('Delete drafts instead of voiding them');
      if (cur.status === 'VOID') throw new ConflictException('Already void');
      if (cur.paidPaise > 0n) throw new ConflictException('Document has payments; it cannot be voided');
      if (cur.creditedPaise > 0n) throw new ConflictException('Document has credit/debit notes; void those first');
      await this.ledger.reverse(tx, u.organizationId, cur.journalEntryId, u.id, `Void ${cur.number}`);
      if (k === 'bill' && cur.purchaseOrderId) await this.extra.releasePoQty(tx, id);
      return (tx as any)[k === 'invoice' ? 'booksInvoice' : 'booksBill'].update({ where: { id }, data: { status: 'VOID' } });
    });
    await this.log(u, `${k}.voided`, id); return doc;
  }

  // ───────── payments ─────────
  async listPayments(u: AuthUser, q: d.ListQ) {
    const page = q.page ?? 1, pageSize = q.pageSize ?? 20; const where = { organizationId: u.organizationId };
    const [total, items] = await Promise.all([this.prisma.booksPayment.count({ where }), this.prisma.booksPayment.findMany({ where, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], skip: (page - 1) * pageSize, take: pageSize, include: { invoice: { select: { number: true, customer: { select: { name: true } } } }, bill: { select: { number: true, vendor: { select: { name: true } } } } } })]);
    return { total, page, pageSize, items };
  }
  async recordPayment(u: AuthUser, b: d.PaymentDto) {
    await this.ledger.ensureChart(u.organizationId);
    const acct = await this.prisma.booksAccount.findFirst({ where: { id: b.accountId, organizationId: u.organizationId, type: 'ASSET', isActive: true, OR: [{ systemKey: null }, { systemKey: { in: ['BANK', 'CASH'] } }] } });
    if (!acct) throw new BadRequestException('accountId must be an active bank or cash account');
    const recv = b.kind === 'RECEIVED'; const table = recv ? 'books_invoices' : 'books_bills';
    const pay = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRawUnsafe(`SELECT id FROM ${table} WHERE id = $1::uuid FOR UPDATE`, b.documentId);
      const doc = await (tx as any)[recv ? 'booksInvoice' : 'booksBill'].findFirst({ where: { id: b.documentId, organizationId: u.organizationId } });
      if (!doc) throw new NotFoundException(recv ? 'invoice not found' : 'bill not found');
      // For a foreign document the receivable is cleared at the booked rate; the bank gets the day's rate.
      let amt: bigint, cash: bigint, foreign: bigint | null = null, rate: number | undefined;
      const entity = await primaryEntity(tx, u.organizationId);
      if (doc.currency !== entity.baseCurrency) {
        rate = b.fxRate ?? (await storedRate(tx, entity, doc.currency, day(b.date))) ?? undefined;
        if (!b.foreignAmount || !rate) throw new BadRequestException(`This document is in ${doc.currency}: give foreignAmount and fxRate`);
        foreign = BigInt(b.foreignAmount);
        const left = (doc.foreignTotal as bigint) - (doc.foreignPaid as bigint);
        if (foreign > left) throw new ConflictException('Payment exceeds the outstanding amount');
        const open = (doc.totalPaise as bigint) - (doc.paidPaise as bigint) - (doc.creditedPaise as bigint);
        amt = foreign === left ? open : BigInt(Math.round(b.foreignAmount * Number(doc.fxRate)));
        if (amt > open) amt = open;
        cash = BigInt(Math.round(b.foreignAmount * rate));
      } else {
        if (!b.amountPaise) throw new BadRequestException('amountPaise is required');
        amt = BigInt(b.amountPaise); cash = amt;
      }
      const tds = BigInt(b.tdsPaise ?? 0);
      if (tds > cash) throw new BadRequestException('TDS cannot exceed the amount settled');
      // Atomic guard: cannot overpay, cannot pay drafts/void, safe under concurrent requests.
      const open = recv ? ['SENT', 'PARTIAL'] : ['OPEN', 'PARTIAL'];
      const n = await tx.$executeRawUnsafe(
        `UPDATE ${table} SET "paidPaise" = "paidPaise" + $1, "foreignPaid" = "foreignPaid" + $5, status = CASE WHEN "paidPaise" + "creditedPaise" + $1 = "totalPaise" THEN 'PAID' ELSE 'PARTIAL' END, "updatedAt" = timezone('utc', now())
         WHERE id = $2::uuid AND "organizationId" = $3::uuid AND status = ANY($4) AND "totalPaise" - "paidPaise" - "creditedPaise" >= $1`, amt, b.documentId, u.organizationId, open, foreign ?? 0n);
      if (!n) throw new ConflictException(`Payment exceeds the outstanding amount, or the ${recv ? 'invoice' : 'bill'} is not open`);
      const L = (key: string) => this.ledger.sys(tx, u.organizationId, key);
      const partyId = recv ? doc.customerId : doc.vendorId;
      const net = cash - tds, diff = cash - amt; // diff > 0: more rupees moved than were booked
      const fx = diff === 0n ? [] : [{ accountId: await L('FX'), ...((recv ? diff > 0n : diff < 0n) ? { credit: diff > 0n ? diff : -diff } : { debit: diff > 0n ? diff : -diff }) }];
      const je = await this.ledger.post(tx, u.organizationId, { date: day(b.date), memo: `Payment ${recv ? 'received for' : 'made for'} ${doc.number}`, source: 'PAYMENT', sourceId: doc.id, userId: u.id,
        lines: recv
          ? [{ accountId: b.accountId, debit: net }, ...(tds ? [{ accountId: await L('TDS_RECV'), debit: tds }] : []), { accountId: await L('AR'), credit: amt, partyId }, ...fx]
          : [{ accountId: await L('AP'), debit: amt, partyId }, { accountId: b.accountId, credit: net }, ...(tds ? [{ accountId: await L('TDS_PAY'), credit: tds }] : []), ...fx] });
      return tx.booksPayment.create({ data: { organizationId: u.organizationId, kind: b.kind, invoiceId: recv ? doc.id : undefined, billId: recv ? undefined : doc.id, amountPaise: amt, tdsPaise: tds, foreignAmount: foreign, fxRate: foreign === null ? null : rate, date: day(b.date), method: b.method ?? 'BANK', reference: b.reference, accountId: b.accountId, journalEntryId: je.id } });
    });
    await this.log(u, 'payment.recorded', pay.id, { kind: b.kind, amountPaise: Number(pay.amountPaise) }); return pay;
  }

  // ───────── expenses & manual journal ─────────
  async createExpense(u: AuthUser, b: d.ExpenseDto) {
    await this.ledger.ensureChart(u.organizationId);
    const [exp, from] = await Promise.all([
      this.prisma.booksAccount.findFirst({ where: { id: b.expenseAccountId, organizationId: u.organizationId, type: 'EXPENSE', isActive: true } }),
      this.prisma.booksAccount.findFirst({ where: { id: b.paidFromId, organizationId: u.organizationId, type: 'ASSET', isActive: true, OR: [{ systemKey: null }, { systemKey: { in: ['BANK', 'CASH'] } }] } }),
    ]);
    if (!exp) throw new BadRequestException('expenseAccountId must be an active expense account');
    if (!from) throw new BadRequestException('paidFromId must be an active bank or cash account');
    if (b.vendorId) await this.party(u.organizationId, b.vendorId, 'VENDOR');
    const row = await this.prisma.$transaction(async (tx) => {
      const amt = BigInt(b.amountPaise);
      const je = await this.ledger.post(tx, u.organizationId, { date: day(b.date), memo: b.description, source: 'EXPENSE', userId: u.id, lines: [{ accountId: exp.id, debit: amt, partyId: b.vendorId }, { accountId: from.id, credit: amt }] });
      return tx.booksExpense.create({ data: { organizationId: u.organizationId, date: day(b.date), expenseAccountId: exp.id, paidFromId: from.id, amountPaise: amt, description: b.description, vendorId: b.vendorId, journalEntryId: je.id } });
    });
    await this.log(u, 'expense.created', row.id); return row;
  }
  async listExpenses(u: AuthUser, q: d.ListQ) {
    const page = q.page ?? 1, pageSize = q.pageSize ?? 20; const where = { organizationId: u.organizationId };
    const [total, items] = await Promise.all([this.prisma.booksExpense.count({ where }), this.prisma.booksExpense.findMany({ where, orderBy: { date: 'desc' }, skip: (page - 1) * pageSize, take: pageSize })]);
    return { total, page, pageSize, items };
  }
  async manualJournal(u: AuthUser, b: d.JournalDto) {
    await this.ledger.ensureChart(u.organizationId);
    const je = await this.prisma.$transaction((tx) => this.ledger.post(tx, u.organizationId, { date: day(b.date), memo: b.memo, source: 'MANUAL', userId: u.id, lines: b.lines.map((l) => ({ accountId: l.accountId, debit: BigInt(l.debitPaise ?? 0), credit: BigInt(l.creditPaise ?? 0), description: l.description })) }));
    await this.log(u, 'journal.posted', je.id); return je;
  }
  /** One journal entry from a trial balance brought over from another system. */
  async openingBalances(u: AuthUser, b: d.OpeningBalancesDto) {
    const org = u.organizationId; await this.ledger.ensureChart(org);
    const [header, ...rows] = parseCsv(b.csv);
    const h = (header ?? []).map((x) => x.trim().toLowerCase());
    if (!['code', 'debit', 'credit'].every((c) => h.includes(c))) throw new BadRequestException('CSV needs the columns code, debit and credit');
    const used = rows.filter((r) => r.some((x) => x.trim()));
    if (used.length > 500) throw new BadRequestException('Maximum 500 rows');
    const accounts = await this.prisma.booksAccount.findMany({ where: { organizationId: org } });
    const paise = (v: string | undefined, row: number) => {
      const s = (v ?? '').trim().replace(/,/g, '');
      if (!s) return 0n;
      if (!/^\d{1,13}(\.\d{1,2})?$/.test(s)) throw new BadRequestException(`Row ${row}: "${s}" is not an amount`);
      const [r, p = ''] = s.split('.');
      return BigInt(r) * 100n + BigInt(p.padEnd(2, '0'));
    };
    const lines = used.map((r, i) => {
      const code = r[h.indexOf('code')]?.trim();
      const account = accounts.find((a) => a.code === code);
      if (!account) throw new BadRequestException(`Row ${i + 2}: there is no account with code "${code}"`);
      return { accountId: account.id, debit: paise(r[h.indexOf('debit')], i + 2), credit: paise(r[h.indexOf('credit')], i + 2) };
    });
    const je = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'opening' + org}))`;
      const earlier = await tx.booksJournalEntry.findMany({ where: { organizationId: org, source: 'MANUAL', memo: 'Opening balances' }, select: { id: true } });
      const reversed = await tx.booksJournalEntry.count({ where: { organizationId: org, reversesId: { in: earlier.map((e) => e.id) } } });
      if (earlier.length > reversed) throw new ConflictException('Opening balances are already entered. Reverse that journal entry to enter them again.');
      return this.ledger.post(tx, org, { date: day(b.date), memo: 'Opening balances', source: 'MANUAL', userId: u.id, lines });
    });
    await this.log(u, 'journal.opening_balances', je.id); return je;
  }
  async reverseJournal(u: AuthUser, id: string) {
    const je = await this.prisma.$transaction(async (tx) => {
      const e = await tx.booksJournalEntry.findFirst({ where: { id, organizationId: u.organizationId } });
      if (!e) throw new NotFoundException('Entry not found');
      if (e.source !== 'MANUAL') throw new BadRequestException('Only manual entries can be reversed here; void the source document instead');
      return this.ledger.reverse(tx, u.organizationId, id, u.id, `Reversal of ${e.number}`);
    });
    await this.log(u, 'journal.reversed', id); return je;
  }
  async listJournal(u: AuthUser, q: d.ListQ) {
    const page = q.page ?? 1, pageSize = q.pageSize ?? 20; const where = { organizationId: u.organizationId };
    const [total, items] = await Promise.all([this.prisma.booksJournalEntry.count({ where }), this.prisma.booksJournalEntry.findMany({ where, orderBy: [{ date: 'desc' }, { number: 'desc' }], skip: (page - 1) * pageSize, take: pageSize, include: { lines: { include: { account: { select: { code: true, name: true } } } } } })]);
    return { total, page, pageSize, items };
  }
}
