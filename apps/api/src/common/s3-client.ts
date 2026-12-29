/**
 * The few S3 calls this product needs (PUT, GET, DELETE, ListObjectsV2), signed with AWS Signature Version 4.
 * Works with AWS S3 and S3-compatible services. No imports from the app: scripts/backup.mjs uses the built file.
 */
import { createHash, createHmac } from 'crypto';

export interface S3Config {
  endpoint: string; region: string; bucket: string; accessKeyId: string; secretAccessKey: string; sessionToken?: string;
  /** endpoint/bucket/key rather than bucket.endpoint/key. */
  pathStyle: boolean; timeoutMs: number;
}

export class S3Error extends Error {
  constructor(public status: number, public code: string) { super(`Object storage answered ${status}${code ? ` ${code}` : ''}`); }
}

/** Reads the S3_* variables. Returns what is wrong, by variable name only, instead of a half-usable config. */
export function s3ConfigFromEnv(env: Record<string, string | undefined>): { config: S3Config } | { problem: string } {
  const missing = ['S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'].filter((k) => !env[k]);
  if (missing.length) return { problem: `missing ${missing.join(', ')}` };
  const region = env.S3_REGION || 'us-east-1';
  let url: URL;
  try { url = new URL(env.S3_ENDPOINT || `https://s3.${region}.amazonaws.com`); }
  catch { return { problem: 'S3_ENDPOINT is not a URL' }; }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return { problem: 'S3_ENDPOINT must use https' };
  return {
    config: {
      endpoint: url.toString().replace(/\/+$/, ''), region, bucket: env.S3_BUCKET!, accessKeyId: env.S3_ACCESS_KEY_ID!,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY!, sessionToken: env.S3_SESSION_TOKEN || undefined,
      pathStyle: env.S3_FORCE_PATH_STYLE ? env.S3_FORCE_PATH_STYLE === 'true' : !!env.S3_ENDPOINT,
      timeoutMs: Number(env.S3_TIMEOUT_MS) || 20_000,
    },
  };
}

export const sha256Hex = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
const hmac = (key: Buffer | string, data: string) => createHmac('sha256', key).update(data).digest();
/** RFC 3986 encoding, which is what the signature is computed over. */
const encode = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** The Authorization header for a request. `headers` must hold every header to sign, including host and x-amz-date. */
export function signV4(r: {
  method: string; url: URL; headers: Record<string, string>; payloadHash: string; region: string; accessKeyId: string; secretAccessKey: string;
}): string {
  const headers = Object.entries(r.headers).map(([k, v]) => [k.toLowerCase(), v.trim().replace(/ +/g, ' ')]).sort(([a], [b]) => (a < b ? -1 : 1));
  const signed = headers.map(([k]) => k).join(';');
  const query = [...r.url.searchParams].map(([k, v]) => `${encode(k)}=${encode(v)}`).sort().join('&');
  const canonical = [r.method, r.url.pathname, query, headers.map(([k, v]) => `${k}:${v}\n`).join(''), signed, r.payloadHash].join('\n');
  const stamp = headers.find(([k]) => k === 'x-amz-date')![1], day = stamp.slice(0, 8);
  const scope = `${day}/${r.region}/s3/aws4_request`;
  const key = hmac(hmac(hmac(hmac(`AWS4${r.secretAccessKey}`, day), r.region), 's3'), 'aws4_request');
  const signature = createHmac('sha256', key).update(['AWS4-HMAC-SHA256', stamp, scope, sha256Hex(canonical)].join('\n')).digest('hex');
  return `AWS4-HMAC-SHA256 Credential=${r.accessKeyId}/${scope},SignedHeaders=${signed},Signature=${signature}`;
}

const unescapeXml = (s: string) => s.replace(/&(amp|lt|gt|quot|apos);/g, (_, e: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[e]!);
const tag = (xml: string, name: string) => { const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(xml); return m ? unescapeXml(m[1]) : undefined; };

export class S3Client {
  constructor(readonly config: S3Config) {}

  private async send(method: string, key: string, opts: { query?: Record<string, string>; body?: Buffer } = {}): Promise<{ status: number; body: Buffer }> {
    const c = this.config;
    const url = new URL(c.endpoint);
    const path = key.split('/').map(encode).join('/');
    const base = url.pathname.replace(/\/+$/, '');
    if (c.pathStyle) url.pathname = `${base}/${encode(c.bucket)}/${path}`;
    else { url.hostname = `${c.bucket}.${url.hostname}`; url.pathname = `${base}/${path}`; }
    for (const [k, v] of Object.entries(opts.query ?? {})) url.searchParams.set(k, v);
    const payloadHash = sha256Hex(opts.body ?? '');
    const headers: Record<string, string> = {
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': new Date().toISOString().replace(/[-:]|\.\d{3}/g, ''),
      ...(c.sessionToken ? { 'x-amz-security-token': c.sessionToken } : {}),
    };
    const authorization = signV4({ method, url, headers: { ...headers, host: url.host }, payloadHash, ...c });
    const res = await fetch(url, {
      method, headers: { ...headers, authorization }, body: opts.body ? new Uint8Array(opts.body) : undefined,
      // A redirect (wrong region) would not carry a valid signature: report it instead of following.
      redirect: 'manual', signal: AbortSignal.timeout(c.timeoutMs),
    });
    return { status: res.status, body: Buffer.from(await res.arrayBuffer()) };
  }

  private fail(r: { status: number; body: Buffer }): never { throw new S3Error(r.status, tag(r.body.toString('utf8'), 'Code') ?? ''); }

  async putObject(key: string, body: Buffer) {
    const r = await this.send('PUT', key, { body });
    if (r.status !== 200) this.fail(r);
  }

  /** null when there is no such object. Every other failure throws: it must never read as "no content". */
  async getObject(key: string): Promise<Buffer | null> {
    const r = await this.send('GET', key);
    if (r.status === 200) return r.body;
    if (r.status === 404 && tag(r.body.toString('utf8'), 'Code') === 'NoSuchKey') return null;
    this.fail(r);
  }

  async deleteObject(key: string) {
    const r = await this.send('DELETE', key);
    if (r.status !== 204 && r.status !== 200) this.fail(r);
  }

  async listObjects(prefix: string): Promise<{ key: string; size: number }[]> {
    const out: { key: string; size: number }[] = [];
    let token: string | undefined;
    do {
      const r = await this.send('GET', '', { query: { 'list-type': '2', prefix, ...(token ? { 'continuation-token': token } : {}) } });
      if (r.status !== 200) this.fail(r);
      const xml = r.body.toString('utf8');
      for (const [, item] of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) out.push({ key: tag(item, 'Key')!, size: Number(tag(item, 'Size')) });
      token = tag(xml, 'IsTruncated') === 'true' ? tag(xml, 'NextContinuationToken') : undefined;
    } while (token);
    return out;
  }
}
