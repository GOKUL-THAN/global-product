import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '@/lib/auth';
import prisma from '@/lib/db';
import { createNotification } from '@/lib/notifications';
import { z } from 'zod';
import { readBody } from '@/lib/apiAuth';

export const dynamic = 'force-dynamic';

const replySchema = z.object({
  doubtId: z.string().min(1),
  content: z.string().trim().min(2).max(5000),
  resolve: z.boolean().default(true),
});

export async function GET() {
  try {
    await requirePermission('teacher:portal');

    const doubts = await prisma.doubt.findMany({
      include: {
        user: { select: { firstName: true, lastName: true, email: true } },
        replies: {
          orderBy: { createdAt: 'asc' },
          include: {
            user: { select: { firstName: true, lastName: true, role: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    // Unanswered questions first.
    const rank: Record<string, number> = { OPEN: 0, ASSIGNED: 1, ANSWERED: 2, RESOLVED: 3 };
    doubts.sort((a, b) => (rank[a.status] ?? 4) - (rank[b.status] ?? 4));

    return NextResponse.json({ doubts });
  } catch (err) {
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to load doubts' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requirePermission('teacher:portal');
    const body = await readBody(request);
    const parsed = replySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Validation failed' }, { status: 400 });
    }

    const doubt = await prisma.doubt.findUnique({ where: { id: parsed.data.doubtId } });
    if (!doubt) return NextResponse.json({ error: 'Doubt not found' }, { status: 404 });

    const reply = await prisma.doubtReply.create({
      data: {
        doubtId: doubt.id,
        userId: user.id,
        content: parsed.data.content,
      },
    });

    await prisma.doubt.update({
      where: { id: doubt.id },
      data: {
        status: parsed.data.resolve ? 'RESOLVED' : 'ANSWERED',
        resolvedAt: parsed.data.resolve ? new Date() : null,
        assignedTo: user.id,
      },
    });

    await createNotification({
      userId: doubt.userId,
      title: `Doubt Answered: ${doubt.title}`,
      message: `${user.firstName} ${user.lastName} replied to your question.`,
      type: 'INFO',
      category: 'ACADEMIC',
      link: '/student/doubts',
    });

    return NextResponse.json({ reply }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN')) {
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    }
    return NextResponse.json({ error: 'Failed to post reply' }, { status: 500 });
  }
}
