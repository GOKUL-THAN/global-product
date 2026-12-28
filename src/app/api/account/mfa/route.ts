import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSessionUser, isAdminRole, verifyPassword } from '@/lib/auth';
import prisma from '@/lib/db';
import { apiError, readJson } from '@/lib/apiAuth';
import { generateBackupCodes, recordAudit } from '@/lib/audit';
import { decryptField, encryptField } from '@/lib/crypto';
import { generateTotpSecret, totpUri, verifyTotp } from '@/lib/totp';

export const dynamic = 'force-dynamic';

const schema = z.discriminatedUnion('step', [
  z.object({ step: z.literal('setup') }),
  z.object({ step: z.literal('enable'), code: z.string().trim().min(6).max(8) }),
  z.object({ step: z.literal('disable'), code: z.string().trim().min(6).max(20), password: z.string().min(1) }),
]);

async function signedIn() {
  const user = await getSessionUser();
  if (!user) throw new Error('UNAUTHORIZED');
  return user;
}

export async function GET() {
  try {
    return NextResponse.json({ mfaEnabled: (await signedIn()).mfaEnabled });
  } catch (error) {
    return apiError(error);
  }
}

/** Authenticator-app (TOTP) enrolment for the signed-in account. */
export async function POST(request: NextRequest) {
  try {
    const admin = await signedIn();
    const parsed = schema.safeParse(await readJson(request));
    if (!parsed.success) return NextResponse.json({ error: 'Validation failed' }, { status: 400 });
    const input = parsed.data;

    if (input.step === 'setup') {
      if (admin.mfaEnabled) return NextResponse.json({ error: 'MFA is already enabled. Disable it first to re-enrol.' }, { status: 409 });
      const secret = generateTotpSecret();
      await prisma.user.update({ where: { id: admin.id }, data: { mfaSecret: encryptField(secret), mfaEnabled: false } });
      return NextResponse.json({ secret, otpauthUrl: totpUri(secret, admin.email) });
    }

    if (input.step === 'enable') {
      const secret = admin.mfaSecret ? decryptField(admin.mfaSecret) : null;
      if (!secret) return NextResponse.json({ error: 'Start setup first.' }, { status: 400 });
      if (!verifyTotp(secret, input.code)) return NextResponse.json({ error: 'That code is not valid. Check your authenticator app and try again.' }, { status: 400 });
      const codes = generateBackupCodes();
      await prisma.user.update({ where: { id: admin.id }, data: { mfaEnabled: true, mfaBackupCodes: codes.hashed } });
      await recordAudit({ request, userId: admin.id, userRole: admin.role, action: 'MFA_ENABLED', entity: 'User', entityId: admin.id });
      return NextResponse.json({ message: 'MFA enabled', backupCodes: codes.plain });
    }

    // disable: needs the password and a current code (or a backup code)
    if (isAdminRole(admin.role) && process.env.ADMIN_MFA_REQUIRED !== 'false') {
      return NextResponse.json({ error: 'Admin accounts must keep two-factor authentication on.' }, { status: 403 });
    }
    if (!(await verifyPassword(input.password, admin.passwordHash))) {
      await recordAudit({ request, userId: admin.id, userRole: admin.role, action: 'MFA_DISABLE_FAILED', entity: 'User', entityId: admin.id, status: 'FAILURE' });
      return NextResponse.json({ error: 'Password is incorrect.' }, { status: 400 });
    }
    const secret = admin.mfaSecret ? decryptField(admin.mfaSecret) : null;
    if (!secret || !verifyTotp(secret, input.code)) return NextResponse.json({ error: 'That code is not valid.' }, { status: 400 });
    await prisma.user.update({ where: { id: admin.id }, data: { mfaEnabled: false, mfaSecret: null, mfaBackupCodes: [] } });
    await recordAudit({ request, userId: admin.id, userRole: admin.role, action: 'MFA_DISABLED', entity: 'User', entityId: admin.id });
    return NextResponse.json({ message: 'MFA disabled' });
  } catch (error) {
    return apiError(error, 'MFA request failed');
  }
}
