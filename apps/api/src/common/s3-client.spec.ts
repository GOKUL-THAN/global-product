import { s3ConfigFromEnv, sha256Hex, signV4 } from './s3-client';

/** The worked examples AWS publishes for S3 Signature Version 4 (header authorization). */
describe('S3 request signing', () => {
  const creds = { region: 'us-east-1', accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' };
  const host = 'examplebucket.s3.amazonaws.com', date = '20130524T000000Z', empty = sha256Hex('');
  const sign = (method: string, target: string, payloadHash: string, extra: Record<string, string> = {}) =>
    signV4({ method, url: new URL(`https://${host}${target}`), payloadHash, ...creds, headers: { host, 'x-amz-date': date, 'x-amz-content-sha256': payloadHash, ...extra } }).split('Signature=')[1];

  it('matches the GET object example', () => {
    expect(sign('GET', '/test.txt', empty, { range: 'bytes=0-9' })).toBe('f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41');
  });
  it('matches the PUT object example', () => {
    expect(sign('PUT', '/test%24file.text', sha256Hex('Welcome to Amazon S3.'), { date: 'Fri, 24 May 2013 00:00:00 GMT', 'x-amz-storage-class': 'REDUCED_REDUNDANCY' }))
      .toBe('98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd');
  });
  it('matches the query string examples', () => {
    expect(sign('GET', '/?lifecycle', empty)).toBe('fea454ca298b7da1c68078a5d1bdbfbbe0d65c699e0f91ac7a200a0136783543');
    expect(sign('GET', '/?max-keys=2&prefix=J', empty)).toBe('34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7');
  });

  it('refuses incomplete or insecure settings, naming only the variables', () => {
    const base = { S3_BUCKET: 'b', S3_ACCESS_KEY_ID: 'id', S3_SECRET_ACCESS_KEY: 'top-secret' };
    expect(s3ConfigFromEnv({})).toEqual({ problem: 'missing S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY' });
    expect(s3ConfigFromEnv({ ...base, S3_ENDPOINT: 'http://files.example.com' })).toEqual({ problem: 'S3_ENDPOINT must use https' });
    expect(s3ConfigFromEnv({ ...base, S3_ENDPOINT: 'nonsense' })).toEqual({ problem: 'S3_ENDPOINT is not a URL' });
    expect(s3ConfigFromEnv(base)).toMatchObject({ config: { endpoint: 'https://s3.us-east-1.amazonaws.com', pathStyle: false } });
    expect(s3ConfigFromEnv({ ...base, S3_ENDPOINT: 'http://127.0.0.1:9000' })).toMatchObject({ config: { pathStyle: true } });
  });
});
