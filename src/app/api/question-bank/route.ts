import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { z } from 'zod';
import { isTeachingAdmin } from '@/lib/teacherAccess';
import { apiError, readBody, intParam, queryParam } from '@/lib/apiAuth';
import { recordAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

// GET /api/question-bank — list questions with filters
export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    // The bank holds questions used in exams, so only staff may browse it.
    if (!['TEACHER', 'MENTOR', 'CONTENT_EDITOR', 'ACADEMIC_ADMIN', 'SUPER_ADMIN'].includes(user.role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const page = intParam(searchParams, 'page', 1, 1, 10000);
    const limit = intParam(searchParams, 'limit', 20, 1, 50);
    const subjectId = queryParam(searchParams, 'subjectId');
    const chapterId = queryParam(searchParams, 'chapterId');
    const difficulty = z.enum(['EASY', 'MEDIUM', 'HARD', 'VERY_HARD']).safeParse(searchParams.get('difficulty')).data;
    const type = z.enum(['SINGLE_MCQ', 'MULTI_MCQ', 'NUMERICAL', 'INTEGER', 'TRUE_FALSE', 'MATCH', 'ASSERTION_REASON', 'SHORT_ANSWER', 'LONG_ANSWER']).safeParse(searchParams.get('type')).data;
    const search = queryParam(searchParams, 'q');

    const where = {
      ...(subjectId ? { subjectId } : {}),
      ...(chapterId ? { chapterId } : {}),
      ...(difficulty ? { difficulty } : {}),
      ...(type ? { type } : {}),
      ...(search ? { text: { contains: search, mode: 'insensitive' as const } } : {}),
    };

    const [questions, total] = await Promise.all([
      prisma.question.findMany({
        where,
        select: {
          id: true, text: true, type: true, difficulty: true,
          marks: true, negativeMarks: true, isPublished: true,
          tags: true, createdAt: true, diagramUrl: true, authorId: true,
          subject: { select: { name: true } },
          chapter: { select: { name: true } },
          _count: { select: { options: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.question.count({ where }),
    ]);

    return NextResponse.json({
      questions: questions.map(({ authorId, ...q }) => ({ ...q, canShare: authorId === user.id || isTeachingAdmin(user.role) })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch {
    return NextResponse.json({ error: 'Failed to fetch questions' }, { status: 500 });
  }
}

// POST /api/question-bank — disabled: questions must be added by uploading a file
export async function POST() {
  return NextResponse.json(
    { error: 'Questions can only be added by uploading a question paper or file.' },
    { status: 405 }
  );
}

const shareSchema = z.object({ questionId: z.string().min(1).max(60), shared: z.boolean() });

// PATCH /api/question-bank — share a question with students, or stop sharing it
export async function PATCH(request: NextRequest) {
  try {
    const user = await requireAuth(['TEACHER', 'MENTOR', 'CONTENT_EDITOR', 'ACADEMIC_ADMIN', 'SUPER_ADMIN']);
    const parsed = shareSchema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: 'Validation failed' }, { status: 400 });
    const { questionId, shared } = parsed.data;

    const where = { id: questionId, ...(isTeachingAdmin(user.role) ? {} : { authorId: user.id }) };
    if (!(await prisma.question.count({ where }))) {
      return NextResponse.json({ error: 'You can only share your own questions' }, { status: 403 });
    }
    // Otherwise students would see an exam question before the exam opens.
    if (shared && (await prisma.testQuestion.count({ where: { questionId, test: { isPublished: false } } }))) {
      return NextResponse.json({ error: 'This question is in a draft test. Publish the test first.' }, { status: 409 });
    }
    await prisma.question.update({ where: { id: questionId }, data: { isPublished: shared } });
    await recordAudit({
      request, userId: user.id, userRole: user.role, action: 'SHARE_QUESTION', entity: 'Question', entityId: questionId,
      next: { shared },
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, 'Failed to update the question');
  }
}
