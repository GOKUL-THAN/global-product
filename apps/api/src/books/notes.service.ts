import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { orgDate } from '../common/time';
import { AuditService } from '../common/audit.service';
import type { AuthUser } from '../common/auth.types';
import { LedgerService, Tx } from './ledger.service';
import { taxContext } from './tax/entity';
import { STATE_RE } from './coa';
import * as d from './notes.dto';
import type { ListQ } from './books.dto';

const day = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00.000Z`);

/** Credit/debit notes, bills raised from purchase orders (clearing GRNI) and payroll payments. */
@Injectable()
export class BooksExtraService {
  constructor(private prisma: PrismaService, private ledger: LedgerService, private audit: AuditService) {}
  private log(u: AuthUser, action: string, entityId?: string, metadata?: any) { return this.audit.record({ organizationId: u.organizationId, userId: u.id, action: `books.${action}`, entity: 'books', entityId, metadata }); }
  private async orgState(org: string) {
    const o = await this.prisma.organization.findUniqueOrThrow({ where: { id: org } }); const s = o.stateCode ?? o.gstin?.slice(0, 2);
    if (!s || !STATE_RE.test(s)) throw new BadRequestException('Set your organization GSTIN or state code (Admin → Organization) before creating tax documents'); return s;
  }

  // ───────── credit & debit notes ─────────
  async listNotes(u: AuthUser, kind: 'CREDIT' | 'DEBIT', q: ListQ) {
    const page = q.page ?? 1, pageSize = q.pageSize ?? 20; const where: any = { organizationId: u.organizationId, kind }; if (q.status) where.status = q.status; if (q.partyId) where.partyId = q.partyId;
    const [total, items] = await Promise.all([this.prisma.booksNote.count({ where }), this.prisma.booksNote.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize })]);
    const parties = await this.prisma.booksParty.findMany({ where: { id: { in: items.map((i) => i.partyId) } }, select: { id: true, name: true } });
    const invs = await this.prisma.booksInvoice.findMany({ where: { id: { in: items.map((i) => i.invoiceId).filter(Boolean) as string[] } }, select: { id: true, number: true } });
    const bills = await this.prisma.booksBill.findMany({ where: { id: { in: items.map((i) => i.billId).filter(Boolean) as string[] } }, select: { id: true, number: true } });
    return { total, page, pageSize, items: items.map((n) => ({ ...n, party: parties.find((p) => p.id === n.partyId)?.name, against: (invs.find((x) => x.id === n.invoiceId) ?? bills.find((x) => x.id === n.billId))?.number })) };
  }
  async getNote(u: AuthUser, kind: 'CREDIT' | 'DEBIT', id: string) {
    const n = await this.prisma.booksNote.findFirst({ where: { id, organizationId: u.organizationId, kind }, include: { lines: true } }); if (!n) throw new NotFoundException('Note not found'); return n;
  }
  async createNote(u: AuthUser, kind: 'CREDIT' | 'DEBIT', b: d.NoteDto) {
    await this.ledger.ensureChart(u.organizationId); const credit = kind === 'CREDIT';
    const gstState = (await taxContext(this.prisma, u.organizationId, new Date())).engine.regime === 'IN_GST' ? await this.orgState(u.organizationId) : '';
    const note = await this.prisma.$transaction(async (tx) => {
      const doc: any = await ((credit ? tx.booksInvoice : tx.booksBill) as any).findFirst({ where: { id: b.documentId, organizationId: u.organizationId } as any });
      if (!doc) throw new NotFoundException(credit ? 'Invoice not found' : 'Bill not found');
      const keep = credit && !!b.keepExcessAsCredit;
      if (!['SENT', 'OPEN', 'PARTIAL', ...(keep ? ['PAID'] : [])].includes(doc.status)) throw new ConflictException(`A ${credit ? 'credit' : 'debit'} note needs an open ${credit ? 'invoice' : 'bill'} (this one is ${doc.status.toLowerCase()})`);
      if (doc.reverseCharge) throw new ConflictException('Void a reverse-charge bill and enter it again; debit notes are not supported on it');
      const { entity, engine } = await taxContext(tx, u.organizationId, doc.issueDate, true); // the rates of the original document
      if (doc.currency !== entity.baseCurrency) throw new ConflictException('Credit and debit notes are not supported on foreign-currency documents');
      if (day(b.date) < doc.issueDate) throw new BadRequestException('Note date cannot be before the document date');
      engine.checkEntry(b.lines);
      const t = engine.compute(b.lines, { sellerRegion: engine.regime === 'IN_GST' ? gstState : entity.country, buyerRegion: doc.placeOfSupply }); if (t.total <= 0n) throw new BadRequestException('Note total must be greater than zero');
      const table = credit ? 'books_invoices' : 'books_bills'; const base = credit ? 'SENT' : 'OPEN';
      // Atomic guard: a note can never exceed what is still outstanding, even with concurrent requests.
      let applied = t.total, excess = 0n;
      if (keep) {
        await tx.$queryRawUnsafe(`SELECT id FROM ${table} WHERE id = $1::uuid FOR UPDATE`, doc.id);
        const fresh: any = await tx.booksInvoice.findUniqueOrThrow({ where: { id: doc.id } });
        const before = await tx.booksNote.aggregate({ where: { invoiceId: doc.id, status: 'ISSUED' }, _sum: { totalPaise: true } });
        if ((before._sum.totalPaise ?? 0n) + t.total > fresh.totalPaise) throw new ConflictException('Credit notes cannot exceed the invoice');
        const open: bigint = (fresh.totalPaise as bigint) - (fresh.paidPaise as bigint) - (fresh.creditedPaise as bigint);
        applied = t.total < open ? t.total : open; excess = t.total - applied;
      }
      const n = !applied ? 1 : await tx.$executeRawUnsafe(`UPDATE ${table} SET "creditedPaise" = "creditedPaise" + $1,
        status = CASE WHEN "paidPaise" + "creditedPaise" + $1 = "totalPaise" THEN (CASE WHEN "paidPaise" > 0 THEN 'PAID' ELSE 'CREDITED' END) ELSE 'PARTIAL' END, "updatedAt" = timezone('utc', now())
        WHERE id = $2::uuid AND "organizationId" = $3::uuid AND status IN ('${base}','PARTIAL') AND "totalPaise" - "paidPaise" - "creditedPaise" >= $1`, applied, doc.id, u.organizationId);
      if (!n) throw new ConflictException(`Note exceeds the outstanding amount of the ${credit ? 'invoice' : 'bill'}`);
      const L = (k: string) => this.ledger.sys(tx, u.organizationId, k); const partyId = credit ? doc.customerId : doc.vendorId;
      const number = await this.ledger.nextNumber(tx, u.organizationId, credit ? 'CREDITNOTE' : 'DEBITNOTE', credit ? 'CN' : 'DN');
      const je = await this.ledger.post(tx, u.organizationId, { date: day(b.date), memo: `${credit ? 'Credit' : 'Debit'} note ${number} against ${doc.number}`, source: credit ? 'CREDIT_NOTE' : 'DEBIT_NOTE', userId: u.id,
        lines: await (async () => {
          const tax = engine.postingLines(credit ? 'OUT' : 'IN', t);
          const out: { accountId: string; debit?: bigint; credit?: bigint; partyId?: string }[] = [];
          if (credit) {
            out.push({ accountId: await L('SALES'), debit: t.subtotal });
            for (const x of tax) out.push({ accountId: await L(x.systemKey!), debit: x.amount });
            out.push({ accountId: await L('AR'), credit: applied, partyId }, { accountId: await L('CUST_ADV'), credit: excess, partyId });
          } else {
            out.push({ accountId: await L('AP'), debit: t.total, partyId }, { accountId: doc.expenseAccountId, credit: t.subtotal });
            for (const x of tax) out.push({ accountId: x.systemKey ? await L(x.systemKey) : doc.expenseAccountId, credit: x.amount });
          }
          return out;
        })() });
      const made = await tx.booksNote.create({ data: { organizationId: u.organizationId, kind, number, invoiceId: credit ? doc.id : undefined, billId: credit ? undefined : doc.id, partyId, date: day(b.date), reason: b.reason, legalEntityId: entity.id, taxRegime: engine.regime, otherTaxPaise: t.other, subtotalPaise: t.subtotal, cgstPaise: t.cgst, sgstPaise: t.sgst, igstPaise: t.igst, cessPaise: t.cess, totalPaise: t.total, journalEntryId: je.id, createdById: u.id,
        lines: { create: t.lines.map((l) => ({ description: l.description, hsn: l.hsn, quantity: l.quantity, ratePaise: BigInt(l.ratePaise), gstRate: l.gstRate, taxablePaise: l.taxablePaise, taxPaise: l.taxPaise, cessRate: l.cessRate ?? 0, cessPaise: l.cessPaise, taxCode: l.taxCode, taxRateBps: l.taxRateBps, taxBreakdown: l.taxBreakdown })) } }, include: { lines: true } });
      if (excess) await tx.booksCredit.create({ data: { organizationId: u.organizationId, partyId, kind: 'NOTE', noteId: made.id, amountPaise: excess, date: day(b.date), reference: number, journalEntryId: je.id, createdById: u.id } });
      return made;
    });
    await this.log(u, `${kind.toLowerCase()}note.issued`, note.id, { number: note.number, totalPaise: Number(note.totalPaise) }); return note;
  }
  async voidNote(u: AuthUser, kind: 'CREDIT' | 'DEBIT', id: string) {
    const credit = kind === 'CREDIT';
    await this.prisma.$transaction(async (tx) => {
      const n = await tx.booksNote.findFirst({ where: { id, organizationId: u.organizationId, kind } }); if (!n) throw new NotFoundException('Note not found');
      const r = await tx.booksNote.updateMany({ where: { id, status: 'ISSUED' }, data: { status: 'VOID' } }); if (!r.count) throw new ConflictException('Note is already void');
      const table = credit ? 'books_invoices' : 'books_bills'; const base = credit ? 'SENT' : 'OPEN'; const docId = (credit ? n.invoiceId : n.billId)!;
      const kept = await tx.booksCredit.findFirst({ where: { noteId: id, voided: false } });
      if (kept && (kept.usedPaise > 0n || kept.refundedPaise > 0n)) throw new ConflictException('The credit from this note has already been used or refunded');
      if (kept) await tx.booksCredit.update({ where: { id: kept.id }, data: { voided: true } });
      await tx.$executeRawUnsafe(`UPDATE ${table} SET "creditedPaise" = "creditedPaise" - $1,
        status = CASE WHEN "paidPaise" + "creditedPaise" - $1 = "totalPaise" THEN (CASE WHEN "paidPaise" > 0 THEN 'PAID' ELSE 'CREDITED' END) WHEN "paidPaise" + "creditedPaise" - $1 > 0 THEN 'PARTIAL' ELSE '${base}' END, "updatedAt" = timezone('utc', now())
        WHERE id = $2::uuid AND status <> 'VOID'`, n.totalPaise - (kept?.amountPaise ?? 0n), docId);
      await this.ledger.reverse(tx, u.organizationId, n.journalEntryId!, u.id, `Void ${n.number}`);
    });
    await this.log(u, `${kind.toLowerCase()}note.voided`, id); return this.getNote(u, kind, id);
  }

  // ───────── bills from purchase orders ─────────
  private poRows(pos: any[], prods: Map<string, any>) {
    return pos.map((o) => { const lines = o.lines.map((l: any) => { const billable = l.receivedQty - l.returnedQty - l.billedQty; return { lineId: l.id, productId: l.productId, sku: prods.get(l.productId)?.sku, name: prods.get(l.productId)?.name, unitCostPaise: l.unitCostPaise, receivedQty: l.receivedQty, returnedQty: l.returnedQty, billedQty: l.billedQty, billableQty: Math.max(billable, 0), billableValuePaise: BigInt(Math.max(billable, 0)) * l.unitCostPaise }; });
      return { id: o.id, number: o.number, supplierId: o.supplierId, lines, billableValuePaise: lines.reduce((s: bigint, l: any) => s + l.billableValuePaise, 0n) }; }).filter((o) => o.billableValuePaise > 0n);
  }
  private async withProducts(pos: any[]) {
    const prods = new Map((await this.prisma.invProduct.findMany({ where: { id: { in: pos.flatMap((o) => o.lines.map((l: any) => l.productId)) } } })).map((p) => [p.id, p]));
    const sup = new Map((await this.prisma.invPartner.findMany({ where: { id: { in: pos.map((o) => o.supplierId) } } })).map((p) => [p.id, p.name]));
    return this.poRows(pos, prods).map((o) => ({ ...o, supplier: sup.get(o.supplierId) }));
  }
  async unbilledPOs(u: AuthUser) {
    const pos = await this.prisma.invPurchaseOrder.findMany({ where: { organizationId: u.organizationId, status: { in: ['PARTIAL', 'RECEIVED'] } }, include: { lines: true }, orderBy: { createdAt: 'desc' } });
    return this.withProducts(pos);
  }
  private async vendorFor(tx: Tx, org: string, supplierId: string) {
    const key = `inv.supplier:${supplierId}`;
    const link = await tx.integrationLink.findUnique({ where: { organizationId_key: { organizationId: org, key } } });
    if (link?.entityId) { const v = await tx.booksParty.findFirst({ where: { id: link.entityId, organizationId: org, deletedAt: null } }); if (v) return v; }
    const sup = await tx.invPartner.findFirst({ where: { id: supplierId, organizationId: org } }); if (!sup) throw new BadRequestException('Supplier not found');
    const v = (await tx.booksParty.findFirst({ where: { organizationId: org, kind: 'VENDOR', deletedAt: null, name: { equals: sup.name, mode: 'insensitive' } } }))
      ?? (await tx.booksParty.create({ data: { organizationId: org, kind: 'VENDOR', name: sup.name, email: sup.email ?? undefined, phone: sup.phone ?? undefined, address: sup.address ?? undefined } }));
    await tx.$executeRaw`INSERT INTO integration_links (id, "organizationId", key, "entityType", "entityId") VALUES (gen_random_uuid(), ${org}::uuid, ${key}, 'BooksParty', ${v.id}::uuid) ON CONFLICT ("organizationId", key) DO UPDATE SET "entityId" = EXCLUDED."entityId"`;
    return v;
  }
  /** Draft bill for the received-but-unbilled quantities of a PO. Debits GRNI (not an expense) so the goods-received accrual is cleared. */
  async billFromPO(u: AuthUser, b: d.PoBillDto) {
    await this.ledger.ensureChart(u.organizationId);
    const { entity, engine } = await taxContext(this.prisma, u.organizationId, day(b.issueDate));
    const gst = engine.regime === 'IN_GST';
    if (gst && b.taxCode) throw new BadRequestException('Tax codes are for VAT and sales tax companies');
    if (!gst && b.placeOfSupply) throw new BadRequestException('placeOfSupply applies to Indian GST only');
    if (!gst && !b.taxCode) throw new BadRequestException('Give the taxCode for this bill');
    const org = gst ? await this.orgState(u.organizationId) : entity.country;
    if (day(b.dueDate) < day(b.issueDate)) throw new BadRequestException('dueDate cannot be before issueDate');
    const bill = await this.prisma.$transaction(async (tx) => {
      const po = await tx.invPurchaseOrder.findFirst({ where: { id: b.purchaseOrderId, organizationId: u.organizationId }, include: { lines: true } }); if (!po) throw new NotFoundException('Purchase order not found');
      const todo = po.lines.map((l) => ({ l, n: l.receivedQty - l.returnedQty - l.billedQty })).filter((x) => x.n > 0);
      if (!todo.length) throw new ConflictException('Nothing left to bill on this purchase order (received goods are already billed)');
      for (const { l, n } of todo) {
        const r = await tx.$executeRaw`UPDATE inv_purchase_lines SET "billedQty" = "billedQty" + ${n}::int WHERE id = ${l.id}::uuid AND "receivedQty" - "returnedQty" - "billedQty" >= ${n}::int`;
        if (!r) throw new ConflictException('The purchase order changed while billing — try again');
      }
      const vendor = await this.vendorFor(tx, u.organizationId, po.supplierId); const pos = gst ? (b.placeOfSupply ?? vendor.stateCode ?? org) : org;
      const prods = new Map((await tx.invProduct.findMany({ where: { id: { in: todo.map((x) => x.l.productId) } } })).map((p) => [p.id, p]));
      const t = engine.compute(todo.map(({ l, n }) => ({ description: `${prods.get(l.productId)?.sku} – ${prods.get(l.productId)?.name} (${po.number})`, hsn: prods.get(l.productId)?.hsn ?? undefined, quantity: n, ratePaise: Number(l.unitCostPaise), gstRate: gst ? (prods.get(l.productId)?.gstRate ?? 0) : undefined, taxCode: b.taxCode })), { sellerRegion: org, buyerRegion: pos });
      const grni = await this.ledger.sys(tx, u.organizationId, 'GRNI');
      return tx.booksBill.create({ data: { organizationId: u.organizationId, vendorId: vendor.id, vendorRef: b.vendorRef, expenseAccountId: grni, purchaseOrderId: po.id, issueDate: day(b.issueDate), dueDate: day(b.dueDate), placeOfSupply: pos, notes: `Raised from purchase order ${po.number}`, legalEntityId: entity.id, taxRegime: engine.regime, otherTaxPaise: t.other,
        subtotalPaise: t.subtotal, cgstPaise: t.cgst, sgstPaise: t.sgst, igstPaise: t.igst, totalPaise: t.total,
        lines: { create: t.lines.map((l, i) => ({ poLineId: todo[i].l.id, description: l.description, hsn: l.hsn, quantity: l.quantity, ratePaise: BigInt(l.ratePaise), gstRate: l.gstRate, taxablePaise: l.taxablePaise, taxPaise: l.taxPaise, taxCode: l.taxCode, taxRateBps: l.taxRateBps, taxBreakdown: l.taxBreakdown })) } }, include: { lines: true } });
    });
    await this.log(u, 'bill.from_po', bill.id, { purchaseOrderId: b.purchaseOrderId }); return bill;
  }
  /** Gives back the quantities a PO bill reserved (draft deleted or bill voided). Must run inside the caller's transaction. */
  async releasePoQty(tx: Tx, billId: string) {
    const lines = await tx.booksBillLine.findMany({ where: { billId, poLineId: { not: null } } });
    for (const l of lines) await tx.$executeRaw`UPDATE inv_purchase_lines SET "billedQty" = "billedQty" - ${Math.round(Number(l.quantity))}::int WHERE id = ${l.poLineId}::uuid`;
  }
  async grniReport(u: AuthUser) {
    const pos = await this.prisma.invPurchaseOrder.findMany({ where: { organizationId: u.organizationId, status: { in: ['PARTIAL', 'RECEIVED'] } }, include: { lines: true } });
    const rows = (await this.withProducts(pos)).map((o) => ({ purchaseOrderId: o.id, number: o.number, supplier: o.supplier, unbilledValuePaise: Number(o.billableValuePaise) }));
    await this.ledger.ensureChart(u.organizationId);
    const g = await this.prisma.$queryRaw<{ bal: bigint | null }[]>`SELECT COALESCE(SUM(l."creditPaise" - l."debitPaise"), 0) AS bal FROM books_journal_lines l JOIN books_accounts a ON a.id = l."accountId" WHERE a."organizationId" = ${u.organizationId}::uuid AND a."systemKey" = 'GRNI'`;
    const gl = Number(g[0]?.bal ?? 0n); const po = rows.reduce((s, r) => s + r.unbilledValuePaise, 0);
    return { rows, purchaseOrderUnbilledPaise: po, glBalancePaise: gl, otherPaise: gl - po, note: 'Other = stock received without a purchase order and manual postings; clear those with a manual journal.' };
  }

  // ───────── payroll payments ─────────
  async salaryRuns(u: AuthUser) {
    const runs = await this.prisma.hrPayrollRun.findMany({ where: { organizationId: u.organizationId, status: 'FINALIZED' }, orderBy: { month: 'desc' } });
    const pays = await this.prisma.booksSalaryPayment.findMany({ where: { runId: { in: runs.map((r) => r.id) } } });
    const links = await this.prisma.integrationLink.findMany({ where: { organizationId: u.organizationId, key: { in: runs.map((r) => `hr.payroll:${r.id}`) } } });
    return runs.map((r) => ({ runId: r.id, month: r.month, netPaise: r.totalNetPaise, journalPosted: links.some((l) => l.key === `hr.payroll:${r.id}`), payment: pays.find((p) => p.runId === r.id) ?? null }));
  }
  async paySalary(u: AuthUser, b: d.SalaryPaymentDto) {
    await this.ledger.ensureChart(u.organizationId);
    const acct = await this.prisma.booksAccount.findFirst({ where: { id: b.accountId, organizationId: u.organizationId, type: 'ASSET', isActive: true, OR: [{ systemKey: null }, { systemKey: { in: ['BANK', 'CASH'] } }] } });
    if (!acct) throw new BadRequestException('accountId must be an active bank or cash account');
    const pay = await this.prisma.$transaction(async (tx) => {
      const run = await tx.hrPayrollRun.findFirst({ where: { id: b.runId, organizationId: u.organizationId } }); if (!run) throw new NotFoundException('Payroll run not found');
      if (run.status !== 'FINALIZED') throw new ConflictException('Only finalized payroll runs can be paid');
      if (!(await tx.integrationLink.findUnique({ where: { organizationId_key: { organizationId: u.organizationId, key: `hr.payroll:${run.id}` } } }))) throw new ConflictException('The payroll journal has not been posted to Books yet — wait a moment and retry');
      if (run.totalNetPaise <= 0n) throw new ConflictException('Nothing to pay for this run');
      const exists = await tx.booksSalaryPayment.findUnique({ where: { runId: run.id } }); if (exists) throw new ConflictException('This payroll run has already been paid');
      const je = await this.ledger.post(tx, u.organizationId, { date: day(b.date), memo: `Salary payment ${run.month}`, source: 'PAYROLL_PAYMENT', sourceId: run.id, userId: u.id, lines: [{ accountId: await this.ledger.sys(tx, u.organizationId, 'SALARY_PAY'), debit: run.totalNetPaise }, { accountId: acct.id, credit: run.totalNetPaise }] });
      return tx.booksSalaryPayment.create({ data: { organizationId: u.organizationId, runId: run.id, month: run.month, amountPaise: run.totalNetPaise, date: day(b.date), accountId: acct.id, reference: b.reference, journalEntryId: je.id, createdById: u.id } });
    }).catch((e) => { if (e?.code === 'P2002') throw new ConflictException('This payroll run has already been paid'); throw e; });
    await this.log(u, 'salary.paid', pay.id, { month: pay.month }); return pay;
  }

  // ───────── payables aging ─────────
  async payablesAging(u: AuthUser) {
    const open = await this.prisma.booksBill.findMany({ where: { organizationId: u.organizationId, status: { in: ['OPEN', 'PARTIAL'] } }, include: { vendor: { select: { id: true, name: true } } } });
    const today = (await orgDate(this.prisma, u.organizationId)).getTime(); const by = new Map<string, any>();
    for (const i of open) {
      const out = Number(i.totalPaise - i.paidPaise - i.creditedPaise); const late = Math.floor((today - i.dueDate.getTime()) / 86400000);
      const bk = late <= 0 ? 'current' : late <= 30 ? 'd1_30' : late <= 60 ? 'd31_60' : late <= 90 ? 'd61_90' : 'd90plus';
      const row = by.get(i.vendorId) ?? { vendorId: i.vendorId, vendor: i.vendor.name, current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90plus: 0, totalPaise: 0 };
      row[bk] += out; row.totalPaise += out; by.set(i.vendorId, row);
    }
    const rows = [...by.values()].sort((a, b) => b.totalPaise - a.totalPaise); const totals: any = { totalPaise: rows.reduce((s, r) => s + r.totalPaise, 0) };
    for (const k of ['current', 'd1_30', 'd31_60', 'd61_90', 'd90plus']) totals[k] = rows.reduce((s, r) => s + r[k], 0);
    return { rows, totals };
  }
}
