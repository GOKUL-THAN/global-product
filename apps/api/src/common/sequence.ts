import type { Prisma } from '@prisma/client';

/** Gapless per-organization numbering; call inside the transaction that creates the record. */
export async function nextCode(tx: Prisma.TransactionClient, organizationId: string, key: string) {
  const r = await tx.$queryRaw<{ n: number }[]>`
    INSERT INTO module_sequences ("organizationId", key, next) VALUES (${organizationId}::uuid, ${key}, 2)
    ON CONFLICT ("organizationId", key) DO UPDATE SET next = module_sequences.next + 1
    RETURNING next - 1 AS n`;
  return `${key}-${String(r[0].n).padStart(5, '0')}`;
}
