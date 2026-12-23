// Local PostgreSQL without Docker (embedded-postgres). Data persists in .data/pg
import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve('.data/pg');
const port = Number(process.env.PG_PORT || 54329);
const pg = new EmbeddedPostgres({
  databaseDir: dir, user: 'gm', password: 'gm_local_dev', port, persistent: true, initdbFlags: ['--encoding=UTF8', '--locale=C'],
});
const fresh = !fs.existsSync(path.join(dir, 'PG_VERSION'));
if (fresh) await pg.initialise();
await pg.start();
if (fresh) { await pg.createDatabase('globalminds'); }
console.log(`PostgreSQL ready: postgresql://gm:gm_local_dev@localhost:${port}/globalminds`);
const stop = async () => { await pg.stop(); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
setInterval(() => {}, 1 << 30);
