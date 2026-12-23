import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ALL_PERMISSIONS, PRODUCTS, SYSTEM_ROLES } from './catalog';

@Injectable()
export class CatalogService implements OnModuleInit {
  constructor(private prisma: PrismaService) {}

  // Idempotent: keeps products + permission catalog in sync with code on every boot.
  async onModuleInit() {
    for (const [key, name, description] of PRODUCTS)
      await this.prisma.product.upsert({ where: { key }, update: { name, description }, create: { key, name, description } });
    for (const key of ALL_PERMISSIONS)
      await this.prisma.permission.upsert({ where: { key }, update: {}, create: { key, product: key.split('.')[0] } });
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
