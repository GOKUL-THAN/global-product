import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma = globalForPrisma.prisma ?? new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
});

// Audit records are append-only: nothing in the application may change or remove them.
const globalForAudit = globalThis as unknown as { __gmaAuditGuard?: boolean };
if (!globalForAudit.__gmaAuditGuard) {
  globalForAudit.__gmaAuditGuard = true;
  prisma.$use(async (params, next) => {
    if (
      params.model === 'AuditLog' &&
      ['update', 'updateMany', 'upsert', 'delete', 'deleteMany'].includes(params.action)
    ) {
      throw new Error('Audit logs are immutable.');
    }
    return next(params);
  });
}

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

export default prisma;
