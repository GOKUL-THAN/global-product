import { execSync } from 'child_process';
import { PrismaClient } from '@prisma/client';
import * as dotenv from 'dotenv';
import * as path from 'path';

export default async function () {
  dotenv.config({ path: path.join(__dirname, '..', '.env') });
  const base = new URL(process.env.DATABASE_URL!);
  const admin = new PrismaClient({ datasources: { db: { url: base.toString() } } });
  const exists = await admin.$queryRawUnsafe<any[]>(`SELECT 1 FROM pg_database WHERE datname='globalminds_test'`);
  if (!exists.length) await admin.$executeRawUnsafe('CREATE DATABASE globalminds_test');
  await admin.$disconnect();
  base.pathname = '/globalminds_test';
  execSync('npx prisma migrate deploy', { cwd: path.join(__dirname, '..'), env: { ...process.env, DATABASE_URL: base.toString() }, stdio: 'pipe' });
}
