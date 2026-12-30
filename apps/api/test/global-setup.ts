import { execSync } from 'child_process';
import { PrismaClient } from '@prisma/client';
import * as dotenv from 'dotenv';
import * as path from 'path';
import { startFakeS3 } from './fake-s3';

export default async function () {
  dotenv.config({ path: path.join(__dirname, '..', '.env') });
  const base = new URL(process.env.DATABASE_URL!);
  const testDb = process.env.TEST_DB || 'globalminds_test';
  if (!/^globalminds_test[a-z0-9_]*$/.test(testDb)) throw new Error('TEST_DB must start with globalminds_test');
  const admin = new PrismaClient({ datasources: { db: { url: base.toString() } } });
  const exists = await admin.$queryRawUnsafe<any[]>(`SELECT 1 FROM pg_database WHERE datname='${testDb}'`);
  if (!exists.length) await admin.$executeRawUnsafe(`CREATE DATABASE ${testDb}`);
  await admin.$disconnect();
  base.pathname = `/${testDb}`;
  execSync('npx prisma migrate deploy', { cwd: path.join(__dirname, '..'), env: { ...process.env, DATABASE_URL: base.toString() }, stdio: 'pipe' });
  // TEST_STORAGE=s3 runs the whole suite with files in an S3 bucket: the in-memory one, never a real account.
  if (process.env.TEST_STORAGE === 's3') {
    const fake = await startFakeS3({ pageSize: 100 });
    Object.assign(process.env, fake.env);
    (globalThis as any).__fakeS3 = fake;
  }
}
