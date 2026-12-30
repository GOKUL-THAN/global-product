import { BadRequestException, ConflictException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { authenticator } from 'otplib';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { defaultZone, isTimeZone } from '../common/time';
import { AuditService } from '../common/audit.service';
import { MailService } from '../common/mail.service';
import { AccessService } from '../common/access.service';
import { CatalogService } from '../common/catalog.service';
import { decrypt, encrypt, hashPassword, randomToken, sha256, verifyPassword } from '../common/crypto.util';
import { loadEnv } from '../common/env';
import * as dto from './dto';

interface Ctx { ip?: string; userAgent?: string }
const MAX_FAILS = 5;
const LOCK_MIN = 15;
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'org';

@Injectable()
export class AuthService {
  private env = loadEnv();
  private dummyHash: Promise<string> = hashPassword('dummy-password-for-timing');
  constructor(private prisma: PrismaService, private audit: AuditService, private mail: MailService,
    private access: AccessService, private catalog: CatalogService) {}

  // ───────── registration & verification ─────────
  async register(d: dto.RegisterDto, ctx: Ctx) {
    const email = d.email.toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) throw new ConflictException('Email is already registered');
    const passwordHash = await hashPassword(d.password);
    const slug = `${slugify(d.organizationName)}-${randomToken(3).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`;
    const rawVerify = randomToken();
    const { user, org } = await this.prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({ data: { name: d.organizationName, slug } });
      const roles = await this.catalog.provisionOrg(tx, org.id);
      const user = await tx.user.create({ data: { email, passwordHash, fullName: d.fullName } });
      await tx.organizationUser.create({ data: { organizationId: org.id, userId: user.id } });
      await tx.userRole.create({ data: { organizationId: org.id, userId: user.id, roleId: roles.ORG_ADMIN } });
      const products = await tx.product.findMany();
      await tx.productAccess.createMany({ data: products.map((p) => ({ organizationId: org.id, userId: user.id, productId: p.id })) });
      await tx.emailToken.create({ data: { userId: user.id, type: 'VERIFY_EMAIL', tokenHash: sha256(rawVerify), expiresAt: new Date(Date.now() + 48 * 3600e3) } });
      await tx.outboxEvent.create({ data: { organizationId: org.id, type: 'organization.created', payload: { organizationId: org.id, ownerId: user.id } } });
      return { user, org };
    });
    await this.mail.send({ to: email, subject: 'Verify your GMT Business Suite email', text: `Open ${this.env.webOrigin}/verify-email?token=${rawVerify}\n\nVerification token: ${rawVerify}` });
    await this.audit.record({ organizationId: org.id, userId: user.id, action: 'auth.register', entity: 'user', entityId: user.id, ip: ctx.ip });
    return this.issue(user.id, org.id, ctx);
  }

  async resendVerification(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.emailVerifiedAt) return { message: 'Email already verified.' };
    const raw = randomToken();
    await this.prisma.emailToken.create({ data: { userId, type: 'VERIFY_EMAIL', tokenHash: sha256(raw), expiresAt: new Date(Date.now() + 48 * 3600e3) } });
    await this.mail.send({ to: user.email, subject: 'Verify your GMT Business Suite email', text: `Open ${this.env.webOrigin}/verify-email?token=${raw}\n\nVerification token: ${raw}` });
    return { message: 'Verification email sent.' };
  }

  async verifyEmail(token: string) {
    const t = await this.prisma.emailToken.findUnique({ where: { tokenHash: sha256(token) } });
    if (!t || t.type !== 'VERIFY_EMAIL' || t.usedAt || t.expiresAt < new Date()) throw new BadRequestException('Invalid or expired token');
    await this.prisma.$transaction([
      this.prisma.emailToken.update({ where: { id: t.id }, data: { usedAt: new Date() } }),
      this.prisma.user.update({ where: { id: t.userId }, data: { emailVerifiedAt: new Date() } }),
    ]);
    return { verified: true };
  }

  // ───────── login / tokens ─────────
  async login(d: dto.LoginDto, ctx: Ctx) {
    const email = d.email.toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    const generic = new UnauthorizedException('Invalid email or password');
    if (!user || user.deletedAt) { await verifyPassword(await this.dummyHash, d.password); throw generic; }
    this.assertNotLocked(user);
    if (!(await verifyPassword(user.passwordHash, d.password))) {
      await this.countFailure(user.id, 'auth.login_failed', ctx.ip);
      throw generic;
    }
    if (user.mfaEnabled) {
      if (!d.mfaCode) throw new UnauthorizedException({ message: 'MFA code required', mfaRequired: true });
      if (!authenticator.check(d.mfaCode, decrypt(user.mfaSecret!))) {
        await this.countFailure(user.id, 'auth.mfa_failed', ctx.ip);
        throw new UnauthorizedException('Invalid MFA code');
      }
    }
    const memberships = await this.prisma.organizationUser.findMany({ where: { userId: user.id, status: 'ACTIVE', organization: { deletedAt: null } }, orderBy: { createdAt: 'asc' } });
    const chosen = d.organizationId ? memberships.find((m) => m.organizationId === d.organizationId) : memberships[0];
    if (!chosen) throw new ForbiddenException('No active organization membership');
    await this.prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() } });
    await this.audit.record({ organizationId: chosen.organizationId, userId: user.id, action: 'auth.login', ip: ctx.ip });
    return this.issue(user.id, chosen.organizationId, ctx);
  }

  private assertNotLocked(user: { lockedUntil: Date | null }) {
    if (user.lockedUntil && user.lockedUntil > new Date()) throw new ForbiddenException('Account temporarily locked. Try again later.');
  }

  /** Wrong passwords and wrong two-factor codes share one counter. It is raised in the database, so guesses sent together all count. */
  private async countFailure(userId: string, action: string, ip?: string) {
    const { failedLogins } = await this.prisma.user.update({ where: { id: userId }, data: { failedLogins: { increment: 1 } }, select: { failedLogins: true } });
    if (failedLogins >= MAX_FAILS) await this.prisma.user.update({ where: { id: userId }, data: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MIN * 60e3) } });
    await this.audit.record({ userId, action, ip });
  }

  async issue(userId: string, organizationId: string, ctx: Ctx, familyId: string = randomUUID()) {
    const refreshToken = randomToken(48);
    const session = await this.prisma.session.create({
      data: { userId, organizationId, familyId, tokenHash: sha256(refreshToken), ip: ctx.ip, userAgent: ctx.userAgent?.slice(0, 250),
        expiresAt: new Date(Date.now() + this.env.refreshTtlDays * 86400e3) },
    });
    const accessToken = jwt.sign({ sub: userId, org: organizationId, sid: session.id }, this.env.accessSecret, { algorithm: 'HS256', expiresIn: this.env.accessTtl });
    return { accessToken, refreshToken, expiresIn: this.env.accessTtl, organizationId };
  }

  /** Refresh-token rotation with reuse detection (reuse revokes the whole family). */
  async refresh(raw: string | undefined, ctx: Ctx) {
    if (!raw) throw new UnauthorizedException('Missing refresh token');
    const s = await this.prisma.session.findUnique({ where: { tokenHash: sha256(raw) } });
    if (!s) throw new UnauthorizedException('Invalid refresh token');
    if (s.rotatedAt || s.revokedAt) {
      await this.prisma.session.updateMany({ where: { familyId: s.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.record({ organizationId: s.organizationId, userId: s.userId, action: 'auth.refresh_reuse_detected', ip: ctx.ip });
      throw new UnauthorizedException('Refresh token reuse detected; session revoked');
    }
    if (s.expiresAt < new Date()) throw new UnauthorizedException('Refresh token expired');
    const member = await this.prisma.organizationUser.findUnique({ where: { organizationId_userId: { organizationId: s.organizationId!, userId: s.userId } } });
    if (!member || member.status !== 'ACTIVE') throw new UnauthorizedException('Membership no longer active');
    await this.prisma.session.update({ where: { id: s.id }, data: { rotatedAt: new Date(), revokedAt: new Date() } });
    return this.issue(s.userId, s.organizationId!, ctx, s.familyId);
  }

  async logout(sessionId: string, userId: string) {
    const s = await this.prisma.session.findUnique({ where: { id: sessionId } });
    if (s) await this.prisma.session.updateMany({ where: { familyId: s.familyId }, data: { revokedAt: new Date() } });
    await this.audit.record({ organizationId: s?.organizationId, userId, action: 'auth.logout' });
    return { loggedOut: true };
  }

  async switchOrg(userId: string, organizationId: string, ctx: Ctx) {
    const m = await this.prisma.organizationUser.findUnique({ where: { organizationId_userId: { organizationId, userId } } });
    if (!m || m.status !== 'ACTIVE') throw new ForbiddenException('Not a member of that organization');
    return this.issue(userId, organizationId, ctx);
  }

  // ───────── password reset ─────────
  async forgotPassword(emailRaw: string) {
    const user = await this.prisma.user.findUnique({ where: { email: emailRaw.toLowerCase() } });
    if (user && !user.deletedAt) {
      const raw = randomToken();
      await this.prisma.emailToken.create({ data: { userId: user.id, type: 'RESET_PASSWORD', tokenHash: sha256(raw), expiresAt: new Date(Date.now() + 3600e3) } });
      await this.mail.send({ to: user.email, subject: 'Reset your GMT Business Suite password', text: `Open ${this.env.webOrigin}/reset-password?token=${raw}\n\nReset token: ${raw}` });
    }
    return { message: 'If the account exists, a reset email has been sent.' };
  }

  async resetPassword(d: dto.ResetPasswordDto) {
    const t = await this.prisma.emailToken.findUnique({ where: { tokenHash: sha256(d.token) } });
    if (!t || t.type !== 'RESET_PASSWORD' || t.usedAt || t.expiresAt < new Date()) throw new BadRequestException('Invalid or expired token');
    const passwordHash = await hashPassword(d.password);
    await this.prisma.$transaction([
      this.prisma.emailToken.update({ where: { id: t.id }, data: { usedAt: new Date() } }),
      this.prisma.user.update({ where: { id: t.userId }, data: { passwordHash, failedLogins: 0, lockedUntil: null } }),
      this.prisma.session.updateMany({ where: { userId: t.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    await this.audit.record({ userId: t.userId, action: 'auth.password_reset' });
    return { reset: true };
  }

  /**
   * Signed-in password change. Wrong guesses count towards the same lockout as sign-in, so a stolen
   * access token cannot be used to guess the password. Every other session is ended.
   */
  async changePassword(userId: string, sessionId: string, d: dto.ChangePasswordDto, ctx: Ctx) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.lockedUntil && user.lockedUntil > new Date()) throw new ForbiddenException('Account temporarily locked. Try again later.');
    if (!(await verifyPassword(user.passwordHash, d.currentPassword))) {
      const fails = user.failedLogins + 1;
      await this.prisma.user.update({ where: { id: userId }, data: fails >= MAX_FAILS ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MIN * 60e3) } : { failedLogins: fails } });
      await this.audit.record({ userId, action: 'auth.password_change_failed', ip: ctx.ip });
      // 400, not 401: the session is fine, and a 401 would make the web app try to refresh it.
      throw new BadRequestException('Current password is incorrect');
    }
    if (d.newPassword === d.currentPassword) throw new BadRequestException('Choose a password you are not using now');
    const passwordHash = await hashPassword(d.newPassword);
    const [, ended] = await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { passwordHash, failedLogins: 0, lockedUntil: null } }),
      this.prisma.session.updateMany({ where: { userId, id: { not: sessionId }, revokedAt: null }, data: { revokedAt: new Date() } }),
      this.prisma.emailToken.updateMany({ where: { userId, type: 'RESET_PASSWORD', usedAt: null }, data: { usedAt: new Date() } }),
    ]);
    await this.audit.record({ userId, action: 'auth.password_changed', ip: ctx.ip });
    return { changed: true, otherSessionsEnded: ended.count };
  }

  /** The signed-in person's own sign-in and security events. */
  activity(userId: string) {
    return this.prisma.auditLog.findMany({ where: { userId, action: { startsWith: 'auth.' } },
      select: { id: true, action: true, ip: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 50 });
  }

  // ───────── MFA (TOTP) ─────────
  async mfaSetup(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.mfaEnabled) throw new ConflictException('MFA already enabled');
    const secret = authenticator.generateSecret();
    await this.prisma.user.update({ where: { id: userId }, data: { mfaSecret: encrypt(secret) } });
    return { secret, otpauthUrl: authenticator.keyuri(user.email, 'Global Minds', secret) };
  }
  async mfaEnable(userId: string, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.mfaSecret) throw new BadRequestException('Run MFA setup first');
    if (!authenticator.check(code, decrypt(user.mfaSecret))) throw new BadRequestException('Invalid code');
    await this.prisma.user.update({ where: { id: userId }, data: { mfaEnabled: true } });
    await this.audit.record({ userId, action: 'auth.mfa_enabled' });
    return { mfaEnabled: true };
  }
  async mfaDisable(userId: string, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    this.assertNotLocked(user);
    if (!user.mfaEnabled) throw new BadRequestException('Invalid code');
    if (!authenticator.check(code, decrypt(user.mfaSecret!))) {
      await this.countFailure(userId, 'auth.mfa_failed');
      throw new BadRequestException('Invalid code');
    }
    if (await this.prisma.organizationUser.count({ where: { userId, status: 'ACTIVE', organization: { requireMfa: true } } }))
      throw new ForbiddenException('An organization you belong to requires two-factor authentication');
    await this.prisma.user.update({ where: { id: userId }, data: { mfaEnabled: false, mfaSecret: null, failedLogins: 0 } });
    await this.audit.record({ userId, action: 'auth.mfa_disabled' });
    return { mfaEnabled: false };
  }

  // ───────── sessions ─────────
  listSessions(userId: string) {
    return this.prisma.session.findMany({ where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, ip: true, userAgent: true, createdAt: true, organizationId: true }, orderBy: { createdAt: 'desc' } });
  }
  async revokeSession(userId: string, id: string) {
    const r = await this.prisma.session.updateMany({ where: { id, userId, revokedAt: null }, data: { revokedAt: new Date() } });
    if (!r.count) throw new BadRequestException('Session not found');
    return { revoked: true };
  }

  // ───────── invitations ─────────
  async acceptInvite(d: dto.AcceptInviteDto) {
    const inv = await this.prisma.invitation.findUnique({ where: { tokenHash: sha256(d.token) } });
    if (!inv || inv.acceptedAt || inv.expiresAt < new Date()) throw new BadRequestException('Invalid or expired invitation');
    let user = await this.prisma.user.findUnique({ where: { email: inv.email } });
    if (!user && (!d.fullName || !d.password)) throw new BadRequestException('fullName and password are required for new users');
    const passwordHash = user ? null : await hashPassword(d.password!);
    await this.prisma.$transaction(async (tx) => {
      if (!user) user = await tx.user.create({ data: { email: inv.email, passwordHash: passwordHash!, fullName: d.fullName!, emailVerifiedAt: new Date() } });
      await tx.organizationUser.upsert({ where: { organizationId_userId: { organizationId: inv.organizationId, userId: user.id } }, update: { status: 'ACTIVE' }, create: { organizationId: inv.organizationId, userId: user.id } });
      await tx.userRole.upsert({ where: { organizationId_userId_roleId: { organizationId: inv.organizationId, userId: user.id, roleId: inv.roleId } }, update: {}, create: { organizationId: inv.organizationId, userId: user.id, roleId: inv.roleId } });
      const prods = await tx.product.findMany({ where: { key: { in: inv.products }, subscriptions: { some: { organizationId: inv.organizationId, status: 'ACTIVE' } } } });
      for (const p of prods)
        await tx.productAccess.upsert({ where: { organizationId_userId_productId: { organizationId: inv.organizationId, userId: user.id, productId: p.id } }, update: {}, create: { organizationId: inv.organizationId, userId: user.id, productId: p.id } });
      await tx.invitation.update({ where: { id: inv.id }, data: { acceptedAt: new Date() } });
    });
    await this.audit.record({ organizationId: inv.organizationId, userId: user!.id, action: 'invitation.accepted' });
    return { accepted: true };
  }

  // ───────── current user ─────────
  async setPreferences(userId: string, timeZone: string | null) {
    if (timeZone !== null && !isTimeZone(timeZone)) throw new BadRequestException('Unknown time zone');
    await this.prisma.user.update({ where: { id: userId }, data: { timeZone } });
    return { timeZone };
  }

  async me(userId: string, organizationId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const memberships = await this.prisma.organizationUser.findMany({ where: { userId, status: 'ACTIVE' }, include: { organization: { select: { id: true, name: true, slug: true, gstin: true, stateCode: true, requireMfa: true, timeZone: true } } } });
    const roles = await this.prisma.userRole.findMany({ where: { userId, organizationId }, include: { role: { select: { key: true, name: true } } } });
    return {
      user: { id: user.id, email: user.email, fullName: user.fullName, emailVerified: !!user.emailVerifiedAt, mfaEnabled: user.mfaEnabled, timeZone: user.timeZone },
      organizationId,
      // The zone business dates are cut in: the organization's choice, else the server default.
      businessTimeZone: memberships.find((m) => m.organizationId === organizationId)?.organization.timeZone || defaultZone(),
      mfaRequired: !user.mfaEnabled && !!memberships.find((m) => m.organizationId === organizationId)?.organization.requireMfa,
      organizations: memberships.map((m) => m.organization),
      roles: roles.map((r) => r.role),
      permissions: [...(await this.access.permissionsFor(userId, organizationId))].sort(),
      products: await this.access.productsFor(userId, organizationId),
    };
  }
}
