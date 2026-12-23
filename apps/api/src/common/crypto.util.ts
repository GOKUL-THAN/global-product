import { createHash, randomBytes } from 'crypto';
import { hash, verify } from '@node-rs/argon2';

// Argon2id is the @node-rs/argon2 default algorithm.
export const hashPassword = (pw: string) => hash(pw, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
export const verifyPassword = (h: string, pw: string) => verify(h, pw).catch(() => false);
export const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');

import { createCipheriv, createDecipheriv } from 'crypto';
// AES-256-GCM for secrets at rest (MFA seeds). Key derived from MFA_ENCRYPTION_KEY or the refresh secret.
const key = () => createHash('sha256').update(process.env.MFA_ENCRYPTION_KEY || process.env.JWT_REFRESH_SECRET || '').digest();
export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
}
export function decrypt(blob: string): string {
  const [iv, tag, enc] = blob.split('.').map((s) => Buffer.from(s, 'base64'));
  const d = createDecipheriv('aes-256-gcm', key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}
