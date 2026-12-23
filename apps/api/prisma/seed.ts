// Local demo data. Credentials are LOCAL DEV ONLY (override via SEED_DEMO_PASSWORD).
import 'reflect-metadata';
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { CatalogService } from '../src/common/catalog.service';
import { hashPassword } from '../src/common/crypto.util';

const DEMO = [
  ['owner@acme-demo.test', 'Asha Verma', 'ORG_ADMIN'],
  ['sales@acme-demo.test', 'Ravi Kumar', 'SALES_EXECUTIVE'],
  ['accounts@acme-demo.test', 'Meera Iyer', 'ACCOUNTANT'],
  ['hr@acme-demo.test', 'Kiran Rao', 'HR_MANAGER'],
  ['support@acme-demo.test', 'Dev Patel', 'SUPPORT_AGENT'],
  ['employee@acme-demo.test', 'Nisha Shah', 'EMPLOYEE'],
] as const;

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const prisma = app.get(PrismaService);
  const catalog = app.get(CatalogService);
  const password = process.env.SEED_DEMO_PASSWORD ?? 'DemoPass#2026x';
  const passwordHash = await hashPassword(password);

  if (await prisma.organization.findUnique({ where: { slug: 'acme-demo' } })) { console.log('Seed already applied.'); await app.close(); return; }
  await prisma.$transaction(async (tx) => {
    const org = await tx.organization.create({ data: { name: 'Acme Demo Pvt Ltd', slug: 'acme-demo', gstin: '27AAPFU0939F1ZV' } });
    const roles = await catalog.provisionOrg(tx, org.id);
    const products = await tx.product.findMany();
    for (const [email, fullName, role] of DEMO) {
      const user = await tx.user.create({ data: { email, fullName, passwordHash, emailVerifiedAt: new Date() } });
      await tx.organizationUser.create({ data: { organizationId: org.id, userId: user.id } });
      await tx.userRole.create({ data: { organizationId: org.id, userId: user.id, roleId: roles[role] } });
      await tx.productAccess.createMany({ data: products.map((p) => ({ organizationId: org.id, userId: user.id, productId: p.id })) });
    }
  }, { timeout: 60000 });
  console.log(`Seeded org "Acme Demo Pvt Ltd" with ${DEMO.length} users (local-dev password from SEED_DEMO_PASSWORD or default in prisma/seed.ts).`);
  await app.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
