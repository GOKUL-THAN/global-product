import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { apiError, readBody } from '@/lib/apiAuth';
import prisma from '@/lib/db';
import { recordAudit } from '@/lib/audit';
import { hasPermission } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

const reviewSchema = z.object({ courseId: z.string().min(1), rating: z.number().int().min(1).max(5), comment: z.string().trim().max(1000) });
const approveSchema = z.object({ id: z.string().min(1), isApproved: z.boolean() });

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role === 'STUDENT') {
      const [enrolments, reviews] = await Promise.all([
        prisma.enrolment.findMany({ where: { userId: user.id }, select: { course: { select: { id: true, title: true } } } }),
        prisma.review.findMany({ where: { userId: user.id } }),
      ]);
      return NextResponse.json({ courses: enrolments.map((e) => e.course), reviews });
    }
    if (!hasPermission(user.role, 'courses:publish')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const reviews = await prisma.review.findMany({
      orderBy: { createdAt: 'desc' }, take: 300,
      include: { user: { select: { firstName: true, lastName: true } }, course: { select: { title: true } } },
    });
    return NextResponse.json({ reviews });
  } catch (error) {
    return apiError(error, 'Failed to load feedback');
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user || user.role !== 'STUDENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const parsed = reviewSchema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: 'Choose a rating from 1 to 5' }, { status: 400 });
    const { courseId, rating, comment } = parsed.data;
    const enrolled = await prisma.enrolment.count({ where: { userId: user.id, courseId } });
    if (!enrolled) return NextResponse.json({ error: 'You can only rate your own courses' }, { status: 403 });

    // An edited review is checked again before it counts.
    const data = { rating, comment: comment || null, isApproved: false };
    await prisma.review.upsert({ where: { userId_courseId: { userId: user.id, courseId } }, create: { userId: user.id, courseId, ...data }, update: data });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return apiError(error, 'Failed to save your feedback');
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user || !hasPermission(user.role, 'courses:publish')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const parsed = approveSchema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    await prisma.review.update({ where: { id: parsed.data.id }, data: { isApproved: parsed.data.isApproved } });
    await recordAudit({ request, userId: user.id, userRole: user.role, action: parsed.data.isApproved ? 'APPROVE_REVIEW' : 'HIDE_REVIEW', entity: 'Review', entityId: parsed.data.id });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, 'Failed to update the review');
  }
}
