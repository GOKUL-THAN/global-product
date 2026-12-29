// Load test on a throwaway database filled with made-up volume data.
//   node scripts/load-test.mjs            build, seed (first time only), measure
//   node scripts/load-test.mjs --drop     remove the load-test database
// Uses its own database (gm_loadtest), build folder and port, so dev data and servers are not touched.
// The load generator runs on the same machine as the API and PostgreSQL, so figures are pessimistic.
import { execSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(path.resolve('apps/api/package.json'));
const { PrismaClient } = require('@prisma/client');

const BASE = process.env.LOAD_DATABASE_SERVER ?? 'postgresql://gm:gm_local_dev@localhost:54329';
const DB = 'gm_loadtest';
const URL_ = `${BASE}/${DB}`;
const PORT = process.env.LOAD_API_PORT ?? '4200';
const API = `http://localhost:${PORT}`;
const EMAIL = 'load@example.test', PASSWORD = 'Load-test-Passw0rd!';
// Rows for the organization under test; a second, unseen organization holds as many again.
const N = Number(process.env.LOAD_ROWS ?? 100_000);

async function admin(sql) {
  const db = new PrismaClient({ datasources: { db: { url: `${BASE}/postgres` } } });
  try { return await db.$queryRawUnsafe(sql); } finally { await db.$disconnect(); }
}
if (process.argv.includes('--drop')) {
  await admin(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  console.log(`Dropped ${DB}`);
  process.exit(0);
}

const exists = (await admin(`SELECT 1 FROM pg_database WHERE datname = '${DB}'`)).length > 0;
if (!exists) await admin(`CREATE DATABASE ${DB}`);
const env = {
  ...process.env, DATABASE_URL: URL_, API_PORT: PORT, THROTTLE_LIMIT: '100000000', AUTH_THROTTLE_LIMIT: '100000000',
  JWT_ACCESS_SECRET: 'load-access-secret-at-least-32-characters-long', JWT_REFRESH_SECRET: 'load-refresh-secret-at-least-32-characters-long',
  STORAGE_DIR: path.resolve('.data/load-files'), SMTP_HOST: '', ANTHROPIC_API_KEY: '', ENABLE_TEST_MAILBOX: '',
};
execSync('npx prisma migrate deploy', { cwd: 'apps/api', env, stdio: 'ignore' });
execSync('npx tsc -p tsconfig.build.json --outDir dist-load --incremental false', { cwd: 'apps/api', env, stdio: 'inherit' });
const server = spawn(process.execPath, ['dist-load/main.js'], { cwd: 'apps/api', env, stdio: ['ignore', 'ignore', 'inherit'] });
const db = new PrismaClient({ datasources: { db: { url: URL_ } } });

async function call(method, url, body, token) {
  const r = await fetch(API + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${url} → ${r.status} ${text.slice(0, 200)}`);
  return text;
}

async function seed(org) {
  const other = '00000000-0000-4000-8000-000000000001';
  await db.$executeRawUnsafe(`INSERT INTO organizations (id, name, slug, "updatedAt") VALUES ('${other}', 'Other tenant', 'other-tenant', now())`);
  for (const o of [org, other]) {
    const q = (sql) => db.$executeRawUnsafe(sql.replaceAll(':org', `'${o}'::uuid`).replaceAll(':n', String(N)));
    const when = `now() - (i % 700) * interval '1 day'`;
    await q(`INSERT INTO crm_contacts (id,"organizationId","firstName","lastName",email,phone,"createdAt","updatedAt") SELECT gen_random_uuid(), :org, 'First'||i, 'Last'||(i%5000), 'c'||i||'@example.test', (9000000000+i)::text, ${when}, now() FROM generate_series(1,:n) i`);
    await q(`INSERT INTO crm_leads (id,"organizationId","firstName","lastName",company,email,source,status,score,"createdAt","updatedAt") SELECT gen_random_uuid(), :org, 'Lead'||i, 'Last'||(i%5000), 'Company '||(i%3000), 'l'||i||'@example.test', (ARRAY['Web','Referral','Event'])[1+i%3], (ARRAY['NEW','CONTACTED','QUALIFIED','UNQUALIFIED'])[1+i%4], i%100, ${when}, now() FROM generate_series(1,:n) i`);
    await q(`INSERT INTO desk_tickets (id,"organizationId",code,subject,status,"resolvedAt","closedAt",priority,"requesterName","requesterEmail","createdAt","updatedAt") SELECT gen_random_uuid(), :org, 'TKT-'||lpad(i::text,7,'0'), 'Problem number '||i, (ARRAY['OPEN','PENDING','RESOLVED','CLOSED','CLOSED','CLOSED'])[1+i%6], CASE WHEN i%6 >= 2 THEN ${when} END, CASE WHEN i%6 >= 3 THEN ${when} END, (ARRAY['LOW','MEDIUM','HIGH','URGENT'])[1+i%4], 'Person '||(i%8000), 'p'||(i%8000)||'@example.test', ${when}, now() FROM generate_series(1,:n) i`);
    await q(`INSERT INTO inv_products (id,"organizationId",sku,name,"createdAt","updatedAt") SELECT gen_random_uuid(), :org, 'SKU-'||i, 'Product '||i, ${when}, now() FROM generate_series(1,:n/5) i`);
    await q(`INSERT INTO books_parties (id,"organizationId",kind,name,"stateCode","createdAt","updatedAt") SELECT gen_random_uuid(), :org, 'CUSTOMER', 'Customer '||i, '27', ${when}, now() FROM generate_series(1,5000) i`);
    await q(`INSERT INTO books_invoices (id,"organizationId",number,"customerId",status,"issueDate","dueDate","placeOfSupply","subtotalPaise","totalPaise","createdAt","updatedAt") SELECT gen_random_uuid(), :org, 'INV-'||i, p.id, (ARRAY['SENT','PAID','PAID','PARTIAL'])[1+i%4], (${when})::date, (${when})::date + 30, '27', 100000, 118000, ${when}, now() FROM generate_series(1,:n/2) i JOIN (SELECT id, row_number() OVER () AS r FROM books_parties WHERE "organizationId" = :org) p ON p.r = 1 + i % 5000`);
  }
  // Ledger entries for the reports: each entry is one balanced pair, as the database requires.
  const accounts = await db.booksAccount.findMany({ where: { organizationId: org }, orderBy: { code: 'asc' } });
  const bank = accounts.find((a) => a.type === 'ASSET').id, sales = accounts.find((a) => a.type === 'INCOME').id;
  await db.$transaction([
    db.$executeRawUnsafe(`INSERT INTO books_journal_entries (id,"organizationId",number,date,memo,source,"createdAt") SELECT gen_random_uuid(), '${org}'::uuid, 'LOAD-'||i, (now() - (i % 700) * interval '1 day')::date, 'Load test', 'MANUAL', now() FROM generate_series(1,${N}) i`),
    db.$executeRawUnsafe(`INSERT INTO books_journal_lines (id,"entryId","accountId","debitPaise","creditPaise") SELECT gen_random_uuid(), e.id, v.a, v.d, v.c FROM books_journal_entries e CROSS JOIN (VALUES ('${bank}'::uuid, 10000, 0), ('${sales}'::uuid, 0, 10000)) v(a,d,c) WHERE e."organizationId" = '${org}'::uuid`),
  ], { timeout: 600_000 });
  await db.$executeRawUnsafe('ANALYZE');
}

const ENDPOINTS = [
  '/auth/me', '/crm/dashboard', '/crm/leads?page=1&pageSize=15', '/crm/leads?page=500&pageSize=15', '/crm/leads?q=Lead123', '/crm/contacts?page=1&pageSize=15',
  '/crm/contacts/duplicates', '/desk/dashboard', '/desk/tickets?page=1&pageSize=20&view=all', '/desk/tickets?view=all&q=number%20999', '/inventory/products?page=1&pageSize=15&q=Product%2099',
  '/inventory/dashboard', '/books/invoices?page=1&pageSize=15', '/books/dashboard', '/books/reports/trial-balance', '/books/reports/receivables-aging', '/search?q=Last42', '/analytics/overview', '/executive/summary',
];
const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];

/** Calls one address with `users` callers at once for `ms` milliseconds (at least once each). */
async function load(url, token, users, ms) {
  const times = []; let errors = 0; const end = Date.now() + ms; let firstError = '';
  await Promise.all(Array.from({ length: users }, async () => {
    do {
      const started = performance.now();
      try { await call('GET', url, undefined, token); times.push(performance.now() - started); } catch (e) { errors++; firstError ||= e.message; }
    } while (Date.now() < end);
  }));
  times.sort((a, b) => a - b);
  return { url, users, requests: times.length, errors, firstError, p50: Math.round(percentile(times, 50) ?? 0), p95: Math.round(percentile(times, 95) ?? 0), perSecond: Math.round((times.length / ms) * 1000) };
}

try {
  for (let i = 0; ; i++) {
    try { await call('GET', '/health'); break; } catch (e) { if (i > 60) throw e; await new Promise((r) => setTimeout(r, 500)); }
  }
  if (!(await db.user.findUnique({ where: { email: EMAIL } }))) {
    await call('POST', '/auth/register', { fullName: 'Load Tester', email: EMAIL, password: PASSWORD, organizationName: 'Load Test Org' });
    await db.user.update({ where: { email: EMAIL }, data: { emailVerifiedAt: new Date() } });
  }
  const token = JSON.parse(await call('POST', '/auth/login', { email: EMAIL, password: PASSWORD })).accessToken;
  const org = JSON.parse(await call('GET', '/auth/me', undefined, token)).organizationId;
  const seeded = await db.booksJournalEntry.count();
  if (!seeded && (await db.crmContact.count())) throw new Error('A previous seed stopped halfway: run with --drop, then again');
  if (!seeded) {
    await call('GET', '/books/accounts', undefined, token); // creates the chart of accounts the ledger rows need
    console.log(`Seeding ${N} rows per table for two organizations…`);
    const t = Date.now(); await seed(org); console.log(`Seeded in ${Math.round((Date.now() - t) / 1000)} s`);
  }
  const results = [];
  for (const users of [1, 20]) for (const url of ENDPOINTS) {
    const r = await load(url, token, users, 5000);
    results.push(r);
    console.log(`${String(users).padStart(2)} at once  p50 ${String(r.p50).padStart(6)} ms  p95 ${String(r.p95).padStart(6)} ms  ${String(r.perSecond).padStart(5)}/s  ${r.errors ? `${r.errors} ERRORS (${r.firstError})  ` : ''}${url}`);
  }
  const label = process.argv[2] ?? 'latest';
  fs.mkdirSync('.data/load', { recursive: true });
  fs.writeFileSync(`.data/load/${label}.json`, JSON.stringify({ at: new Date().toISOString(), rows: N, cpu: os.cpus()[0].model, cores: os.cpus().length, ramGB: Math.round(os.totalmem() / 1e9), results }, null, 2));
} finally {
  server.kill();
  await db.$disconnect();
}
