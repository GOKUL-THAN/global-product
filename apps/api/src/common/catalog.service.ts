import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ALL_PERMISSIONS, PRODUCTS, SYSTEM_ROLES } from './catalog';

@Injectable()
export class CatalogService implements OnModuleInit {
  constructor(private prisma: PrismaService) {}

  // Idempotent: keeps products + permission catalog in sync with code on every boot.
  async onModuleInit() {
    if (process.env.VERCEL) {
      const [pCount, permCount] = await Promise.all([
        this.prisma.product.count(),
        this.prisma.permission.count(),
      ]);
      if (pCount >= PRODUCTS.length && permCount >= ALL_PERMISSIONS.length) return;
    }
    await this.prisma.product.createMany({
      data: PRODUCTS.map(([key, name, description]) => ({ key, name, description })),
      skipDuplicates: true,
    });
    await this.prisma.permission.createMany({
      data: ALL_PERMISSIONS.map((key) => ({ key, product: key.split('.')[0] })),
      skipDuplicates: true,
    });
  }

  /** Creates the org-scoped copies of system roles, subscriptions. Call inside a transaction client. */
  async provisionOrg(tx: PrismaService | any, organizationId: string) {
    const perms = await tx.permission.findMany();
    const permId = new Map<string, string>(perms.map((p: any) => [p.key, p.id]));
    const roles: Record<string, string> = {};
    for (const [key, def] of Object.entries(SYSTEM_ROLES)) {
      const role = await tx.role.create({ data: { organizationId, key, name: def.name, isSystem: true } });
      roles[key] = role.id;
      await tx.rolePermission.createMany({ data: def.permissions.map((p) => ({ roleId: role.id, permissionId: permId.get(p)! })) });
    }
    const products = await tx.product.findMany();
    await tx.subscription.createMany({ data: products.map((p: any) => ({ organizationId, productId: p.id, plan: 'TRIAL' })) });
    return roles;
  }
}
