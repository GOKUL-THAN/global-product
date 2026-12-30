import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { LedgerService } from '../books/ledger.service';
import { taxContext } from '../books/tax/entity';
import { STATE_RE } from '../books/coa';

type Tx = Prisma.TransactionClient;
import { orgDate } from '../common/time';
const day = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** How each kind of inventory value change is booked: [debit system account, credit system account]. */
const VALUE_POSTINGS: Record<string, [string, string, string]> = {
  PO_RECEIPT: ['INVENTORY', 'GRNI', 'Goods received'],
  DIRECT_RECEIPT: ['INVENTORY', 'GRNI', 'Stock received'],
  PO_RETURN: ['GRNI', 'INVENTORY', 'Goods returned to supplier'],
  SO_RETURN: ['INVENTORY', 'COGS', 'Customer return restocked'],
  ADJUST_IN: ['INVENTORY', 'INV_ADJ', 'Stock adjustment (gain)'],
  ADJUST_OUT: ['INV_ADJ', 'INVENTORY', 'Stock adjustment (loss)'],
  DIRECT_ISSUE: ['INV_ADJ', 'INVENTORY', 'Stock issued'],
  LANDED_INV: ['INVENTORY', 'LANDED_CLR', 'Landed cost added to stock'],
  LANDED_COGS: ['COGS', 'LANDED_CLR', 'Landed cost on goods already sold'],
};

/** Books-side consumers of events from CRM and Inventory. Every handler is idempotent and runs inside the dispatcher's transaction. */
@Injectable()
export class BooksIntegration {
  constructor(private ledger: LedgerService) {}

  private async booksEnabled(tx: Tx, org: string) {
    return (await tx.subscription.count({ where: { organizationId: org, status: 'ACTIVE', product: { key: 'books' } } })) > 0;
  }
  /** Returns true if this call won the right to do the work (false → already done). */
  private async claim(tx: Tx, org: string, key: string) {
    return (await tx.$executeRaw`INSERT INTO integration_links (id, "organizationId", key) VALUES (gen_random_uuid(), ${org}::uuid, ${key}) ON CONFLICT ("organizationId", key) DO NOTHING`) === 1;
  }
  private async setLink(tx: Tx, org: string, key: string, entityType: string, entityId: string) {
    await tx.$executeRaw`UPDATE integration_links SET "entityType" = ${entityType}, "entityId" = ${entityId}::uuid WHERE "organizationId" = ${org}::uuid AND key = ${key}`;
  }
  private async linked(tx: Tx, org: string, key: string) {
    return tx.integrationLink.findUnique({ where: { organizationId_key: { organizationId: org, key } } });
  }
  private async orgState(tx: Tx, org: string) {
    const o = await tx.organization.findUnique({ where: { id: org }, select: { stateCode: true } });
    if (!o?.stateCode || !STATE_RE.test(o.stateCode)) throw new BadRequestException('Organization GSTIN / state is not set — add it under Admin → Organization, then retry');
    return o.stateCode;
  }

  /** Finds or creates the Books customer mirroring an external record (CRM account/contact, inventory partner). */
  private async customerFor(tx: Tx, org: string, key: string, data: { name: string; email?: string | null; phone?: string | null; address?: string | null; gstin?: string | null }) {
    const ex = await this.linked(tx, org, key);
    if (ex?.entityId) return ex.entityId;
    const gstin = data.gstin && /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(data.gstin) ? data.gstin : undefined;
    const party = await tx.booksParty.create({ data: { organizationId: org, kind: 'CUSTOMER', name: data.name, email: data.email ?? undefined, phone: data.phone ?? undefined, address: data.address ?? undefined, gstin, stateCode: gstin?.slice(0, 2) } });
    await tx.$executeRaw`INSERT INTO integration_links (id, "organizationId", key, "entityType", "entityId") VALUES (gen_random_uuid(), ${org}::uuid, ${key}, 'BooksParty', ${party.id}::uuid) ON CONFLICT ("organizationId", key) DO UPDATE SET "entityType" = 'BooksParty', "entityId" = ${party.id}::uuid`;
    return party.id;
  }

  /** Drafts raised by other products. A VAT or sales tax company gets no tax on them: the person picks the code. */
  private async draftInvoice(tx: Tx, org: string, customerId: string, lines: { description: string; hsn?: string; quantity: number; ratePaise: number; gstRate: number }[], notes: string, placeOfSupply?: string, money?: { currency: string; fxRate: number }) {
    await this.ledger.ensureChart(org);
    const issue = await orgDate(tx, org); const due = new Date(issue.getTime() + 30 * 86400e3);
    const { entity, engine } = await taxContext(tx, org, issue);
    const gst = engine.regime === 'IN_GST';
    const orgState = gst ? await this.orgState(tx, org) : entity.country;
    const party = await tx.booksParty.findUniqueOrThrow({ where: { id: customerId } });
    const pos = gst ? (placeOfSupply ?? party.stateCode ?? orgState) : orgState;
    // Foreign documents are booked in the base currency at the quoted rate, as when entered in Books directly.
    const foreign = money && money.currency !== entity.baseCurrency ? money : null;
    const booked = foreign ? lines.map((l) => ({ ...l, ratePaise: Math.round(l.ratePaise * foreign.fxRate) })) : lines;
    const fx = foreign ? { currency: foreign.currency, fxRate: foreign.fxRate, foreignTotal: engine.compute(lines, { sellerRegion: 'home', buyerRegion: 'away' }).total } : { currency: entity.baseCurrency };
    const t = engine.compute(booked, { sellerRegion: orgState, buyerRegion: pos });
    const note = gst ? notes : `${notes} No tax has been added: enter the tax code on each line before issuing.`;
    return tx.booksInvoice.create({ data: { organizationId: org, customerId, issueDate: issue, dueDate: due, placeOfSupply: pos, notes: note, ...fx, legalEntityId: entity.id, taxRegime: engine.regime, subtotalPaise: t.subtotal, cgstPaise: t.cgst, sgstPaise: t.sgst, igstPaise: t.igst, otherTaxPaise: t.other, totalPaise: t.total,
      lines: { create: t.lines.map((l) => ({ description: l.description, hsn: l.hsn, quantity: l.quantity, ratePaise: BigInt(l.ratePaise), gstRate: l.gstRate, taxablePaise: l.taxablePaise, taxPaise: l.taxPaise })) } } });
  }

  /**
   * A sales order raised from a CRM quote was billed when the quote was accepted, so shipping it must not bill again.
   * Returns that invoice. A voided one does not count: then the shipment drafts the bill as usual.
   */
  private async quoteInvoice(tx: Tx, org: string, orderId: string) {
    const from = await tx.integrationLink.findFirst({ where: { organizationId: org, entityId: orderId, key: { startsWith: 'crm.quote.so:' } } });
    if (!from) return null;
    const quoteId = from.key.slice('crm.quote.so:'.length);
    const quote = await tx.crmQuote.findFirst({ where: { id: quoteId, organizationId: org } });
    if (!quote) return null;
    const links = await tx.integrationLink.findMany({ where: { organizationId: org, key: { in: [`crm.quote:${quoteId}`, `crm.deal.won:${quote.dealId}`] }, entityType: 'BooksInvoice' } });
    const invoice = await tx.booksInvoice.findFirst({ where: { organizationId: org, id: { in: links.map((l) => l.entityId!) }, status: { not: 'VOID' } } });
    if (invoice) return invoice.id;
    // The acceptance has not reached Books yet: fail now and be retried, rather than bill twice.
    const waiting = await tx.outboxEvent.findFirst({ where: { organizationId: org, type: 'crm.deal.won', publishedAt: null, payload: { path: ['quoteId'], equals: quoteId } } });
    if (waiting) throw new BadRequestException('Waiting for the accepted quote to be invoiced first');
    return null;
  }

  // ───────── CRM: deal won → Books customer + draft invoice ─────────
  async onDealWon(tx: Tx, org: string, p: { dealId: string; accountId?: string; contactId?: string; amountPaise: number; quoteId?: string }, _eventId: string) {
    if (!(await this.booksEnabled(tx, org))) return;
    if (!(await this.claim(tx, org, `crm.deal.won:${p.dealId}`))) return;
    const deal = await tx.crmDeal.findFirst({ where: { id: p.dealId, organizationId: org }, include: { account: true, contact: true } });
    if (!deal) return;
    let customerId: string | undefined;
    if (deal.account) customerId = await this.customerFor(tx, org, `crm.account:${deal.account.id}`, { name: deal.account.name, phone: deal.account.phone, gstin: deal.account.gstin, address: [deal.account.city, deal.account.state].filter(Boolean).join(', ') || null });
    else if (deal.contact) customerId = await this.customerFor(tx, org, `crm.contact:${deal.contact.id}`, { name: `${deal.contact.firstName} ${deal.contact.lastName}`.trim(), email: deal.contact.email, phone: deal.contact.phone });
    if (!customerId) return; // a deal with neither account nor contact has nobody to bill
    // Won through an accepted quote: bill exactly what was quoted (its lines, HSN, GST rates and place of supply), not one lump-sum line.
    const quote = p.quoteId ? await tx.crmQuote.findFirst({ where: { id: p.quoteId, organizationId: org, dealId: p.dealId, status: 'ACCEPTED' }, include: { lines: { orderBy: { position: 'asc' } } } }) : null;
    if (quote && quote.subtotalPaise > 0n) {
      const inv = await this.draftInvoice(tx, org, customerId, quote.lines.map((l) => ({ description: l.description, hsn: l.hsn ?? undefined, quantity: l.quantity, ratePaise: Number(l.ratePaise), gstRate: l.gstRate })), `Created from accepted quote ${quote.number} (${quote.title}) for CRM deal "${deal.name}".`, quote.stateCode ?? undefined, { currency: quote.currency, fxRate: Number(quote.fxRate) });
      await this.setLink(tx, org, `crm.deal.won:${p.dealId}`, 'BooksInvoice', inv.id);
      await tx.$executeRaw`INSERT INTO integration_links (id, "organizationId", key, "entityType", "entityId") VALUES (gen_random_uuid(), ${org}::uuid, ${`crm.quote:${quote.id}`}, 'BooksInvoice', ${inv.id}::uuid) ON CONFLICT ("organizationId", key) DO NOTHING`;
      await tx.auditLog.create({ data: { organizationId: org, action: 'integration.crm_quote_accepted.invoice_drafted', entity: 'books_invoice', entityId: inv.id, metadata: { dealId: p.dealId, quote: quote.number, quoteTotalPaise: Number(quote.totalPaise), invoiceTotalPaise: Number(inv.totalPaise) } } });
      return;
    }
    if (Number(deal.amountPaise) <= 0) { await this.setLink(tx, org, `crm.deal.won:${p.dealId}`, 'BooksParty', customerId); return; }
    const inv = await this.draftInvoice(tx, org, customerId, [{ description: `Deal: ${deal.name}`, quantity: 1, ratePaise: Number(deal.amountPaise), gstRate: 18 }], `Auto-created from won CRM deal "${deal.name}". Deal amount treated as tax-exclusive at 18% GST — review before issuing.`);
    await this.setLink(tx, org, `crm.deal.won:${p.dealId}`, 'BooksInvoice', inv.id);
    await tx.auditLog.create({ data: { organizationId: org, action: 'integration.crm_deal_won.invoice_drafted', entity: 'books_invoice', entityId: inv.id, metadata: { dealId: p.dealId } } });
  }

  // ───────── Inventory: valuation changes → journal entries ─────────
  async onInventoryValue(tx: Tx, org: string, p: { kind: string; valuePaise: number; refId: string; note?: string }, eventId: string) {
    if (!(await this.booksEnabled(tx, org))) return;
    const m = VALUE_POSTINGS[p.kind]; if (!m) throw new BadRequestException(`Unknown inventory value kind ${p.kind}`);
    if (!(await this.claim(tx, org, `inv.value:${eventId}`))) return;
    await this.postValue(tx, org, m[0], m[1], BigInt(p.valuePaise), `${m[2]}${p.note ? ` – ${p.note}` : ''}`, p.refId);
  }
  private async postValue(tx: Tx, org: string, dr: string, cr: string, amount: bigint, memo: string, refId: string, source = 'INVENTORY') {
    if (amount <= 0n) return;
    await this.ledger.ensureChart(org);
    await this.ledger.post(tx, org, { date: await orgDate(tx, org), memo, source, sourceId: refId, lines: [{ accountId: await this.ledger.sys(tx, org, dr), debit: amount }, { accountId: await this.ledger.sys(tx, org, cr), credit: amount }] });
  }

  // ───────── People: finalized payroll → salary expense journal ─────────
  async onPayrollFinalized(tx: Tx, org: string, p: { runId: string; month: string; totalNetPaise: number }, _eventId: string) {
    if (!(await this.booksEnabled(tx, org))) return;
    // A run reopened before this event was handled has nothing to book.
    if (!(await tx.hrPayrollRun.findFirst({ where: { id: p.runId, organizationId: org, status: 'FINALIZED' } }))) return;
    if (!(await this.claim(tx, org, `hr.payroll:${p.runId}`))) return;
    // salary cost after loss of pay is the expense; net pay is owed to staff, configured deductions are owed to third parties
    const run = await tx.hrPayrollRun.findUniqueOrThrow({ where: { id: p.runId } });
    const owed = run.totalDeductionsPaise + run.totalEmployerPaise;
    const cost = run.totalNetPaise + owed;
    if (cost <= 0n) return;
    await this.ledger.ensureChart(org);
    await this.ledger.post(tx, org, { date: await orgDate(tx, org), memo: `Payroll ${p.month}`, source: 'PAYROLL', sourceId: p.runId, lines: [
      { accountId: await this.ledger.sys(tx, org, 'SALARY_EXP'), debit: cost },
      { accountId: await this.ledger.sys(tx, org, 'SALARY_PAY'), credit: run.totalNetPaise },
      { accountId: await this.ledger.sys(tx, org, 'PAY_DEDUCT'), credit: owed },
    ] });
  }

  async onPayrollReversed(tx: Tx, org: string, p: { runId: string; month: string }, _eventId: string) {
    const link = await this.linked(tx, org, `hr.payroll:${p.runId}`);
    if (!link) return;
    const entries = await tx.booksJournalEntry.findMany({ where: { organizationId: org, source: 'PAYROLL', sourceId: p.runId }, orderBy: { createdAt: 'desc' } });
    for (const e of entries) {
      if (await tx.booksJournalEntry.findFirst({ where: { organizationId: org, reversesId: e.id } })) continue;
      await this.ledger.reverse(tx, org, e.id, undefined as unknown as string, `Payroll ${p.month} reopened`);
    }
    await tx.integrationLink.delete({ where: { id: link.id } });
  }

  // ───────── Expense: approved claim → expense journal, amount owed to the claimant ─────────
  async onClaimApproved(tx: Tx, org: string, p: { claimId: string }, _eventId: string) {
    if (!(await this.booksEnabled(tx, org))) return;
    const key = `exp.claim:${p.claimId}`;
    if (!(await this.claim(tx, org, key))) return;
    const c = await tx.expClaim.findFirst({ where: { id: p.claimId, organizationId: org } });
    if (!c) return;
    await this.postValue(tx, org, 'CLAIM_EXP', 'EMP_PAY', c.totalPaise, `Expense claim ${c.code} – ${c.title}`, c.id, 'EXPENSE_CLAIM');
    await this.setLink(tx, org, key, 'ExpClaim', c.id);
  }

  // ───────── Projects: billed time → customer + draft invoice ─────────
  async onTimeBilled(tx: Tx, org: string, p: { batchId: string; batchNumber: string; projectId: string; projectCode: string; projectName: string; clientName: string; clientEmail?: string | null; lines: { description: string; minutes: number; ratePaise: number }[] }, _eventId: string) {
    if (!(await this.booksEnabled(tx, org))) return;
    const key = `proj.bill:${p.batchId}`;
    if (!(await this.claim(tx, org, key))) return;
    const customerId = await this.customerFor(tx, org, `proj.client:${p.projectId}`, { name: p.clientName, email: p.clientEmail });
    // quantity in hours, rounded to thousandths exactly as Projects computed the batch amount
    const inv = await this.draftInvoice(tx, org, customerId, p.lines.map((l) => ({ description: l.description, hsn: '998311', quantity: Math.round((l.minutes * 1000) / 60) / 1000, ratePaise: l.ratePaise, gstRate: 18 })), `Time billed from project ${p.projectCode} (${p.batchNumber}). Review before issuing.`);
    await this.setLink(tx, org, key, 'BooksInvoice', inv.id);
    await tx.auditLog.create({ data: { organizationId: org, action: 'integration.project_time.invoice_drafted', entity: 'books_invoice', entityId: inv.id, metadata: { batchId: p.batchId } } });
  }

  // ───────── Inventory: shipment → COGS journal + draft sales invoice ─────────
  async onShipment(tx: Tx, org: string, p: { orderId: string; number?: string; costPaise: number; partnerId: string; lines: { productId: string; qty: number; unitPricePaise: number }[] }, eventId: string) {
    if (!(await this.booksEnabled(tx, org))) return;
    if (!(await this.claim(tx, org, `inv.ship:${eventId}`))) return;
    await this.postValue(tx, org, 'COGS', 'INVENTORY', BigInt(p.costPaise), `Cost of goods sold – ${p.number ?? 'shipment'}`, p.orderId);
    const billed = await this.quoteInvoice(tx, org, p.orderId);
    if (billed) {
      await tx.auditLog.create({ data: { organizationId: org, action: 'integration.shipment.already_invoiced', entity: 'books_invoice', entityId: billed, metadata: { salesOrderId: p.orderId } } });
      return;
    }
    const partner = await tx.invPartner.findFirst({ where: { id: p.partnerId, organizationId: org } });
    if (!partner) throw new BadRequestException('Shipment customer no longer exists');
    const customerId = await this.customerFor(tx, org, `inv.partner:${partner.id}`, { name: partner.name, email: partner.email, phone: partner.phone, address: partner.address });
    const prods = await tx.invProduct.findMany({ where: { id: { in: p.lines.map((l) => l.productId) }, organizationId: org } });
    const inv = await this.draftInvoice(tx, org, customerId, p.lines.map((l) => { const pr = prods.find((x) => x.id === l.productId); return { description: pr ? `${pr.sku} – ${pr.name}` : 'Goods', hsn: pr?.hsn ?? undefined, quantity: l.qty, ratePaise: l.unitPricePaise, gstRate: pr?.gstRate ?? 18 }; }), `Auto-created from shipment of ${p.number ?? 'sales order'}. Review before issuing.`);
    await this.setLink(tx, org, `inv.ship:${eventId}`, 'BooksInvoice', inv.id);
    await tx.auditLog.create({ data: { organizationId: org, action: 'integration.shipment.invoice_drafted', entity: 'books_invoice', entityId: inv.id, metadata: { salesOrderId: p.orderId } } });
  }
}
