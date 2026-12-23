// Backs up the database (pg_dump custom format) and the uploaded files together, because each refers to the other.
//   node scripts/backup.mjs [outputDir]        Restore: pg_restore --clean --if-exists -d <url> db.dump, then copy files/ back.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const url = process.env.DATABASE_URL;
if (!url) { console.error('Set DATABASE_URL to the database to back up.'); process.exit(1); }
const out = path.resolve(process.argv[2] ?? 'backups', new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(out, { recursive: true });
execFileSync(process.env.PG_DUMP ?? 'pg_dump', ['--format=custom', `--file=${path.join(out, 'db.dump')}`, url], { stdio: 'inherit' });
const files = path.resolve(process.env.STORAGE_DIR ?? '.data/files');
if (fs.existsSync(files)) fs.cpSync(files, path.join(out, 'files'), { recursive: true });
console.log(`Backup written to ${out}. It contains business data: store it encrypted.`);
