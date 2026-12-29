// Database and uploaded-file backups, with a restore check.
//   node scripts/backup.mjs [outputDir]  back up into <outputDir or backups>/<time>/
//   node scripts/backup.mjs verify <dir> restore that backup into a temporary database and compare
// Reads DATABASE_URL and STORAGE_DIR from the environment, falling back to apps/api/.env.
// Needs PostgreSQL client tools: on PATH, in PG_BIN, or in the usual Windows install folder (PG_DUMP overrides pg_dump).
// To restore for real: pg_restore --clean --if-exists -d <url> db.dump, then copy files/ back.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const fromFile = (key) => {
  try { return fs.readFileSync('apps/api/.env', 'utf8').match(new RegExp(`^${key}="?([^"\\r\\n]+)`, 'm'))?.[1]; } catch { return undefined; }
};
const source = new URL(process.env.DATABASE_URL ?? fromFile('DATABASE_URL') ?? '');
const files = path.resolve(process.env.STORAGE_DIR ?? fromFile('STORAGE_DIR') ?? '.data/files');

function pgBin() {
  if (process.env.PG_BIN) return process.env.PG_BIN;
  const root = 'C:/Program Files/PostgreSQL';
  // Newest version that really has the tools: a removed install can leave its data folder behind.
  const newest = fs.existsSync(root) && fs.readdirSync(root).filter((v) => fs.existsSync(`${root}/${v}/bin/pg_dump.exe`)).sort((a, b) => Number(b) - Number(a))[0];
  return newest ? `${root}/${newest}/bin` : '';
}
// The password travels in the environment, never on the command line.
function run(tool, args, database) {
  const env = { ...process.env, PGHOST: source.hostname, PGPORT: source.port || '5432', PGUSER: decodeURIComponent(source.username), PGPASSWORD: decodeURIComponent(source.password), PGDATABASE: database };
  if (source.searchParams.get('sslmode')) env.PGSSLMODE = source.searchParams.get('sslmode');
  const program = tool === 'pg_dump' && process.env.PG_DUMP ? process.env.PG_DUMP : path.join(pgBin(), tool);
  return execFileSync(program, args, { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 });
}
const sourceDb = source.pathname.slice(1);
const sql = (database, query) => run('psql', ['-X', '-A', '-t', '-F', '\t', '-v', 'ON_ERROR_STOP=1', '-c', query], database).trim();

function rowCounts(database) {
  const tables = sql(database, "SELECT quote_ident(schemaname) || '.' || quote_ident(tablename) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema') ORDER BY 1").split(/\r?\n/).filter(Boolean);
  const query = tables.map((t) => `SELECT '${t.replaceAll("'", "''")}', count(*) FROM ${t}`).join(' UNION ALL ');
  return Object.fromEntries(sql(database, query).split(/\r?\n/).map((l) => l.split('\t')).map(([t, n]) => [t, Number(n)]));
}
const countFiles = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).length : 0);

function backup(out = 'backups') {
  const dir = path.resolve(out, new Date().toISOString().replace(/[:.]/g, '-'));
  fs.mkdirSync(dir, { recursive: true });
  // Counted either side of the dump, so that writes made meanwhile are not reported as loss.
  const before = rowCounts(sourceDb);
  run('pg_dump', ['--format=custom', '--no-owner', `--file=${path.join(dir, 'db.dump')}`], sourceDb);
  const after = rowCounts(sourceDb);
  if (fs.existsSync(files)) fs.cpSync(files, path.join(dir, 'files'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ createdAt: new Date().toISOString(), before, after, files: countFiles(path.join(dir, 'files')) }, null, 2));
  console.log(`Backed up ${Object.keys(after).length} tables to ${dir}`);
}

function verify(dir) {
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const scratch = `restore_check_${Date.now()}`;
  sql(sourceDb, `CREATE DATABASE ${scratch}`);
  try {
    run('pg_restore', ['--exit-on-error', '--no-owner', `--dbname=${scratch}`, path.join(dir, 'db.dump')], scratch);
    const restored = rowCounts(scratch);
    const wrong = Object.keys({ ...manifest.after, ...restored }).filter((t) => {
      const [a, b] = [manifest.before[t], manifest.after[t]];
      return restored[t] === undefined || b === undefined || restored[t] < Math.min(a ?? b, b) || restored[t] > Math.max(a ?? b, b);
    });
    if (wrong.length) throw new Error(`Row counts differ in: ${wrong.join(', ')}`);
    if (countFiles(path.join(dir, 'files')) !== manifest.files) throw new Error('Uploaded files are missing from the backup');
    console.log(`Restore check passed: ${Object.keys(restored).length} tables, ${Object.values(restored).reduce((s, n) => s + n, 0)} rows, ${manifest.files} files`);
  } finally {
    sql(sourceDb, `DROP DATABASE ${scratch}`);
  }
}

const [command, target] = process.argv.slice(2);
try {
  if (command !== 'verify') backup(command);
  else if (command === 'verify' && target) verify(path.resolve(target));
  else throw new Error('Usage: node scripts/backup.mjs [verify <backup folder>]');
} catch (e) {
  console.error(String(e.stderr || e.message).trim());
  process.exit(1);
}
