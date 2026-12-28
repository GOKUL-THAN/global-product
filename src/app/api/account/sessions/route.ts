import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser, hashSessionToken } from '@/lib/auth';
import prisma from '@/lib/db';
import { apiError, readBody } from '@/lib/apiAuth';
import { recordAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

async function signedIn(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) throw new Error('UNAUTHORIZED');
  return { user, current: hashSessionToken(request.cookies.get('auth_token')?.value ?? '') };
}

/** The signed-in person's own devices. */
export async function GET(request: NextRequest) {
  try {
    const { user, current } = await signedIn(request);
    const sessions = await prisma.session.findMany({
      where: { userId: user.id, expiresAt: { gt: new Date() } },
      select: { id: true, token: true, userAgent: true, ipAddress: true, lastSeenAt: true },
      orderBy: { lastSeenAt: 'desc' },
      take: 30,
    });
    return NextResponse.json({ sessions: sessions.map(({ token, ...s }) => ({ ...s, current: token === current })) });
  } catch (error) {
    return apiError(error, 'Failed to load sessions');
  }
}

/** End one session by id, or every session except this one. */
export async function DELETE(request: NextRequest) {
  try {
    const { user, current } = await signedIn(request);
    const { id } = await readBody(request);
    const { count } = await prisma.session.deleteMany({
      where: { userId: user.id, token: { not: current }, ...(typeof id === 'string' ? { id } : {}) },
    });
    await recordAudit({ request, userId: user.id, userRole: user.role, action: 'SESSION_TERMINATED', entity: 'User', entityId: user.id, metadata: { count } });
    return NextResponse.json({ ended: count });
  } catch (error) {
    return apiError(error, 'Failed to end session');
  }
}
