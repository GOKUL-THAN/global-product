import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { promises as fs } from 'fs';
import * as path from 'path';
import { S3Client, type S3Config, s3ConfigFromEnv } from './s3-client';

/** Where the bytes live. Keys are `<organizationId>/<uuid>`; StorageService checks them before calling. */
export interface StorageDriver {
  readonly name: 'local' | 's3';
  readonly configured: boolean;
  put(key: string, body: Buffer): Promise<void>;
  /** null when nothing is stored under the key. */
  get(key: string): Promise<Buffer | null>;
  /** Deleting a missing object is not an error. */
  delete(key: string): Promise<void>;
  usedBytes(organizationId: string): Promise<number>;
}

export class LocalDriver implements StorageDriver {
  readonly name = 'local';
  readonly configured = true;
  constructor(private root: string) {}
  async put(key: string, body: Buffer) {
    const target = path.join(this.root, key);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, body, { flag: 'wx' });
  }
  get(key: string) { return fs.readFile(path.join(this.root, key)).catch(() => null); }
  delete(key: string) { return fs.rm(path.join(this.root, key), { force: true }); }
  async usedBytes(organizationId: string) {
    const dir = path.join(this.root, organizationId);
    const names = await fs.readdir(dir).catch(() => [] as string[]);
    const sizes = await Promise.all(names.map((n) => fs.stat(path.join(dir, n)).then((s) => s.size, () => 0)));
    return sizes.reduce((a, b) => a + b, 0);
  }
}

export class S3Driver implements StorageDriver {
  readonly name = 's3';
  readonly configured = true;
  private client: S3Client;
  private log = new Logger('Storage');
  constructor(config: S3Config) { this.client = new S3Client(config); }
  put(key: string, body: Buffer) { return this.call('put', () => this.client.putObject(key, body)); }
  get(key: string) { return this.call('get', () => this.client.getObject(key)); }
  delete(key: string) { return this.call('delete', () => this.client.deleteObject(key)); }
  async usedBytes(organizationId: string) {
    return (await this.call('list', () => this.client.listObjects(`${organizationId}/`))).reduce((sum, o) => sum + o.size, 0);
  }
  /** An outage is a 503 to the caller; the log gets the status and code, never credentials or headers. */
  private async call<T>(what: string, run: () => Promise<T>): Promise<T> {
    try { return await run(); }
    catch (e) {
      const err = e as Error & { cause?: { code?: string } };
      this.log.error(`${what} failed: ${err.message}${err.cause?.code ? ` (${err.cause.code})` : ''}`);
      throw new ServiceUnavailableException('File storage is unavailable. Try again shortly.');
    }
  }
}

/** S3 was chosen but cannot be used. File operations say so; nothing is silently written to disk instead. */
class UnconfiguredDriver implements StorageDriver {
  readonly name = 's3';
  readonly configured = false;
  private fail(): Promise<never> { return Promise.reject(new ServiceUnavailableException('File storage is not configured')); }
  put() { return this.fail(); }
  get() { return this.fail(); }
  delete() { return this.fail(); }
  usedBytes() { return this.fail(); }
}

export function createStorageDriver(env: Record<string, string | undefined> = process.env): StorageDriver {
  const kind = env.STORAGE_DRIVER || 'local';
  if (kind === 'local') {
    // On Vercel only /tmp is writable, and it is wiped between instances: uploads there are for demos only.
    return new LocalDriver(path.resolve(env.STORAGE_DIR ?? (env.VERCEL ? '/tmp/gm-files' : path.join(__dirname, '../../../../.data/files'))));
  }
  if (kind !== 's3') throw new Error(`STORAGE_DRIVER must be "local" or "s3", not "${kind}"`);
  const parsed = s3ConfigFromEnv(env);
  if ('config' in parsed) return new S3Driver(parsed.config);
  new Logger('Storage').error(`File storage is not configured: ${parsed.problem}`);
  return new UnconfiguredDriver();
}
