import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import prisma from '@/lib/db';
import { readBody } from '@/lib/apiAuth';
import { checkRateLimit } from '@/lib/rateLimit';
import { isAttemptExpired, studentTestWhere } from '@/lib/testAccess';
import { countViolations, MAX_VIOLATIONS, openSession, seededShuffle, shuffleOptions } from '@/lib/examIntegrity';

export const dynamic = 'force-dynamic';

// POST /api/tests/[id]/attempt — Start or resume an in-progress test attempt
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    if (user.role !== 'STUDENT' && !['MENTOR', 'TEACHER', 'ACADEMIC_ADMIN', 'SUPER_ADMIN'].includes(user.role)) {
      return NextResponse.json({ error: 'Only students can take tests.' }, { status: 403 });
    }

    const { id: testId } = await params;

    const test = await prisma.test.findUnique({
      where: { id: testId },
      include: {
        rule: true,
        sections: {
          orderBy: { number: 'asc' },
          include: {
            questions: {
              orderBy: { number: 'asc' },
              include: {
                question: {
                  select: {
                    id: true,
                    text: true,
                    type: true,
                    difficulty: true,
                    marks: true,
                    negativeMarks: true,
                    diagramUrl: true,
                    hint: true,
                    options: {
                      select: { id: true, text: true, sortOrder: true },
                      orderBy: { sortOrder: 'asc' },
                    },
                  },
                },
              },
            },
          },
        },
        questions: {
          orderBy: { number: 'asc' },
          include: {
            question: {
              select: {
                id: true,
                text: true,
                type: true,
                difficulty: true,
                marks: true,
                negativeMarks: true,
                diagramUrl: true,
                hint: true,
                options: {
                  select: { id: true, text: true, sortOrder: true },
                  orderBy: { sortOrder: 'asc' },
                },
              },
            },
          },
        },
      },
    });

    if (!test) {
      return NextResponse.json({ error: 'Test not found' }, { status: 404 });
    }

    const isPrivileged = ['MENTOR', 'TEACHER', 'ACADEMIC_ADMIN', 'SUPER_ADMIN'].includes(user.role);
    if (!test.isPublished && !isPrivileged) {
      return NextResponse.json({ error: 'Test is not published' }, { status: 403 });
    }

    if (!isPrivileged) {
      const allowed = await prisma.test.count({ where: { AND: [{ id: testId }, studentTestWhere(user.id)] } });
      if (!allowed) {
        return NextResponse.json({ error: 'Enrol in this course to take the test.' }, { status: 403 });
      }
    }
    // The code the teacher gives out in the room, needed to start and to resume.
    const code = test.rule?.accessCode;
    if (!isPrivileged && code) {
      const given = String((await readBody(request)).accessCode ?? '').trim();
      if (given.toLowerCase() !== code.toLowerCase()) {
        if (given && !checkRateLimit(`exam-code:${user.id}:${testId}`, 10, 10 * 60 * 1000).allowed) {
          return NextResponse.json({ error: 'Too many wrong codes. Wait a few minutes.', codeRequired: true }, { status: 429 });
        }
        return NextResponse.json({ error: 'Enter the exam code your teacher gave you.', codeRequired: true }, { status: 403 });
      }
    }
    if (test.questions.length === 0) {
      return NextResponse.json({ error: 'This test has no questions yet.' }, { status: 409 });
    }

    // Everything the exam screen needs, with each student's paper in its own order.
    const examFor = async (attempt: { id: string }) => {
      const sectionOrder = new Map(test.sections.map((s) => [s.id, s.number]));
      // Questions of an uploaded paper stay in the order printed on it.
      const isPaper = test.questions.every((tq) => tq.question.text.endsWith('of the question paper'));
      const questions = (isPaper ? [...test.questions] : seededShuffle(test.questions, attempt.id))
        .sort((a, b) => (sectionOrder.get(a.sectionId ?? '') ?? 0) - (sectionOrder.get(b.sectionId ?? '') ?? 0))
        .map((tq) => ({ ...tq, question: { ...tq.question, options: shuffleOptions(tq.question.options, attempt.id) } }));
      return {
        test: { ...test, rule: undefined, sections: test.sections.map(({ questions: _omit, ...section }) => section), questions },
        sessionKey: await openSession(attempt.id, user),
        violations: await countViolations(attempt.id),
        maxViolations: MAX_VIOLATIONS,
        candidate: `${user.firstName} ${user.lastName} · ${user.email}`,
      };
    };

    // Resume existing IN_PROGRESS attempt if present
    const inProgress = await prisma.testAttempt.findFirst({
      where: { testId, userId: user.id, status: 'IN_PROGRESS' },
      include: { responses: true },
      orderBy: { createdAt: 'desc' },
    });

    if (inProgress) {
      // An expired attempt is returned as it is, so the page submits the saved answers.
      return NextResponse.json({
        attempt: inProgress,
        resumed: true,
        expired: isAttemptExpired(inProgress.startedAt, test.durationMinutes),
        ...(await examFor(inProgress)),
      });
    }

    const now = new Date();
    if (!isPrivileged) {
      if (test.availableFrom && now < test.availableFrom) {
        return NextResponse.json({ error: 'Test is not yet open' }, { status: 403 });
      }
      if (test.availableUntil && now > test.availableUntil) {
        return NextResponse.json({ error: 'Test submission window has closed' }, { status: 403 });
      }
    }

    const attemptCount = await prisma.testAttempt.count({
      where: { testId, userId: user.id },
    });

    if (!isPrivileged && attemptCount >= test.maxAttempts) {
      return NextResponse.json(
        { error: `Maximum attempts (${test.maxAttempts}) reached for this test.` },
        { status: 403 }
      );
    }

    const computedTotalMarks =
      test.totalMarks > 0
        ? test.totalMarks
        : test.questions.reduce((acc, tq) => acc + (tq.marks ?? tq.question.marks), 0);

    const attempt = await prisma.testAttempt.create({
      data: {
        testId,
        userId: user.id,
        totalMarks: computedTotalMarks,
        status: 'IN_PROGRESS',
      },
      include: { responses: true },
    });

    return NextResponse.json({ attempt, resumed: false, ...(await examFor(attempt)) }, { status: 201 });
  } catch (error) {
    console.error('Start test attempt error:', error);
    return NextResponse.json({ error: 'Failed to start test attempt' }, { status: 500 });
  }
}
