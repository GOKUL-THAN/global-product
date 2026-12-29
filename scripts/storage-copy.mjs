// Copies files stored on local disk into the S3 bucket, under the same keys, when an install switches to STORAGE_DRIVER=s3.
//   node scripts/storage-copy.mjs
// Reads STORAGE_DIR and S3_* from the environment or apps/api/.env. Safe to run again: objects already there
// with the same size are skipped. Nothing on disk is changed or deleted.
import fs from 'node:fs';
import path from 'node:path';
import { bucket, setting, STORAGE_KEY } from './s3-from-env.mjs';

try {
  const root = path.resolve(setting('STORAGE_DIR') ?? '.data/files');
  if (!fs.existsSync(root)) throw new Error(`There is no folder ${root}`);
  const s3 = await bucket();
  const there = new Map((await s3.listObjects('')).map((o) => [o.key, o.size]));
  let copied = 0, skipped = 0;
  for (const entry of fs.readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    const key = path.relative(root, file).split(path.sep).join('/');
    if (!STORAGE_KEY.test(key)) continue;
    if (there.get(key) === fs.statSync(file).size) { skipped++; continue; }
    await s3.putObject(key, fs.readFileSync(file));
    copied++;
  }
  console.log(`Copied ${copied} files; ${skipped} were already in the bucket`);
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
