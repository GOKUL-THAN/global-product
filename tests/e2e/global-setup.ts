import { execSync } from 'child_process';
import path from 'path';

// Ensures the e2e database exists and is migrated (Postgres is started by Playwright's webServer first).
export default async function () {
  const api = path.resolve(__dirname, '../../apps/api');
  const { PrismaClient } = require('@prisma/client');
  const admin = new PrismaClient({ datasources: { db: { url: 'postgresql://gm:gm_local_dev@localhost:54329/globalminds' } } });
  const exists = await admin.$queryRawUnsafe(`SELECT 1 FROM pg_database WHERE datname='globalminds_test'`);
  if (!exists.length) await admin.$executeRawUnsafe('CREATE DATABASE globalminds_test');
  await admin.$disconnect();
  execSync('npx prisma migrate deploy', { cwd: api, stdio: 'pipe', env: { ...process.env, DATABASE_URL: 'postgresql://gm:gm_local_dev@localhost:54329/globalminds_test' } });
}
