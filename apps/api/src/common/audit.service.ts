import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AuditService {
  constructor(private prisma: PrismaService) {}
  async record(e: { organizationId?: string | null; userId?: string | null; action: string; entity?: string; entityId?: string; metadata?: any; ip?: string }) {
    await this.prisma.auditLog.create({ data: { ...e, organizationId: e.organizationId ?? null, userId: e.userId ?? null } });
  }
}
