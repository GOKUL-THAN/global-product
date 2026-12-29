/** The legal entity of an organization (one for now), its exchange rates and the tax engine that applies to it. */
import { BadRequestException } from '@nestjs/common';
import type { BooksLegalEntity, Prisma, PrismaClient } from '@prisma/client';
import { configurableTax, indiaGst, TaxCode, TaxEngine } from './engine';

export type Db = PrismaClient | Prisma.TransactionClient;

/** The organization's primary entity, created on first use for organizations made after the migration. */
export async function primaryEntity(db: Db, organizationId: string): Promise<BooksLegalEntity> {
  const where = { organizationId, isPrimary: true };
  const found = await db.booksLegalEntity.findFirst({ where });
  if (found) return found;
  const org = await db.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { name: true } });
  await db.booksLegalEntity.createMany({ data: [{ organizationId, name: org.name, isPrimary: true }], skipDuplicates: true });
  return db.booksLegalEntity.findFirstOrThrow({ where });
}

/** Tax codes in force on a date: the latest version of each code that had started by then. */
export async function codesOn(db: Db, entity: BooksLegalEntity, date: Date, withInactive = false): Promise<Map<string, TaxCode>> {
  const rows = await db.booksTaxCode.findMany({ where: { organizationId: entity.organizationId, legalEntityId: entity.id, effectiveFrom: { lte: date } }, orderBy: { effectiveFrom: 'desc' } });
  const out = new Map<string, TaxCode>(), seen = new Set<string>();
  for (const r of rows) {
    if (seen.has(r.code)) continue;
    seen.add(r.code);
    if (r.isActive || withInactive) out.set(r.code, { code: r.code, name: r.name, rateBps: r.rateBps, components: r.components as unknown as TaxCode['components'] });
  }
  return out;
}

export async function taxContext(db: Db, organizationId: string, date: Date, withInactive = false): Promise<{ entity: BooksLegalEntity; engine: TaxEngine }> {
  const entity = await primaryEntity(db, organizationId);
  if (entity.taxRegime === 'IN_GST') return { entity, engine: indiaGst };
  return { entity, engine: configurableTax(entity.taxRegime as 'VAT' | 'SALES_TAX', await codesOn(db, entity, date, withInactive)) };
}

/** For screens and jobs that only know GST: says so instead of charging the wrong tax. */
export async function requireGst(db: Db, organizationId: string, what: string): Promise<BooksLegalEntity> {
  const entity = await primaryEntity(db, organizationId);
  if (entity.taxRegime !== 'IN_GST') throw new BadRequestException(`${what} works with Indian GST only, and this company uses ${entity.taxRegime === 'VAT' ? 'VAT' : 'sales tax'}`);
  return entity;
}

/** Base currency per one unit of `currency`: the latest stored rate on or before the date, or null. */
export async function storedRate(db: Db, entity: BooksLegalEntity, currency: string, date: Date): Promise<number | null> {
  const r = await db.booksExchangeRate.findFirst({ where: { organizationId: entity.organizationId, legalEntityId: entity.id, currency, rateDate: { lte: date } }, orderBy: { rateDate: 'desc' } });
  return r ? Number(r.rate) : null;
}
