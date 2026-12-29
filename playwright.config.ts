import { defineConfig } from '@playwright/test';
import path from 'path';

const API_PORT = process.env.E2E_API_PORT || '4100';
const WEB_PORT = process.env.E2E_WEB_PORT || '3100';
const WEB = `http://localhost:${WEB_PORT}`;
const DB = 'postgresql://gm:gm_local_dev@localhost:54329/globalminds_test';
const apiEnv = {
  STORAGE_DIR: path.resolve('.data/e2e-files'),
  DATABASE_URL: DB, JWT_ACCESS_SECRET: 'e2e-access-secret-at-least-32-characters-long', JWT_REFRESH_SECRET: 'e2e-refresh-secret-at-least-32-characters-long',
  ENABLE_TEST_MAILBOX: 'true', OUTBOX_POLL_MS: '300', THROTTLE_LIMIT: '100000', AUTH_THROTTLE_LIMIT: '100000', WEB_ORIGIN: WEB, API_PORT,
};
export default defineConfig({
  testDir: 'tests/e2e', timeout: 60_000, workers: Number(process.env.E2E_WORKERS || 3), // files run side by side; each test makes its own organization
  retries: 0, reporter: [['list']],
  globalSetup: './tests/e2e/global-setup.ts',
  use: { baseURL: WEB, channel: 'msedge', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: [
    { command: 'node scripts/dev-postgres.mjs', port: 54329, reuseExistingServer: true, timeout: 60_000 },
    { command: 'node dist-e2e/main.js', cwd: 'apps/api', env: apiEnv, url: `http://localhost:${API_PORT}/health`, reuseExistingServer: false, timeout: 60_000 },
    { command: `npx next start -p ${WEB_PORT}`, cwd: 'apps/web', env: { NEXT_DIST_DIR: '.next-e2e' }, url: `${WEB}/login`, reuseExistingServer: false, timeout: 60_000 },
  ],
});
