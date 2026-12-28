import * as React from 'react';
import { isLoginAllowed } from './loginAllowlist';
﻿import bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { cookies } from 'next/headers';
import prisma from './db';
import type { User, UserRole } from '@prisma/client';
import { ADMIN_PANEL_ROLES, hasPermission, type Permission } from './rbac';

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    if (process.env.NODE_ENV !== 'production') {
      return 'gma-dev-fallback-secret-32chars!!';
    }
    throw new Error('JWT_SECRET must be configured with at least 32 characters.');
  }
  return secret;
}

const JWT_EXPIRY = (process.env.JWT_EXPIRY || '7d') as SignOptions['expiresIn'];
const BCRYPT_ROUNDS = parseInt(process.env.BCRYPT_ROUNDS || '12', 10);

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/** Admin-panel sessions are shorter than ordinary ones and also expire when idle. */
export const ADMIN_SESSION_HOURS = parseInt(process.env.ADMIN_SESSION_HOURS || '12', 10);
export const ADMIN_IDLE_MINUTES = parseInt(process.env.ADMIN_IDLE_MINUTES || '60', 10);

export function isAdminRole(role: UserRole): boolean {
  return ADMIN_PANEL_ROLES.includes(role);
}

/** How long a sign-in lasts. Only students, parents and teachers may ask to be remembered. */
export function sessionHours(role: UserRole, remember = false): number {
  if (isAdminRole(role)) return ADMIN_SESSION_HOURS;
  return remember ? 7 * 24 : 12;
}

export function generateToken(payload: { userId: string; role: UserRole }, remember = false): string {
  // The random ID makes every session token different, even for two sign-ins in the same second.
  return jwt.sign(payload, getJwtSecret(), { expiresIn: sessionHours(payload.role, remember) * 3600, jwtid: randomUUID() });
}

export function verifyToken(token: string): { userId: string; role: UserRole } | null {
  try {
    return jwt.verify(token, getJwtSecret()) as { userId: string; role: UserRole };
  } catch {
    return null;
  }
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function createSessionRecord(params: {
  userId: string;
  token: string;
  role?: UserRole;
  userAgent?: string | null;
  ipAddress?: string | null;
  remember?: boolean;
}) {
    const expiresAt = new Date(Date.now() + sessionHours(params.role ?? 'STUDENT', params.remember) * 60 * 60 * 1000);
    // A sign-in without a stored session would be rejected, so failures here are not swallowed.
    await prisma.session.create({
      data: {
        userId: params.userId,
        token: hashSessionToken(params.token),
        userAgent: params.userAgent?.slice(0, 500) ?? null,
        ipAddress: params.ipAddress?.slice(0, 64) ?? null,
        expiresAt,
      },
    });
}

export async function revokeSessionByToken(token: string | undefined) {
  if (!token) return;
  try {
    await prisma.session.deleteMany({
      where: { token: hashSessionToken(token) },
    });
  } catch {
    // Non-fatal
  }
}

/** Sessions can be ended from the server, and expire when idle unless the user asked to be remembered. */
async function touchSession(token: string): Promise<boolean> {
  const session = await prisma.session.findUnique({
    where: { token: hashSessionToken(token) },
    select: { id: true, expiresAt: true, lastSeenAt: true, createdAt: true },
  });
  if (!session) return false;
  const now = Date.now();
  const idleLimitMs = ADMIN_IDLE_MINUTES * 60 * 1000;
  const remembered = session.expiresAt.getTime() - session.createdAt.getTime() > 24 * 60 * 60 * 1000;
  if (session.expiresAt.getTime() <= now || (!remembered && now - session.lastSeenAt.getTime() > idleLimitMs)) {
    await prisma.session.deleteMany({ where: { id: session.id } }).catch(() => {});
    return false;
  }
  if (now - session.lastSeenAt.getTime() > 60_000) {
    await prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date(now) } }).catch(() => {});
  }
  return true;
}

/** Set ADMIN_MFA_REQUIRED=true to make admin accounts use an authenticator app before anything else. */
export function mfaPending(user: { role: UserRole; mfaEnabled: boolean }): boolean {
  return process.env.ADMIN_MFA_REQUIRED === 'true' && isAdminRole(user.role) && !user.mfaEnabled;
}

async function loadSessionUser(): Promise<User | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('auth_token')?.value;
    if (!token) return null;

    const decoded = verifyToken(token);
    if (!decoded) return null;

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId, status: 'ACTIVE' },
    });
    if (!user) return null;
    // Also ends sessions opened before an account was left off the sign-in list.
    if (!(await isLoginAllowed(user))) return null;

    // Every account needs a live server-side session, so it can be signed out remotely.
    if (!(await touchSession(token))) return null;

    return user;
  } catch {
    return null;
  }
}

// `cache` exists only in React's server build, so plain Node (tests, scripts) calls straight through.
/** The signed-in person, even if an admin who still has to set up MFA. Use only for that setup. */
export const getSessionUser: typeof loadSessionUser = typeof React.cache === 'function' ? React.cache(loadSessionUser) : loadSessionUser;

export async function getCurrentUser(): Promise<User | null> {
  const user = await getSessionUser();
  return user && !mfaPending(user) ? user : null;
}

export async function requireAuth(allowedRoles?: UserRole[]): Promise<User> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error('UNAUTHORIZED');
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    throw new Error('FORBIDDEN');
  }
  return user;
}

export async function requirePermission(permission: Permission): Promise<User> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error('UNAUTHORIZED');
  }
  if (!hasPermission(user.role, permission)) {
    throw new Error('FORBIDDEN');
  }
  return user;
}

export function generateVerifyToken(): string {
  return crypto.randomUUID();
}

export function generateResetToken(): string {
  return randomBytes(32).toString('hex');
}

export function hashResetToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
