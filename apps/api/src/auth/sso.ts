import { BadRequestException, Body, Controller, Get, Injectable, Logger, Param, Put, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsOptional, IsString, Length, Matches } from 'class-validator';
import type { Request, Response } from 'express';
import { createHash, createPublicKey } from 'crypto';
import * as http from 'http';
import * as https from 'https';
import * as jwt from 'jsonwebtoken';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { CurrentUser } from '../common/guards';
import { Public, RequirePermissions } from '../common/auth.types';
import type { AuthUser } from '../common/auth.types';
import { loadEnv } from '../common/env';
import { decrypt, encrypt, randomToken } from '../common/crypto.util';
import { checkTarget } from '../platform/webhooks';
import { AuthService } from './auth.service';

export class SsoConfigDto {
  /** The provider's issuer URL, exactly as its discovery document states it. */
  @IsString() @Matches(/^https?:\/\/.{3,300}$/) issuer: string;
  @IsString() @Length(1, 300) clientId: string;
  /** Left out on later saves to keep the stored one. */
  @IsOptional() @IsString() @Length(1, 500) clientSecret?: string;
  @IsBoolean() enabled: boolean;
}

const MAX_BODY = 256 * 1024;
const STATE_COOKIE = 'gm_sso';
const apiOrigin = () => (process.env.API_PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 4000}`).replace(/\/$/, '');
const redirectUri = () => `${apiOrigin()}/auth/sso/callback`;

/** A JSON request to the provider: public addresses only, pinned to the one resolved, no redirects, bounded. */
async function call(url: string, form?: Record<string, string>): Promise<any> {
  const target = await checkTarget(url);
  const body = form && new URLSearchParams(form).toString();
  return new Promise((resolve, reject) => {
    const lib = target.url.protocol === 'https:' ? https : http;
    const req = lib.request(target.url, {
      method: body ? 'POST' : 'GET', timeout: 10_000,
      headers: { accept: 'application/json', ...(body ? { 'content-type': 'application/x-www-form-urlencoded', 'content-length': String(Buffer.byteLength(body)) } : {}) },
      lookup: ((_h: string, o: any, cb: any) => (o?.all ? cb(null, [{ address: target.address, family: target.family }]) : cb(null, target.address, target.family))) as any,
    }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; if (data.length > MAX_BODY) req.destroy(new Error('Reply too large')); });
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(new Error(`The provider answered ${res.statusCode}`));
        try { resolve(JSON.parse(data)); } catch { reject(new Error('The provider did not send JSON')); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('Timed out')));
    req.on('error', reject);
    req.end(body);
  });
}

/**
 * OpenID Connect sign-in. It only signs in people who already have an account and belong to this organization alone:
 * whoever controls an organization's provider settings must not be able to reach an account used elsewhere.
 */
@Injectable()
export class SsoService {
  private env = loadEnv();
  constructor(private prisma: PrismaService, private audit: AuditService, private auth: AuthService) {}

  async config(u: AuthUser) {
    const c = await this.prisma.ssoConfig.findUnique({ where: { organizationId: u.organizationId } });
    const o = await this.prisma.organization.findUniqueOrThrow({ where: { id: u.organizationId }, select: { slug: true } });
    return { issuer: c?.issuer ?? '', clientId: c?.clientId ?? '', hasSecret: !!c, enabled: c?.enabled ?? false, redirectUri: redirectUri(), signInUrl: `${apiOrigin()}/auth/sso/start/${o.slug}` };
  }

  private async discover(issuer: string) {
    let doc: any;
    try { doc = await call(`${issuer.replace(/\/$/, '')}/.well-known/openid-configuration`); }
    catch (e) { throw new BadRequestException(`Could not read the provider’s settings: ${(e as Error).message}`); }
    if (doc.issuer !== issuer || !doc.authorization_endpoint || !doc.token_endpoint || !doc.jwks_uri) throw new BadRequestException('The provider’s discovery document does not match this issuer');
    return doc as { authorization_endpoint: string; token_endpoint: string; jwks_uri: string };
  }

  async save(u: AuthUser, b: SsoConfigDto) {
    await this.discover(b.issuer);
    const current = await this.prisma.ssoConfig.findUnique({ where: { organizationId: u.organizationId } });
    // A new provider or client must not receive the secret given for the old one.
    const kept = current && current.issuer === b.issuer && current.clientId === b.clientId ? current.clientSecret : null;
    const clientSecret = b.clientSecret ? encrypt(b.clientSecret) : kept;
    if (!clientSecret) throw new BadRequestException('Enter the client secret');
    const data = { issuer: b.issuer, clientId: b.clientId, clientSecret, enabled: b.enabled };
    await this.prisma.ssoConfig.upsert({ where: { organizationId: u.organizationId }, create: { organizationId: u.organizationId, ...data }, update: data });
    await this.audit.record({ organizationId: u.organizationId, userId: u.id, action: 'sso.configured', entity: 'organization', entityId: u.organizationId, metadata: { issuer: b.issuer, enabled: b.enabled } });
    return this.config(u);
  }

  private async active(organizationId: string) {
    const c = await this.prisma.ssoConfig.findUnique({ where: { organizationId } });
    if (!c?.enabled) throw new BadRequestException('Single sign-on is not turned on for this organization');
    return c;
  }

  async start(slug: string) {
    const org = await this.prisma.organization.findUnique({ where: { slug } });
    if (!org || org.deletedAt) throw new BadRequestException('Single sign-on is not turned on for this organization');
    const c = await this.active(org.id);
    const doc = await this.discover(c.issuer);
    const state = randomToken(24), nonce = randomToken(24), verifier = randomToken(48);
    const url = new URL(doc.authorization_endpoint);
    for (const [k, v] of Object.entries({ response_type: 'code', client_id: c.clientId, redirect_uri: redirectUri(), scope: 'openid email', state, nonce, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' })) url.searchParams.set(k, v);
    const cookie = jwt.sign({ state, nonce, verifier, org: org.id }, this.env.refreshSecret, { algorithm: 'HS256', expiresIn: 600, audience: 'sso' });
    return { url: url.toString(), cookie };
  }

  async finish(code: string, state: string, cookie: string | undefined, ctx: { ip?: string; userAgent?: string }) {
    let s: { state: string; nonce: string; verifier: string; org: string };
    try { s = jwt.verify(cookie ?? '', this.env.refreshSecret, { algorithms: ['HS256'], audience: 'sso' }) as typeof s; }
    catch { throw new BadRequestException('The sign-in took too long. Start again.'); }
    if (!code || state !== s.state) throw new BadRequestException('The sign-in could not be matched. Start again.');
    const c = await this.active(s.org);
    const doc = await this.discover(c.issuer);
    let claims: any;
    try {
      const tokens = await call(doc.token_endpoint, { grant_type: 'authorization_code', code, redirect_uri: redirectUri(), client_id: c.clientId, client_secret: decrypt(c.clientSecret), code_verifier: s.verifier });
      const header = jwt.decode(tokens.id_token, { complete: true })?.header;
      const keys = (await call(doc.jwks_uri)).keys as { kid?: string; kty: string; use?: string }[];
      const jwk = keys.find((k) => k.use !== 'enc' && (!header?.kid || k.kid === header.kid));
      if (!jwk) throw new Error('Unknown signing key');
      // Public-key algorithms only, so a token signed with the client secret or with no signature is refused.
      claims = jwt.verify(tokens.id_token, createPublicKey({ key: jwk as any, format: 'jwk' }), { algorithms: ['RS256', 'ES256'], issuer: c.issuer, audience: c.clientId });
      if (!claims.exp || claims.nonce !== s.nonce) throw new Error('The token is not for this sign-in');
    } catch (e) {
      this.log.warn(`sign-in refused: ${(e as Error).message}`);
      throw new BadRequestException('The provider’s answer could not be verified');
    }
    if (claims.email_verified !== true || typeof claims.email !== 'string') throw new BadRequestException('The provider did not confirm an email address');
    const user = await this.prisma.user.findUnique({ where: { email: claims.email.toLowerCase() } });
    const memberships = user ? await this.prisma.organizationUser.findMany({ where: { userId: user.id } }) : [];
    const here = memberships.find((m) => m.organizationId === s.org && m.status === 'ACTIVE');
    if (!user || user.deletedAt || !here) throw new BadRequestException('There is no account for this email in this organization. Ask an administrator for an invitation.');
    if (memberships.length > 1 || user.isSuperAdmin || user.mfaEnabled) throw new BadRequestException('This account signs in with its password');
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), emailVerifiedAt: user.emailVerifiedAt ?? new Date() } });
    await this.audit.record({ organizationId: s.org, userId: user.id, action: 'auth.sso_login', ip: ctx.ip });
    return this.auth.issue(user.id, s.org, ctx);
  }
  private log = new Logger('SSO');
}

const limit = Throttle({ default: { limit: Number(process.env.AUTH_THROTTLE_LIMIT ?? 10), ttl: 60_000 } });
const ORG = RequirePermissions('admin.organization.manage');

@ApiTags('auth') @ApiBearerAuth()
@Controller('auth/sso')
export class SsoController {
  private env = loadEnv();
  constructor(private s: SsoService) {}
  @Get('config') @ORG config(@CurrentUser() u: AuthUser) { return this.s.config(u); }
  @Put('config') @ORG save(@CurrentUser() u: AuthUser, @Body() b: SsoConfigDto) { return this.s.save(u, b); }

  private fail(res: Response, e: unknown) {
    const message = e instanceof BadRequestException ? e.message : 'Single sign-on failed';
    res.redirect(302, `${this.env.webOrigin}/login?sso_error=${encodeURIComponent(message)}`);
  }

  @Public() @limit @Get('start/:slug')
  async start(@Param('slug') slug: string, @Res() res: Response) {
    try {
      const r = await this.s.start(slug);
      // Lax, not strict: the cookie has to come back when the provider redirects here.
      res.cookie(STATE_COOKIE, r.cookie, { httpOnly: true, sameSite: 'lax', secure: this.env.isProd, path: this.env.cookiePath, maxAge: 600_000 });
      res.redirect(302, r.url);
    } catch (e) { this.fail(res, e); }
  }

  @Public() @limit @Get('callback')
  async callback(@Query('code') code: string, @Query('state') state: string, @Req() req: Request, @Res() res: Response) {
    res.clearCookie(STATE_COOKIE, { path: this.env.cookiePath });
    try {
      const t = await this.s.finish(String(code ?? ''), String(state ?? ''), req.cookies?.[STATE_COOKIE], { ip: req.ip, userAgent: req.headers['user-agent'] });
      // The web app trades this cookie for an access token; no token appears in a URL.
      res.cookie('gm_refresh', t.refreshToken, { httpOnly: true, sameSite: 'strict', secure: this.env.isProd, path: this.env.cookiePath, maxAge: this.env.refreshTtlDays * 86400e3 });
      res.redirect(302, `${this.env.webOrigin}/login?sso=ok`);
    } catch (e) { this.fail(res, e); }
  }
}
