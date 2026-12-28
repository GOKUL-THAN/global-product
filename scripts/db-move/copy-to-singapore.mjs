// Trial copy of the live database into a new, empty database in Singapore.
// The source (.env) is only ever read. The data is piped straight across, never saved to disk.
// Run from the project root:  node scripts/db-move/copy-to-singapore.mjs
// The target connection string goes in .env.singapore as TARGET_DATABASE_URL=...
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const BIN = process.env.PG_BIN || 'C:/Program Files/PostgreSQL/18/bin';
const rehearsal = process.argv.includes('--rehearsal'); // local test databases only
const readOnly = { ...process.env, PGOPTIONS: '-c default_transaction_read_only=on', PGCONNECT_TIMEOUT: '30' };
const writable = { ...process.env, PGCONNECT_TIMEOUT: '30' };

function fromFile(file, key) {
  if (!existsSync(file)) return '';
  const line = readFileSync(file, 'utf8').split(/\r?\n/).find((l) => l.startsWith(`${key}=`));
  return line ? line.slice(key.length + 1).trim().replace(/^["']|["']$/g, '') : '';
}

function fail(message) {
  console.error(`Stopped: ${message}`);
  process.exit(1);
}

// pg tools need Neon's direct host, and do not understand Prisma's extra URL options.
function direct(value, label) {
  let url;
  try {
    url = new URL(value);
  } catch {
    fail(`${label} connection string is missing or not valid.`);
  }
  url.hostname = url.hostname.replace('-pooler.', '.');
  for (const key of ['pgbouncer', 'connection_limit', 'pool_timeout', 'schema', 'connect_timeout']) url.searchParams.delete(key);
  return url;
}

const source = direct(
  rehearsal ? process.env.SOURCE_DATABASE_URL : fromFile('.env', 'DIRECT_URL') || fromFile('.env', 'DATABASE_URL'),
  'Source',
);
const target = direct(
  rehearsal ? process.env.TARGET_DATABASE_URL : fromFile('.env.singapore', 'TARGET_DATABASE_URL'),
  'Target',
);

const local = (u) => ['127.0.0.1', 'localhost'].includes(u.hostname);
if (source.host === target.host && source.pathname === target.pathname) fail('source and target are the same database.');
if (rehearsal) {
  if (!local(source) || !local(target)) fail('a rehearsal may only use local databases.');
} else {
  if (!target.hostname.includes('ap-southeast-1')) fail('the target is not a Singapore (ap-southeast-1) database.');
  const devHost = fromFile('.env.local', 'DATABASE_URL');
  if (devHost && direct(devHost, '.env.local').hostname === target.hostname) {
    fail('the target is the database in .env.local. Create a new one instead.');
  }
}

function query(url, sql, env = readOnly) {
  const result = spawnSync(join(BIN, 'psql'), [url.href, '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-c', sql], {
    env,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0) fail((result.stderr || String(result.error)).replace(/postgres(ql)?:\/\/\S+/g, '<url>').trim());
  return result.stdout.trim();
}

const major = (url) => Math.floor(Number(query(url, 'show server_version_num')) / 10000);
const [sourceVersion, targetVersion] = [major(source), major(target)];
if (targetVersion < sourceVersion) fail(`the target runs PostgreSQL ${targetVersion}; it needs ${sourceVersion} or newer.`);

const tableList = "select tablename from pg_tables where schemaname = 'public' order by 1";
if (query(target, tableList)) fail('the target already has tables. Use a new, empty database.');

console.log(`Copying ${source.hostname}  ->  ${target.hostname}`);
const started = Date.now();
await new Promise((resolve) => {
  const dump = spawn(join(BIN, 'pg_dump'), [source.href, '--no-owner', '--no-privileges', '--schema=public'], { env: readOnly });
  // The new database already has a "public" schema, so that one statement is dropped.
  const load = spawn(join(BIN, 'psql'), [target.href, '-X', '-q', '-v', 'ON_ERROR_STOP=1', '--single-transaction'], { env: writable });
  let errors = '';
  let pending = '';
  const clean = (text) => text.replace(/^CREATE SCHEMA public;\r?$/m, '');
  dump.stdout.setEncoding('utf8');
  dump.stdout.on('data', (chunk) => {
    pending += chunk;
    const cut = pending.lastIndexOf('\n') + 1;
    load.stdin.write(clean(pending.slice(0, cut)));
    pending = pending.slice(cut);
  });
  let dumpCode = null;
  dump.on('close', (code) => {
    dumpCode = code;
    // A broken dump must not be committed: make the single transaction fail.
    load.stdin.end(code === 0 ? clean(pending) : '\nselect * from dump_failed;\n');
  });
  for (const stream of [dump.stderr, load.stderr]) stream.on('data', (d) => (errors += d));
  load.stdin.on('error', () => {});
  load.stdout.resume();
  load.on('close', (code) => {
    if (code !== 0 || dumpCode !== 0) fail(errors.replace(/postgres(ql)?:\/\/\S+/g, '<url>').trim() || 'copy failed.');
    resolve();
  });
});

// Compare every table: row count and a fingerprint of its contents.
const fingerprint = (url, table) =>
  query(url, `select count(*) || ' ' || coalesce(md5(string_agg(md5(t::text), '' order by md5(t::text))), '-') from "${table}" t`);
const tables = query(source, tableList).split(/\r?\n/);
let rows = 0;
const different = [];
for (const table of tables) {
  const [a, b] = [fingerprint(source, table), fingerprint(target, table)];
  rows += Number(a.split(' ')[0]);
  if (a !== b) different.push(`${table}: source ${a.split(' ')[0]} rows, copy ${b.split(' ')[0]} rows`);
}
console.log(`${tables.length} tables, ${rows} rows, ${((Date.now() - started) / 1000).toFixed(0)} s`);
if (different.length) {
  console.log('Differences (expected only if the live site saved something during the copy):');
  for (const line of different) console.log(`  ${line}`);
  process.exit(2);
}
console.log('Every table matches.');
