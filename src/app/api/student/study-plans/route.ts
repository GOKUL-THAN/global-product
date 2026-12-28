import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { z } from 'zod';
import { readBody, queryParam } from '@/lib/apiAuth';

export const dynamic = 'force-dynamic';

const planSchema = z.object({
  title: z.string().trim().min(2).max(200),
  data: z.object({
    examGoal: z.string().optional(),
    targetDate: z.string().optional(),
    dailyHours: z.number().min(1).max(16).optional(),
    tasks: z
      .array(
        z.object({
          id: z.string(),
          subject: z.string(),
          topic: z.string(),
          day: z.string(),
          durationMins: z.number().int().min(10).max(360),
          done: z.boolean(),
        })
      )
      .default([]),
  }),
});

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'STUDENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const plans = await prisma.studyPlan.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: 'desc' },
    });

    return NextResponse.json({ plans });
  } catch {
    return NextResponse.json({ error: 'Failed to load study plans' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'STUDENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const body = await readBody(request);
    const parsed = planSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Validation failed' }, { status: 400 });
    }

    const plan = await prisma.studyPlan.create({
      data: {
        userId: user.id,
        title: parsed.data.title,
        data: parsed.data.data,
      },
    });

    return NextResponse.json({ plan }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Failed to create study plan' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'STUDENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const parsed = planSchema.partial().extend({ id: z.string().min(1) }).safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: 'Validation failed' }, { status: 400 });
    const body = parsed.data;

    const existing = await prisma.studyPlan.findUnique({ where: { id: body.id } });
    if (!existing || existing.userId !== user.id) {
      return NextResponse.json({ error: 'Study plan not found' }, { status: 404 });
    }

    const updated = await prisma.studyPlan.update({
      where: { id: body.id },
      data: {
        ...(body.title ? { title: body.title } : {}),
        ...(body.data !== undefined ? { data: body.data } : {}),
      },
    });

    return NextResponse.json({ plan: updated });
  } catch {
    return NextResponse.json({ error: 'Failed to update study plan' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'STUDENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const id = queryParam(searchParams, 'id');
    if (!id) return NextResponse.json({ error: 'Plan ID required' }, { status: 400 });

    const existing = await prisma.studyPlan.findUnique({ where: { id } });
    if (!existing || existing.userId !== user.id) {
      return NextResponse.json({ error: 'Study plan not found' }, { status: 404 });
    }

    await prisma.studyPlan.delete({ where: { id } });
    return NextResponse.json({ deleted: true });
  } catch {
    return NextResponse.json({ error: 'Failed to delete study plan' }, { status: 500 });
  }
}
