import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { readBody } from '@/lib/apiAuth';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    // The header bell only needs a number, not the whole list.
    if (request.nextUrl.searchParams.has('count')) {
      const unread = await prisma.notification.count({ where: { userId: user.id, isRead: false } });
      return NextResponse.json({ unread });
    }

    const [notifications, preferences] = await Promise.all([
      prisma.notification.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      prisma.notificationPreference.findMany({
        where: { userId: user.id },
      }),
    ]);

    return NextResponse.json({ notifications, preferences });
  } catch {
    return NextResponse.json({ error: 'Failed to load notifications' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = (await readBody(request)) as {
      id?: string;
      markAllRead?: boolean;
      preference?: { channel: string; category: string; enabled: boolean };
    };

    if (body.markAllRead) {
      await prisma.notification.updateMany({
        where: { userId: user.id, isRead: false },
        data: { isRead: true },
      });
      return NextResponse.json({ updated: true });
    }

    if (typeof body.id === 'string') {
      await prisma.notification.updateMany({
        where: { id: body.id, userId: user.id },
        data: { isRead: true },
      });
      return NextResponse.json({ updated: true });
    }

    if (
      body.preference &&
      ['EMAIL', 'SMS', 'PUSH', 'IN_APP'].includes(body.preference.channel) &&
      ['ACADEMIC', 'PAYMENT', 'SYSTEM', 'MARKETING'].includes(body.preference.category) &&
      typeof body.preference.enabled === 'boolean'
    ) {
      const { channel, category, enabled } = body.preference;
      const pref = await prisma.notificationPreference.upsert({
        where: {
          userId_channel_category: { userId: user.id, channel, category },
        },
        create: { userId: user.id, channel, category, enabled },
        update: { enabled },
      });
      return NextResponse.json({ preference: pref });
    }

    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Failed to update notifications' }, { status: 500 });
  }
}
