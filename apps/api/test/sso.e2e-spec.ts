import { generateKeyPairSync } from 'crypto';
import { createServer, Server } from 'http';
import * as jwt from 'jsonwebtoken';
import { bearer, createApp, registerOrg, uniq } from './helpers';

/** A stand-in identity provider on this machine; signatures and every check in the app are real. */
describe('Single sign-on (e2e)', () => {
  let ctx: Awaited<ReturnType<typeof createApp>>; let idp: Server; let issuer: string;
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
  let claims: Record<string, unknown> = {}; let signWith = keys.privateKey;
  const forms: URLSearchParams[] = [];
  beforeAll(async () => {
    process.env.WEBHOOK_ALLOW_PRIVATE = 'true';
    idp = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        const json = (v: unknown) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(v)); };
        if (req.url === '/.well-known/openid-configuration') return json({ issuer, authorization_endpoint: `${issuer}/authorize`, token_endpoint: `${issuer}/token`, jwks_uri: `${issuer}/keys` });
        if (req.url === '/keys') return json({ keys: [{ ...keys.publicKey.export({ format: 'jwk' }), kid: 'k1', use: 'sig' }] });
        forms.push(new URLSearchParams(body));
        json({ id_token: jwt.sign(claims, signWith, { algorithm: 'RS256', keyid: 'k1', expiresIn: 300 }) });
      });
    });
    await new Promise<void>((done) => idp.listen(0, '127.0.0.1', done));
    issuer = `http://127.0.0.1:${(idp.address() as { port: number }).port}`;
    ctx = await createApp();
  });
  afterAll(async () => { delete process.env.WEBHOOK_ALLOW_PRIVATE; idp.close(); await ctx.app.close(); });
  const http = () => ctx.http();

  it('signs in an existing member and refuses everything that does not check out', async () => {
    const a = await registerOrg(http);
    const slug = (await ctx.prisma.organization.findUniqueOrThrow({ where: { id: a.organizationId } })).slug;
    const save = (body: object, code = 200) => http().put('/auth/sso/config').set(bearer(a.accessToken)).send(body).expect(code);
    await save({ issuer: `${issuer}/wrong`, clientId: 'app', clientSecret: 's3cret', enabled: true }, 400);
    const saved = (await save({ issuer, clientId: 'app', clientSecret: 's3cret', enabled: true })).body;
    expect(saved).toMatchObject({ hasSecret: true, enabled: true });
    expect(JSON.stringify(saved)).not.toContain('s3cret');
    await save({ issuer, clientId: 'another-app', enabled: true }, 400); // the old secret is not reused

    async function signIn(extra: Record<string, unknown>, tamper: { state?: string } = {}) {
      const begin = await http().get(`/auth/sso/start/${slug}`).expect(302);
      const url = new URL(begin.headers.location);
      expect(url.searchParams.get('code_challenge_method')).toBe('S256');
      claims = { iss: issuer, aud: 'app', sub: '1', email: a.email, email_verified: true, nonce: url.searchParams.get('nonce'), ...extra };
      const cookie = (begin.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
      return http().get(`/auth/sso/callback?code=abc&state=${tamper.state ?? url.searchParams.get('state')}`).set('Cookie', cookie).expect(302);
    }
    const ok = await signIn({});
    expect(ok.headers.location).toMatch(/\/login\?sso=ok$/);
    expect(forms.at(-1)!.get('code_verifier')).toBeTruthy();
    const refresh = (ok.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('gm_refresh='))!.split(';')[0];
    const token = (await http().post('/auth/refresh').set('Cookie', refresh).send({}).expect(200)).body.accessToken;
    expect((await http().get('/auth/me').set(bearer(token)).expect(200)).body.user.email).toBe(a.email);

    const refused = async (r: Promise<{ headers: Record<string, string> }>) => expect((await r).headers.location).toContain('sso_error=');
    await refused(signIn({ nonce: 'replayed' }));
    await refused(signIn({ aud: 'someone-else' }));
    await refused(signIn({ email_verified: false }));
    await refused(signIn({ email: `${uniq('nobody')}@test.dev` }));
    await refused(signIn({}, { state: 'forged' }));
    signWith = other.privateKey;
    await refused(signIn({}));
    signWith = keys.privateKey;

    // Someone who also belongs to another organization keeps using their password.
    const b = await registerOrg(http);
    const user = await ctx.prisma.user.findUniqueOrThrow({ where: { email: a.email } });
    await ctx.prisma.organizationUser.create({ data: { organizationId: b.organizationId, userId: user.id } });
    await refused(signIn({}));
  });
});
