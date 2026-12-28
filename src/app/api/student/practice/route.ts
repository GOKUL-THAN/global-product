import { notInPendingExam } from '@/lib/examIntegrity';
import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { z } from 'zod';
import { bankAuthorsBlocking } from '@/lib/studentAccess';
import { isAttemptExpired } from '@/lib/testAccess';
import { readBody, intParam, queryParam } from '@/lib/apiAuth';

export const dynamic = 'force-dynamic';

const checkSchema = z.object({
  questionId: z.string().min(1),
  selectedOptionIds: z.array(z.string()).default([]),
  textAnswer: z.string().optional(),
});

// GET /api/student/practice — Fetch practice drill questions without exposing answers
export async function GET(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'STUDENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const subjectSlug = queryParam(searchParams, 'subject');
    const chapterId = queryParam(searchParams, 'chapterId');
    const requested = searchParams.get('difficulty');
    const difficulty = ['EASY', 'MEDIUM', 'HARD', 'VERY_HARD'].find((level) => level === requested);
    const limit = intParam(searchParams, 'limit', 15, 5, 60);

    const questions = await prisma.question.findMany({
      where: {
        isPublished: true,
        ...notInPendingExam(user.id),
        authorId: { notIn: await bankAuthorsBlocking(user.id) },
        ...(subjectSlug ? { subject: { slug: subjectSlug } } : {}),
        ...(chapterId ? { chapterId } : {}),
        ...(difficulty ? { difficulty: difficulty as never } : {}),
      },
      select: {
        id: true,
        text: true,
        type: true,
        difficulty: true,
        marks: true,
        negativeMarks: true,
        hint: true,
        diagramUrl: true,
        subject: { select: { id: true, name: true, slug: true } },
        chapter: { select: { id: true, name: true } },
        options: {
          select: { id: true, text: true, sortOrder: true },
          orderBy: { sortOrder: 'asc' },
        },
      },
      take: limit,
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({ questions });
  } catch (error) {
    console.error('Practice GET error:', error);
    return NextResponse.json({ error: 'Failed to load practice questions' }, { status: 500 });
  }
}

// POST /api/student/practice — Check single practice answer & auto-record mistakes in Error Notebook
export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'STUDENT') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    const body = await readBody(request);
    const parsed = checkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid answer payload' }, { status: 400 });
    }

    const question = await prisma.question.findUnique({
      where: { id: parsed.data.questionId },
      include: { options: { orderBy: { sortOrder: 'asc' } } },
    });

    const inExam = question && !(await prisma.question.count({ where: { id: question.id, ...notInPendingExam(user.id) } }));
    const barred = question && (await bankAuthorsBlocking(user.id)).includes(question.authorId);
    if (!question || !question.isPublished || inExam || barred) {
      return NextResponse.json({ error: 'Question not found' }, { status: 404 });
    }

    // Otherwise a second tab would reveal the answers to a test in progress.
    const inLiveTest = await prisma.testAttempt.findFirst({
      where: {
        userId: user.id,
        status: 'IN_PROGRESS',
        startedAt: { gte: new Date(Date.now() - 6 * 60 * 60 * 1000) },
        test: { sections: { some: { questions: { some: { questionId: question.id } } } } },
      },
      select: { startedAt: true, test: { select: { durationMinutes: true } } },
    });
    if (inLiveTest && !isAttemptExpired(inLiveTest.startedAt, inLiveTest.test.durationMinutes)) {
      return NextResponse.json({ error: 'This question is in a test you are taking. Submit the test first.' }, { status: 409 });
    }

    const correctOpts = question.options.filter((o) => o.isCorrect);
    const correctOptionIds = correctOpts.map((o) => o.id);
    let isCorrect = false;

    if (question.type === 'NUMERICAL' || question.type === 'INTEGER' || question.type === 'SHORT_ANSWER') {
      const val = (parsed.data.textAnswer || '').trim().toLowerCase();
      isCorrect = val.length > 0 && correctOpts.some((o) => o.text.trim().toLowerCase() === val);
    } else if (question.type === 'MULTI_MCQ') {
      const cSet = new Set(correctOptionIds);
      const sSet = new Set(parsed.data.selectedOptionIds);
      isCorrect = cSet.size > 0 && sSet.size === cSet.size && Array.from(cSet).every((id) => sSet.has(id));
    } else {
      isCorrect =
        parsed.data.selectedOptionIds.length === 1 &&
        correctOptionIds.includes(parsed.data.selectedOptionIds[0]);
    }

    if (!isCorrect) {
      await prisma.errorNotebookEntry
        .upsert({
          where: { userId_questionId: { userId: user.id, questionId: question.id } },
          create: { userId: user.id, questionId: question.id, resolved: false },
          update: { resolved: false },
        })
        .catch(() => {});
    }

    return NextResponse.json({
      isCorrect,
      correctOptionIds,
      correctTexts: correctOpts.map((o) => o.text),
      explanation: question.explanation,
    });
  } catch (error) {
    console.error('Practice check error:', error);
    return NextResponse.json({ error: 'Failed to check answer' }, { status: 500 });
  }
}
