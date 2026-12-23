import * as dotenv from 'dotenv';
import * as path from 'path';
dotenv.config({ path: path.join(__dirname, '..', '.env') });
const u = new URL(process.env.DATABASE_URL!);
u.pathname = '/globalminds_test';
process.env.DATABASE_URL = u.toString();
process.env.NODE_ENV = 'test';
// Tests never reach a real mail server.
for (const k of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM']) delete process.env[k];
// Tests never call Claude: the model is replaced, and no credential is passed through.
for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_PROFILE']) delete process.env[k];
process.env.STORAGE_DIR = path.join(__dirname, '../../../.data/test-files');
process.env.THROTTLE_LIMIT = '100000';
process.env.AUTH_THROTTLE_LIMIT = '100000';
process.env.OUTBOX_POLL_MS = '0'; // tests drive the dispatcher explicitly
