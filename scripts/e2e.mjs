// Builds into separate folders and runs Playwright on its own ports, so running dev servers are not touched.
import { execSync } from 'node:child_process';
import fs from 'node:fs';

const apiPort = process.env.E2E_API_PORT || '4100';
const env = { ...process.env, E2E_API_PORT: apiPort, NEXT_DIST_DIR: '.next-e2e', NEXT_PUBLIC_API_URL: `http://localhost:${apiPort}`,
  ANTHROPIC_API_KEY: 'e2e-not-a-real-key', ANTHROPIC_AUTH_TOKEN: '', ANTHROPIC_PROFILE: '', ANTHROPIC_BASE_URL: 'http://127.0.0.1:4199',
  SMTP_HOST: '', MAIL_FROM: '' };
const run = (cmd, cwd = '.') => execSync(cmd, { stdio: 'inherit', cwd, env });

if (!process.env.E2E_SKIP_BUILD) {
  run('npx tsc -p tsconfig.build.json --outDir dist-e2e --incremental false', 'apps/api');
  // next build rewrites these two tracked files to mention its output folder; put them back.
  const keep = ['apps/web/tsconfig.json', 'apps/web/next-env.d.ts'].map((f) => [f, fs.readFileSync(f)]);
  try { run('npx next build', 'apps/web'); } finally { for (const [f, body] of keep) fs.writeFileSync(f, body); }
}
run(`npx playwright test ${process.argv.slice(2).join(' ')}`);
