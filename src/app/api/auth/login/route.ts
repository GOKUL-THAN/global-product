import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { createSessionRecord, generateToken, isAdminRole, sessionHours, verifyPassword } from '@/lib/auth';
import { loginSchema, LOGIN_ID } from '@/lib/validations';
import { readBody } from '@/lib/apiAuth';
import { isLoginAllowed } from '@/lib/loginAllowlist';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { ADMIN_PANEL_ROLES, getPortalHome, isLoginPortal, LOGIN_PORTALS } from '@/lib/rbac';
import { isAdminAllowedOnHost, isAdminHost } from '@/lib/adminHost';
import { hashBackupCode, notifyAdmins, recordAudit } from '@/lib/audit';
import { createNotification } from '@/lib/notifications';
import { decryptField } from '@/lib/crypto';
import { verifyTotp } from '@/lib/totp';

export const dynamic = 'force-dynamic';

const MAX_FAILED_ATTEMPTS = parseInt(process.env.LOGIN_MAX_ATTEMPTS || '5', 10);
const LOCKOUT_MINUTES = parseInt(process.env.LOGIN_LOCKOUT_MINUTES || '15', 10);

function ipAllowed(ip: string): boolean {
  const allowed = (process.env.ADMIN_ALLOWED_IPS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return allowed.length === 0 || allowed.includes(ip);
}

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request.headers);
    const rate = checkRateLimit(`login:${ip}`, 20, 15 * 60 * 1000);
    if (!rate.allowed) {
      await recordAudit({
        request, action: 'LOGIN_RATE_LIMITED', entity: 'User', status: 'DENIED',
        metadata: { reason: 'Too many attempts from this address' },
      });
      return NextResponse.json(
        { error: 'Too many login attempts. Please try again in a few minutes.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSec) } }
      );
    }

    const body = await readBody(request);
    const parsed = loginSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0].message, details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { email: identifier, password, mfaCode } = parsed.data;
    const remember = parsed.data.remember === true;

    const byId = LOGIN_ID.test(identifier)
      ? await prisma.accountDetail.findUnique({ where: { loginId: identifier.toUpperCase() }, select: { userId: true } })
      : null;
    const user = await prisma.user.findUnique({
      where: byId ? { id: byId.userId } : { email: identifier },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        passwordHash: true,
        role: true,
        status: true,
        emailVerified: true,
        failedLoginCount: true,
        lockedUntil: true,
        mfaEnabled: true,
        mfaSecret: true,
        mfaBackupCodes: true,
      },
    });

    if (!user) {
      await recordAudit({
        request, action: 'LOGIN_FAILED', entity: 'User', status: 'FAILURE',
        metadata: { reason: 'Unknown account', attemptedEmail: identifier.slice(0, 120) },
      });
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
    }

    // Same answer as a wrong password, so the list cannot be discovered.
    if (!(await isLoginAllowed(user))) {
      await recordAudit({
        request, action: 'LOGIN_BLOCKED', entity: 'User', status: 'DENIED',
        metadata: { reason: 'Account was not created by an administrator', attemptedEmail: identifier.slice(0, 120) },
      });
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
    }

    if (user.status === 'SUSPENDED') {
      await recordAudit({ request, userId: user.id, userRole: user.role, action: 'LOGIN_BLOCKED', entity: 'User', entityId: user.id, status: 'DENIED', metadata: { reason: 'Suspended' } });
      return NextResponse.json(
        { error: 'Your account has been suspended. Please contact support.' },
        { status: 403 }
      );
    }

    if (user.status === 'DEACTIVATED') {
      await recordAudit({ request, userId: user.id, userRole: user.role, action: 'LOGIN_BLOCKED', entity: 'User', entityId: user.id, status: 'DENIED', metadata: { reason: 'Deactivated' } });
      return NextResponse.json(
        { error: 'Your account has been deactivated.' },
        { status: 403 }
      );
    }

    if (user.status !== 'ACTIVE') {
      return NextResponse.json(
        { error: 'Please complete account activation via your setup link before signing in.' },
        { status: 403 }
      );
    }

    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      await recordAudit({ request, userId: user.id, userRole: user.role, action: 'LOGIN_BLOCKED', entity: 'User', entityId: user.id, status: 'DENIED', metadata: { reason: 'Account locked' } });
      const minutes = Math.max(1, Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000));
      return NextResponse.json(
        { error: `Too many failed attempts. This account is locked for about ${minutes} more minute(s).` },
        { status: 423 }
      );
    }

    // A wrong password or code counts towards the lock, and each one is answered more slowly.
    const countFailure = async () => {
      const failures = user.failedLoginCount + 1;
      const lock = failures >= MAX_FAILED_ATTEMPTS;
      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: lock ? 0 : failures,
          lockedUntil: lock ? new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000) : undefined,
        },
      });
      await new Promise((resolve) => setTimeout(resolve, Math.min(failures * 500, 3000)));
      return { failures, lock };
    };

    const isValid = await verifyPassword(password, user.passwordHash);
    if (!isValid) {
      const { failures, lock } = await countFailure();
      await recordAudit({
        request, userId: user.id, userRole: user.role, action: 'LOGIN_FAILED', entity: 'User', entityId: user.id,
        status: 'FAILURE', metadata: { reason: 'Wrong password', failedAttempts: failures },
      });
      if (lock) {
        await recordAudit({
          request, userId: user.id, userRole: user.role, action: 'ACCOUNT_LOCKED', entity: 'User', entityId: user.id,
          status: 'DENIED', metadata: { lockoutMinutes: LOCKOUT_MINUTES },
        });
        await notifyAdmins({
          title: 'Account locked after failed logins',
          message: `${user.email} (${user.role}) was locked for ${LOCKOUT_MINUTES} minutes after ${MAX_FAILED_ATTEMPTS} failed sign-in attempts from ${ip}.`,
          type: 'WARNING',
          link: '/security',
        });
      }
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
    }

    // Staff with admin-panel roles can sign in on admin hosts (or dev/vercel preview hosts when
    // ADMIN_HOSTS is unset); non-admin users cannot sign in on dedicated admin.* hosts.
    const requestHost = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
    const isAdminUser = ADMIN_PANEL_ROLES.includes(user.role);
    if (isAdminHost(requestHost) && !isAdminUser) {
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
    }
    if (!isAdminHost(requestHost) && isAdminUser && !isAdminAllowedOnHost(requestHost)) {
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
    }

    // The admin sign-in page accepts admin accounts only, with the same answer as a wrong password.
    if (body.portal === 'admin' && !isAdminUser) {
      await recordAudit({ request, userId: user.id, userRole: user.role, action: 'LOGIN_BLOCKED', entity: 'User', entityId: user.id, status: 'DENIED', metadata: { reason: 'Not an admin account' } });
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
    }

    // Checked after the password, so only the account's owner learns which tab it belongs to.
    // Admin accounts are never named: they get the same answer as a wrong password.
    const chosen: unknown = body.portal;
    const portal = isLoginPortal(chosen) ? chosen : null;
    if (portal && !(LOGIN_PORTALS[portal].roles as readonly string[]).includes(user.role)) {
      await recordAudit({ request, userId: user.id, userRole: user.role, action: 'LOGIN_BLOCKED', entity: 'User', entityId: user.id, status: 'DENIED', metadata: { reason: `Wrong portal: ${portal}` } });
      const own = Object.values(LOGIN_PORTALS).find((p) => (p.roles as readonly string[]).includes(user.role));
      return NextResponse.json(
        { error: own ? `This is not a ${LOGIN_PORTALS[portal].label.toLowerCase()} account. Choose the ${own.label} tab to sign in.` : 'Invalid email or password' },
        { status: 401 }
      );
    }

    if (isAdminRole(user.role) && !ipAllowed(ip)) {
        await recordAudit({ request, userId: user.id, userRole: user.role, action: 'LOGIN_BLOCKED', entity: 'User', entityId: user.id, status: 'DENIED', metadata: { reason: 'IP address not allowed' } });
        return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
    }

    if (user.mfaEnabled && user.mfaSecret) {
        if (!mfaCode) {
          return NextResponse.json({ error: 'Enter the 6-digit code from your authenticator app.', mfaRequired: true }, { status: 401 });
        }
        const secret = decryptField(user.mfaSecret);
        const backupHash = hashBackupCode(mfaCode);
        const usedBackup = user.mfaBackupCodes.includes(backupHash);
        const codeOk = (secret !== null && verifyTotp(secret, mfaCode)) || usedBackup;
        if (!codeOk) {
          await countFailure();
          await recordAudit({ request, userId: user.id, userRole: user.role, action: 'MFA_FAILED', entity: 'User', entityId: user.id, status: 'FAILURE' });
          return NextResponse.json({ error: 'That code is not valid. Please try again.', mfaRequired: true }, { status: 401 });
        }
        if (usedBackup) {
          await prisma.user.update({
            where: { id: user.id },
            data: { mfaBackupCodes: user.mfaBackupCodes.filter((c) => c !== backupHash) },
          });
        }
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date(), failedLoginCount: 0, lockedUntil: null },
    });

    // Tell the owner about a sign-in from a browser not used before.
    const agent = request.headers.get('user-agent')?.slice(0, 500) ?? null;
    const earlier = { userId: user.id, action: 'LOGIN_SUCCESS' };
    const newDevice =
      (await prisma.auditLog.count({ where: earlier })) > 0 &&
      (await prisma.auditLog.count({ where: { ...earlier, userAgent: agent } })) === 0;
    if (newDevice) {
      await recordAudit({ request, userId: user.id, userRole: user.role, action: 'NEW_DEVICE_LOGIN', entity: 'User', entityId: user.id });
      await createNotification({
        userId: user.id, title: 'New sign-in to your account', type: 'WARNING', category: 'SYSTEM',
        message: `Your account was opened from a new device or browser (address ${ip}). If this was not you, change your password.`,
      });
    }

    const token = generateToken({ userId: user.id, role: user.role }, remember);
    await createSessionRecord({
      userId: user.id,
      token,
      role: user.role,
      userAgent: request.headers.get('user-agent'),
      ipAddress: ip,
      remember,
    });

    await recordAudit({
      request, userId: user.id, userRole: user.role, action: 'LOGIN_SUCCESS', entity: 'User', entityId: user.id,
      metadata: { mfa: user.mfaEnabled },
    });

    const response = NextResponse.json({
      message: 'Login successful',
      redirectTo: getPortalHome(user.role),
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
      },
    });

    response.cookies.set('auth_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      // Without "Remember me" the cookie goes when the browser closes.
      ...(isAdminRole(user.role) || remember ? { maxAge: sessionHours(user.role, remember) * 60 * 60 } : {}),
      path: '/',
    });

    return response;
  } catch (error) {
    console.error('Login error:', error);
    return NextResponse.json(
      { error: 'An unexpected error occurred. Please try again.' },
      { status: 500 }
    );
  }
}
