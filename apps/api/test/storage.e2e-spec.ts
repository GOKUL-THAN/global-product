import { randomUUID } from 'crypto';
import { rmSync } from 'fs';
import * as path from 'path';
import { StorageService } from '../src/common/storage.service';
import { createStorageDriver, LocalDriver, S3Driver } from '../src/common/storage-drivers';
import { Fault, startFakeS3 } from './fake-s3';
import { bearer, createApp, registerOrg } from './helpers';

/** The same behaviour is asked of both drivers. S3 is the in-memory fake, which checks every signature. */
const DIR = path.join(__dirname, '../../../.data', `storage-spec-${process.env.TEST_DB || 'globalminds_test'}`);
const saved = { ...process.env };
let fake: Awaited<ReturnType<typeof startFakeS3>>;

beforeAll(async () => { fake = await startFakeS3(); });
afterAll(async () => { await fake.close(); rmSync(DIR, { recursive: true, force: true }); });

function use(kind: 'local' | 's3', extra: Record<string, string> = {}) {
  for (const k of Object.keys(process.env)) if (k === 'STORAGE_DRIVER' || k.startsWith('S3_')) delete process.env[k];
  Object.assign(process.env, kind === 's3' ? fake.env : {}, { STORAGE_DIR: DIR }, extra);
}
const restore = () => {
  for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
  Object.assign(process.env, saved);
  if (fake) fake.state.fault = null;
};

const file = (text: string, originalname = 'note.txt') => ({ originalname, buffer: Buffer.from(text), size: text.length, mimetype: 'text/plain' });
const PDF = Buffer.from('%PDF-1.4 storage driver test');
const binary = (res: any, cb: any) => { const chunks: Buffer[] = []; res.on('data', (c: Buffer) => chunks.push(c)); res.on('end', () => cb(null, Buffer.concat(chunks))); };

describe.each(['local', 's3'] as const)('%s storage', (kind) => {
  let storage: StorageService;
  beforeEach(() => { use(kind); storage = new StorageService(); });
  afterEach(restore);

  it('uses the driver that was asked for', () => {
    expect(storage.driver).toBeInstanceOf(kind === 's3' ? S3Driver : LocalDriver);
  });

  it('stores, reads back and deletes, and deleting twice is not an error', async () => {
    const org = randomUUID();
    const stored = await storage.put(org, file('hello'));
    expect(stored).toMatchObject({ sizeBytes: 5, name: 'note.txt' });
    expect((await storage.get(org, stored.storageKey)).toString()).toBe('hello');
    await storage.remove(org, stored.storageKey);
    await expect(storage.get(org, stored.storageKey)).rejects.toMatchObject({ status: 404 });
    await storage.remove(org, stored.storageKey);
  });

  it('answers 404 for a key that was never written or is not a key', async () => {
    const org = randomUUID();
    await expect(storage.get(org, `${org}/${randomUUID()}`)).rejects.toMatchObject({ status: 404 });
    await expect(storage.get(org, `${org}/../../secret`)).rejects.toMatchObject({ status: 404 });
  });

  it('never lets one organization read or delete another organization\'s object', async () => {
    const mine = randomUUID(), theirs = randomUUID();
    const stored = await storage.put(mine, file('private'));
    await expect(storage.get(theirs, stored.storageKey)).rejects.toMatchObject({ status: 404 });
    await expect(storage.remove(theirs, stored.storageKey)).rejects.toMatchObject({ status: 404 });
    expect((await storage.get(mine, stored.storageKey)).toString()).toBe('private');
  });

  it('counts the quota per organization, over more objects than one listing page', async () => {
    const org = randomUUID(), other = randomUUID();
    for (let i = 0; i < 5; i++) await storage.put(org, file('x'.repeat(100)));
    await storage.put(other, file('y'.repeat(1000)));
    expect(await storage.driver.usedBytes(org)).toBe(500);
    process.env.ORG_STORAGE_QUOTA_MB = String(550 / 1024 / 1024);
    await expect(storage.put(org, file('x'.repeat(100)))).rejects.toMatchObject({ status: 413 });
    await storage.put(org, file('x'.repeat(50)));
  });

  it('serves uploads through the API and keeps another organization out', async () => {
    const ctx = await createApp();
    try {
      expect(ctx.app.get(StorageService).driver.name).toBe(kind);
      const a = await registerOrg(ctx.http), b = await registerOrg(ctx.http);
      const folder = await ctx.http().post('/workdrive/folders').set(bearer(a.accessToken)).send({ name: 'Files', parentId: null }).expect(201);
      const up = await ctx.http().post('/workdrive/files/upload').set(bearer(a.accessToken)).field('folderId', folder.body.id).attach('file', PDF, 'a.pdf').expect(201);
      const down = await ctx.http().get(`/workdrive/files/${up.body.id}/download`).set(bearer(a.accessToken)).buffer(true).parse(binary).expect(200);
      expect(down.body.equals(PDF)).toBe(true);
      await ctx.http().get(`/workdrive/files/${up.body.id}/download`).set(bearer(b.accessToken)).expect(404);
      await ctx.http().delete(`/workdrive/files/${up.body.id}`).set(bearer(b.accessToken)).expect(404);
    } finally { await ctx.app.close(); }
  });
});

describe('when object storage misbehaves', () => {
  afterEach(restore);

  it.each(['forbidden', 'error', 'drop', 'timeout', 'no-bucket'] as Fault[])('answers 503 for "%s", never an empty file', async (fault) => {
    use('s3', { S3_TIMEOUT_MS: '300' });
    const storage = new StorageService(), org = randomUUID();
    const stored = await storage.put(org, file('kept'));
    fake.state.fault = fault;
    await expect(storage.get(org, stored.storageKey)).rejects.toMatchObject({ status: 503 });
    await expect(storage.put(org, file('new'))).rejects.toMatchObject({ status: 503 });
    // The record is already gone when bytes are removed, so this only logs.
    await expect(storage.remove(org, stored.storageKey)).resolves.toBeUndefined();
    fake.state.fault = null;
    expect((await storage.get(org, stored.storageKey)).toString()).toBe('kept');
  });

  it('is refused with a wrong secret key', async () => {
    use('s3', { S3_SECRET_ACCESS_KEY: 'wrong' });
    const before = fake.state.rejected;
    await expect(new StorageService().put(randomUUID(), file('no'))).rejects.toMatchObject({ status: 503 });
    expect(fake.state.rejected).toBe(before + 1);
  });

  it('says it is not configured, and writes nothing to disk instead', async () => {
    use('s3', { S3_BUCKET: '' });
    const storage = new StorageService(), org = randomUUID();
    expect(storage.driver.configured).toBe(false);
    await expect(storage.put(org, file('no'))).rejects.toMatchObject({ status: 503, message: 'File storage is not configured' });
    await expect(storage.get(org, `${org}/${randomUUID()}`)).rejects.toMatchObject({ status: 503 });
    expect(await new LocalDriver(DIR).usedBytes(org)).toBe(0);
  });

  it('refuses to start with an unknown driver name', () => {
    expect(() => createStorageDriver({ STORAGE_DRIVER: 'ftp' })).toThrow('STORAGE_DRIVER');
  });
});
