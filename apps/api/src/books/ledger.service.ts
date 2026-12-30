import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { orgDate } from '../common/time';
import { DEFAULT_COA, TAX_COA } from './coa';
import { primaryEntity } from './tax/entity';

export type Tx = Prisma.TransactionClient;
export interface PostLine { accountId: string; debit?: bigint; credit?: bigint; partyId?: string | null; description?: string }

@Injectable()
export class LedgerService {
  constructor(private prisma: PrismaService) {}

  /** Idempotently creates the default chart for an organization. */
  async ensureChart(orgId: string) {
    const keys = DEFAULT_COA.filter((a) => a.systemKey).map((a) => a.systemKey!);
    if ((await this.prisma.booksAccount.count({ where: { organizationId: orgId, systemKey: { in: keys } } })) === keys.length) return;
    // New org, or a chart created before newer system accounts (inventory/COGS) existed: add what is missing.
    await this.prisma.booksAccount.createMany({ data: DEFAULT_COA.map((a) => ({ ...a, organizationId: orgId })), skipDuplicates: true });
    await this.prisma.booksAccount.updateMany({ where: { organizationId: orgId, code: '5000', systemKey: null }, data: { systemKey: 'COGS' } });
    await this.prisma.booksAccount.updateMany({ where: { organizationId: orgId, code: '2200', systemKey: null }, data: { systemKey: 'TDS_PAY' } });
    // If a custom account already occupies a default code, the system account moves to the next free code instead of being skipped.
    const have = new Set((await this.prisma.booksAccount.findMany({ where: { organizationId: orgId, systemKey: { in: keys } }, select: { systemKey: true } })).map((a) => a.systemKey));
    for (const a of DEFAULT_COA.filter((x) => x.systemKey && !have.has(x.systemKey))) {
      const taken = new Set((await this.prisma.booksAccount.findMany({ where: { organizationId: orgId }, select: { code: true } })).map((x) => x.code));
      let code = Number(a.code); while (taken.has(String(code))) code++;
      await this.prisma.booksAccount.create({ data: { ...a, code: String(code), organizationId: orgId } });
    }
  }

  /** The VAT / sales tax accounts, made only for companies that use them, so GST charts stay as they were. */
  async ensureTaxAccounts(orgId: string) {
    await this.ensureChart(orgId);
    for (const a of TAX_COA) {
      if (await this.prisma.booksAccount.findFirst({ where: { organizationId: orgId, systemKey: a.systemKey }, select: { id: true } })) continue;
      const taken = new Set((await this.prisma.booksAccount.findMany({ where: { organizationId: orgId }, select: { code: true } })).map((x) => x.code));
      let code = Number(a.code); while (taken.has(String(code))) code++;
      await this.prisma.booksAccount.createMany({ data: [{ ...a, code: String(code), organizationId: orgId }], skipDuplicates: true });
    }
  }

  async sys(tx: Tx | PrismaService, orgId: string, key: string): Promise<string> {
    const a = await tx.booksAccount.findFirst({ where: { organizationId: orgId, systemKey: key }, select: { id: true } });
    if (!a) throw new BadRequestException(`System account ${key} missing`);
    return a.id;
  }

  async nextNumber(tx: Tx, orgId: string, key: string, prefix: string) {
    const r = await tx.$queryRaw<{ n: number }[]>`
      INSERT INTO books_sequences ("organizationId", key, next) VALUES (${orgId}::uuid, ${key}, 2)
      ON CONFLICT ("organizationId", key) DO UPDATE SET next = books_sequences.next + 1
      RETURNING next - 1 AS n`;
    return `${prefix}-${String(r[0].n).padStart(5, '0')}`;
  }

  /** Posts a balanced journal entry. Throws on imbalance or foreign accounts. */
  async post(tx: Tx, orgId: string, e: { date: Date; memo: string; source: string; sourceId?: string; reversesId?: string; userId?: string; lines: PostLine[] }) {
    const lines = e.lines.filter((l) => (l.debit ?? 0n) > 0n || (l.credit ?? 0n) > 0n);
    if (lines.length < 2) throw new BadRequestException('A journal entry needs at least two non-zero lines');
    let d = 0n, c = 0n;
    for (const l of lines) {
      if ((l.debit ?? 0n) > 0n && (l.credit ?? 0n) > 0n) throw new BadRequestException('A line cannot have both debit and credit');
      d += l.debit ?? 0n; c += l.credit ?? 0n;
    }
    if (d !== c) throw new BadRequestException(`Entry is unbalanced: debit ${d} ≠ credit ${c}`);
    const ids = [...new Set(lines.map((l) => l.accountId))];
    const found = await tx.booksAccount.count({ where: { id: { in: ids }, organizationId: orgId, isActive: true } });
    if (found !== ids.length) throw new BadRequestException('One or more accounts are invalid or inactive');
    const lock = await tx.booksPeriodLock.findUnique({ where: { organizationId: orgId } });
    if (lock && e.date <= lock.lockedThrough) throw new BadRequestException(`Books are locked through ${lock.lockedThrough.toISOString().slice(0, 10)} — cannot post an entry dated ${e.date.toISOString().slice(0, 10)}`);
    const number = await this.nextNumber(tx, orgId, 'JE', 'JE');
    const entity = await primaryEntity(tx, orgId);
    return tx.booksJournalEntry.create({
      data: { organizationId: orgId, legalEntityId: entity.id, number, date: e.date, memo: e.memo, source: e.source, sourceId: e.sourceId, reversesId: e.reversesId, createdById: e.userId,
        lines: { create: lines.map((l) => ({ accountId: l.accountId, partyId: l.partyId ?? undefined, debitPaise: l.debit ?? 0n, creditPaise: l.credit ?? 0n, description: l.description })) } },
    });
  }

  /** Posts the mirror image of an entry. */
  async reverse(tx: Tx, orgId: string, entryId: string, userId: string, memo: string) {
    const orig = await tx.booksJournalEntry.findFirst({ where: { id: entryId, organizationId: orgId }, include: { lines: true } });
    if (!orig) throw new BadRequestException('Entry not found');
    if (await tx.booksJournalEntry.findFirst({ where: { reversesId: entryId, organizationId: orgId } })) throw new BadRequestException('Entry already reversed');
    return this.post(tx, orgId, { date: await orgDate(tx, orgId), memo, source: 'REVERSAL', reversesId: entryId, userId, lines: orig.lines.map((l) => ({ accountId: l.accountId, partyId: l.partyId, debit: l.creditPaise, credit: l.debitPaise })) });
  }
}
