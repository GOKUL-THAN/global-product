// The bucket the API uses, for the maintenance scripts. Settings come from the environment, falling back to apps/api/.env.
// Uses the API's built S3 client, so run `npm run build --workspace @gm/api` first.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const setting = (key) => {
  if (process.env[key] !== undefined) return process.env[key];
  try { return fs.readFileSync('apps/api/.env', 'utf8').match(new RegExp(`^${key}="?([^"\\r\\n]+)`, 'm'))?.[1]; } catch { return undefined; }
};
/** Stored files only: `<organizationId>/<uuid>`. Anything else in a shared bucket is left alone. */
export const STORAGE_KEY = /^[0-9a-f-]{36}\/[0-9a-f-]{36}$/;

export async function bucket() {
  const built = path.resolve('apps/api/dist/common/s3-client.js');
  if (!fs.existsSync(built)) throw new Error('Build the API first (npm run build --workspace @gm/api): apps/api/dist/common/s3-client.js is missing');
  const { S3Client, s3ConfigFromEnv } = await import(pathToFileURL(built).href);
  const names = ['S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY', 'S3_SESSION_TOKEN', 'S3_REGION', 'S3_ENDPOINT', 'S3_FORCE_PATH_STYLE', 'S3_TIMEOUT_MS'];
  const parsed = s3ConfigFromEnv(Object.fromEntries(names.map((n) => [n, setting(n)])));
  if (!parsed.config) throw new Error(`File storage is not configured: ${parsed.problem}`);
  return new S3Client(parsed.config);
}
