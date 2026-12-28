import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db';
import { hashPassword, hashResetToken, verifyPassword } from '@/lib/auth';
import { recordAudit } from '@/lib/audit';
import { createNotification } from '@/lib/notifications';
import { resetPasswordSchema } from '@/lib/validations';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = resetPasswordSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0].message, details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { token, password } = parsed.data;
    const resetTokenHash = hashResetToken(token);

    let user;
    try {
      user = await prisma.user.findFirst({
        where: {
          resetToken: resetTokenHash,
          resetExpiry: { gt: new Date() },
        },
        select: { id: true, status: true, role: true, passwordHash: true },
      });
    } catch {
      return NextResponse.json(
        { error: 'An unexpected error occurred. Please try again.' },
        { status: 500 }
      );
    }

    if (!user) {
      return NextResponse.json(
        { error: 'This password reset link is invalid or has expired. Please request a new one.' },
        { status: 400 }
      );
    }

    if (user.status === 'ACTIVE' && (await verifyPassword(password, user.passwordHash))) {
      return NextResponse.json({ error: 'Choose a password you are not already using.' }, { status: 400 });
    }

    const passwordHash = await hashPassword(password);

    const updated = await prisma.user.updateMany({
      where: {
        id: user.id,
        status: user.status,
        resetToken: resetTokenHash,
        resetExpiry: { gt: new Date() },
      },
      data: {
        passwordHash,
        resetToken: null,
        resetExpiry: null,
        // Activate the account if it was pending email verification
        ...(user.status === 'PENDING_VERIFICATION' ? { status: 'ACTIVE', emailVerified: true } : {}),
      },
    });

    if (updated.count !== 1) {
      return NextResponse.json(
        { error: 'This password reset link is invalid or has expired. Please request a new one.' },
        { status: 400 }
      );
    }

    // Anyone signed in with the old password is signed out.
    await prisma.session.deleteMany({ where: { userId: user.id } });
    await recordAudit({
      request, userId: user.id, userRole: user.role, entity: 'User', entityId: user.id,
      action: user.status === 'PENDING_VERIFICATION' ? 'ACCOUNT_ACTIVATED' : 'PASSWORD_CHANGED',
    });
    await createNotification({
      userId: user.id, title: 'Your password was changed', type: 'WARNING', category: 'SYSTEM',
      message: 'If you did not change your password, contact the academy at once.',
    });

    return NextResponse.json({ message: 'Password reset successfully. You can now sign in with your new password.' });
  } catch (error) {
    console.error('Reset password error:', error);
    return NextResponse.json(
      { error: 'An unexpected error occurred. Please try again.' },
      { status: 500 }
    );
  }
}
