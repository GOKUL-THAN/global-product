import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { z } from 'zod';
import { QUESTION_FILE_URL } from '@/lib/questionFiles';
import { draftTestWhere, isTeachingAdmin } from '@/lib/teacherAccess';
import { apiError, readBody, intParam, queryParam } from '@/lib/apiAuth';
import { recordAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

const createQuestionSchema = z.object({
  text: z.string().min(1).max(5000),
  type: z.enum(['SINGLE_MCQ', 'MULTI_MCQ', 'NUMERICAL', 'INTEGER', 'TRUE_FALSE', 'MATCH', 'ASSERTION_REASON', 'SHORT_ANSWER', 'LONG_ANSWER']).default('SINGLE_MCQ'),
  subjectId: z.string().optional(),
  chapterId: z.string().optional(),
  topicId: z.string().optional(),
  examCategory: z.string().optional(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD', 'VERY_HARD']).default('MEDIUM'),
  marks: z.number().min(0).default(1),
  negativeMarks: z.number().min(0).default(0),
  timeLimitSecs: z.number().int().optional(),
  explanation: z.string().optional(),
  hint: z.string().optional(),
  source: z.string().optional(),
  licence: z.string().optional(),
  testId: z.string().max(60).optional(),
  shared: z.boolean().optional(),
  diagramUrl: z.string().regex(QUESTION_FILE_URL).optional(),
  tags: z.array(z.string()).optional().default([]),
  options: z.array(z.object({
    text: z.string().min(1),
    isCorrect: z.boolean().default(false),
    sortOrder: z.number().int().default(0),
  })).optional().default([]),
});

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
    const difficulty = createQuestionSchema.shape.difficulty.removeDefault().safeParse(searchParams.get('difficulty')).data;
    const type = createQuestionSchema.shape.type.removeDefault().safeParse(searchParams.get('type')).data;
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

// POST /api/question-bank — create a question (authorized staff)
export async function POST(request: NextRequest) {
  try {
    const user = await requireAuth(['TEACHER', 'MENTOR', 'CONTENT_EDITOR', 'ACADEMIC_ADMIN', 'SUPER_ADMIN']);

    const body = await readBody(request);
    const parsed = createQuestionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Validation failed', details: parsed.error.flatten().fieldErrors }, { status: 400 });
    }

    const { options, testId, shared, ...questionData } = parsed.data;

    if (['SINGLE_MCQ', 'MULTI_MCQ', 'TRUE_FALSE'].includes(questionData.type)) {
      if (options.length < 2 || !options.some((o) => o.isCorrect)) {
        return NextResponse.json({ error: 'Give at least two options and mark the correct one' }, { status: 400 });
      }
      if (new Set(options.map((o) => o.text.trim().toLowerCase())).size !== options.length) {
        return NextResponse.json({ error: 'Each option must be different' }, { status: 400 });
      }
    }

    if (testId && !(await prisma.test.count({ where: { AND: [{ id: testId }, draftTestWhere(user)] } }))) {
      return NextResponse.json({ error: 'That test is published or not yours to edit.' }, { status: 403 });
    }

    const question = await prisma.question.create({
      data: {
        ...questionData,
        authorId: user.id,
        // A question going into a test stays private until the test is published.
        isPublished: Boolean(shared) && !testId,
        options: {
          create: options.map((opt, idx) => ({ ...opt, sortOrder: opt.sortOrder || idx })),
        },
      },
      include: { options: { orderBy: { sortOrder: 'asc' } } },
    });

    if (testId) {
      const last = await prisma.testQuestion.aggregate({ where: { testId }, _max: { number: true } });
      await prisma.testQuestion.create({ data: { testId, questionId: question.id, number: (last._max.number ?? 0) + 1 } });
      const all = await prisma.testQuestion.findMany({ where: { testId }, select: { marks: true, question: { select: { marks: true } } } });
      await prisma.test.update({ where: { id: testId }, data: { totalMarks: all.reduce((sum, t) => sum + (t.marks ?? t.question.marks), 0) } });
    }

    return NextResponse.json(question, { status: 201 });
  } catch (err) {
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'FORBIDDEN'))
      return NextResponse.json({ error: err.message }, { status: err.message === 'UNAUTHORIZED' ? 401 : 403 });
    return NextResponse.json({ error: 'Failed to create question' }, { status: 500 });
  }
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
