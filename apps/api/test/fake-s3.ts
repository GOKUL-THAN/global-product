/** An in-memory S3 for tests: checks signatures like the real one, and can be told to fail. */
import { createHash, createHmac } from 'crypto';
import { createServer, IncomingMessage, ServerResponse } from 'http';
import { AddressInfo } from 'net';

export type Fault = 'forbidden' | 'error' | 'timeout' | 'drop' | 'no-bucket';
export const FAKE_S3 = { bucket: 'gm-test', accessKeyId: 'test-access-key', secretAccessKey: 'test-secret-key', region: 'test-region' };

const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
const hmac = (k: Buffer | string, d: string) => createHmac('sha256', k).update(d).digest();
const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

function signatureValid(req: IncomingMessage, body: Buffer): boolean {
  const m = /^AWS4-HMAC-SHA256 Credential=([^/]+)\/(\d{8})\/([^/]+)\/s3\/aws4_request,SignedHeaders=([^,]+),Signature=([0-9a-f]{64})$/.exec(req.headers.authorization ?? '');
  if (!m || m[1] !== FAKE_S3.accessKeyId || m[3] !== FAKE_S3.region) return false;
  const [, , day, region, signed, signature] = m;
  if (req.headers['x-amz-content-sha256'] !== sha(body)) return false;
  const url = new URL(req.url!, 'http://x');
  const query = [...url.searchParams].map(([k, v]) => `${enc(k)}=${enc(v)}`).sort().join('&');
  const headers = signed.split(';').map((h) => `${h}:${String(req.headers[h]).trim()}\n`).join('');
  const canonical = [req.method, url.pathname, query, headers, signed, sha(body)].join('\n');
  const stamp = String(req.headers['x-amz-date']);
  const key = hmac(hmac(hmac(hmac(`AWS4${FAKE_S3.secretAccessKey}`, day), region), 's3'), 'aws4_request');
  return createHmac('sha256', key).update(['AWS4-HMAC-SHA256', stamp, `${day}/${region}/s3/aws4_request`, sha(canonical)].join('\n')).digest('hex') === signature;
}

export async function startFakeS3(opts: { pageSize?: number } = {}) {
  const objects = new Map<string, Buffer>();
  const state = { fault: null as Fault | null, requests: 0, rejected: 0 };
  const pageSize = opts.pageSize ?? 2; // small, so listing always has to paginate

  const reply = (res: ServerResponse, status: number, body: Buffer | string = '') => { res.writeHead(status); res.end(body); };
  const error = (res: ServerResponse, status: number, code: string) => reply(res, status, `<?xml version="1.0"?><Error><Code>${code}</Code></Error>`);

  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      state.requests++;
      if (state.fault === 'drop') return req.socket.destroy();
      if (state.fault === 'timeout') return;
      if (state.fault === 'forbidden') return error(res, 403, 'AccessDenied');
      if (state.fault === 'error') return error(res, 500, 'InternalError');
      if (state.fault === 'no-bucket') return error(res, 404, 'NoSuchBucket');
      if (!signatureValid(req, body)) { state.rejected++; return error(res, 403, 'SignatureDoesNotMatch'); }
      const url = new URL(req.url!, 'http://x');
      const [, bucket, ...rest] = url.pathname.split('/');
      if (bucket !== FAKE_S3.bucket) return error(res, 404, 'NoSuchBucket');
      const key = rest.map(decodeURIComponent).join('/');
      if (req.method === 'PUT') { objects.set(key, body); return reply(res, 200); }
      if (req.method === 'DELETE') { objects.delete(key); return reply(res, 204); }
      if (url.searchParams.get('list-type') === '2') {
        const all = [...objects.keys()].filter((k) => k.startsWith(url.searchParams.get('prefix') ?? '')).sort();
        const from = Number(url.searchParams.get('continuation-token') ?? 0);
        const page = all.slice(from, from + pageSize), more = from + pageSize < all.length;
        return reply(res, 200, `<ListBucketResult>${page.map((k) => `<Contents><Key>${k}</Key><Size>${objects.get(k)!.length}</Size></Contents>`).join('')}`
          + `<IsTruncated>${more}</IsTruncated>${more ? `<NextContinuationToken>${from + pageSize}</NextContinuationToken>` : ''}</ListBucketResult>`);
      }
      const found = objects.get(key);
      return found ? reply(res, 200, found) : error(res, 404, 'NoSuchKey');
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const env = {
    STORAGE_DRIVER: 's3', S3_ENDPOINT: endpoint, S3_REGION: FAKE_S3.region, S3_BUCKET: FAKE_S3.bucket,
    S3_ACCESS_KEY_ID: FAKE_S3.accessKeyId, S3_SECRET_ACCESS_KEY: FAKE_S3.secretAccessKey, S3_SESSION_TOKEN: '', S3_FORCE_PATH_STYLE: 'true',
  };
  return { endpoint, env, objects, state, close: () => new Promise<void>((done) => { server.closeAllConnections(); server.close(() => done()); }) };
}
