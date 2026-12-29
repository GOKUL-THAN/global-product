import { BadRequestException, Injectable, Logger, NotFoundException, PayloadTooLargeException, StreamableFile } from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { scan } from './scan';
import { createStorageDriver, type StorageDriver } from './storage-drivers';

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
 * Object storage for uploaded files: the local disk (default) or an S3-compatible bucket (STORAGE_DRIVER=s3).
 * Keys are `<organizationId>/<uuid>`, generated here only; objects are written once and never modified.
 * Type, scan, quota and tenant checks live here, so they are the same whichever driver holds the bytes.
 */
@Injectable()
export class StorageService {
  private readonly log = new Logger('Storage');
  readonly driver: StorageDriver = createStorageDriver();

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
    await this.driver.put(this.checked(organizationId, storageKey), file.buffer);
    return { storageKey, sizeBytes: file.buffer.length, checksum: sha256(file.buffer), mimeType, name };
  }

  /** ORG_STORAGE_QUOTA_MB caps each organization's stored files. Unset means no limit. */
  private async checkQuota(organizationId: string, adding: number) {
    const limit = Number(process.env.ORG_STORAGE_QUOTA_MB ?? 0) * 1024 * 1024;
    if (!limit) return;
    if ((await this.driver.usedBytes(organizationId)) + adding > limit) throw new PayloadTooLargeException('Your organization has used all of its file storage');
  }

  /** 404 when nothing is stored; a storage outage is a 503 from the driver, never empty content. */
  async get(organizationId: string, storageKey: string): Promise<Buffer> {
    const content = await this.driver.get(this.checked(organizationId, storageKey));
    if (!content) throw new NotFoundException('No stored content for this file');
    return content;
  }

  /**
   * Deletes the bytes behind a record that is being removed. A missing file is not an error, and a storage
   * failure is only logged: the record is already gone, so the caller must not be told the delete failed.
   */
  async remove(organizationId: string, storageKey: string) {
    const key = this.checked(organizationId, storageKey);
    try { await this.driver.delete(key); }
    catch (e) { this.log.error(`could not delete ${key}: ${(e as Error).message}`); }
  }

  private checked(organizationId: string, key: string) {
    if (!KEY.test(key) || !key.startsWith(`${organizationId}/`)) throw new NotFoundException('No stored content for this file');
    return key;
  }
}

export function attachment(content: Buffer, name: string, mimeType: string) {
  return new StreamableFile(content, {
    type: mimeType, length: content.length,
    disposition: `attachment; filename="${name.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
  });
}
