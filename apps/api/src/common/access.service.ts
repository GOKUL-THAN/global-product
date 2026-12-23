import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AccessService {
  constructor(private prisma: PrismaService) {}

  async permissionsFor(userId: string, organizationId: string): Promise<Set<string>> {
    const rows = await this.prisma.userRole.findMany({
      where: { userId, organizationId },
      select: { role: { select: { permissions: { select: { permission: { select: { key: true } } } } } } },
    });
    return new Set(rows.flatMap((r) => r.role.permissions.map((p) => p.permission.key)));
  }

  // Products the user may open: org subscription active AND explicit per-user access.
  async productsFor(userId: string, organizationId: string) {
    const rows = await this.prisma.productAccess.findMany({
      where: { userId, organizationId, product: { isActive: true, subscriptions: { some: { organizationId, status: 'ACTIVE' } } } },
      select: { product: { select: { key: true, name: true, description: true } } },
    });
    return rows.map((r) => r.product).sort((a, b) => a.key.localeCompare(b.key));
  }
}
