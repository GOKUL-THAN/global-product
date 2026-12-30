import * as dotenv from 'dotenv';
import * as path from 'path';
dotenv.config({ path: path.join(__dirname, '..', '.env') });
const u = new URL(process.env.DATABASE_URL!);
const testDb = process.env.TEST_DB || 'globalminds_test'; // each parallel part of the suite has its own database
u.pathname = `/${testDb}`;
process.env.DATABASE_URL = u.toString();
process.env.NODE_ENV = 'test';
// Tests never reach a real mail server.
for (const k of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM']) delete process.env[k];
// Tests never call Claude: the model is replaced, and no credential is passed through.
for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_PROFILE']) delete process.env[k];
process.env.STORAGE_DIR = path.join(__dirname, '../../../.data', testDb === 'globalminds_test' ? 'test-files' : `test-files-${testDb}`);
// Storage settings from .env never reach a test: local disk, or the fake S3 that test/global-setup.ts started.
if (process.env.TEST_STORAGE !== 's3') {
  for (const k of Object.keys(process.env)) if (k === 'STORAGE_DRIVER' || k.startsWith('S3_')) delete process.env[k];
} else if (!process.env.S3_ENDPOINT?.startsWith('http://127.0.0.1:')) throw new Error('TEST_STORAGE=s3 only runs against the fake S3');
process.env.THROTTLE_LIMIT = '100000';
process.env.AUTH_THROTTLE_LIMIT = '100000';
process.env.OUTBOX_POLL_MS = '0'; // tests drive the dispatcher explicitly
