import { CanActivate, createParamDecorator, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as jwt from 'jsonwebtoken';
import { PrismaService } from '../prisma/prisma.service';
import { AccessService } from './access.service';
import { AuthUser, IS_PUBLIC, NO_MFA_NEEDED, PERMS, PRODUCT } from './auth.types';
import { loadEnv } from './env';
import { sha256 } from './crypto.util';

export const CurrentUser = createParamDecorator((_d, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user);

@Injectable()
export class JwtAuthGuard implements CanActivate {
  private env = loadEnv();
  constructor(private reflector: Reflector, private prisma: PrismaService, private access: AccessService) {}

  async canActivate(ctx: ExecutionContext) {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest();
    const header: string = req.headers.authorization ?? '';
    if (!header.startsWith('Bearer ')) throw new UnauthorizedException('Missing bearer token');
    if (header.startsWith('Bearer gmk_')) return this.apiKey(ctx, req, header.slice(7));
    let payload: any;
    try { payload = jwt.verify(header.slice(7), this.env.accessSecret, { algorithms: ['HS256'] }); }
    catch { throw new UnauthorizedException('Invalid or expired token'); }

    // Session must still be live (logout / revoke / password reset take effect immediately).
    const session = await this.prisma.session.findUnique({ where: { id: payload.sid }, include: { user: true } });
    if (!session || session.revokedAt || session.expiresAt < new Date() || session.userId !== payload.sub || session.user.deletedAt)
      throw new UnauthorizedException('Session is no longer valid');

    // Tenant isolation: the org comes from the signed token and the user must be an ACTIVE member.
    const m = await this.prisma.organizationUser.findUnique({
      where: { organizationId_userId: { organizationId: payload.org, userId: payload.sub } },
      include: { organization: { select: { requireMfa: true } } },
    });
    if (!m || m.status !== 'ACTIVE') throw new ForbiddenException('Not a member of this organization');
    if (m.organization.requireMfa && !session.user.mfaEnabled && !this.reflector.getAllAndOverride<boolean>(NO_MFA_NEEDED, [ctx.getHandler(), ctx.getClass()]))
      throw new ForbiddenException({ message: 'Your organization requires two-factor authentication. Set it up under Security.', mfaEnrollmentRequired: true });

    const permissions = await this.access.permissionsFor(payload.sub, payload.org);
    req.user = { id: payload.sub, email: session.user.email, isSuperAdmin: session.user.isSuperAdmin, organizationId: payload.org, sessionId: payload.sid, permissions } as AuthUser;
    return true;
  }

  /**
   * API keys act as the person who created them, limited to the key's scopes and to what that person can still do today.
   * They only reach product routes: account, admin and search endpoints have no product and are refused.
   */
  private async apiKey(ctx: ExecutionContext, req: any, raw: string) {
    const k = await this.prisma.apiKey.findUnique({ where: { keyHash: sha256(raw) } });
    if (!k || k.revokedAt || (k.expiresAt && k.expiresAt < new Date()) || !k.createdById) throw new UnauthorizedException('Invalid or expired API key');
    const m = await this.prisma.organizationUser.findUnique({ where: { organizationId_userId: { organizationId: k.organizationId, userId: k.createdById } }, include: { user: true } });
    if (!m || m.status !== 'ACTIVE' || m.user.deletedAt) throw new UnauthorizedException('The owner of this API key is no longer active');
    const product = this.reflector.getAllAndOverride<string>(PRODUCT, [ctx.getHandler(), ctx.getClass()]);
    if (!product) throw new ForbiddenException('API keys cannot use this endpoint');
    const held = await this.access.permissionsFor(k.createdById, k.organizationId);
    const permissions = new Set(k.scopes.filter((s) => held.has(s) && !s.startsWith('admin.')));
    if (![...permissions].some((p) => p.startsWith(`${product}.`))) throw new ForbiddenException('This API key has no scope for this product');
    if (!k.lastUsedAt || Date.now() - k.lastUsedAt.getTime() > 60_000) await this.prisma.apiKey.update({ where: { id: k.id }, data: { lastUsedAt: new Date() } });
    req.user = { id: k.createdById, email: m.user.email, isSuperAdmin: false, organizationId: k.organizationId, sessionId: '', permissions } as AuthUser;
    return true;
  }
}

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private reflector: Reflector, private access: AccessService, private prisma: PrismaService) {}
  async canActivate(ctx: ExecutionContext) {
    const need = this.reflector.getAllAndOverride<string[]>(PERMS, [ctx.getHandler(), ctx.getClass()]);
    const product = this.reflector.getAllAndOverride<string>(PRODUCT, [ctx.getHandler(), ctx.getClass()]);
    if (!need?.length && !product) return true;
    const u: AuthUser = ctx.switchToHttp().getRequest().user;
    if (!u) return true;
    if (need?.length && !need.every((p) => u.permissions.has(p))) throw new ForbiddenException('Missing permission');
    if (product) {
      // Off by default: turn on once verification mail is really delivered.
      if (process.env.REQUIRE_EMAIL_VERIFICATION === 'true' && !(await this.prisma.user.findUnique({ where: { id: u.id }, select: { emailVerifiedAt: true } }))?.emailVerifiedAt)
        throw new ForbiddenException('Verify your email address to use this product');
      const prods = await this.access.productsFor(u.id, u.organizationId);
      if (!prods.some((p) => p.key === product)) throw new ForbiddenException('No access to this product');
    }
    return true;
  }
}
