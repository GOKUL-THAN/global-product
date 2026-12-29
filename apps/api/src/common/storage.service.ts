import { BadRequestException, Injectable, NotFoundException, PayloadTooLargeException, StreamableFile } from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';
import { scan } from './scan';

export interface UploadedBlob { originalname: string; buffer: Buffer; size: number; mimetype: string }
export interface StoredFile { storageKey: string; sizeBytes: number; checksum: string; mimeType: string; name: string }

// Vercel rejects request bodies over 4.5 MB.
export const MAX_UPLOAD_BYTES = Number(process.env.MAX_UPLOAD_MB ?? (process.env.VERCEL ? 4 : 25)) * 1024 * 1024;
const KEY = /^[0-9a-f-]{36}\/[0-9a-f-]{36}$/;
const BLOCKED_EXT = /\.(exe|dll|msi|bat|cmd|com|scr|ps1|vbs|jse?|jar|sh|hta|html?|svg)$/i;

/** Type is decided from the bytes, never from the client's Content-Type header. */
export function sniff(b: Buffer): string {
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  return 'application/octet-stream';
}
export const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex');

/**
 * Object storage on the local disk. Keys are `<organizationId>/<uuid>`, generated here only; objects are written
 * once and never modified. An S3/MinIO driver would implement the same put/get (not built).
 */
@Injectable()
export class StorageService {
  // On Vercel only /tmp is writable, and it is wiped between instances: uploads there are for demos only.
  private root = path.resolve(process.env.STORAGE_DIR ?? (process.env.VERCEL ? '/tmp/gm-files' : path.join(__dirname, '../../../../.data/files')));

  async put(organizationId: string, file: UploadedBlob | undefined, opts: { allow?: string[] } = {}): Promise<StoredFile> {
    if (!file?.buffer?.length) throw new BadRequestException('A non-empty file is required');
    if (file.buffer.length > MAX_UPLOAD_BYTES) throw new PayloadTooLargeException('File is too large');
    // multer decodes multipart file names as latin1
    const name = Buffer.from(file.originalname, 'latin1').toString('utf8').replace(/[\\/\x00-\x1f]/g, '_').slice(0, 255);
    const head = file.buffer.subarray(0, 4);
    if (BLOCKED_EXT.test(name) || head.subarray(0, 2).toString('latin1') === 'MZ' || head.toString('latin1') === '\x7fELF')
      throw new BadRequestException('This file type is not allowed');
    const mimeType = sniff(file.buffer);
    if (opts.allow && !opts.allow.includes(mimeType)) throw new BadRequestException('Only PDF, PNG or JPEG files are accepted');
    await scan(file.buffer);
    await this.checkQuota(organizationId, file.buffer.length);
    const storageKey = `${organizationId}/${randomUUID()}`;
    const target = this.resolve(organizationId, storageKey);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, file.buffer, { flag: 'wx' });
    return { storageKey, sizeBytes: file.buffer.length, checksum: sha256(file.buffer), mimeType, name };
  }

  /** ORG_STORAGE_QUOTA_MB caps each organization's stored files. Unset means no limit. */
  private async checkQuota(organizationId: string, adding: number) {
    const limit = Number(process.env.ORG_STORAGE_QUOTA_MB ?? 0) * 1024 * 1024;
    if (!limit) return;
    const dir = path.join(this.root, organizationId);
    const names = await fs.readdir(dir).catch(() => [] as string[]);
    const sizes = await Promise.all(names.map((n) => fs.stat(path.join(dir, n)).then((s) => s.size, () => 0)));
    if (sizes.reduce((a, b) => a + b, adding) > limit) throw new PayloadTooLargeException('Your organization has used all of its file storage');
  }

  async get(organizationId: string, storageKey: string): Promise<Buffer> {
    try { return await fs.readFile(this.resolve(organizationId, storageKey)); }
    catch { throw new NotFoundException('No stored content for this file'); }
  }

  /** Deletes the bytes behind a record that is being removed. A missing file is not an error. */
  async remove(organizationId: string, storageKey: string) {
    await fs.rm(this.resolve(organizationId, storageKey), { force: true });
  }

  private resolve(organizationId: string, key: string) {
    if (!KEY.test(key) || !key.startsWith(`${organizationId}/`)) throw new NotFoundException('No stored content for this file');
    return path.join(this.root, key);
  }
}

export function attachment(content: Buffer, name: string, mimeType: string) {
  return new StreamableFile(content, {
    type: mimeType, length: content.length,
    disposition: `attachment; filename="${name.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
  });
}
