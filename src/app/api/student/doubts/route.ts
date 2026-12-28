import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { z } from 'zod';
import { readBody } from '@/lib/apiAuth';

export const dynamic = 'force-dynamic';

const createDoubtSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().min(10).max(5000),
  subjectName: z.string().trim().max(100).optional(),
  chapterName: z.string().trim().max(150).optional(),
  courseId: z.string().optional(),
});

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'STUDENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const doubts = await prisma.doubt.findMany({
      where: { userId: user.id },
      include: {
        replies: {
          orderBy: { createdAt: 'asc' },
          include: {
            user: { select: { firstName: true, lastName: true, role: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({ doubts });
  } catch (error) {
    console.error('Student doubts GET error:', error);
    return NextResponse.json({ error: 'Failed to fetch doubts' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'STUDENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const body = await readBody(request);
    const parsed = createDoubtSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const doubt = await prisma.doubt.create({
      data: {
        userId: user.id,
        title: parsed.data.title,
        description: parsed.data.description,
        subjectName: parsed.data.subjectName || null,
        chapterName: parsed.data.chapterName || null,
        courseId: parsed.data.courseId || null,
        status: 'OPEN',
      },
    });

    return NextResponse.json({ doubt }, { status: 201 });
  } catch (error) {
    console.error('Student doubt POST error:', error);
    return NextResponse.json({ error: 'Failed to submit doubt' }, { status: 500 });
  }
}
