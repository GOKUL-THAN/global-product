import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import type { User } from '@prisma/client';
import { requireAuth } from '@/lib/auth';
import { apiError, readBody } from '@/lib/apiAuth';
import { recordAudit } from '@/lib/audit';
import prisma from '@/lib/db';
import { publishProblem } from '@/lib/examRules';
import { manageableTestWhere, ownStudentWhere } from '@/lib/teacherAccess';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

const schema = z.object({
  blockedIds: z.array(z.string().max(60)).max(2000),
  accessCode: z.string().trim().max(20).regex(/^([A-Za-z0-9]{4,20})?$/, 'The exam code must be 4 to 20 letters or numbers'),
  showAnswers: z.boolean(),
  isPublished: z.boolean(),
});

/** The test, and this teacher's students who would be able to take it. */
async function load(params: Params['params']) {
  const user: User = await requireAuth(['TEACHER', 'MENTOR', 'ACADEMIC_ADMIN', 'SUPER_ADMIN']);
  const { id } = await params;
  const test = await prisma.test.findFirst({
    where: { AND: [{ id }, manageableTestWhere(user)] },
    include: { rule: true, _count: { select: { questions: true } } },
  });
  if (!test) return { user, test: null, students: [] };

  const profiles = await prisma.studentProfile.findMany({
    where: {
      AND: [
        ownStudentWhere(user),
        { user: { role: 'STUDENT', status: 'ACTIVE' } },
        ...(test.courseId
          ? [{ user: { enrolments: { some: { courseId: test.courseId, status: { in: ['ACTIVE' as const, 'COMPLETED' as const] } } } } }]
          : []),
      ],
    },
    select: { user: { select: { id: true, firstName: true, lastName: true, email: true } } },
    orderBy: { user: { firstName: 'asc' } },
    take: 2000,
  });
  const students = profiles.map((p) => ({ id: p.user.id, name: `${p.user.firstName} ${p.user.lastName}`, email: p.user.email }));
  return { user, test, students };
}

const notFound = () => NextResponse.json({ error: 'Test not found' }, { status: 404 });

export async function GET(_request: NextRequest, { params }: Params) {
  try {
    const { test, students } = await load(params);
    if (!test) return notFound();
    return NextResponse.json({
      students,
      blockedIds: test.rule?.blockedIds ?? [],
      accessCode: test.rule?.accessCode ?? '',
      showAnswers: test.showResults !== 'MANUAL',
      isPublished: test.isPublished,
      questions: test._count.questions,
    });
  } catch (error) {
    return apiError(error, 'Failed to load test access');
  }
}

export async function PUT(request: NextRequest, { params }: Params) {
  try {
    const { user, test, students } = await load(params);
    if (!test) return notFound();
    const parsed = schema.safeParse(await readBody(request));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    const { accessCode, showAnswers, isPublished } = parsed.data;
    const problem = isPublished ? publishProblem(test.examCategory, test._count.questions) : null;
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });

    // A teacher changes only their own students; blocks set by other teachers stay.
    const mine = new Set(students.map((s) => s.id));
    const blockedIds = [
      ...(test.rule?.blockedIds ?? []).filter((id) => !mine.has(id)),
      ...parsed.data.blockedIds.filter((id) => mine.has(id)),
    ];
    const rule = { blockedIds, accessCode: accessCode || null };

    await prisma.$transaction([
      prisma.testRule.upsert({ where: { testId: test.id }, create: { testId: test.id, ...rule }, update: rule }),
      prisma.test.update({
        where: { id: test.id },
        data: {
          isPublished,
          showResults: showAnswers ? (test.showResults === 'MANUAL' ? 'AFTER_SUBMIT' : test.showResults) : 'MANUAL',
        },
      }),
    ]);
    await recordAudit({
      request, userId: user.id, userRole: user.role, action: 'UPDATE_TEST_ACCESS', entity: 'Test', entityId: test.id,
      next: { isPublished, showAnswers, blocked: blockedIds.length, hasCode: Boolean(accessCode) },
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error, 'Failed to save test access');
  }
}
